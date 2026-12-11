import 'server-only';
import { dbAdmin } from '@/lib/firebase/admin';
import {
  normalizeSerbianText,
  searchClinicPatientsReadOnly,
} from '@/lib/firebase/clinic-patients-readonly';

export interface CrossRefPatientMatch {
  key: string;
  fullName: string;
  email: string;
  linkedEmails?: string[];
  phone: string;
  dob: string;
  chartId: number | string | null;
  palmUid: string | null;
  palmRole: 'admin' | 'verified' | 'authenticated' | null;
  preferredLanguage: string | null;
  source: 'both' | 'palm_plus' | 'clinic_chart';
}

interface IndexedPalmUser {
  uid: string;
  displayName: string;
  email: string;
  linkedEmails: string[];
  allEmails: string[];
  phone: string;
  phoneDigits: string;
  normName: string;
  nameTokens: string[];
  role: 'admin' | 'verified' | 'authenticated';
  preferredLanguage: string | null;
}

interface PalmUsersCache {
  loadedAt: number;
  users: IndexedPalmUser[];
  byEmail: Map<string, IndexedPalmUser>;
}

const PALM_USERS_CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes
let palmUsersCache: PalmUsersCache | null = null;
let inflightPalmUsersLoad: Promise<PalmUsersCache> | null = null;

async function getPalmUsersIndex(): Promise<PalmUsersCache> {
  const now = Date.now();
  if (palmUsersCache && now - palmUsersCache.loadedAt < PALM_USERS_CACHE_TTL_MS) {
    return palmUsersCache;
  }

  if (inflightPalmUsersLoad) return inflightPalmUsersLoad;

  inflightPalmUsersLoad = (async () => {
    try {
      const snap = await dbAdmin.collection('users').limit(5000).get();
      const users: IndexedPalmUser[] = [];
      const byEmail = new Map<string, IndexedPalmUser>();

      snap.forEach((docSnap) => {
        const d = (docSnap.data() || {}) as Record<string, unknown>;
        const email = String(d.email || '').trim().toLowerCase();
        const linkedEmails = Array.isArray(d.linkedEmails)
          ? Array.from(
              new Set(
                d.linkedEmails
                  .filter((e): e is string => typeof e === 'string' && e.includes('@'))
                  .map((e) => e.trim().toLowerCase())
              )
            )
          : [];
        const allEmails = Array.from(new Set([email, ...linkedEmails].filter(Boolean)));

        const displayName = String(d.displayName || '').trim();
        const phone = String(d.phone || '').trim();
        const phoneDigits = phone.replace(/[^0-9]/g, '');
        const normName = normalizeSerbianText(displayName);
        const nameTokens = normName.split(' ').filter((t) => t.length >= 2);
        const role = (
          d.role === 'admin' || d.role === 'verified' ? d.role : 'authenticated'
        ) as 'admin' | 'verified' | 'authenticated';
        const preferredLanguage =
          typeof d.preferredLanguage === 'string' ? d.preferredLanguage : null;

        const entry: IndexedPalmUser = {
          uid: docSnap.id,
          displayName,
          email,
          linkedEmails,
          allEmails,
          phone,
          phoneDigits,
          normName,
          nameTokens,
          role,
          preferredLanguage,
        };

        users.push(entry);
        for (const em of allEmails) {
          if (!byEmail.has(em) || em === email) {
            byEmail.set(em, entry);
          }
        }
      });

      const cache: PalmUsersCache = {
        loadedAt: Date.now(),
        users,
        byEmail,
      };
      palmUsersCache = cache;
      return cache;
    } finally {
      inflightPalmUsersLoad = null;
    }
  })();

  return inflightPalmUsersLoad;
}

/**
 * Cross-references `Palm +` registered users (`palm-plus`/`dev-cloned` -> `users`,
 * cached for 2 minutes in memory, including OTP-verified `linkedEmails[]`)
 * with the 19.976-chart live clinic registry (`(default)` -> `patients`, strictly READ-ONLY).
 */
export async function searchCrossReferencedPatients(params: {
  q?: string;
  name?: string;
  email?: string;
  limit?: number;
}): Promise<CrossRefPatientMatch[]> {
  const limit = Math.max(1, Math.min(25, params.limit || 12));
  const rawQuery = (params.q || params.name || params.email || '').trim();
  const rawQueryLower = rawQuery.toLowerCase();
  const rawEmail = (params.email || '').trim().toLowerCase();
  if (!rawQuery || rawQuery.length < 2) return [];

  const normQuery = normalizeSerbianText(rawQuery);
  const queryTokens = normQuery.split(' ').filter((t) => t.length >= 2);
  const queryDigits = rawQuery.replace(/[^0-9]/g, '');

  const [clinicMatches, palmIndex] = await Promise.all([
    searchClinicPatientsReadOnly({
      q: params.q,
      name: params.name,
      email: params.email,
      limit: limit * 2,
    }),
    getPalmUsersIndex(),
  ]);

  const matchedPalmUsers: Array<{ score: number; user: IndexedPalmUser; matchedEmail: string }> = [];

  for (const user of palmIndex.users) {
    let score = 0;
    let matchedEmail = user.email;

    if (rawEmail && user.allEmails.includes(rawEmail)) {
      score += 200;
      matchedEmail = rawEmail;
    } else {
      const exactHit = user.allEmails.find((em) => em === rawQueryLower);
      const subHit = exactHit || user.allEmails.find((em) => em.includes(rawQueryLower));
      if (exactHit) {
        score += 190;
        matchedEmail = exactHit;
      } else if (subHit) {
        score += 130;
        matchedEmail = subHit;
      }
    }

    if (queryTokens.length > 0 && user.nameTokens.length > 0) {
      let exact = 0;
      let prefix = 0;
      for (const qt of queryTokens) {
        if (user.nameTokens.includes(qt)) exact += 1;
        else if (user.nameTokens.some((nt) => nt.startsWith(qt) || qt.startsWith(nt))) prefix += 1;
      }
      if (queryTokens.length >= 2) {
        if (exact === queryTokens.length) score += 160;
        else if (exact + prefix >= 2) score += 95 + exact * 20;
      } else if (exact === 1) {
        score += 80;
      } else if (prefix === 1 && queryTokens[0].length >= 3) {
        score += 50;
      }
    }

    if (queryDigits.length >= 5 && user.phoneDigits.includes(queryDigits)) {
      score += 120;
    }

    if (score > 0) {
      matchedPalmUsers.push({ score, user, matchedEmail: matchedEmail || user.email });
    }
  }

  // Merge clinic chart matches + Palm+ matches cleanly without duplicates
  const merged = new Map<string, { score: number; match: CrossRefPatientMatch }>();

  for (const { score, user: pm, matchedEmail } of matchedPalmUsers) {
    const primaryOrMatchedEmail = matchedEmail || pm.email;
    const key = primaryOrMatchedEmail ? `email:${primaryOrMatchedEmail}` : `uid:${pm.uid}`;
    merged.set(key, {
      score: score + 25, // prioritize active Palm+ users slightly on ties
      match: {
        key,
        fullName: pm.displayName || primaryOrMatchedEmail || 'Palm + korisnica',
        email: primaryOrMatchedEmail,
        linkedEmails: pm.linkedEmails.length > 0 ? pm.linkedEmails : undefined,
        phone: pm.phone,
        dob: '',
        chartId: null,
        palmUid: pm.uid,
        palmRole: pm.role,
        preferredLanguage: pm.preferredLanguage,
        source: 'palm_plus',
      },
    });
  }

  for (let i = 0; i < clinicMatches.length; i++) {
    const cm = clinicMatches[i];
    const baseScore = 150 - i * 4 + (cm.email ? 20 : 0);
    const key = cm.email ? `email:${cm.email}` : `chart:${cm.chartId}`;
    const linkedPalm = cm.email ? palmIndex.byEmail.get(cm.email) : undefined;
    const existing = merged.get(key);

    if (existing) {
      existing.score = Math.max(existing.score, baseScore) + 30;
      existing.match.chartId = cm.chartId;
      existing.match.dob = cm.dob || existing.match.dob;
      if (!existing.match.phone && cm.phone) existing.match.phone = cm.phone;
      if (existing.match.palmUid) existing.match.source = 'both';
    } else if (linkedPalm) {
      merged.set(key, {
        score: baseScore + 40,
        match: {
          key,
          fullName: cm.fullName || linkedPalm.displayName,
          email: cm.email,
          linkedEmails: linkedPalm.linkedEmails.length > 0 ? linkedPalm.linkedEmails : undefined,
          phone: linkedPalm.phone || cm.phone,
          dob: cm.dob,
          chartId: cm.chartId,
          palmUid: linkedPalm.uid,
          palmRole: linkedPalm.role,
          preferredLanguage: linkedPalm.preferredLanguage,
          source: 'both',
        },
      });
    } else {
      merged.set(key, {
        score: baseScore,
        match: {
          key,
          fullName: cm.fullName,
          email: cm.email,
          phone: cm.phone,
          dob: cm.dob,
          chartId: cm.chartId,
          palmUid: null,
          palmRole: null,
          preferredLanguage: null,
          source: 'clinic_chart',
        },
      });
    }
  }

  return Array.from(merged.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.match);
}
