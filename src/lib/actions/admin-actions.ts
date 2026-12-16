'use server';

import { randomUUID } from 'crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { authAdmin, dbAdmin, messagingAdmin, storageAdmin } from '@/lib/firebase/admin';
import { requireAdmin, requireAuth } from '@/lib/auth/server-auth';
import { checkLateCyclesAndNotify, type CronCheckResult } from '@/lib/actions/cron-actions';
import { getResultsSmtpUser, isResultsMailerConfigured } from '@/lib/email/results-mailer';
import {
  searchCrossReferencedPatients,
  type CrossRefPatientMatch,
} from '@/lib/results/patient-crossref';
import {
  RESULT_STORAGE_BUCKET,
  detectResultCategory,
  normalizeEmail,
  type ResultCategoryKey,
} from '@/lib/results/result-utils';
import { claimPendingResultsForEmails } from '@/lib/results/claim-pending';
import {
  collectVerifiedDeletionEmails,
  evaluatePreverifiedCleanup,
  isPlayReviewerDemoAccount,
  isProtectedStaffAccount,
} from '@/lib/auth/account-deletion-guard';
import type { UserProfile, Cycle, DailyEvent, Notification } from '@/types/user';
import type { LanguageCode } from '@/types/content';
import { type Article, type ArticlesContent } from '@/lib/data/content/articles';
import { revalidatePath } from 'next/cache';
import { processArticleContent } from '@/ai/flows/process-article-flow';

function safeToDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: unknown }).toDate === 'function') {
    try {
      const d = (value as { toDate: () => Date }).toDate();
      return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
    } catch {
      return null;
    }
  }
  if (typeof value === 'object' && value !== null && '_seconds' in value && typeof (value as { _seconds: unknown })._seconds === 'number') {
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

/**
 * Strips any Firestore Timestamp instances from a UserProfile so it can be
 * cleanly serialized across Next.js Server Action boundaries.
 */
function serializeUserProfile(uid: string, rawData: Record<string, unknown>): UserProfile {
  const sanitized: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(rawData)) {
    if (
      val &&
      typeof val === 'object' &&
      'toDate' in val &&
      typeof (val as { toDate: unknown }).toDate === 'function'
    ) {
      sanitized[key] = safeToIso(val, null);
    } else {
      sanitized[key] = val;
    }
  }

  return {
    ...(sanitized as unknown as UserProfile),
    uid,
    role: (rawData.role as UserProfile['role']) || 'authenticated',
    createdAt: safeToIso(rawData.createdAt, 'N/A'),
    lastPeriodDate: safeToIso(rawData.lastPeriodDate, null),
  };
}

// +--------------------------------+
// |   NOTIFICATION SENDER          |
// +--------------------------------+

export async function sendNotificationToUser(
  idToken: string,
  userId: string,
  text: string,
  link: string = '/my-profile/notifications'
): Promise<{ success: boolean; error?: string }> {
  try {
    await requireAdmin(idToken);
    if (!userId || !text?.trim()) {
      return { success: false, error: 'Nedostaju podaci za notifikaciju.' };
    }

    const userDocRef = dbAdmin.collection('users').doc(userId);
    const newNotifRef = userDocRef.collection('notifications').doc();

    const batch = dbAdmin.batch();
    batch.set(newNotifRef, {
      userId,
      type: 'welcome',
      text: text.trim(),
      link,
      createdAt: new Date().toISOString(),
      read: false,
    });
    batch.update(userDocRef, {
      unreadNotifications: FieldValue.increment(1),
    });

    await batch.commit();
    return { success: true };
  } catch (error: any) {
    console.error('Error sending notification:', error);
    return { success: false, error: `Greška na serveru: ${error.message}` };
  }
}

// +--------------------------------+
// |   ARTICLE MANAGEMENT           |
// +--------------------------------+

export async function addArticle(
  idToken: string,
  articleContent: { title: string; summary: string; content: string },
  slug: string,
  image: string,
  date: string
): Promise<{ success: boolean; error?: string }> {
  try {
    await requireAdmin(idToken);
    const docRef = dbAdmin.collection('page_content').doc('articles');
    const docSnap = await docRef.get();

    if (docSnap.exists) {
      const existingData = docSnap.data() as ArticlesContent | undefined;
      if (existingData?.articles?.some((a) => a.slug === slug)) {
        return { success: false, error: 'Članak sa ovim slug-om već postoji.' };
      }
    }

    const processedData = await processArticleContent(articleContent);

    const newArticle: Article = {
      slug,
      image,
      date,
      title: processedData.title,
      summary: processedData.summary,
      content: processedData.content,
      author: {
        'se-lat': 'Ginekološka ordinacija Palmotićeva',
        en: 'Palmotićeva Gynecology Clinic',
        se: 'Гинеколошка ординација Палмотићева',
        ru: 'Гинекологическая клиника «Палмотичева»',
      },
    };

    if (docSnap.exists) {
      await docRef.update({
        articles: FieldValue.arrayUnion(newArticle),
      });
    } else {
      await docRef.set({ articles: [newArticle], version: 1 });
    }

    revalidatePath('/[lang]/articles', 'page');
    revalidatePath(`/[lang]/articles/${slug}`, 'page');

    return { success: true };
  } catch (error: any) {
    console.error('Error adding article:', error);
    return { success: false, error: `Greška na serveru: ${error.message}` };
  }
}

export async function updateArticle(
  idToken: string,
  originalSlug: string,
  articleContent: { title: string; summary: string; content: string },
  newSlug: string,
  image: string,
  date: string
): Promise<{ success: boolean; error?: string }> {
  try {
    await requireAdmin(idToken);
    const docRef = dbAdmin.collection('page_content').doc('articles');
    const docSnap = await docRef.get();

    if (!docSnap.exists) {
      return { success: false, error: 'Dokument sa člancima nije pronađen.' };
    }

    const data = docSnap.data() as ArticlesContent;
    const articles = [...(data.articles || [])];

    const articleIndex = articles.findIndex((a) => a.slug === originalSlug);
    if (articleIndex === -1) {
      return { success: false, error: 'Članak za izmenu nije pronađen.' };
    }

    if (
      originalSlug !== newSlug &&
      articles.some((a, i) => i !== articleIndex && a.slug === newSlug)
    ) {
      return { success: false, error: 'Novi slug se već koristi za drugi članak.' };
    }

    const processedData = await processArticleContent(articleContent);

    const updatedArticle: Article = {
      ...articles[articleIndex],
      slug: newSlug,
      image,
      date,
      title: processedData.title,
      summary: processedData.summary,
      content: processedData.content,
    };

    articles[articleIndex] = updatedArticle;

    await docRef.update({ articles });

    revalidatePath('/[lang]/articles', 'page');
    revalidatePath(`/[lang]/articles/${newSlug}`, 'page');
    if (originalSlug !== newSlug) {
      revalidatePath(`/[lang]/articles/${originalSlug}`, 'page');
    }

    return { success: true };
  } catch (error: any) {
    console.error('Error updating article:', error);
    return { success: false, error: `Greška na serveru: ${error.message}` };
  }
}

export async function deleteArticle(
  idToken: string,
  slug: string
): Promise<{ success: boolean; error?: string }> {
  try {
    await requireAdmin(idToken);
    const docRef = dbAdmin.collection('page_content').doc('articles');
    const docSnap = await docRef.get();

    if (docSnap.exists) {
      const data = docSnap.data() as ArticlesContent;
      const articles = data.articles || [];
      const updatedArticles = articles.filter((a: Article) => a.slug !== slug);

      if (articles.length !== updatedArticles.length) {
        await docRef.update({ articles: updatedArticles });
        revalidatePath('/[lang]/articles', 'page');
        revalidatePath(`/[lang]/articles/${slug}`, 'page');
        return { success: true };
      }
    }
    return { success: false, error: 'Članak nije pronađen.' };
  } catch (error: any) {
    console.error('Error deleting article:', error);
    return { success: false, error: `Greška na serveru: ${error.message}` };
  }
}

// +--------------------------------+
// |   USER MANAGEMENT              |
// +--------------------------------+

export async function searchUsers(
  idToken: string,
  searchTerm: string
): Promise<{ users?: UserProfile[]; error?: string }> {
  try {
    await requireAdmin(idToken);
    const trimmed = searchTerm.trim();
    if (!trimmed) {
      return { users: [] };
    }

    const qLower = trimmed.toLowerCase();
    const qDigits = trimmed.replace(/[^0-9+]/g, '');

    // Case-insensitive substring search across displayName, email, and phone
    const snapshot = await dbAdmin.collection('users').limit(2000).get();
    const matched: UserProfile[] = [];

    snapshot.forEach((docSnap) => {
      if (matched.length >= 30) return;
      const data = docSnap.data() as Record<string, unknown>;
      const name = String(data.displayName || '').toLowerCase();
      const email = String(data.email || '').toLowerCase();
      const linkedEmails = Array.isArray(data.linkedEmails)
        ? data.linkedEmails
            .filter((e): e is string => typeof e === 'string')
            .map((e) => e.toLowerCase())
        : [];
      const phoneRaw = String(data.phone || '');
      const phoneClean = phoneRaw.replace(/[^0-9+]/g, '');

      const matchesText =
        name.includes(qLower) ||
        email.includes(qLower) ||
        linkedEmails.some((e) => e.includes(qLower));
      const matchesPhone =
        (qDigits.length >= 3 && phoneClean.includes(qDigits)) ||
        phoneRaw.toLowerCase().includes(qLower);

      if (matchesText || matchesPhone) {
        matched.push(serializeUserProfile(docSnap.id, data));
      }
    });

    matched.sort((a, b) => (a.displayName || a.email || '').localeCompare(b.displayName || b.email || '', 'sr'));

    return { users: matched };
  } catch (error: any) {
    console.error('Error searching users:', error);
    return { error: `Greška na serveru: ${error.message}` };
  }
}

export async function getPendingVerifications(
  idToken: string
): Promise<{ users: UserProfile[]; error?: string }> {
  try {
    await requireAdmin(idToken);
    const snap = await dbAdmin
      .collection('users')
      .where('verificationRequested', '==', true)
      .limit(100)
      .get();

    const users: UserProfile[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data() as Record<string, unknown>;
      const role = typeof data.role === 'string' ? data.role : 'authenticated';
      if (role !== 'verified' && role !== 'admin') {
        users.push(serializeUserProfile(docSnap.id, data));
      }
    });

    users.sort((a, b) => {
      const ta = typeof a.createdAt === 'string' ? a.createdAt : '';
      const tb = typeof b.createdAt === 'string' ? b.createdAt : '';
      return tb.localeCompare(ta);
    });

    return { users };
  } catch (error: any) {
    console.error('Error fetching pending verifications:', error);
    return { users: [], error: `Greška na serveru: ${error.message}` };
  }
}

export async function verifyUser(
  idToken: string,
  userId: string
): Promise<{ success: boolean; filesClaimed?: number; error?: string }> {
  try {
    await requireAdmin(idToken);
    const userDocRef = dbAdmin.collection('users').doc(userId);
    const [userSnap, authUser] = await Promise.all([
      userDocRef.get(),
      authAdmin.getUser(userId).catch(() => null),
    ]);
    if (!userSnap.exists) {
      return { success: false, error: 'Korisnik nije pronađen.' };
    }

    const userData = (userSnap.data() || {}) as Record<string, unknown>;
    const candidateEmails: string[] = [];
    if (typeof authUser?.email === 'string' && authUser.email.includes('@')) {
      candidateEmails.push(normalizeEmail(authUser.email));
    }
    if (typeof userData.email === 'string' && userData.email.includes('@')) {
      candidateEmails.push(normalizeEmail(userData.email));
    }
    if (Array.isArray(userData.linkedEmails)) {
      for (const em of userData.linkedEmails) {
        if (typeof em === 'string' && em.includes('@')) {
          candidateEmails.push(normalizeEmail(em));
        }
      }
    }

    // Automatically claim any pending preverified_emails PDFs & notes on manual verification
    let filesClaimed = 0;
    if (candidateEmails.length > 0) {
      try {
        const claimRes = await claimPendingResultsForEmails({
          uid: userId,
          emails: candidateEmails,
          checkClinicChart: false,
          sendNotifications: false,
        });
        filesClaimed = claimRes.filesClaimed;
      } catch (claimErr) {
        console.warn('[verifyUser] Pending results claim warning:', claimErr);
      }
    }

    const batch = dbAdmin.batch();
    batch.update(userDocRef, {
      role: 'verified',
      verificationRequested: false,
      unreadNotifications: FieldValue.increment(1),
    });

    const newNotifRef = userDocRef.collection('notifications').doc();
    const notification: Omit<Notification, 'id'> = {
      userId,
      type: filesClaimed > 0 ? 'new_result' : 'welcome',
      text:
        filesClaimed > 0
          ? `Vaš nalog je uspešno verifikovan i ${filesClaimed} nalaz(a) iz ordinacije Palmotićeva Vas čeka u sekciji Moji nalazi.`
          : 'Vaš nalog je uspešno verifikovan! Otključali ste pristup svojim nalazima u Palm +.',
      link: filesClaimed > 0 ? '/my-profile/results' : '/my-profile',
      createdAt: new Date().toISOString(),
      read: false,
    };
    batch.set(newNotifRef, notification);

    await batch.commit();
    return { success: true, filesClaimed };
  } catch (error: any) {
    console.error('Error verifying user:', error);
    return { success: false, error: `Greška na serveru: ${error.message}` };
  }
}

export async function requestVerification(
  idToken: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const { uid } = await requireAuth(idToken);
    const userDocRef = dbAdmin.collection('users').doc(uid);
    const userDocSnap = await userDocRef.get();

    if (!userDocSnap.exists) {
      return { success: false, error: 'Korisnik nije pronađen.' };
    }

    const userProfile = userDocSnap.data() as UserProfile;
    if (userProfile.role === 'verified' || userProfile.role === 'admin') {
      return { success: true };
    }
    if (userProfile.verificationRequested) {
      return { success: true };
    }

    const adminSnapshot = await dbAdmin
      .collection('users')
      .where('role', '==', 'admin')
      .get();

    const batch = dbAdmin.batch();
    const notificationText = `Novi zahtev za verifikaciju od: ${userProfile.displayName || userProfile.email}. Email: ${userProfile.email || 'N/A'}, Telefon: ${userProfile.phone || 'N/A'}`;

    if (adminSnapshot.empty) {
      console.warn('[requestVerification] No admin user found to notify for uid:', uid);
    } else {
      for (const adminDoc of adminSnapshot.docs) {
        const adminDocRef = dbAdmin.collection('users').doc(adminDoc.id);
        const newNotifRef = adminDocRef.collection('notifications').doc();
        batch.set(newNotifRef, {
          userId: adminDoc.id,
          type: 'new_result',
          text: notificationText,
          link: `/admin/users/${uid}`,
          createdAt: new Date().toISOString(),
          read: false,
        });
        batch.update(adminDocRef, {
          unreadNotifications: FieldValue.increment(1),
        });
      }
    }

    batch.update(userDocRef, { verificationRequested: true });
    await batch.commit();

    return { success: true };
  } catch (error: any) {
    console.error('Error requesting verification:', error);
    return { success: false, error: `Greška na serveru: ${error.message}` };
  }
}

export async function deleteUser(
  idToken: string,
  userId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const { uid: adminUid } = await requireAdmin(idToken);
    if (adminUid === userId) {
      return { success: false, error: 'Ne možete obrisati sopstveni admin nalog.' };
    }

    const userDocRef = dbAdmin.collection('users').doc(userId);
    const [targetSnap, targetAuth] = await Promise.all([
      userDocRef.get(),
      authAdmin.getUser(userId).catch(() => null),
    ]);
    const targetData = targetSnap.exists ? (targetSnap.data() as Record<string, unknown>) : {};
    const targetEmails: string[] = [
      typeof targetAuth?.email === 'string' ? targetAuth.email : '',
      typeof targetData.email === 'string' ? targetData.email : '',
      ...(Array.isArray(targetData.linkedEmails)
        ? targetData.linkedEmails.filter((e): e is string => typeof e === 'string')
        : []),
    ];
    if (
      isProtectedStaffAccount({
        role: typeof targetData.role === 'string' ? targetData.role : null,
        emails: targetEmails,
      }) ||
      isPlayReviewerDemoAccount(targetEmails)
    ) {
      return {
        success: false,
        error: 'Službeni, administratorski i Google Play demo nalozi su zaštićeni od brisanja u admin panelu.',
      };
    }

    const refsToDelete: FirebaseFirestore.DocumentReference[] = [];

    const collectionsToDelete = ['cycleData', 'dailyEvents', 'notifications', 'resultNotes'];
    for (const subcollection of collectionsToDelete) {
      const snapshot = await userDocRef.collection(subcollection).get();
      snapshot.docs.forEach((docSnap) => {
        refsToDelete.push(docSnap.ref);
      });
    }
    refsToDelete.push(dbAdmin.collection('email_link_challenges').doc(userId));
    // Also purge user-linked AI logs, conversations, and feedback items
    for (const aiCol of ['ai_logs', 'ai_conversations', 'ai_feedback'] as const) {
      try {
        const aiSnap = await dbAdmin.collection(aiCol).where('userId', '==', userId).get();
        aiSnap.docs.forEach((docSnap) => refsToDelete.push(docSnap.ref));
      } catch (aiErr) {
        console.warn(`Could not query ${aiCol} for user deletion:`, aiErr);
      }
    }
    const verifiedOwnedEmails = collectVerifiedDeletionEmails({
      authEmail: targetAuth?.email,
      authEmailVerified: targetAuth?.emailVerified,
      providers: targetAuth?.providerData,
      linkedEmails: targetData.linkedEmails,
    });
    const pendingStoragePathsToDelete = new Set<string>();
    for (const em of verifiedOwnedEmails) {
      try {
        const preSnap = await dbAdmin.collection('preverified_emails').doc(em).get();
        if (preSnap.exists) {
          const cleanup = evaluatePreverifiedCleanup(
            preSnap.data() as Record<string, unknown>,
            userId
          );
          if (cleanup.shouldDeleteDoc) {
            refsToDelete.push(preSnap.ref);
            cleanup.pendingStoragePaths.forEach((sp) => pendingStoragePathsToDelete.add(sp));
          }
        }
      } catch (preErr) {
        console.warn(`Could not inspect preverified_emails/${em} during user deletion:`, preErr);
      }
    }
    refsToDelete.push(userDocRef);

    // Chunk deletes safely below Firestore's 500-op batch limit
    const CHUNK_SIZE = 400;
    for (let i = 0; i < refsToDelete.length; i += CHUNK_SIZE) {
      const chunk = refsToDelete.slice(i, i + CHUNK_SIZE);
      const batch = dbAdmin.batch();
      chunk.forEach((ref) => batch.delete(ref));
      await batch.commit();
    }

    // Delete private medical PDFs in Firebase Storage under files/{userId}/ and staged pending_results/
    const bucket = storageAdmin.bucket('palmoticeva-portal.firebasestorage.app');
    try {
      await bucket.deleteFiles({ prefix: `files/${userId}/`, force: true });
    } catch (storageErr) {
      console.warn(`Could not delete Storage files for user ${userId}:`, storageErr);
    }
    for (const pendingPath of pendingStoragePathsToDelete) {
      try {
        await bucket.file(pendingPath).delete({ ignoreNotFound: true });
      } catch (pendingErr) {
        console.warn(`Could not delete staged pending file ${pendingPath}:`, pendingErr);
      }
    }

    // Delete Firebase Auth account so the user cannot silently re-authenticate into stale resources
    try {
      await authAdmin.deleteUser(userId);
    } catch (authErr: any) {
      if (authErr?.code !== 'auth/user-not-found') {
        console.warn(`Could not delete Auth user ${userId}:`, authErr);
      }
    }

    return { success: true };
  } catch (error: any) {
    console.error('Error deleting user and their data:', error);
    return { success: false, error: `Greška na serveru: ${error.message}` };
  }
}

// +--------------------------------+
// |   CSV REPORT GENERATORS        |
// +--------------------------------+

interface ReportInput {
  startDate: Date | string;
  endDate: Date | string;
}

interface ReportOutput {
  csvData?: string;
  error?: string;
}

const escapeCsvField = (field: any): string => {
  if (field === null || field === undefined) {
    return '';
  }
  let stringField = String(field);
  // Prevent CSV / Excel formula injection on untrusted user strings
  if (/^[=+\-@\t\r]/.test(stringField)) {
    stringField = `'${stringField}`;
  }
  if (/[",\n\r]/.test(stringField)) {
    return `"${stringField.replace(/"/g, '""')}"`;
  }
  return stringField;
};

const createUserDisplayNameResolver = () => {
  const cache = new Map<string, string>();
  return async (userId: string): Promise<string> => {
    if (!userId || userId === 'anonymous') {
      return 'Anonymous';
    }
    const cached = cache.get(userId);
    if (cached !== undefined) return cached;
    try {
      const userDocSnap = await dbAdmin.collection('users').doc(userId).get();
      const name = userDocSnap.exists
        ? ((userDocSnap.data() as UserProfile | undefined)?.displayName || userId)
        : userId;
      cache.set(userId, name);
      return name;
    } catch (error) {
      console.error(`Error fetching user profile for ${userId}:`, error);
      return userId;
    }
  };
};

export async function generateAiConversationsReport(
  idToken: string,
  input: ReportInput
): Promise<ReportOutput> {
  try {
    await requireAdmin(idToken);
    const { startDate, endDate } = input;
    const startTimestamp = Timestamp.fromDate(new Date(startDate));
    const endOfDayEndDate = new Date(endDate);
    endOfDayEndDate.setHours(23, 59, 59, 999);
    const endTimestamp = Timestamp.fromDate(endOfDayEndDate);

    const [logsSnapshot, legacySnapshot] = await Promise.all([
      dbAdmin
        .collection('ai_logs')
        .where('timestamp', '>=', startTimestamp)
        .where('timestamp', '<=', endTimestamp)
        .limit(5000)
        .get(),
      dbAdmin
        .collection('ai_conversations')
        .where('createdAt', '>=', startTimestamp)
        .where('createdAt', '<=', endTimestamp)
        .limit(2000)
        .get(),
    ]);

    if (logsSnapshot.empty && legacySnapshot.empty) {
      return { csvData: 'No data for selected period.' };
    }

    const headers = [
      'Conversation ID',
      'User ID',
      'User Name',
      'Language',
      'User Question',
      'Model Answer',
      'Follow-Up Questions',
      'Timestamp',
    ];

    const resolveName = createUserDisplayNameResolver();
    const normalizedEntries = [
      ...logsSnapshot.docs.map((d) => {
        const data = d.data();
        return {
          conversationId: d.id,
          userId: data.userId || 'anonymous',
          language: data.language || 'se-lat',
          userQuestion: data.question || '',
          modelAnswer: data.answer || '',
          followUp: '',
          createdAt: safeToIso(data.timestamp, 'Invalid Date'),
        };
      }),
      ...legacySnapshot.docs.map((d) => {
        const data = d.data();
        return {
          conversationId: data.conversationId || d.id,
          userId: data.userId || 'anonymous',
          language: data.language || 'se-lat',
          userQuestion: data.userQuestion || '',
          modelAnswer: data.modelAnswer || '',
          followUp: Array.isArray(data.followUpQuestions)
            ? data.followUpQuestions.join('; ')
            : '',
          createdAt: safeToIso(data.createdAt, 'Invalid Date'),
        };
      }),
    ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const dataRows = await Promise.all(
      normalizedEntries.map(async (entry) => {
        const userName = await resolveName(entry.userId);
        return [
          escapeCsvField(entry.conversationId),
          escapeCsvField(entry.userId),
          escapeCsvField(userName),
          escapeCsvField(entry.language),
          escapeCsvField(entry.userQuestion),
          escapeCsvField(entry.modelAnswer),
          escapeCsvField(entry.followUp),
          escapeCsvField(entry.createdAt),
        ];
      })
    );

    const csvContent = [headers.join(','), ...dataRows.map((row) => row.join(','))].join('\n');
    return { csvData: csvContent };
  } catch (error: any) {
    console.error('Error generating AI conversations report:', error);
    return { error: `Greška na serveru: ${error.message}` };
  }
}

export async function generateUsersReport(
  idToken: string,
  input: ReportInput
): Promise<ReportOutput> {
  try {
    await requireAdmin(idToken);
    const { startDate, endDate } = input;
    const startTimestamp = Timestamp.fromDate(new Date(startDate));
    const endOfDayEndDate = new Date(endDate);
    endOfDayEndDate.setHours(23, 59, 59, 999);
    const endTimestamp = Timestamp.fromDate(endOfDayEndDate);

    const querySnapshot = await dbAdmin
      .collection('users')
      .where('createdAt', '>=', startTimestamp)
      .where('createdAt', '<=', endTimestamp)
      .get();

    if (querySnapshot.empty) {
      return { csvData: 'No users found for selected period.' };
    }

    const headers = ['UID', 'Display Name', 'Email', 'Role', 'Created At'];

    const dataRows = querySnapshot.docs.map((docSnap) => {
      const data = docSnap.data() as Record<string, unknown>;
      const createdAt = safeToIso(data.createdAt, 'Invalid Date');

      return [
        escapeCsvField(data.uid || docSnap.id),
        escapeCsvField(data.displayName),
        escapeCsvField(data.email),
        escapeCsvField(data.role || 'authenticated'),
        escapeCsvField(createdAt),
      ];
    });

    const csvContent = [headers.join(','), ...dataRows.map((row) => row.join(','))].join('\n');
    return { csvData: csvContent };
  } catch (error: any) {
    console.error('Error generating users report:', error);
    return { error: `Greška na serveru: ${error.message}` };
  }
}

// +--------------------------------+
// |   UNANSWERED QUESTIONS FETCHER |
// +--------------------------------+

export type UnansweredQuestion = {
  id: string;
  source: 'ai_logs' | 'ai_conversations';
  userQuestion: string;
  modelAnswer: string;
  userId: string;
  createdAt: string;
  language: LanguageCode;
  userName: string;
};

const UNANSWERED_KEYWORDS = [
  'nemam tu informaciju',
  'nisam uspeo',
  'nisam uspela',
  'nemam pristup',
  'nemam informaciju',
  'do not have that information',
  'cannot provide medical advice',
  'ne mogu da pružim medicinski savet',
  'pozovite kliniku',
  'call our clinic',
  'žao mi je, nemam',
  'i do not have access',
];

export async function getUnansweredQuestions(
  idToken: string
): Promise<{ questions: UnansweredQuestion[]; error?: string }> {
  try {
    await requireAdmin(idToken);
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const thirtyDaysAgoTimestamp = Timestamp.fromDate(thirtyDaysAgo);

    const [logsSnapshot, legacySnapshot] = await Promise.all([
      dbAdmin
        .collection('ai_logs')
        .where('timestamp', '>=', thirtyDaysAgoTimestamp)
        .orderBy('timestamp', 'desc')
        .limit(1000)
        .get(),
      dbAdmin
        .collection('ai_conversations')
        .where('createdAt', '>=', thirtyDaysAgoTimestamp)
        .orderBy('createdAt', 'desc')
        .limit(500)
        .get(),
    ]);

    const resolveName = createUserDisplayNameResolver();
    const allConversations = await Promise.all([
      ...logsSnapshot.docs
        .filter((d) => !d.data().resolvedByAdmin)
        .map(async (d) => {
          const data = d.data();
          const userName = await resolveName(data.userId || 'anonymous');
          return {
            id: d.id,
            source: 'ai_logs' as const,
            userQuestion: data.question || '',
            modelAnswer: data.answer || '',
            userId: data.userId || 'anonymous',
            createdAt: safeToIso(data.timestamp, new Date().toISOString()),
            language: (data.language || 'se-lat') as LanguageCode,
            userName,
          };
        }),
      ...legacySnapshot.docs
        .filter((d) => !d.data().resolvedByAdmin)
        .map(async (d) => {
          const data = d.data();
          const userName = await resolveName(data.userId || 'anonymous');
          return {
            id: d.id,
            source: 'ai_conversations' as const,
            userQuestion: data.userQuestion || '',
            modelAnswer: data.modelAnswer || '',
            userId: data.userId || 'anonymous',
            createdAt: safeToIso(data.createdAt, new Date().toISOString()),
            language: (data.language || 'en') as LanguageCode,
            userName,
          };
        }),
    ]);

    const filteredQuestions = allConversations.filter((convo) => {
      const answer = convo.modelAnswer.toLowerCase();
      return UNANSWERED_KEYWORDS.some((keyword) => answer.includes(keyword));
    });

    return { questions: filteredQuestions };
  } catch (error: any) {
    console.error('Error fetching unanswered questions:', error);
    return { questions: [], error: `Server Error: ${error.message}` };
  }
}

export async function resolveUnansweredQuestion(
  idToken: string,
  docId: string,
  source: 'ai_logs' | 'ai_conversations'
): Promise<{ success: boolean; error?: string }> {
  try {
    const { uid } = await requireAdmin(idToken);
    if (!docId || (source !== 'ai_logs' && source !== 'ai_conversations')) {
      return { success: false, error: 'Neispravan identifikator stavke.' };
    }
    await dbAdmin.collection(source).doc(docId).set(
      {
        resolvedByAdmin: true,
        resolvedByUid: uid,
        resolvedAt: Timestamp.now(),
      },
      { merge: true }
    );
    return { success: true };
  } catch (error: any) {
    console.error('Error resolving unanswered question:', error);
    return { success: false, error: `Server Error: ${error.message}` };
  }
}

// +--------------------------------+
// |   ANALYTICS DASHBOARD FETCHER  |
// +--------------------------------+

export type AnalyticsData = {
  totalUsers: number;
  newUsers: number;
  activeUsers: number;
  totalAiConversations: number;
  totalCycles: number;
  totalEvents: number;
};

export type AnalyticsResult =
  | { data: AnalyticsData; error?: undefined }
  | { data?: undefined; error: string };

export async function getAnalyticsDashboardData(
  idToken: string
): Promise<AnalyticsResult> {
  try {
    await requireAdmin(idToken);
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const thirtyDaysAgoTimestamp = Timestamp.fromDate(thirtyDaysAgo);

    const [usersSnapshot, newUsersSnapshot, aiLogsSnapshot, legacyAiSnapshot] = await Promise.all([
      dbAdmin.collection('users').get(),
      dbAdmin.collection('users').where('createdAt', '>=', thirtyDaysAgoTimestamp).get(),
      dbAdmin.collection('ai_logs').where('timestamp', '>=', thirtyDaysAgoTimestamp).get(),
      dbAdmin.collection('ai_conversations').where('createdAt', '>=', thirtyDaysAgoTimestamp).get(),
    ]);

    const totalUsers = usersSnapshot.size;
    const newUsers = newUsersSnapshot.size;
    const activeUserIds = new Set<string>([
      ...aiLogsSnapshot.docs.map((d) => String(d.data().userId || 'anonymous')),
      ...legacyAiSnapshot.docs.map((d) => String(d.data().userId || 'anonymous')),
    ]);
    activeUserIds.delete('anonymous');
    const activeUsers = activeUserIds.size;
    const totalAiConversations = aiLogsSnapshot.size + legacyAiSnapshot.size;

    let totalCycles = 0;
    let totalEvents = 0;

    // Fetch per-user cycle & event counts in safe parallel batches of 25
    const BATCH_SIZE = 25;
    for (let i = 0; i < usersSnapshot.docs.length; i += BATCH_SIZE) {
      const slice = usersSnapshot.docs.slice(i, i + BATCH_SIZE);
      const counts = await Promise.all(
        slice.map(async (userDoc) => {
          const [cycleSnap, eventsCountSnap] = await Promise.all([
            userDoc.ref.collection('cycleData').doc('main').get(),
            userDoc.ref.collection('dailyEvents').count().get(),
          ]);
          const cyclesCount = cycleSnap.exists
            ? Array.isArray(cycleSnap.data()?.cycles)
              ? cycleSnap.data()!.cycles.length
              : 0
            : 0;
          return {
            cycles: cyclesCount,
            events: eventsCountSnap.data().count,
          };
        })
      );
      for (const c of counts) {
        totalCycles += c.cycles;
        totalEvents += c.events;
      }
    }

    const data: AnalyticsData = {
      totalUsers,
      newUsers,
      activeUsers,
      totalAiConversations,
      totalCycles,
      totalEvents,
    };

    return { data };
  } catch (error: any) {
    console.error('Error fetching analytics dashboard data:', error);
    return { error: `Greška na serveru: ${error.message}` };
  }
}

// +------------------------------------------+
// |   ENHANCED ANALYTICS & DRILL-DOWN        |
// +------------------------------------------+

export type AnalyticsMetricKey =
  | 'totalUsers'
  | 'newUsers30d'
  | 'activeUsers30d'
  | 'verifiedUsers'
  | 'pushEnabledUsers'
  | 'sentResults30d'
  | 'aiConversations'
  | 'loggedCycles'
  | 'loggedEvents';

export type AnalyticsTrendDay = {
  date: string; // YYYY-MM-DD (Europe/Belgrade)
  label: string; // DD.MM.
  shortDay: string; // Pon, Uto, ...
  newUsers: number;
  sentResults: number;
};

export type AnalyticsUserItem = {
  uid: string;
  displayName: string | null;
  email: string | null;
  phone: string | null;
  role: UserProfile['role'];
  clinicChartId: string | null;
  createdAt: string | null;
  lastActive: string | null;
  lastActiveSource: 'session' | 'ai' | 'registration' | 'profile' | null;
  isNew30d: boolean;
  isActive30d: boolean;
  hasPush: boolean;
  pushTokenCount: number;
  verificationRequested: boolean;
  cycleCount: number;
  eventCount: number;
  lastCycleDate: string | null;
};

export type AnalyticsSentResultItem = {
  id: string;
  sentAt: string;
  recipientName: string | null;
  recipientEmail: string;
  patientUid: string | null;
  fileNames: string[];
  categories: ResultCategoryKey[];
  deliveryMode: 'portal_and_email' | 'preupload_and_email';
  emailStatus: 'sent' | 'skipped' | 'not_configured' | 'failed';
  pushSentCount: number;
  seen: boolean;
  openedFileCount: number;
  preuploadClaimed?: boolean;
};

export type AnalyticsAiConversationItem = {
  id: string;
  source: 'ai_logs' | 'ai_conversations';
  userId: string;
  userName: string;
  userEmail: string | null;
  hasProfile: boolean;
  question: string;
  answer: string;
  messagePreview: string;
  language: string;
  createdAt: string;
  actionType: string | null;
};

export type EnhancedAnalyticsKpis = {
  totalUsers: number;
  newUsers30d: number;
  activeUsers30d: number;
  verifiedUsers: number;
  pushEnabledUsers: number;
  verifiedWithoutPush: number;
  sentResults30d: number;
  openedResults30d: number;
  aiConversations: number;
  loggedCycles: number;
  loggedEvents: number;
  calendarActiveUsers: number;
  pendingVerifications: number;
};

export type EnhancedAnalyticsData = {
  kpis: EnhancedAnalyticsKpis;
  trend14d: AnalyticsTrendDay[];
  users: AnalyticsUserItem[];
  sentResults: AnalyticsSentResultItem[];
  aiConversations: AnalyticsAiConversationItem[];
  generatedAt: string;
};

export type EnhancedAnalyticsResult =
  | { data: EnhancedAnalyticsData; error?: undefined }
  | { data?: undefined; error: string };

export type AnalyticsDrilldownResult =
  | {
      metric: AnalyticsMetricKey;
      totalCount: number;
      users?: AnalyticsUserItem[];
      verifiedWithoutPushUsers?: AnalyticsUserItem[];
      sentResults?: AnalyticsSentResultItem[];
      aiConversations?: AnalyticsAiConversationItem[];
      error?: undefined;
    }
  | { metric: AnalyticsMetricKey; error: string };

const SR_SHORT_DAYS = ['Ned', 'Pon', 'Uto', 'Sre', 'Čet', 'Pet', 'Sub'] as const;

const VALID_ANALYTICS_METRICS: ReadonlySet<AnalyticsMetricKey> = new Set<AnalyticsMetricKey>([
  'totalUsers',
  'newUsers30d',
  'activeUsers30d',
  'verifiedUsers',
  'pushEnabledUsers',
  'sentResults30d',
  'aiConversations',
  'loggedCycles',
  'loggedEvents',
]);

function toBelgradeDateKey(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Belgrade',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value || '1970';
  const m = parts.find((p) => p.type === 'month')?.value || '01';
  const d = parts.find((p) => p.type === 'day')?.value || '01';
  return `${y}-${m}-${d}`;
}

function buildLast14BelgradeDays(now: Date): AnalyticsTrendDay[] {
  const todayKey = toBelgradeDateKey(now);
  const [yStr, mStr, dStr] = todayKey.split('-');
  const todayNoonUtc = new Date(
    Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr), 12, 0, 0, 0)
  );

  const days: AnalyticsTrendDay[] = [];
  for (let offset = 13; offset >= 0; offset--) {
    const dt = new Date(todayNoonUtc.getTime() - offset * 86_400_000);
    const yyyy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    days.push({
      date: `${yyyy}-${mm}-${dd}`,
      label: `${dd}.${mm}.`,
      shortDay: SR_SHORT_DAYS[dt.getUTCDay()] || '',
      newUsers: 0,
      sentResults: 0,
    });
  }
  return days;
}

function cleanAiTextForPreview(raw: unknown, maxLen: number = 220): string {
  const cleaned = String(raw || '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^#+\s*/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen).trimEnd()}…`;
}

type AuthUserActivityMeta = {
  creationTime: Date | null;
  lastActiveTime: Date | null;
  displayName: string | null;
  email: string | null;
};

async function fetchAuthActivityMap(): Promise<Map<string, AuthUserActivityMeta>> {
  const map = new Map<string, AuthUserActivityMeta>();
  try {
    let pageToken: string | undefined;
    let pages = 0;
    do {
      const res = await authAdmin.listUsers(1000, pageToken);
      for (const rec of res.users) {
        const creationTime = safeToDate(rec.metadata.creationTime);
        const lastSignIn = safeToDate(rec.metadata.lastSignInTime);
        const lastRefresh = safeToDate(rec.metadata.lastRefreshTime);
        let lastActiveTime: Date | null = null;
        if (lastRefresh && lastSignIn) {
          lastActiveTime =
            lastRefresh.getTime() >= lastSignIn.getTime() ? lastRefresh : lastSignIn;
        } else {
          lastActiveTime = lastRefresh || lastSignIn || null;
        }
        map.set(rec.uid, {
          creationTime,
          lastActiveTime,
          displayName: rec.displayName || null,
          email: rec.email || null,
        });
      }
      pageToken = res.pageToken;
      pages += 1;
    } while (pageToken && pages < 5);
  } catch (err) {
    console.warn('[analytics] authAdmin.listUsers unavailable, using Firestore signals:', err);
  }
  return map;
}

async function computeEnhancedAnalyticsSnapshot(): Promise<EnhancedAnalyticsData> {
  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 86_400_000);
  const thirtyDaysAgoMs = thirtyDaysAgo.getTime();
  const thirtyDaysAgoTimestamp = Timestamp.fromDate(thirtyDaysAgo);

  const [
    usersSnapshot,
    aiLogsSnapshot,
    legacyAiSnapshot,
    sentResultsSnapshot,
    authActivityMap,
  ] = await Promise.all([
    dbAdmin.collection('users').get(),
    dbAdmin
      .collection('ai_logs')
      .where('timestamp', '>=', thirtyDaysAgoTimestamp)
      .orderBy('timestamp', 'desc')
      .limit(1000)
      .get(),
    dbAdmin
      .collection('ai_conversations')
      .where('createdAt', '>=', thirtyDaysAgoTimestamp)
      .orderBy('createdAt', 'desc')
      .limit(500)
      .get()
      .catch(() => null),
    dbAdmin
      .collection('sent_results_log')
      .where('sentAt', '>=', thirtyDaysAgoTimestamp)
      .orderBy('sentAt', 'desc')
      .limit(1000)
      .get(),
    fetchAuthActivityMap(),
  ]);

  // Track latest AI timestamp per userId (for activity signal)
  const latestAiByUid = new Map<string, Date>();
  const registerAiActivity = (uid: string, dt: Date | null) => {
    if (!uid || uid === 'anonymous' || !dt) return;
    const prev = latestAiByUid.get(uid);
    if (!prev || dt.getTime() > prev.getTime()) {
      latestAiByUid.set(uid, dt);
    }
  };

  for (const d of aiLogsSnapshot.docs) {
    const data = d.data() || {};
    registerAiActivity(String(data.userId || ''), safeToDate(data.timestamp));
  }
  if (legacyAiSnapshot) {
    for (const d of legacyAiSnapshot.docs) {
      const data = d.data() || {};
      registerAiActivity(String(data.userId || ''), safeToDate(data.createdAt));
    }
  }

  // Fetch per-user cycle & event counts in safe parallel batches of 25
  const calendarStatsByUid = new Map<
    string,
    { cycles: number; events: number; lastCycleDate: string | null }
  >();
  let totalCycles = 0;
  let totalEvents = 0;
  let calendarActiveUsers = 0;

  const BATCH_SIZE = 25;
  for (let i = 0; i < usersSnapshot.docs.length; i += BATCH_SIZE) {
    const slice = usersSnapshot.docs.slice(i, i + BATCH_SIZE);
    const counts = await Promise.all(
      slice.map(async (userDoc) => {
        const [cycleSnap, eventsCountSnap] = await Promise.all([
          userDoc.ref.collection('cycleData').doc('main').get(),
          userDoc.ref.collection('dailyEvents').count().get(),
        ]);
        let cyclesCount = 0;
        let latestCycleMs = -1;
        let lastCycleDate: string | null = null;
        if (cycleSnap.exists) {
          const rawCycles = cycleSnap.data()?.cycles;
          if (Array.isArray(rawCycles)) {
            for (const c of rawCycles) {
              if (!c || c.id === 'predicted') continue;
              cyclesCount += 1;
              const startDt = safeToDate(c.startDate);
              if (startDt && startDt.getTime() > latestCycleMs) {
                latestCycleMs = startDt.getTime();
                lastCycleDate = startDt.toISOString();
              }
            }
          }
        }
        const eventsCount = eventsCountSnap.data().count;
        return {
          uid: userDoc.id,
          cycles: cyclesCount,
          events: eventsCount,
          lastCycleDate,
        };
      })
    );
    for (const c of counts) {
      calendarStatsByUid.set(c.uid, {
        cycles: c.cycles,
        events: c.events,
        lastCycleDate: c.lastCycleDate,
      });
      totalCycles += c.cycles;
      totalEvents += c.events;
      if (c.cycles > 0 || c.events > 0) {
        calendarActiveUsers += 1;
      }
    }
  }

  // Prepare 14-day trend map
  const trend14d = buildLast14BelgradeDays(now);
  const trendByDate = new Map<string, AnalyticsTrendDay>();
  for (const day of trend14d) {
    trendByDate.set(day.date, day);
  }

  // Build sanitized users list + lookup maps (for AI logs & sent results seen resolution)
  const users: AnalyticsUserItem[] = [];
  const userSummaryByUid = new Map<string, { displayName: string | null; email: string | null }>();
  const seenResultsByUid = new Map<string, Set<string>>();
  const uidByNormalizedEmail = new Map<string, string>();

  let newUsers30d = 0;
  let activeUsers30d = 0;
  let verifiedUsers = 0;
  let pushEnabledUsers = 0;
  let verifiedWithoutPush = 0;
  let pendingVerifications = 0;

  for (const docSnap of usersSnapshot.docs) {
    const uid = docSnap.id;
    const raw = (docSnap.data() || {}) as Record<string, unknown>;
    const authMeta = authActivityMap.get(uid);

    const roleRaw = typeof raw.role === 'string' ? raw.role : 'authenticated';
    const role: UserProfile['role'] =
      roleRaw === 'admin' || roleRaw === 'verified' || roleRaw === 'authenticated'
        ? roleRaw
        : 'authenticated';

    const displayName =
      typeof raw.displayName === 'string' && raw.displayName.trim()
        ? raw.displayName.trim()
        : authMeta?.displayName || null;
    const email =
      typeof raw.email === 'string' && raw.email.trim()
        ? raw.email.trim()
        : authMeta?.email || null;
    const phone =
      typeof raw.phone === 'string' && raw.phone.trim() ? raw.phone.trim() : null;
    const clinicChartId =
      raw.clinicChartId !== undefined &&
      raw.clinicChartId !== null &&
      String(raw.clinicChartId).trim() !== ''
        ? String(raw.clinicChartId).trim()
        : null;

    // Push token count without exposing raw token secrets
    const tokenSet = new Set<string>();
    if (typeof raw.fcmToken === 'string' && raw.fcmToken.trim()) {
      tokenSet.add(raw.fcmToken.trim());
    }
    if (Array.isArray(raw.fcmTokens)) {
      for (const t of raw.fcmTokens) {
        if (typeof t === 'string' && t.trim()) tokenSet.add(t.trim());
      }
    }
    const pushTokenCount = tokenSet.size;
    const hasPush = pushTokenCount > 0;

    const verificationRequested =
      Boolean(raw.verificationRequested) && role !== 'verified' && role !== 'admin';

    const createdAtDate = safeToDate(raw.createdAt) || authMeta?.creationTime || null;
    const createdAtIso = createdAtDate ? createdAtDate.toISOString() : null;

    // Determine latest real activity timestamp & source
    const activityCandidates: Array<{
      date: Date;
      source: 'session' | 'ai' | 'registration' | 'profile';
    }> = [];
    if (authMeta?.lastActiveTime) {
      activityCandidates.push({ date: authMeta.lastActiveTime, source: 'session' });
    }
    const aiDate = latestAiByUid.get(uid);
    if (aiDate) {
      activityCandidates.push({ date: aiDate, source: 'ai' });
    }
    const profileTouchDate =
      safeToDate(raw.lastActiveAt) || safeToDate(raw.lastActive) || safeToDate(raw.updatedAt);
    if (profileTouchDate) {
      activityCandidates.push({ date: profileTouchDate, source: 'profile' });
    }
    if (createdAtDate) {
      activityCandidates.push({ date: createdAtDate, source: 'registration' });
    }

    activityCandidates.sort((a, b) => b.date.getTime() - a.date.getTime());
    const bestActivity = activityCandidates[0] || null;
    const lastActiveIso = bestActivity ? bestActivity.date.toISOString() : null;
    const lastActiveSource = bestActivity ? bestActivity.source : null;

    const calStats = calendarStatsByUid.get(uid) || {
      cycles: 0,
      events: 0,
      lastCycleDate: null,
    };

    const isNew30d = Boolean(createdAtDate && createdAtDate.getTime() >= thirtyDaysAgoMs);
    const isActive30d = Boolean(bestActivity && bestActivity.date.getTime() >= thirtyDaysAgoMs);

    if (isNew30d) {
      newUsers30d += 1;
    }
    if (createdAtDate) {
      const bucket = trendByDate.get(toBelgradeDateKey(createdAtDate));
      if (bucket) bucket.newUsers += 1;
    }
    if (isActive30d) {
      activeUsers30d += 1;
    }
    if (role === 'verified') {
      verifiedUsers += 1;
      if (!hasPush) verifiedWithoutPush += 1;
    }
    if (hasPush) {
      pushEnabledUsers += 1;
    }
    if (verificationRequested) {
      pendingVerifications += 1;
    }

    userSummaryByUid.set(uid, { displayName, email });
    if (email) {
      uidByNormalizedEmail.set(normalizeEmail(email), uid);
    }
    if (Array.isArray(raw.linkedEmails)) {
      for (const linked of raw.linkedEmails) {
        if (typeof linked === 'string' && linked.includes('@')) {
          uidByNormalizedEmail.set(normalizeEmail(linked), uid);
        }
      }
    }
    const seenList = Array.isArray(raw.seenResults)
      ? raw.seenResults.filter((s): s is string => typeof s === 'string')
      : [];
    seenResultsByUid.set(uid, new Set(seenList));

    users.push({
      uid,
      displayName,
      email,
      phone,
      role,
      clinicChartId,
      createdAt: createdAtIso,
      lastActive: lastActiveIso,
      lastActiveSource,
      isNew30d,
      isActive30d,
      hasPush,
      pushTokenCount,
      verificationRequested,
      cycleCount: calStats.cycles,
      eventCount: calStats.events,
      lastCycleDate: calStats.lastCycleDate,
    });
  }

  // Sort users newest first by default
  users.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

  // Resolve preverified_emails claim status for preupload_and_email sent_results_log entries
  const preuploadEmails = Array.from(
    new Set(
      sentResultsSnapshot.docs
        .map((docSnap) => {
          const d = docSnap.data() || {};
          if (d.deliveryMode !== 'preupload_and_email') return '';
          return normalizeEmail(String(d.recipientEmail || ''));
        })
        .filter(Boolean)
    )
  );

  const preverifyStatusByEmail = new Map<
    string,
    { claimed: boolean; claimedByUid: string | null }
  >();
  const PREVERIFY_CHUNK = 100;
  for (let i = 0; i < preuploadEmails.length; i += PREVERIFY_CHUNK) {
    const chunk = preuploadEmails.slice(i, i + PREVERIFY_CHUNK);
    const refs = chunk.map((em) => dbAdmin.collection('preverified_emails').doc(em));
    const snaps = await dbAdmin.getAll(...refs);
    for (const snap of snaps) {
      if (snap.exists) {
        const pd = snap.data() || {};
        preverifyStatusByEmail.set(snap.id.toLowerCase(), {
          claimed: pd.claimed === true,
          claimedByUid: typeof pd.claimedByUid === 'string' ? pd.claimedByUid : null,
        });
      }
    }
  }

  let openedResults30d = 0;
  const allSentResults: AnalyticsSentResultItem[] = sentResultsSnapshot.docs.map((docSnap) => {
    const d = docSnap.data() || {};
    const sentAtDate = safeToDate(d.sentAt) || now;
    const trendBucket = trendByDate.get(toBelgradeDateKey(sentAtDate));
    if (trendBucket) trendBucket.sentResults += 1;

    const email = normalizeEmail(String(d.recipientEmail || ''));
    const deliveryMode =
      d.deliveryMode === 'preupload_and_email' ? 'preupload_and_email' : 'portal_and_email';
    const fileNames = Array.isArray(d.fileNames) ? d.fileNames.map(String) : [];
    const targetUid = typeof d.targetUid === 'string' && d.targetUid ? d.targetUid : null;
    const preverifyInfo =
      deliveryMode === 'preupload_and_email' ? preverifyStatusByEmail.get(email) : undefined;
    const patientUid =
      targetUid || preverifyInfo?.claimedByUid || uidByNormalizedEmail.get(email) || null;
    const seenSet = patientUid ? seenResultsByUid.get(patientUid) : undefined;
    const openedFileCount =
      seenSet && fileNames.length > 0
        ? fileNames.filter((fn) => seenSet.has(fn)).length
        : 0;
    const seen = openedFileCount > 0;
    if (seen) openedResults30d += 1;

    const userSummary = patientUid ? userSummaryByUid.get(patientUid) : undefined;
    const recipientName =
      (typeof d.recipientName === 'string' && d.recipientName.trim()
        ? d.recipientName.trim()
        : null) ||
      userSummary?.displayName ||
      null;

    return {
      id: docSnap.id,
      sentAt: sentAtDate.toISOString(),
      recipientName,
      recipientEmail: email,
      patientUid,
      fileNames,
      categories: Array.isArray(d.categories) ? (d.categories as ResultCategoryKey[]) : [],
      deliveryMode,
      emailStatus:
        d.emailStatus === 'sent' ||
        d.emailStatus === 'skipped' ||
        d.emailStatus === 'not_configured' ||
        d.emailStatus === 'failed'
          ? d.emailStatus
          : 'skipped',
      pushSentCount: typeof d.pushSentCount === 'number' ? d.pushSentCount : 0,
      seen,
      openedFileCount,
      preuploadClaimed:
        deliveryMode === 'preupload_and_email' ? Boolean(preverifyInfo?.claimed) : undefined,
    };
  });

  // Merge and sort recent AI conversations (30d)
  const mergedAiConversations: AnalyticsAiConversationItem[] = [
    ...aiLogsSnapshot.docs.map((docSnap) => {
      const d = docSnap.data() || {};
      const userId = String(d.userId || 'anonymous');
      const userSummary = userId !== 'anonymous' ? userSummaryByUid.get(userId) : undefined;
      const question = String(d.question || '').trim().slice(0, 500);
      const answer = cleanAiTextForPreview(d.answer, 900);
      const actionType =
        d.action && typeof d.action === 'object' && typeof d.action.type === 'string'
          ? d.action.type
          : null;
      return {
        id: docSnap.id,
        source: 'ai_logs' as const,
        userId,
        userName:
          userSummary?.displayName ||
          userSummary?.email ||
          (userId === 'anonymous' ? 'Anonimna korisnica' : 'Korisnica'),
        userEmail: userSummary?.email || null,
        hasProfile: Boolean(userSummary),
        question,
        answer,
        messagePreview: cleanAiTextForPreview(d.answer, 180),
        language: typeof d.language === 'string' ? d.language : 'se-lat',
        createdAt: safeToIso(d.timestamp, now.toISOString()),
        actionType,
      };
    }),
    ...(legacyAiSnapshot
      ? legacyAiSnapshot.docs.map((docSnap) => {
          const d = docSnap.data() || {};
          const userId = String(d.userId || 'anonymous');
          const userSummary = userId !== 'anonymous' ? userSummaryByUid.get(userId) : undefined;
          const question = String(d.userQuestion || '').trim().slice(0, 500);
          const answer = cleanAiTextForPreview(d.modelAnswer, 900);
          return {
            id: docSnap.id,
            source: 'ai_conversations' as const,
            userId,
            userName:
              userSummary?.displayName ||
              userSummary?.email ||
              (userId === 'anonymous' ? 'Anonimna korisnica' : 'Korisnica'),
            userEmail: userSummary?.email || null,
            hasProfile: Boolean(userSummary),
            question,
            answer,
            messagePreview: cleanAiTextForPreview(d.modelAnswer, 180),
            language: typeof d.language === 'string' ? d.language : 'se-lat',
            createdAt: safeToIso(d.createdAt, now.toISOString()),
            actionType: null,
          };
        })
      : []),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return {
    kpis: {
      totalUsers: users.length,
      newUsers30d,
      activeUsers30d,
      verifiedUsers,
      pushEnabledUsers,
      verifiedWithoutPush,
      sentResults30d: allSentResults.length,
      openedResults30d,
      aiConversations: mergedAiConversations.length,
      loggedCycles: totalCycles,
      loggedEvents: totalEvents,
      calendarActiveUsers,
      pendingVerifications,
    },
    trend14d,
    users,
    sentResults: allSentResults.slice(0, 250),
    aiConversations: mergedAiConversations.slice(0, 200),
    generatedAt: now.toISOString(),
  };
}

export async function getEnhancedAnalyticsData(
  idToken: string
): Promise<EnhancedAnalyticsResult> {
  try {
    await requireAdmin(idToken);
    const data = await computeEnhancedAnalyticsSnapshot();
    return { data };
  } catch (error: any) {
    console.error('Error fetching enhanced analytics data:', error);
    return { error: `Greška na serveru: ${error?.message || 'Nepoznata greška.'}` };
  }
}

export async function getAnalyticsDrilldown(
  idToken: string,
  metric: AnalyticsMetricKey
): Promise<AnalyticsDrilldownResult> {
  try {
    await requireAdmin(idToken);
    if (!VALID_ANALYTICS_METRICS.has(metric)) {
      return { metric, error: 'Nepoznata analitička metrika.' };
    }

    const snapshot = await computeEnhancedAnalyticsSnapshot();

    switch (metric) {
      case 'totalUsers':
        return {
          metric,
          totalCount: snapshot.users.length,
          users: snapshot.users,
        };
      case 'newUsers30d': {
        const list = snapshot.users
          .filter((u) => u.isNew30d)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        return { metric, totalCount: list.length, users: list };
      }
      case 'activeUsers30d': {
        const list = snapshot.users
          .filter((u) => u.isActive30d)
          .sort((a, b) => (b.lastActive || '').localeCompare(a.lastActive || ''));
        return { metric, totalCount: list.length, users: list };
      }
      case 'verifiedUsers': {
        const list = snapshot.users
          .filter((u) => u.role === 'verified')
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        return { metric, totalCount: list.length, users: list };
      }
      case 'pushEnabledUsers': {
        const withPush = snapshot.users
          .filter((u) => u.hasPush)
          .sort((a, b) => (b.lastActive || b.createdAt || '').localeCompare(a.lastActive || a.createdAt || ''));
        const verifiedWithoutPush = snapshot.users
          .filter((u) => u.role === 'verified' && !u.hasPush)
          .sort((a, b) => (b.lastActive || b.createdAt || '').localeCompare(a.lastActive || a.createdAt || ''));
        return {
          metric,
          totalCount: withPush.length,
          users: withPush,
          verifiedWithoutPushUsers: verifiedWithoutPush,
        };
      }
      case 'sentResults30d':
        return {
          metric,
          totalCount: snapshot.kpis.sentResults30d,
          sentResults: snapshot.sentResults,
        };
      case 'aiConversations':
        return {
          metric,
          totalCount: snapshot.kpis.aiConversations,
          aiConversations: snapshot.aiConversations,
        };
      case 'loggedCycles': {
        const list = snapshot.users
          .filter((u) => u.cycleCount > 0)
          .sort((a, b) => b.cycleCount - a.cycleCount || b.eventCount - a.eventCount);
        return { metric, totalCount: snapshot.kpis.loggedCycles, users: list };
      }
      case 'loggedEvents': {
        const list = snapshot.users
          .filter((u) => u.eventCount > 0)
          .sort((a, b) => b.eventCount - a.eventCount || b.cycleCount - a.cycleCount);
        return { metric, totalCount: snapshot.kpis.loggedEvents, users: list };
      }
    }
  } catch (error: any) {
    console.error(`Error fetching analytics drilldown (${metric}):`, error);
    return { metric, error: `Greška na serveru: ${error?.message || 'Nepoznata greška.'}` };
  }
}

// +--------------------------------+
// |   USER DETAILS FETCHER         |
// +--------------------------------+

export type UserDetails = {
  profile: UserProfile;
  cycles: Cycle[];
  events: DailyEvent[];
};

export async function getUserDetails(
  idToken: string,
  uid: string
): Promise<{ data?: UserDetails; error?: string }> {
  try {
    await requireAdmin(idToken);
    const userDocRef = dbAdmin.collection('users').doc(uid);
    const userDocSnap = await userDocRef.get();

    if (!userDocSnap.exists) {
      return { error: 'Korisnik nije pronađen.' };
    }

    const profile = serializeUserProfile(
      userDocSnap.id,
      (userDocSnap.data() || {}) as Record<string, unknown>
    );

    const [cycleDataSnap, eventsSnapshot] = await Promise.all([
      userDocRef.collection('cycleData').doc('main').get(),
      userDocRef.collection('dailyEvents').orderBy('date', 'desc').get(),
    ]);

    let cycles: Cycle[] = [];
    if (cycleDataSnap.exists) {
      const cycleData = cycleDataSnap.data();
      const rawCycles = Array.isArray(cycleData?.cycles) ? cycleData.cycles : [];
      cycles = rawCycles
        .map((c: any) => {
          const startDate = safeToDate(c?.startDate);
          if (!startDate) return null;
          return {
            id: c.id || String(startDate.getTime()),
            startDate,
            endDate: safeToDate(c?.endDate),
            type: c.type || 'regular',
          } as Cycle;
        })
        .filter((c): c is Cycle => c !== null);
    }

    const events = eventsSnapshot.docs.map((docSnap) => ({
      ...(docSnap.data() as DailyEvent),
      id: docSnap.id,
    }));

    return { data: { profile, cycles, events } };
  } catch (error: any) {
    console.error('Error fetching user details:', error);
    return { error: `Greška na serveru: ${error.message}` };
  }
}

// +------------------------------------------+
// |   SAFE ADMIN NOTIFICATION SELF-TEST      |
// +------------------------------------------+

/**
 * Sends a single test Web Push + in-app notification STRICTLY to the calling admin's
 * OWN account/devices. Physically cannot target any patient account.
 * Optional delaySeconds (0..10) allows locking/minimizing Android to verify background push.
 */
export async function sendTestPushToSelf(
  idToken: string,
  delaySeconds: number = 0
): Promise<{ success: boolean; message?: string; error?: string }> {
  try {
    const { uid } = await requireAdmin(idToken);
    const adminRef = dbAdmin.collection('users').doc(uid);
    const adminSnap = await adminRef.get();
    if (!adminSnap.exists) {
      return { success: false, error: 'Admin profil nije pronađen.' };
    }

    const data = adminSnap.data() || {};
    const tokenSet = new Set<string>();
    if (typeof data.fcmToken === 'string' && data.fcmToken.trim()) {
      tokenSet.add(data.fcmToken.trim());
    }
    if (Array.isArray(data.fcmTokens)) {
      for (const t of data.fcmTokens) {
        if (typeof t === 'string' && t.trim()) tokenSet.add(t.trim());
      }
    }

    const tokens = Array.from(tokenSet);
    if (tokens.length === 0) {
      return {
        success: false,
        error:
          'Vaš uređaj još nema sačuvan push token. Prvo otvorite „Moja obaveštenja“ i kliknite „Uključi obaveštenja“.',
      };
    }

    const safeDelay = Math.max(0, Math.min(10, Math.round(delaySeconds || 0)));
    if (safeDelay > 0) {
      await new Promise((resolve) => setTimeout(resolve, safeDelay * 1000));
    }

    const nowTime = new Date().toLocaleTimeString('sr-RS', {
      timeZone: 'Europe/Belgrade',
      hour: '2-digit',
      minute: '2-digit',
    });

    const title = 'Palm + · Test obaveštenje';
    const body = `Push notifikacije uspešno rade na Vašem uređaju (${nowTime}). Nijedna pacijentkinja nije obaveštena.`;
    const tag = `palm-test-${Date.now()}`;

    // Send data-only high-urgency WebPush so our native push SW handles display identically
    // in BOTH foreground and background on Android Chrome, installed PWA, Desktop, and iOS PWA.
    const messages = tokens.map((token) => ({
      token,
      data: {
        title,
        body,
        link: '/se-lat/my-profile/notifications',
        tag,
      },
      webpush: {
        headers: {
          Urgency: 'high',
          TTL: '3600',
        },
      },
    }));

    const sendRes = await messagingAdmin.sendEach(messages);

    // Clean any expired tokens belonging to admin
    const deadTokens: string[] = [];
    sendRes.responses.forEach((resp, idx) => {
      if (!resp.success) {
        const code = resp.error?.code || '';
        console.error('[self-test push] Token failed:', code, resp.error?.message);
        if (
          code === 'messaging/registration-token-not-registered' ||
          code === 'messaging/invalid-registration-token'
        ) {
          deadTokens.push(tokens[idx]);
        }
      }
    });

    if (deadTokens.length > 0) {
      const remaining = tokens.filter((t) => !deadTokens.includes(t));
      await adminRef.update({
        fcmTokens: remaining,
        fcmToken: remaining[0] || null,
      });
    }

    if (sendRes.successCount === 0) {
      return {
        success: false,
        error:
          'Push token za ovaj uređaj je istekao ili nevažeći. Otvorite „Moja obaveštenja“ i ponovo kliknite „Registruj ovaj uređaj“.',
      };
    }

    const batch = dbAdmin.batch();
    const notifRef = adminRef.collection('notifications').doc();
    batch.set(notifRef, {
      userId: uid,
      type: 'welcome',
      text: `Test push obaveštenje uspešno poslato na ${sendRes.successCount} Vaš(a) uređaj(a) (${nowTime}).`,
      link: '/my-profile/notifications',
      createdAt: new Date().toISOString(),
      read: false,
    });
    batch.update(adminRef, { unreadNotifications: FieldValue.increment(1) });
    await batch.commit();

    return {
      success: true,
      message: `Test push je uspešno poslat na ${sendRes.successCount} Vaš(a) uređaj(a) (${nowTime}).`,
    };
  } catch (error: any) {
    console.error('Error sending self-test push:', error);
    return {
      success: false,
      error: `Slanje nije uspelo: ${error?.message || 'Nepoznata greška.'}`,
    };
  }
}

/**
 * Runs the cycle notification cron logic in strict READ-ONLY dry-run mode.
 * Writes ZERO documents and sends ZERO push messages to patients.
 */
export async function dryRunCycleNotifications(idToken: string): Promise<CronCheckResult> {
  try {
    await requireAdmin(idToken);
    return await checkLateCyclesAndNotify({ dryRun: true });
  } catch (error: any) {
    console.error('Error running dry-run cycle check:', error);
    return { success: false, dryRun: true, error: `Greška: ${error?.message || 'Nepoznata greška.'}` };
  }
}

// +------------------------------------------+
// |   PAKET C: SEND RESULTS LOG & FILES      |
// +------------------------------------------+

export type SentResultLogEntry = {
  id: string;
  sentAt: string;
  recipientEmail: string;
  recipientName: string | null;
  targetUid: string | null;
  patientUid: string | null;
  deliveryMode: 'portal_and_email' | 'preupload_and_email';
  source: 'medicinski-analizator' | 'admin-send-result';
  fileNames: string[];
  categories: ResultCategoryKey[];
  totalBytes: number;
  autoVerified: boolean;
  papaDateUpdated: boolean;
  noteSaved: boolean;
  pushSentCount: number;
  emailStatus: 'sent' | 'skipped' | 'not_configured' | 'failed';
  emailError: string | null;
  language: string;
  preuploadClaimed?: boolean;
  openedByPatient: boolean;
  openedFileCount: number;
};

export type SendResultDashboardMeta = {
  mailerConfigured: boolean;
  mailerViaBridge: boolean;
  senderEmail: string;
  recentLogs: SentResultLogEntry[];
  pendingPreverifiedCount: number;
};

export async function searchAllPatientsForAdmin(
  idToken: string,
  searchTerm: string
): Promise<{ matches?: CrossRefPatientMatch[]; error?: string }> {
  try {
    await requireAdmin(idToken);
    const cleaned = searchTerm.trim();
    if (cleaned.length < 2) return { matches: [] };
    const matches = await searchCrossReferencedPatients({ q: cleaned, limit: 15 });
    return { matches };
  } catch (error: any) {
    console.error('Error cross-referencing patients:', error);
    return { error: `Greška pri pretrazi kartoteke: ${error?.message || 'Nepoznata greška'}` };
  }
}

export async function getSendResultDashboardMeta(
  idToken: string
): Promise<{ data?: SendResultDashboardMeta; error?: string }> {
  try {
    await requireAdmin(idToken);

    const [logsSnap, pendingCountSnap] = await Promise.all([
      dbAdmin.collection('sent_results_log').orderBy('sentAt', 'desc').limit(25).get(),
      dbAdmin.collection('preverified_emails').where('claimed', '==', false).count().get(),
    ]);

    // Fetch exact preverified_emails docs for preupload logs (eliminates false "Preuzela" at limit(200))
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

    const preverifyStatusByEmail = new Map<
      string,
      { claimed: boolean; claimedByUid: string | null }
    >();
    if (preuploadEmails.length > 0) {
      const preverifyRefs = preuploadEmails.map((em) =>
        dbAdmin.collection('preverified_emails').doc(em)
      );
      const preverifyDocs = await dbAdmin.getAll(...preverifyRefs);
      preverifyDocs.forEach((snap) => {
        if (snap.exists) {
          const pd = snap.data() || {};
          preverifyStatusByEmail.set(snap.id.toLowerCase(), {
            claimed: pd.claimed === true,
            claimedByUid: typeof pd.claimedByUid === 'string' ? pd.claimedByUid : null,
          });
        }
      });
    }

    // Resolve patientUid (either direct targetUid or claimedByUid from preverified_emails)
    // and batch-read users/{uid}.seenResults to display accurate "Otvorila nalaz" status
    const resolvedUids = new Set<string>();
    logsSnap.docs.forEach((docSnap) => {
      const d = docSnap.data() || {};
      if (typeof d.targetUid === 'string' && d.targetUid) {
        resolvedUids.add(d.targetUid);
      } else if (d.deliveryMode === 'preupload_and_email') {
        const em = normalizeEmail(String(d.recipientEmail || ''));
        const claimedUid = preverifyStatusByEmail.get(em)?.claimedByUid;
        if (claimedUid) resolvedUids.add(claimedUid);
      }
    });

    const seenResultsByUid = new Map<string, Set<string>>();
    if (resolvedUids.size > 0) {
      const userRefs = Array.from(resolvedUids).map((uid) =>
        dbAdmin.collection('users').doc(uid)
      );
      const userDocs = await dbAdmin.getAll(...userRefs);
      userDocs.forEach((snap) => {
        if (!snap.exists) return;
        const ud = snap.data() || {};
        const seenList = Array.isArray(ud.seenResults)
          ? ud.seenResults.filter((s): s is string => typeof s === 'string')
          : [];
        seenResultsByUid.set(snap.id, new Set(seenList));
      });
    }

    const recentLogs: SentResultLogEntry[] = logsSnap.docs.map((docSnap) => {
      const d = docSnap.data() || {};
      const email = normalizeEmail(String(d.recipientEmail || ''));
      const mode = d.deliveryMode === 'preupload_and_email' ? 'preupload_and_email' : 'portal_and_email';
      const source =
        d.source === 'medicinski-analizator' ? 'medicinski-analizator' : 'admin-send-result';
      const fileNames = Array.isArray(d.fileNames) ? d.fileNames.map(String) : [];
      const targetUid = typeof d.targetUid === 'string' && d.targetUid ? d.targetUid : null;
      const preverifyInfo = mode === 'preupload_and_email' ? preverifyStatusByEmail.get(email) : undefined;
      const patientUid = targetUid || preverifyInfo?.claimedByUid || null;
      const seenSet = patientUid ? seenResultsByUid.get(patientUid) : undefined;
      const openedFileCount =
        seenSet && fileNames.length > 0
          ? fileNames.filter((fn) => seenSet.has(fn)).length
          : 0;

      return {
        id: docSnap.id,
        sentAt: safeToIso(d.sentAt, new Date().toISOString()),
        recipientEmail: email,
        recipientName: typeof d.recipientName === 'string' ? d.recipientName : null,
        targetUid,
        patientUid,
        deliveryMode: mode,
        source,
        fileNames,
        categories: Array.isArray(d.categories) ? (d.categories as ResultCategoryKey[]) : [],
        totalBytes: typeof d.totalBytes === 'number' ? d.totalBytes : 0,
        autoVerified: Boolean(d.autoVerified),
        papaDateUpdated: Boolean(d.papaDateUpdated),
        noteSaved: Boolean(d.noteSaved),
        pushSentCount: typeof d.pushSentCount === 'number' ? d.pushSentCount : 0,
        emailStatus:
          d.emailStatus === 'sent' ||
          d.emailStatus === 'skipped' ||
          d.emailStatus === 'not_configured' ||
          d.emailStatus === 'failed'
            ? d.emailStatus
            : 'skipped',
        emailError: typeof d.emailError === 'string' ? d.emailError : null,
        language: typeof d.language === 'string' ? d.language : 'se-lat',
        preuploadClaimed: mode === 'preupload_and_email' ? Boolean(preverifyInfo?.claimed) : undefined,
        openedByPatient: openedFileCount > 0,
        openedFileCount,
      };
    });

    const mailerViaBridge = Boolean(
      (process.env.ANALYZER_BRIDGE_URL || '').trim() &&
        (process.env.PALM_BRIDGE_SECRET || '').trim().length >= 16
    );
    const smtpConfigured = isResultsMailerConfigured();

    return {
      data: {
        mailerConfigured: mailerViaBridge || smtpConfigured,
        mailerViaBridge,
        senderEmail: mailerViaBridge ? 'ordinacija@palmoticeva.com' : getResultsSmtpUser(),
        recentLogs,
        pendingPreverifiedCount: pendingCountSnap.data().count,
      },
    };
  } catch (error: any) {
    console.error('Error fetching send-result dashboard meta:', error);
    return { error: `Greška na serveru: ${error?.message || 'Nepoznata greška'}` };
  }
}

export type AdminPatientResultFile = {
  name: string;
  fullPath: string;
  size: number;
  updatedAt: string;
  category: ResultCategoryKey;
  downloadUrl: string;
};

export async function getPatientResultsForAdmin(
  idToken: string,
  uid: string
): Promise<{ files: AdminPatientResultFile[]; error?: string }> {
  try {
    await requireAdmin(idToken);
    if (!uid) return { files: [] };

    const bucket = storageAdmin.bucket(RESULT_STORAGE_BUCKET);
    const [rawFiles] = await bucket.getFiles({ prefix: `files/${uid}/` });

    const files = await Promise.all(
      rawFiles
        .filter((f) => !f.name.endsWith('/'))
        .map(async (f) => {
          const [meta] = await f.getMetadata();
          const customMeta = (meta.metadata || {}) as Record<string, string | undefined>;
          let token = customMeta.firebaseStorageDownloadTokens?.split(',')[0]?.trim();
          if (!token) {
            token = randomUUID();
            try {
              await f.setMetadata({
                metadata: {
                  ...customMeta,
                  firebaseStorageDownloadTokens: token,
                },
              });
            } catch (metaErr) {
              console.warn('[getPatientResultsForAdmin] Could not persist download token:', metaErr);
            }
          }
          const shortName = f.name.split('/').pop() || f.name;
          const encodedPath = encodeURIComponent(f.name);
          const downloadUrl = `https://firebasestorage.googleapis.com/v0/b/${RESULT_STORAGE_BUCKET}/o/${encodedPath}?alt=media&token=${token}`;
          return {
            name: shortName,
            fullPath: f.name,
            size: Number(meta.size || 0),
            updatedAt: meta.updated || meta.timeCreated || new Date().toISOString(),
            category: detectResultCategory(shortName, customMeta.category),
            downloadUrl,
          };
        })
    );

    files.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    return { files };
  } catch (error: any) {
    console.error('Error fetching patient results for admin:', error);
    return { files: [], error: `Greška pri učitavanju nalaza: ${error?.message || 'Nepoznata greška'}` };
  }
}