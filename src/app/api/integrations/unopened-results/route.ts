import { NextResponse } from 'next/server';
import { Timestamp } from 'firebase-admin/firestore';
import { dbAdmin } from '@/lib/firebase/admin';
import { verifyBridgeSecret } from '@/lib/results/bridge-auth';
import { findClinicPatientByEmailReadOnly } from '@/lib/firebase/clinic-patients-readonly';
import {
  detectResultCategory,
  normalizeEmail,
  type ResultCategoryKey,
} from '@/lib/results/result-utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_ITEMS = 30;
const LOG_QUERY_LIMIT = 100;

const CATEGORY_PRIORITY: Record<ResultCategoryKey, number> = {
  hp: 4,
  papa: 3,
  brisevi: 2,
  ultrazvuk: 1,
  ostalo: 0,
};

const VALID_CATEGORIES = new Set<ResultCategoryKey>([
  'papa',
  'ultrazvuk',
  'brisevi',
  'hp',
  'ostalo',
]);

export interface UnopenedResultItem {
  logId: string;
  patientName: string;
  patientEmail: string;
  phone: string;
  sentAt: string;
  daysWaiting: number;
  fileNames: string[];
  status: 'unopened' | 'unclaimed';
  category: ResultCategoryKey;
}

function safeToMillis(raw: unknown): number | null {
  if (!raw) return null;
  if (raw instanceof Date) {
    const ms = raw.getTime();
    return Number.isNaN(ms) ? null : ms;
  }
  if (typeof raw === 'object' && raw !== null) {
    const obj = raw as { toMillis?: unknown; toDate?: unknown; seconds?: unknown; _seconds?: unknown };
    if (typeof obj.toMillis === 'function') {
      try {
        const ms = (obj.toMillis as () => number)();
        return Number.isFinite(ms) ? ms : null;
      } catch {
        return null;
      }
    }
    if (typeof obj.toDate === 'function') {
      try {
        const d = (obj.toDate as () => Date)();
        const ms = d.getTime();
        return Number.isNaN(ms) ? null : ms;
      } catch {
        return null;
      }
    }
    const secs =
      typeof obj.seconds === 'number'
        ? obj.seconds
        : typeof obj._seconds === 'number'
        ? obj._seconds
        : null;
    if (secs !== null) return secs * 1000;
  }
  if (typeof raw === 'string' || typeof raw === 'number') {
    const ms = new Date(raw).getTime();
    return Number.isNaN(ms) ? null : ms;
  }
  return null;
}

function resolvePrimaryCategory(rawCategories: unknown, fileNames: string[]): ResultCategoryKey {
  const candidates: ResultCategoryKey[] = [];
  if (Array.isArray(rawCategories)) {
    for (const c of rawCategories) {
      if (typeof c === 'string' && VALID_CATEGORIES.has(c as ResultCategoryKey)) {
        candidates.push(c as ResultCategoryKey);
      }
    }
  }
  if (candidates.length === 0) {
    for (const fn of fileNames) {
      candidates.push(detectResultCategory(fn));
    }
  }
  if (candidates.length === 0) return 'ostalo';
  candidates.sort((a, b) => CATEGORY_PRIORITY[b] - CATEGORY_PRIORITY[a]);
  return candidates[0];
}

export async function GET(request: Request) {
  const auth = verifyBridgeSecret(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status || 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const minDaysRaw = searchParams.get('minDays');
    const parsedMinDays = minDaysRaw !== null ? Number(minDaysRaw) : 3;
    const minDays = Number.isFinite(parsedMinDays)
      ? Math.max(0, Math.min(60, Math.floor(parsedMinDays)))
      : 3;
    const maxDays = Math.max(45, minDays + 15);

    const nowMs = Date.now();
    const olderThanTs = Timestamp.fromMillis(nowMs - minDays * DAY_MS);
    const youngerThanTs = Timestamp.fromMillis(nowMs - maxDays * DAY_MS);

    const logsSnap = await dbAdmin
      .collection('sent_results_log')
      .where('sentAt', '<=', olderThanTs)
      .where('sentAt', '>=', youngerThanTs)
      .orderBy('sentAt', 'desc')
      .limit(LOG_QUERY_LIMIT)
      .get();

    if (logsSnap.empty) {
      return NextResponse.json({ success: true, minDays, items: [] });
    }

    // 1. Batch-fetch preverified_emails for all Option B (preupload_and_email) logs
    const preuploadEmails = Array.from(
      new Set(
        logsSnap.docs
          .map((docSnap) => {
            const d = docSnap.data() || {};
            if (d.deliveryMode !== 'preupload_and_email') return '';
            return normalizeEmail(String(d.recipientEmail || ''));
          })
          .filter(Boolean)
      )
    );

    const preverifyByEmail = new Map<
      string,
      { exists: boolean; claimed: boolean; claimedByUid: string | null; patientName: string }
    >();

    if (preuploadEmails.length > 0) {
      const preverifyRefs = preuploadEmails.map((em) =>
        dbAdmin.collection('preverified_emails').doc(em)
      );
      const preverifyDocs = await dbAdmin.getAll(...preverifyRefs);
      preverifyDocs.forEach((snap) => {
        const key = snap.id.toLowerCase();
        if (!snap.exists) {
          preverifyByEmail.set(key, {
            exists: false,
            claimed: false,
            claimedByUid: null,
            patientName: '',
          });
          return;
        }
        const pd = snap.data() || {};
        preverifyByEmail.set(key, {
          exists: true,
          claimed: pd.claimed === true,
          claimedByUid: typeof pd.claimedByUid === 'string' && pd.claimedByUid ? pd.claimedByUid : null,
          patientName: typeof pd.patientName === 'string' ? pd.patientName.trim() : '',
        });
      });
    }

    // 2. Collect all resolved Palm+ UIDs (direct targetUid/patientUid or claimedByUid)
    const uidSet = new Set<string>();
    logsSnap.docs.forEach((docSnap) => {
      const d = docSnap.data() || {};
      const directUid =
        typeof d.targetUid === 'string' && d.targetUid
          ? d.targetUid
          : typeof d.patientUid === 'string' && d.patientUid
          ? d.patientUid
          : null;
      if (directUid) {
        uidSet.add(directUid);
      } else if (d.deliveryMode === 'preupload_and_email') {
        const em = normalizeEmail(String(d.recipientEmail || ''));
        const claimedUid = preverifyByEmail.get(em)?.claimedByUid;
        if (claimedUid) uidSet.add(claimedUid);
      }
    });

    const userByUid = new Map<
      string,
      { seenResults: Set<string>; phone: string; displayName: string }
    >();

    if (uidSet.size > 0) {
      const userRefs = Array.from(uidSet).map((uid) => dbAdmin.collection('users').doc(uid));
      const userDocs = await dbAdmin.getAll(...userRefs);
      userDocs.forEach((snap) => {
        if (!snap.exists) return;
        const ud = snap.data() || {};
        const seenList = Array.isArray(ud.seenResults)
          ? ud.seenResults.filter((s): s is string => typeof s === 'string')
          : [];
        userByUid.set(snap.id, {
          seenResults: new Set(seenList),
          phone: typeof ud.phone === 'string' ? ud.phone.trim() : '',
          displayName: typeof ud.displayName === 'string' ? ud.displayName.trim() : '',
        });
      });
    }

    // 3. Filter for unopened / unclaimed logs
    interface CandidateItem {
      item: UnopenedResultItem;
      sentAtMs: number;
      priority: number;
    }

    const candidates: CandidateItem[] = [];

    for (const docSnap of logsSnap.docs) {
      const d = docSnap.data() || {};
      const fileNames = Array.isArray(d.fileNames)
        ? d.fileNames.filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
        : [];
      if (fileNames.length === 0) continue;

      const sentAtMs = safeToMillis(d.sentAt);
      if (sentAtMs === null) continue;

      const daysWaiting = Math.floor((nowMs - sentAtMs) / DAY_MS);
      if (daysWaiting < minDays || daysWaiting > maxDays) continue;

      const patientEmail = normalizeEmail(String(d.recipientEmail || ''));
      const deliveryMode =
        d.deliveryMode === 'preupload_and_email' ? 'preupload_and_email' : 'portal_and_email';
      const directUid =
        typeof d.targetUid === 'string' && d.targetUid
          ? d.targetUid
          : typeof d.patientUid === 'string' && d.patientUid
          ? d.patientUid
          : null;

      let status: 'unopened' | 'unclaimed' | null = null;
      let resolvedUid: string | null = directUid;
      let preverifyName = '';

      if (deliveryMode === 'preupload_and_email' && !directUid) {
        const pre = patientEmail ? preverifyByEmail.get(patientEmail) : undefined;
        preverifyName = pre?.patientName || '';
        if (pre?.exists && pre.claimed === false) {
          status = 'unclaimed';
        } else if (pre?.claimed && pre.claimedByUid) {
          resolvedUid = pre.claimedByUid;
          const userInfo = userByUid.get(resolvedUid);
          const anyOpened = userInfo
            ? fileNames.some((fn) => userInfo.seenResults.has(fn))
            : false;
          if (!anyOpened) {
            status = 'unopened';
          }
        }
      } else if (resolvedUid) {
        const userInfo = userByUid.get(resolvedUid);
        const anyOpened = userInfo
          ? fileNames.some((fn) => userInfo.seenResults.has(fn))
          : false;
        if (!anyOpened) {
          status = 'unopened';
        }
      }

      if (!status) continue;

      const userInfo = resolvedUid ? userByUid.get(resolvedUid) : undefined;
      const category = resolvePrimaryCategory(d.categories, fileNames);
      const patientName =
        (typeof d.recipientName === 'string' && d.recipientName.trim()) ||
        userInfo?.displayName ||
        preverifyName ||
        patientEmail ||
        'Pacijentkinja';

      candidates.push({
        sentAtMs,
        priority: CATEGORY_PRIORITY[category],
        item: {
          logId: docSnap.id,
          patientName,
          patientEmail,
          phone: userInfo?.phone || '',
          sentAt: new Date(sentAtMs).toISOString(),
          daysWaiting,
          fileNames,
          status,
          category,
        },
      });
    }

    // 4. Sort oldest / most clinically critical first, cap at MAX_ITEMS (30)
    candidates.sort((a, b) => {
      if (b.item.daysWaiting !== a.item.daysWaiting) {
        return b.item.daysWaiting - a.item.daysWaiting;
      }
      if (b.priority !== a.priority) {
        return b.priority - a.priority;
      }
      return a.sentAtMs - b.sentAtMs;
    });

    const topItems = candidates.slice(0, MAX_ITEMS).map((c) => c.item);

    // 5. Enrich missing phones (and missing names) from read-only clinic patient registry
    const emailsNeedingLookup = Array.from(
      new Set(
        topItems
          .filter(
            (item) =>
              item.patientEmail &&
              (!item.phone || item.patientName === item.patientEmail || item.patientName === 'Pacijentkinja')
          )
          .map((item) => item.patientEmail)
      )
    );

    if (emailsNeedingLookup.length > 0) {
      const lookupResults = await Promise.allSettled(
        emailsNeedingLookup.map(async (em) => ({
          email: em,
          match: await findClinicPatientByEmailReadOnly(em),
        }))
      );
      const clinicByEmail = new Map<string, { phone: string; fullName: string }>();
      for (const res of lookupResults) {
        if (res.status === 'fulfilled' && res.value.match) {
          clinicByEmail.set(res.value.email, {
            phone: res.value.match.phone || '',
            fullName: res.value.match.fullName || '',
          });
        }
      }

      for (const item of topItems) {
        const clinic = clinicByEmail.get(item.patientEmail);
        if (!clinic) continue;
        if (!item.phone && clinic.phone) {
          item.phone = clinic.phone;
        }
        if (
          (!item.patientName ||
            item.patientName === item.patientEmail ||
            item.patientName === 'Pacijentkinja') &&
          clinic.fullName
        ) {
          item.patientName = clinic.fullName;
        }
      }
    }

    return NextResponse.json({
      success: true,
      minDays,
      items: topItems,
    });
  } catch (error: any) {
    console.error('[api/integrations/unopened-results] Error:', error);
    return NextResponse.json(
      { error: `Unopened results error: ${error?.message || 'Unknown error'}` },
      { status: 500 }
    );
  }
}
