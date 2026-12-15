import 'server-only';
import { getFirestore as getAdminFirestore, Timestamp } from 'firebase-admin/firestore';
import { storageAdmin } from '@/lib/firebase/admin';
import {
  normalizeCanonicalPhone,
  parseClinicPhoneField,
  type ParsedClinicPhone,
} from '@/lib/results/phone-normalize';

/**
 * STRICTLY READ-ONLY access to the clinic desk's live patient registry
 * (`(default)` Firestore DB -> `patients` collection + nightly GCS backup `patients.json`).
 *
 * SECURITY & SAFETY INVARIANTS:
 * 1. NEVER writes, updates, or deletes anything in `(default)`.
 * 2. NEVER exposes bulk patient records to any browser/client; only called
 *    server-side from admin-authenticated or bridge-authenticated endpoints,
 *    or for a single logged-in user's OWN verified email auto-verification.
 */

const BACKUP_BUCKET_NAME = 'palmoticeva-portal-clinic-backups';
const BACKUP_PREFIX = 'clinic-backups/';
const SNAPSHOT_TTL_MS = 30 * 60 * 1000; // 30 minutes
const LIVE_DELTA_TTL_MS = 2 * 60 * 1000; // 2 minutes

export interface ClinicPatientRecord {
  chartId: number | string;
  firstName: string;
  lastName: string;
  maidenName: string;
  fullName: string;
  dob: string;
  firstVisit: string;
  city: string;
  notes: string;
  email: string;
  phone: string;
  phone1: string;
  phone2: string;
  parsedPhones: ParsedClinicPhone[];
  // Normalized fields for fast Serbian diacritic-insensitive matching
  normName: string;
  normTokens: string[];
  normEmail: string;
  normPhones: string[];
}

export interface ClinicPatientPublicMatch {
  chartId: number | string;
  fullName: string;
  firstName: string;
  lastName: string;
  maidenName: string;
  dob: string;
  email: string;
  phone: string;
  firstVisit?: string;
  city?: string;
  notes?: string;
  phone1?: string;
  phone2?: string;
}

export interface CanonicalPhoneMatchEntry {
  rec: ClinicPatientRecord;
  annotation: string | null;
  hasRelativeNote: boolean;
  rawPhone: string;
}

const SERBIAN_FOLD: Record<string, string> = {
  č: 'c',
  ć: 'c',
  ž: 'z',
  š: 's',
  đ: 'dj',
  Č: 'c',
  Ć: 'c',
  Ž: 'z',
  Š: 's',
  Đ: 'dj',
};

export function normalizeSerbianText(value: string): string {
  if (!value) return '';
  return value
    .replace(/[čćžšđČĆŽŠĐ]/g, (ch) => SERBIAN_FOLD[ch] || ch)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizePhoneDigits(phone: string): string {
  return (phone || '').replace(/[^0-9]/g, '');
}

function stringifyClinicField(rawVal: unknown): string {
  if (rawVal === null || rawVal === undefined) return '';
  if (typeof rawVal === 'string') return rawVal.trim();
  if (typeof rawVal === 'number' || typeof rawVal === 'boolean') return String(rawVal);
  if (
    typeof rawVal === 'object' &&
    typeof (rawVal as { toDate?: unknown }).toDate === 'function'
  ) {
    try {
      const d = (rawVal as { toDate: () => Date }).toDate();
      if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
    } catch {
      return '';
    }
  }
  return '';
}

function mergeParsedPhones(phone1: string, phone2: string): ParsedClinicPhone[] {
  const combined = [...parseClinicPhoneField(phone1), ...parseClinicPhoneField(phone2)];
  if (combined.length <= 1) return combined;

  const byCanonical = new Map<string, ParsedClinicPhone>();
  for (const item of combined) {
    const existing = byCanonical.get(item.canonical);
    if (!existing) {
      byCanonical.set(item.canonical, { ...item });
    } else {
      if (item.hasRelativeNote && !existing.hasRelativeNote) {
        existing.hasRelativeNote = true;
        existing.annotation = item.annotation || existing.annotation;
      } else if (!existing.annotation && item.annotation) {
        existing.annotation = item.annotation;
      }
    }
  }
  return Array.from(byCanonical.values());
}

function toIndexedRecord(raw: Record<string, unknown>, fallbackId?: string): ClinicPatientRecord | null {
  const firstName = stringifyClinicField(raw.firstName);
  const lastName = stringifyClinicField(raw.lastName);
  const maidenName = stringifyClinicField(raw.maidenName);
  const email = stringifyClinicField(raw.email).toLowerCase();
  const phone1 = stringifyClinicField(raw.phone1);
  const phone2 = stringifyClinicField(raw.phone2);
  const dob = stringifyClinicField(raw.dob);
  const firstVisit = stringifyClinicField(raw.firstVisit ?? raw.firstVisitDate);
  const city = stringifyClinicField(raw.city ?? raw.place);
  const notes = stringifyClinicField(raw.notes ?? raw.note);
  const adresarText = stringifyClinicField(raw.adresarText);
  const chartIdRaw = raw.chartId ?? raw._docId ?? fallbackId ?? '';
  const chartId =
    typeof chartIdRaw === 'number'
      ? chartIdRaw
      : /^\d+$/.test(String(chartIdRaw))
      ? Number(chartIdRaw)
      : String(chartIdRaw);

  if (!firstName && !lastName && !email && !phone1 && !phone2 && !adresarText) return null;

  const fullName = [firstName, lastName, maidenName ? `(${maidenName})` : '']
    .filter(Boolean)
    .join(' ')
    .trim();

  const normName = normalizeSerbianText(
    [firstName, lastName, maidenName, adresarText].filter(Boolean).join(' ')
  );
  const normTokens = Array.from(
    new Set(
      normalizeSerbianText([firstName, lastName, maidenName].filter(Boolean).join(' '))
        .split(' ')
        .filter((t) => t.length >= 2)
    )
  );
  const normPhones = [normalizePhoneDigits(phone1), normalizePhoneDigits(phone2)].filter(
    (p) => p.length >= 6
  );
  const parsedPhones = mergeParsedPhones(phone1, phone2);

  return {
    chartId,
    firstName,
    lastName,
    maidenName,
    fullName: fullName || adresarText || `Karton #${chartId}`,
    dob,
    firstVisit,
    city,
    notes,
    email,
    phone: phone1 || phone2 || '',
    phone1,
    phone2,
    parsedPhones,
    normName,
    normTokens,
    normEmail: email,
    normPhones,
  };
}

// Read-only handle to the clinic's `(default)` Firestore database (never writes)
function getDefaultClinicDbReadOnly() {
  return getAdminFirestore();
}

// Module-level bounded in-memory cache (per Cloud Run container instance)
interface ClinicIndexCache {
  loadedAt: number;
  deltaSyncedAt: number;
  recordsByChartId: Map<string, ClinicPatientRecord>;
  byEmail: Map<string, ClinicPatientRecord[]>;
  byCanonicalPhone: Map<string, CanonicalPhoneMatchEntry[]>;
}

let indexCache: ClinicIndexCache | null = null;
let inflightLoad: Promise<ClinicIndexCache | null> | null = null;
let inflightDelta: Promise<void> | null = null;

function rebuildEmailMap(
  recordsByChartId: Map<string, ClinicPatientRecord>
): Map<string, ClinicPatientRecord[]> {
  const byEmail = new Map<string, ClinicPatientRecord[]>();
  for (const rec of recordsByChartId.values()) {
    if (!rec.normEmail) continue;
    const list = byEmail.get(rec.normEmail) || [];
    list.push(rec);
    byEmail.set(rec.normEmail, list);
  }
  return byEmail;
}

function rebuildCanonicalPhoneMap(
  recordsByChartId: Map<string, ClinicPatientRecord>
): Map<string, CanonicalPhoneMatchEntry[]> {
  const byCanonicalPhone = new Map<string, CanonicalPhoneMatchEntry[]>();
  for (const rec of recordsByChartId.values()) {
    for (const pp of rec.parsedPhones) {
      if (!pp.canonical) continue;
      const list = byCanonicalPhone.get(pp.canonical) || [];
      list.push({
        rec,
        annotation: pp.annotation,
        hasRelativeNote: pp.hasRelativeNote,
        rawPhone: pp.raw,
      });
      byCanonicalPhone.set(pp.canonical, list);
    }
  }
  return byCanonicalPhone;
}

async function fetchLatestBackupPatientsJson(): Promise<Map<string, ClinicPatientRecord> | null> {
  try {
    const bucket = storageAdmin.bucket(BACKUP_BUCKET_NAME);
    const [files] = await bucket.getFiles({ prefix: BACKUP_PREFIX });
    const patientJsonFiles = files
      .filter((f) => f.name.endsWith('/patients.json'))
      .sort((a, b) => b.name.localeCompare(a.name));

    if (patientJsonFiles.length === 0) return null;

    const latestFile = patientJsonFiles[0];
    const [buf] = await latestFile.download();
    const parsed = JSON.parse(buf.toString('utf8'));
    if (!Array.isArray(parsed)) return null;

    const map = new Map<string, ClinicPatientRecord>();
    for (const entry of parsed) {
      if (!entry || typeof entry !== 'object') continue;
      const rec = toIndexedRecord(entry as Record<string, unknown>);
      if (!rec) continue;
      map.set(String(rec.chartId), rec);
    }
    return map;
  } catch (err) {
    console.warn('[clinic-patients-readonly] Could not load backup patients.json:', err);
    return null;
  }
}

async function overlayRecentLiveUpdates(map: Map<string, ClinicPatientRecord>): Promise<void> {
  try {
    const defaultDb = getDefaultClinicDbReadOnly();
    const since = Timestamp.fromMillis(Date.now() - 48 * 60 * 60 * 1000); // last 48 hours
    // Run BOTH: (1) any edited charts in the last 48h (catches email/phone/surname updates on old charts)
    // and (2) the 100 highest chartIds (guarantees brand-new patients who arrived today appear even if updatedAt is missing)
    const [updatedSnap, newestSnap] = await Promise.all([
      defaultDb
        .collection('patients')
        .where('updatedAt', '>=', since)
        .limit(300)
        .get(),
      defaultDb
        .collection('patients')
        .orderBy('chartId', 'desc')
        .limit(100)
        .get(),
    ]);

    for (const snap of [updatedSnap, newestSnap]) {
      snap.docs.forEach((docSnap) => {
        const rec = toIndexedRecord((docSnap.data() || {}) as Record<string, unknown>, docSnap.id);
        if (rec) {
          map.set(String(rec.chartId), rec);
        }
      });
    }
  } catch (err) {
    console.warn('[clinic-patients-readonly] Could not merge recent live updates:', err);
  }
}

async function getClinicIndex(): Promise<ClinicIndexCache | null> {
  const now = Date.now();
  if (indexCache && now - indexCache.loadedAt < SNAPSHOT_TTL_MS) {
    if (now - indexCache.deltaSyncedAt >= LIVE_DELTA_TTL_MS) {
      if (!inflightDelta) {
        const snapshotCache = indexCache;
        inflightDelta = (async () => {
          try {
            // Clone map so concurrent readers never iterate while updates are being merged
            const nextRecords = new Map(snapshotCache.recordsByChartId);
            await overlayRecentLiveUpdates(nextRecords);
            const nextByEmail = rebuildEmailMap(nextRecords);
            const nextByCanonicalPhone = rebuildCanonicalPhoneMap(nextRecords);
            snapshotCache.recordsByChartId = nextRecords;
            snapshotCache.byEmail = nextByEmail;
            snapshotCache.byCanonicalPhone = nextByCanonicalPhone;
            snapshotCache.deltaSyncedAt = Date.now();
          } finally {
            inflightDelta = null;
          }
        })();
      }
      await inflightDelta;
    }
    return indexCache;
  }

  if (inflightLoad) return inflightLoad;

  inflightLoad = (async () => {
    try {
      const map = await fetchLatestBackupPatientsJson();
      if (!map) return null;
      await overlayRecentLiveUpdates(map);
      const cache: ClinicIndexCache = {
        loadedAt: Date.now(),
        deltaSyncedAt: Date.now(),
        recordsByChartId: map,
        byEmail: rebuildEmailMap(map),
        byCanonicalPhone: rebuildCanonicalPhoneMap(map),
      };
      indexCache = cache;
      return cache;
    } finally {
      inflightLoad = null;
    }
  })();

  return inflightLoad;
}

function toPublicMatch(rec: ClinicPatientRecord): ClinicPatientPublicMatch {
  return {
    chartId: rec.chartId,
    fullName: rec.fullName,
    firstName: rec.firstName,
    lastName: rec.lastName,
    maidenName: rec.maidenName,
    dob: rec.dob,
    firstVisit: rec.firstVisit,
    city: rec.city,
    notes: rec.notes,
    email: rec.email,
    phone: rec.phone,
    phone1: rec.phone1,
    phone2: rec.phone2,
  };
}

/**
 * Strictly READ-ONLY lookup of a single patient chart by chartId.
 * Checks live `(default)/patients/{chartId}` first (1 doc read, instant for brand-new patients),
 * falling back to `cache.recordsByChartId`.
 */
export async function getClinicPatientByChartIdReadOnly(
  chartId: string | number
): Promise<ClinicPatientPublicMatch | null> {
  const cleanId = String(chartId ?? '').trim().replace(/^#/, '');
  if (!cleanId) return null;

  // 1. Live direct document read on `(default)/patients/{chartId}` (1 read, instant)
  try {
    const defaultDb = getDefaultClinicDbReadOnly();
    const docSnap = await defaultDb.collection('patients').doc(cleanId).get();
    if (docSnap.exists) {
      const rec = toIndexedRecord((docSnap.data() || {}) as Record<string, unknown>, docSnap.id);
      if (rec) return toPublicMatch(rec);
    }
  } catch (err) {
    console.warn('[clinic-patients-readonly] Direct chartId doc read fallback:', err);
  }

  // 2. Fallback to cached 19.976+ chart index
  const cache = await getClinicIndex();
  if (cache) {
    const hit = cache.recordsByChartId.get(cleanId);
    if (hit) return toPublicMatch(hit);
  }

  // 3. Secondary live query by numeric `chartId` field if doc ID differs
  if (/^\d+$/.test(cleanId)) {
    try {
      const defaultDb = getDefaultClinicDbReadOnly();
      const snap = await defaultDb
        .collection('patients')
        .where('chartId', '==', Number(cleanId))
        .limit(1)
        .get();
      if (!snap.empty) {
        const docSnap = snap.docs[0];
        const rec = toIndexedRecord((docSnap.data() || {}) as Record<string, unknown>, docSnap.id);
        if (rec) return toPublicMatch(rec);
      }
    } catch (err) {
      console.warn('[clinic-patients-readonly] Numeric chartId query fallback:', err);
    }
  }

  return null;
}

/**
 * Strictly READ-ONLY lookup of patient charts by canonicalized phone number.
 * Searches the in-memory canonical phone index across `phone1` & `phone2` (handling multi-number
 * fields and relative annotations), with a live `(default)/patients` query fallback for brand-new
 * Serbian mobile numbers registered moments ago on Pult V2.
 */
export async function findClinicPatientsByPhoneReadOnly(phoneRaw: string): Promise<{
  canonicalPhone: string;
  matches: Array<{
    chart: ClinicPatientPublicMatch;
    annotation: string | null;
    hasRelativeNote: boolean;
    matchedRawPhone: string;
  }>;
}> {
  const canonicalPhone = normalizeCanonicalPhone(phoneRaw || '');
  if (!canonicalPhone) {
    return { canonicalPhone: '', matches: [] };
  }

  const hitsByChartId = new Map<
    string,
    {
      chart: ClinicPatientPublicMatch;
      annotation: string | null;
      hasRelativeNote: boolean;
      matchedRawPhone: string;
    }
  >();

  const cache = await getClinicIndex();
  if (cache) {
    const cachedEntries = cache.byCanonicalPhone.get(canonicalPhone) || [];
    for (const entry of cachedEntries) {
      const key = String(entry.rec.chartId);
      const existing = hitsByChartId.get(key);
      if (!existing) {
        hitsByChartId.set(key, {
          chart: toPublicMatch(entry.rec),
          annotation: entry.annotation,
          hasRelativeNote: entry.hasRelativeNote,
          matchedRawPhone: entry.rawPhone,
        });
      } else if (entry.hasRelativeNote && !existing.hasRelativeNote) {
        existing.hasRelativeNote = true;
        existing.annotation = entry.annotation || existing.annotation;
      }
    }
  }

  // Fast read-only live fallback on `(default)/patients` if 0 cached hits for a Serbian mobile number
  if (hitsByChartId.size === 0 && canonicalPhone.startsWith('3816')) {
    try {
      const defaultDb = getDefaultClinicDbReadOnly();
      const domesticZero = '0' + canonicalPhone.slice(3);
      const plusIntl = '+' + canonicalPhone;

      const [domesticSnap, plusSnap] = await Promise.all([
        defaultDb.collection('patients').where('phone1', '==', domesticZero).limit(5).get(),
        defaultDb.collection('patients').where('phone1', '==', plusIntl).limit(5).get(),
      ]);

      for (const snap of [domesticSnap, plusSnap]) {
        for (const docSnap of snap.docs) {
          const rec = toIndexedRecord(
            (docSnap.data() || {}) as Record<string, unknown>,
            docSnap.id
          );
          if (!rec) continue;
          const key = String(rec.chartId);
          if (hitsByChartId.has(key)) continue;

          const matchedParsed = rec.parsedPhones.find((pp) => pp.canonical === canonicalPhone);
          hitsByChartId.set(key, {
            chart: toPublicMatch(rec),
            annotation: matchedParsed?.annotation ?? null,
            hasRelativeNote: matchedParsed?.hasRelativeNote ?? false,
            matchedRawPhone: matchedParsed?.raw || rec.phone1 || rec.phone,
          });
        }
      }
    } catch (err) {
      console.warn('[clinic-patients-readonly] Live phone1 query fallback warning:', err);
    }
  }

  const matches = Array.from(hitsByChartId.values()).sort(
    (a, b) => Number(b.chart.chartId || 0) - Number(a.chart.chartId || 0)
  );

  return { canonicalPhone, matches };
}

/**
 * Strictly READ-ONLY lookup of a single patient chart by verified email.
 * Checks live `(default)/patients` first (1 read, instant for brand-new patients),
 * then falls back to the case-insensitive cached 19.976-chart index.
 */
export async function findClinicPatientByEmailReadOnly(
  emailRaw: string
): Promise<ClinicPatientPublicMatch | null> {
  const emailLower = (emailRaw || '').trim().toLowerCase();
  if (!emailLower || !emailLower.includes('@')) return null;

  // 1. Live exact match on `(default)/patients` (read-only, 1 query)
  try {
    const defaultDb = getDefaultClinicDbReadOnly();
    const snap = await defaultDb
      .collection('patients')
      .where('email', '==', emailLower)
      .limit(1)
      .get();
    if (!snap.empty) {
      const docSnap = snap.docs[0];
      const rec = toIndexedRecord((docSnap.data() || {}) as Record<string, unknown>, docSnap.id);
      if (rec) return toPublicMatch(rec);
    }
  } catch (err) {
    console.warn('[clinic-patients-readonly] Direct email query fallback:', err);
  }

  // 2. Case-insensitive lookup in cached 19.976-chart index (handles mixed-case emails in kartoteka)
  const cache = await getClinicIndex();
  if (cache) {
    const hits = cache.byEmail.get(emailLower);
    if (hits && hits.length > 0) {
      // Prefer the highest chartId (most recent record if duplicate exists)
      const sorted = hits.slice().sort((a, b) => Number(b.chartId || 0) - Number(a.chartId || 0));
      return toPublicMatch(sorted[0]);
    }
  }

  return null;
}

/**
 * Strictly READ-ONLY fuzzy cross-reference search across all 19.976 clinic charts.
 * Handles Serbian diacritics (č/ć/š/ž/đ), reversed name order ("Lovre Smiljana" vs "Smiljana Lovre"),
 * maiden names, email substrings, canonical & raw phone digits, and chart numbers.
 */
export async function searchClinicPatientsReadOnly(params: {
  q?: string;
  name?: string;
  email?: string;
  limit?: number;
}): Promise<ClinicPatientPublicMatch[]> {
  const limit = Math.max(1, Math.min(25, params.limit || 10));
  const rawEmail = (params.email || '').trim().toLowerCase();
  const rawName = (params.name || '').trim();
  const rawQ = (params.q || '').trim();
  const combined = rawQ || rawName || rawEmail;
  if (!combined || combined.length < 2) return [];

  const cache = await getClinicIndex();
  if (!cache) {
    // Graceful live fallback if backup bucket unavailable
    if (rawEmail) {
      const exact = await findClinicPatientByEmailReadOnly(rawEmail);
      return exact ? [exact] : [];
    }
    return [];
  }

  const normQuery = normalizeSerbianText(combined);
  const queryTokens = normQuery.split(' ').filter((t) => t.length >= 2);
  const queryDigits = normalizePhoneDigits(combined);
  const queryCanonicalPhone = normalizeCanonicalPhone(combined);
  const isChartLookup = /^#?\d{1,6}$/.test(combined.trim());
  const chartTarget = isChartLookup ? combined.trim().replace(/^#/, '') : '';

  const scored: Array<{ rec: ClinicPatientRecord; score: number }> = [];

  for (const rec of cache.recordsByChartId.values()) {
    let score = 0;

    // Exact chart ID match
    if (chartTarget && String(rec.chartId) === chartTarget) {
      score += 200;
    }

    // Email match
    if (rawEmail && rec.normEmail === rawEmail) {
      score += 180;
    } else if (combined.includes('@') && rec.normEmail && rec.normEmail.includes(combined.toLowerCase())) {
      score += 140;
    } else if (rec.normEmail && normQuery.length >= 4 && rec.normEmail.includes(normQuery)) {
      score += 80;
    }

    // Phone match (canonical E.164/domestic equivalence first, raw digit substring fallback)
    if (
      queryCanonicalPhone &&
      rec.parsedPhones.some((pp) => pp.canonical === queryCanonicalPhone)
    ) {
      score += 170;
    } else if (queryDigits.length >= 6 && rec.normPhones.some((p) => p.includes(queryDigits))) {
      score += 120;
    }

    // Name token matching (order-independent, diacritic-insensitive, includes maidenName)
    if (queryTokens.length > 0 && rec.normTokens.length > 0) {
      let exactTokenMatches = 0;
      let prefixTokenMatches = 0;
      for (const qt of queryTokens) {
        if (rec.normTokens.includes(qt)) {
          exactTokenMatches += 1;
        } else if (rec.normTokens.some((rt) => rt.startsWith(qt) || qt.startsWith(rt))) {
          prefixTokenMatches += 1;
        }
      }

      if (queryTokens.length >= 2) {
        // Multi-word name search (e.g. "Smiljana Lovre" or "Ana Jankovic Corbic")
        if (exactTokenMatches === queryTokens.length) {
          score += 150;
        } else if (exactTokenMatches + prefixTokenMatches >= 2) {
          score += 90 + exactTokenMatches * 20 + prefixTokenMatches * 10;
        } else if (exactTokenMatches >= 1 && rec.normName.includes(normQuery)) {
          score += 75;
        }
      } else {
        // Single-word search (e.g. "Lovre" or "Smiljana")
        if (exactTokenMatches === 1) {
          score += 70;
        } else if (prefixTokenMatches === 1 && queryTokens[0].length >= 3) {
          score += 45;
        }
      }
    }

    if (score > 0) {
      // Slightly boost records that actually have an email on file & newer charts
      if (rec.normEmail) score += 15;
      scored.push({ rec, score });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return Number(b.rec.chartId || 0) - Number(a.rec.chartId || 0);
  });

  return scored.slice(0, limit).map((item) => toPublicMatch(item.rec));
}
