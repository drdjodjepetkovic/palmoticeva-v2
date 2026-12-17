'use server';

import { z } from 'zod';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { dbAdmin } from '@/lib/firebase/admin';
import { requireAdmin } from '@/lib/auth/server-auth';
import type { LanguageCode } from '@/types/content';

const OVERRIDES_CACHE_SYMBOL = Symbol.for('palmplus.aiKnowledgeOverridesCache');

export type AiFeedbackReason = 'uncertain' | 'not_understood' | 'medical_limit' | 'user_reported';
export type AiKnowledgeLanguage = 'all' | LanguageCode;
export type AiFeedbackSource = 'ai_feedback' | 'ai_logs' | 'ai_conversations';
export type AiFeedbackFilter = 'open' | 'resolved' | 'all';

export interface AiKnowledgeOverride {
  id: string;
  questionPattern: string;
  instruction: string;
  language: AiKnowledgeLanguage;
  active: boolean;
  sourceFeedbackId: string | null;
  createdAt: string;
  updatedAt: string;
  createdByEmail: string | null;
  updatedByEmail: string | null;
}

export interface SaveAiKnowledgeOverrideInput {
  id?: string;
  questionPattern: string;
  instruction: string;
  language?: AiKnowledgeLanguage;
  active?: boolean;
  sourceFeedbackId?: string;
  sourceFeedbackCollection?: AiFeedbackSource;
}

export interface AiFeedbackItem {
  id: string;
  source: AiFeedbackSource;
  status: 'open' | 'resolved';
  resolved: boolean;
  reason: AiFeedbackReason;
  userMessage: string;
  aiResponse: string;
  language: LanguageCode;
  userId: string;
  userEmail: string | null;
  userName: string;
  createdAt: string;
  resolvedAt: string | null;
  overrideId: string | null;
  adminInstruction: string | null;
  userComment?: string | null;
  reportCategory?: string | null;
}

const docIdSchema = z
  .string()
  .trim()
  .min(1, 'Neispravan ID dokumenta.')
  .max(128, 'ID dokumenta je predugačak.')
  .refine((val) => !val.includes('/'), 'Neispravan ID dokumenta.');

const saveOverrideSchema = z.object({
  id: docIdSchema.optional(),
  questionPattern: z
    .string()
    .trim()
    .min(2, 'Unesite pitanje ili temu (najmanje 2 karaktera).')
    .max(500, 'Tema / pitanje može imati najviše 500 karaktera.'),
  instruction: z
    .string()
    .trim()
    .min(2, 'Unesite instrukciju ili odgovor za asistenta (najmanje 2 karaktera).')
    .max(3000, 'Instrukcija može imati najviše 3000 karaktera.'),
  language: z.enum(['all', 'se-lat', 'se', 'en', 'ru']).default('all'),
  active: z.boolean().default(true),
  sourceFeedbackId: docIdSchema.optional(),
  sourceFeedbackCollection: z.enum(['ai_feedback', 'ai_logs', 'ai_conversations']).default('ai_feedback'),
});

const LEGACY_NOT_UNDERSTOOD_PHRASES = [
  'nisam razumeo',
  'nisam razumela',
  'ne razumem',
  'možete li pojasniti',
  'možete li precizirati',
  'нисам разумео',
  'нисам разумела',
  'не разумем',
  'did not understand',
  "didn't understand",
  'could you clarify',
  'не понял',
  'не поняла',
  'уточните вопрос',
];

const LEGACY_MEDICAL_LIMIT_PHRASES = [
  'cannot provide medical advice',
  'ne mogu da pružim medicinski savet',
  'ne mogu da postavim dijagnozu',
  'ne mogu da tumačim',
  'ne mogu da prepišem',
  'ne mogu da preporučim lek',
  'ne mogu da preporučim terapiju',
  'не могу да пружим медицински савет',
  'не могу да поставим дијагнозу',
  'не могу да тумачим',
  'cannot diagnose',
  'cannot prescribe',
  'cannot interpret',
  'не могу поставить диагноз',
  'не могу назначить',
];

const LEGACY_UNCERTAIN_PHRASES = [
  'nemam tu informaciju',
  'nisam uspeo',
  'nisam uspela',
  'nemam pristup',
  'nemam informaciju',
  'nemam tačnu informaciju',
  'nemam podatak',
  'nije navedeno u cenovniku',
  'do not have that information',
  "don't have that information",
  'i do not have access',
  "don't have access",
  'pozovite kliniku',
  'call our clinic',
  'žao mi je, nemam',
  'немам ту информацију',
  'немам информацију',
  'немам приступ',
  'жао ми је, немам',
  'у меня нет этой информации',
  'у меня нет доступа',
  'к сожалению, у меня нет',
];

function invalidateOverridesCache(): void {
  const globalStore = globalThis as Record<symbol, unknown>;
  delete globalStore[OVERRIDES_CACHE_SYMBOL];
}

function safeToDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as { toDate: unknown }).toDate === 'function'
  ) {
    try {
      const d = (value as { toDate: () => Date }).toDate();
      return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
    } catch {
      return null;
    }
  }
  if (
    typeof value === 'object' &&
    value !== null &&
    '_seconds' in value &&
    typeof (value as { _seconds: unknown })._seconds === 'number'
  ) {
    const d = new Date((value as { _seconds: number })._seconds * 1000);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

function safeToIso(value: unknown, fallback: string): string;
function safeToIso(value: unknown, fallback: null): string | null;
function safeToIso(value: unknown, fallback: string | null): string | null {
  const d = safeToDate(value);
  return d ? d.toISOString() : fallback;
}

function normalizeLanguageCode(value: unknown): LanguageCode {
  if (value === 'en' || value === 'ru') {
    return value;
  }
  return 'se-lat';
}

function normalizeKnowledgeLanguage(value: unknown): AiKnowledgeLanguage {
  if (value === 'all' || value === 'en' || value === 'ru') {
    return value;
  }
  if (value === 'se' || value === 'se-lat') {
    return 'se-lat';
  }
  return 'all';
}

function detectLegacyReason(answerText: string): AiFeedbackReason | null {
  const lower = (answerText || '').toLowerCase();
  if (!lower) return null;
  if (LEGACY_NOT_UNDERSTOOD_PHRASES.some((p) => lower.includes(p))) return 'not_understood';
  if (LEGACY_MEDICAL_LIMIT_PHRASES.some((p) => lower.includes(p))) return 'medical_limit';
  if (LEGACY_UNCERTAIN_PHRASES.some((p) => lower.includes(p))) return 'uncertain';
  return null;
}

function normalizeReason(value: unknown, fallbackAnswer?: string): AiFeedbackReason {
  if (
    value === 'uncertain' ||
    value === 'not_understood' ||
    value === 'medical_limit' ||
    value === 'user_reported'
  ) {
    return value;
  }
  if (fallbackAnswer) {
    const inferred = detectLegacyReason(fallbackAnswer);
    if (inferred) return inferred;
  }
  return 'uncertain';
}

function serializeOverride(id: string, data: Record<string, unknown>): AiKnowledgeOverride {
  const fallbackIso = new Date(0).toISOString();
  const createdAt = safeToIso(data.createdAt, fallbackIso);
  const updatedAt = safeToIso(data.updatedAt, createdAt);
  return {
    id,
    questionPattern: typeof data.questionPattern === 'string' ? data.questionPattern : '',
    instruction: typeof data.instruction === 'string' ? data.instruction : '',
    language: normalizeKnowledgeLanguage(data.language),
    active: data.active !== false,
    sourceFeedbackId: typeof data.sourceFeedbackId === 'string' ? data.sourceFeedbackId : null,
    createdAt,
    updatedAt,
    createdByEmail: typeof data.createdByEmail === 'string' ? data.createdByEmail : null,
    updatedByEmail: typeof data.updatedByEmail === 'string' ? data.updatedByEmail : null,
  };
}

function createUserInfoResolver() {
  const cache = new Map<string, { displayName: string; email: string | null }>();
  return async (userId: string): Promise<{ displayName: string; email: string | null }> => {
    if (!userId || userId === 'anonymous') {
      return { displayName: 'Anonimna korisnica', email: null };
    }
    const cached = cache.get(userId);
    if (cached) return cached;
    try {
      const snap = await dbAdmin.collection('users').doc(userId).get();
      if (snap.exists) {
        const data = snap.data() as Record<string, unknown>;
        const email = typeof data.email === 'string' && data.email.trim() ? data.email.trim() : null;
        const displayName =
          (typeof data.displayName === 'string' && data.displayName.trim()) ||
          email ||
          userId;
        const resolved = { displayName, email };
        cache.set(userId, resolved);
        return resolved;
      }
    } catch (err) {
      console.warn(`[ai-knowledge-actions] Could not resolve user ${userId}:`, err);
    }
    const fallback = { displayName: userId, email: null };
    cache.set(userId, fallback);
    return fallback;
  };
}

// +------------------------------------------+
// |   AI KNOWLEDGE OVERRIDES (CRUD ACTIONS)  |
// +------------------------------------------+

export async function listAiKnowledgeOverrides(
  idToken: string
): Promise<{ overrides: AiKnowledgeOverride[]; error?: string }> {
  try {
    await requireAdmin(idToken);
    const snap = await dbAdmin.collection('ai_knowledge_overrides').limit(200).get();
    const overrides = snap.docs
      .map((d) => serializeOverride(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return { overrides };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Nepoznata greška na serveru.';
    console.error('[listAiKnowledgeOverrides] Error:', error);
    return { overrides: [], error: `Greška na serveru: ${message}` };
  }
}

export async function saveAiKnowledgeOverride(
  idToken: string,
  input: SaveAiKnowledgeOverrideInput
): Promise<{ success: boolean; override?: AiKnowledgeOverride; error?: string }> {
  try {
    const { uid, email } = await requireAdmin(idToken);

    const parsedResult = saveOverrideSchema.safeParse({
      id: input?.id && input.id.trim() !== '' ? input.id.trim() : undefined,
      questionPattern: input?.questionPattern,
      instruction: input?.instruction,
      language: input?.language ?? 'all',
      active: input?.active ?? true,
      sourceFeedbackId:
        input?.sourceFeedbackId && input.sourceFeedbackId.trim() !== ''
          ? input.sourceFeedbackId.trim()
          : undefined,
      sourceFeedbackCollection: input?.sourceFeedbackCollection ?? 'ai_feedback',
    });

    if (!parsedResult.success) {
      const firstIssue = parsedResult.error.issues[0]?.message || 'Neispravni ulazni podaci.';
      return { success: false, error: firstIssue };
    }

    const parsed = {
      ...parsedResult.data,
      language:
        parsedResult.data.language === 'se'
          ? ('se-lat' as const)
          : parsedResult.data.language,
    };
    const nowIso = new Date().toISOString();
    const overridesCol = dbAdmin.collection('ai_knowledge_overrides');
    const overrideRef = parsed.id ? overridesCol.doc(parsed.id) : overridesCol.doc();

    let existingCreatedAtIso = nowIso;
    let existingCreatedByEmail: string | null = email;
    let existingSourceFeedbackId: string | null = parsed.sourceFeedbackId ?? null;
    let isUpdate = false;

    if (parsed.id) {
      const existingSnap = await overrideRef.get();
      if (existingSnap.exists) {
        isUpdate = true;
        const existingData = existingSnap.data() as Record<string, unknown>;
        existingCreatedAtIso = safeToIso(existingData.createdAt, nowIso);
        existingCreatedByEmail =
          typeof existingData.createdByEmail === 'string' ? existingData.createdByEmail : email;
        if (!existingSourceFeedbackId && typeof existingData.sourceFeedbackId === 'string') {
          existingSourceFeedbackId = existingData.sourceFeedbackId;
        }
      }
    }

    const batch = dbAdmin.batch();

    if (isUpdate) {
      batch.set(
        overrideRef,
        {
          questionPattern: parsed.questionPattern,
          instruction: parsed.instruction,
          language: parsed.language,
          active: parsed.active,
          ...(parsed.sourceFeedbackId ? { sourceFeedbackId: parsed.sourceFeedbackId } : {}),
          updatedAt: FieldValue.serverTimestamp(),
          updatedByUid: uid,
          updatedByEmail: email,
        },
        { merge: true }
      );
    } else {
      batch.set(overrideRef, {
        questionPattern: parsed.questionPattern,
        instruction: parsed.instruction,
        language: parsed.language,
        active: parsed.active,
        sourceFeedbackId: parsed.sourceFeedbackId ?? null,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        createdByUid: uid,
        createdByEmail: email,
        updatedByUid: uid,
        updatedByEmail: email,
      });
    }

    if (parsed.sourceFeedbackId) {
      const targetCol = parsed.sourceFeedbackCollection;
      const feedbackRef = dbAdmin.collection(targetCol).doc(parsed.sourceFeedbackId);
      if (targetCol === 'ai_feedback') {
        batch.set(
          feedbackRef,
          {
            resolved: true,
            status: 'resolved',
            overrideId: overrideRef.id,
            adminInstruction: parsed.instruction,
            resolvedByUid: uid,
            resolvedByEmail: email,
            resolvedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      } else {
        batch.set(
          feedbackRef,
          {
            resolvedByAdmin: true,
            resolved: true,
            status: 'resolved',
            overrideId: overrideRef.id,
            adminInstruction: parsed.instruction,
            resolvedByUid: uid,
            resolvedByEmail: email,
            resolvedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }
    }

    await batch.commit();
    invalidateOverridesCache();

    return {
      success: true,
      override: {
        id: overrideRef.id,
        questionPattern: parsed.questionPattern,
        instruction: parsed.instruction,
        language: parsed.language,
        active: parsed.active,
        sourceFeedbackId: existingSourceFeedbackId,
        createdAt: existingCreatedAtIso,
        updatedAt: nowIso,
        createdByEmail: existingCreatedByEmail,
        updatedByEmail: email,
      },
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Nepoznata greška na serveru.';
    console.error('[saveAiKnowledgeOverride] Error:', error);
    return { success: false, error: `Greška na serveru: ${message}` };
  }
}

export async function deleteAiKnowledgeOverride(
  idToken: string,
  id: string
): Promise<{ success: boolean; error?: string }> {
  try {
    await requireAdmin(idToken);
    const parsedId = docIdSchema.safeParse(id);
    if (!parsedId.success) {
      return { success: false, error: 'Neispravan ID instrukcije.' };
    }

    await dbAdmin.collection('ai_knowledge_overrides').doc(parsedId.data).delete();
    invalidateOverridesCache();
    return { success: true };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Nepoznata greška na serveru.';
    console.error('[deleteAiKnowledgeOverride] Error:', error);
    return { success: false, error: `Greška na serveru: ${message}` };
  }
}

export async function toggleAiKnowledgeOverride(
  idToken: string,
  id: string,
  active: boolean
): Promise<{ success: boolean; error?: string }> {
  try {
    const { uid, email } = await requireAdmin(idToken);
    const parsedId = docIdSchema.safeParse(id);
    if (!parsedId.success || typeof active !== 'boolean') {
      return { success: false, error: 'Neispravni parametri za promenu statusa instrukcije.' };
    }

    const docRef = dbAdmin.collection('ai_knowledge_overrides').doc(parsedId.data);
    const docSnap = await docRef.get();
    if (!docSnap.exists) {
      return { success: false, error: 'Instrukcija nije pronađena.' };
    }

    await docRef.update({
      active,
      updatedAt: FieldValue.serverTimestamp(),
      updatedByUid: uid,
      updatedByEmail: email,
    });
    invalidateOverridesCache();
    return { success: true };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Nepoznata greška na serveru.';
    console.error('[toggleAiKnowledgeOverride] Error:', error);
    return { success: false, error: `Greška na serveru: ${message}` };
  }
}

// +------------------------------------------+
// |   AI FEEDBACK (LIST & RESOLVE ACTIONS)   |
// +------------------------------------------+

export async function listAiFeedbackItems(
  idToken: string,
  filter: AiFeedbackFilter = 'all'
): Promise<{
  items: AiFeedbackItem[];
  counts: { open: number; resolved: number; all: number };
  error?: string;
}> {
  try {
    await requireAdmin(idToken);

    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const thirtyDaysAgoTs = Timestamp.fromDate(thirtyDaysAgo);

    const [feedbackSnap, logsSnap, legacySnap] = await Promise.all([
      dbAdmin
        .collection('ai_feedback')
        .orderBy('createdAt', 'desc')
        .limit(200)
        .get()
        .catch(() => dbAdmin.collection('ai_feedback').limit(200).get()),
      dbAdmin
        .collection('ai_logs')
        .where('timestamp', '>=', thirtyDaysAgoTs)
        .orderBy('timestamp', 'desc')
        .limit(500)
        .get()
        .catch(() => null),
      dbAdmin
        .collection('ai_conversations')
        .where('createdAt', '>=', thirtyDaysAgoTs)
        .orderBy('createdAt', 'desc')
        .limit(200)
        .get()
        .catch(() => null),
    ]);

    const resolveUser = createUserInfoResolver();
    const linkedAiLogIds = new Set<string>();
    const dedupKeys = new Set<string>();

    const makeDedupKey = (userId: string, msg: string, createdIso: string): string => {
      const bucket = Math.floor(new Date(createdIso).getTime() / 15000);
      return `${userId}|${msg.trim().toLowerCase().slice(0, 120)}|${bucket}`;
    };

    const primaryItems: AiFeedbackItem[] = await Promise.all(
      feedbackSnap.docs.map(async (docSnap) => {
        const data = docSnap.data() as Record<string, unknown>;
        const userId = typeof data.userId === 'string' && data.userId ? data.userId : 'anonymous';
        const aiLogId = typeof data.aiLogId === 'string' && data.aiLogId ? data.aiLogId : null;
        if (aiLogId) linkedAiLogIds.add(aiLogId);

        const userMessage =
          (typeof data.userMessage === 'string' ? data.userMessage : '') ||
          (typeof data.question === 'string' ? data.question : '');
        const aiResponse =
          (typeof data.aiResponse === 'string' ? data.aiResponse : '') ||
          (typeof data.answer === 'string' ? data.answer : '');
        const createdAt = safeToIso(data.createdAt, new Date().toISOString());

        dedupKeys.add(makeDedupKey(userId, userMessage, createdAt));

        const storedEmail =
          typeof data.userEmail === 'string' && data.userEmail.trim() ? data.userEmail.trim() : null;
        const storedName =
          typeof data.userName === 'string' && data.userName.trim() ? data.userName.trim() : null;

        let userEmail = storedEmail;
        let userName = storedName || '';
        if (!userName || (!userEmail && userId !== 'anonymous')) {
          const resolved = await resolveUser(userId);
          if (!userName) userName = resolved.displayName;
          if (!userEmail) userEmail = resolved.email;
        }
        if (!userName) userName = userEmail || 'Anonimna korisnica';

        const isResolved =
          data.resolved === true || data.status === 'resolved' || data.resolvedByAdmin === true;

        return {
          id: docSnap.id,
          source: 'ai_feedback' as const,
          status: isResolved ? ('resolved' as const) : ('open' as const),
          resolved: isResolved,
          reason: normalizeReason(data.reason, aiResponse),
          userMessage,
          aiResponse,
          language: normalizeLanguageCode(data.language),
          userId,
          userEmail,
          userName,
          createdAt,
          resolvedAt: safeToIso(data.resolvedAt, null),
          overrideId: typeof data.overrideId === 'string' ? data.overrideId : null,
          adminInstruction: typeof data.adminInstruction === 'string' ? data.adminInstruction : null,
          userComment: typeof data.userComment === 'string' && data.userComment.trim() ? data.userComment.trim() : null,
          reportCategory: typeof data.reportCategory === 'string' ? data.reportCategory : null,
        };
      })
    );

    const legacyItems: AiFeedbackItem[] = [];

    if (logsSnap) {
      for (const docSnap of logsSnap.docs) {
        if (linkedAiLogIds.has(docSnap.id)) continue;
        const data = docSnap.data() as Record<string, unknown>;
        const aiResponse = typeof data.answer === 'string' ? data.answer : '';
        const flagged = data.needsClinicReview === true;
        const detectedReason = flagged
          ? normalizeReason(data.reviewReason, aiResponse)
          : detectLegacyReason(aiResponse);
        if (!detectedReason) continue;

        const userId = typeof data.userId === 'string' && data.userId ? data.userId : 'anonymous';
        const userMessage = typeof data.question === 'string' ? data.question : '';
        const createdAt = safeToIso(data.timestamp, new Date().toISOString());
        const key = makeDedupKey(userId, userMessage, createdAt);
        if (dedupKeys.has(key)) continue;
        dedupKeys.add(key);

        const resolvedUser = await resolveUser(userId);
        const isResolved =
          data.resolvedByAdmin === true || data.resolved === true || data.status === 'resolved';

        legacyItems.push({
          id: docSnap.id,
          source: 'ai_logs',
          status: isResolved ? 'resolved' : 'open',
          resolved: isResolved,
          reason: detectedReason,
          userMessage,
          aiResponse,
          language: normalizeLanguageCode(data.language),
          userId,
          userEmail: resolvedUser.email,
          userName: resolvedUser.displayName,
          createdAt,
          resolvedAt: safeToIso(data.resolvedAt, null),
          overrideId: typeof data.overrideId === 'string' ? data.overrideId : null,
          adminInstruction: typeof data.adminInstruction === 'string' ? data.adminInstruction : null,
        });
      }
    }

    if (legacySnap) {
      for (const docSnap of legacySnap.docs) {
        const data = docSnap.data() as Record<string, unknown>;
        const aiResponse = typeof data.modelAnswer === 'string' ? data.modelAnswer : '';
        const detectedReason = detectLegacyReason(aiResponse);
        if (!detectedReason) continue;

        const userId = typeof data.userId === 'string' && data.userId ? data.userId : 'anonymous';
        const userMessage = typeof data.userQuestion === 'string' ? data.userQuestion : '';
        const createdAt = safeToIso(data.createdAt, new Date().toISOString());
        const key = makeDedupKey(userId, userMessage, createdAt);
        if (dedupKeys.has(key)) continue;
        dedupKeys.add(key);

        const resolvedUser = await resolveUser(userId);
        const isResolved =
          data.resolvedByAdmin === true || data.resolved === true || data.status === 'resolved';

        legacyItems.push({
          id: docSnap.id,
          source: 'ai_conversations',
          status: isResolved ? 'resolved' : 'open',
          resolved: isResolved,
          reason: detectedReason,
          userMessage,
          aiResponse,
          language: normalizeLanguageCode(data.language),
          userId,
          userEmail: resolvedUser.email,
          userName: resolvedUser.displayName,
          createdAt,
          resolvedAt: safeToIso(data.resolvedAt, null),
          overrideId: typeof data.overrideId === 'string' ? data.overrideId : null,
          adminInstruction: typeof data.adminInstruction === 'string' ? data.adminInstruction : null,
        });
      }
    }

    const combined = [...primaryItems, ...legacyItems].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );

    const openCount = combined.filter((item) => !item.resolved).length;
    const resolvedCount = combined.length - openCount;

    const filtered =
      filter === 'open'
        ? combined.filter((item) => !item.resolved)
        : filter === 'resolved'
        ? combined.filter((item) => item.resolved)
        : combined;

    return {
      items: filtered,
      counts: {
        open: openCount,
        resolved: resolvedCount,
        all: combined.length,
      },
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Nepoznata greška na serveru.';
    console.error('[listAiFeedbackItems] Error:', error);
    return {
      items: [],
      counts: { open: 0, resolved: 0, all: 0 },
      error: `Greška na serveru: ${message}`,
    };
  }
}

export async function resolveAiFeedbackItem(
  idToken: string,
  id: string,
  source: AiFeedbackSource = 'ai_feedback',
  resolved: boolean = true
): Promise<{ success: boolean; error?: string }> {
  try {
    const { uid, email } = await requireAdmin(idToken);
    const parsedId = docIdSchema.safeParse(id);
    if (
      !parsedId.success ||
      (source !== 'ai_feedback' && source !== 'ai_logs' && source !== 'ai_conversations')
    ) {
      return { success: false, error: 'Neispravan identifikator stavke.' };
    }

    const docRef = dbAdmin.collection(source).doc(parsedId.data);

    if (source === 'ai_feedback') {
      await docRef.set(
        {
          resolved,
          status: resolved ? 'resolved' : 'open',
          resolvedByUid: resolved ? uid : null,
          resolvedByEmail: resolved ? email : null,
          resolvedAt: resolved ? FieldValue.serverTimestamp() : null,
        },
        { merge: true }
      );
    } else {
      await docRef.set(
        {
          resolvedByAdmin: resolved,
          resolved,
          status: resolved ? 'resolved' : 'open',
          resolvedByUid: resolved ? uid : null,
          resolvedByEmail: resolved ? email : null,
          resolvedAt: resolved ? Timestamp.now() : null,
        },
        { merge: true }
      );
    }

    return { success: true };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Nepoznata greška na serveru.';
    console.error('[resolveAiFeedbackItem] Error:', error);
    return { success: false, error: `Greška na serveru: ${message}` };
  }
}
