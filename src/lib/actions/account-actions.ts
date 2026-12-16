'use server';

import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { authAdmin, storageAdmin } from '@/lib/firebase/admin';
import { requireAuth } from '@/lib/auth/server-auth';
import { checkRateLimit } from '@/lib/auth/rate-limit';
import { RESULT_STORAGE_BUCKET } from '@/lib/results/result-utils';
import {
  checkAccountDeletionEligibility,
  collectVerifiedDeletionEmails,
  evaluatePreverifiedCleanup,
  isPlayReviewerDemoAccount,
  normalizeAccountEmail,
} from '@/lib/auth/account-deletion-guard';

const USER_SUBCOLLECTIONS = ['cycleData', 'dailyEvents', 'notifications', 'resultNotes'] as const;
const USER_LINKED_TOP_COLLECTIONS = ['ai_feedback', 'ai_conversations', 'ai_logs'] as const;
const BATCH_CHUNK_SIZE = 400;

export interface DeleteOwnAccountResult {
  success: boolean;
  code?: 'UNAUTHORIZED' | 'PROTECTED_ACCOUNT' | 'INVALID_CONFIRMATION' | 'RATE_LIMITED' | 'SERVER_ERROR';
  error?: string;
}

/**
 * Self-service permanent deletion of the signed-in user's digital `Palm +` account.
 *
 * SAFETY INVARIANTS:
 * 1. Connects EXCLUSIVELY to the named `palm-plus` Firestore database via `getAdminFirestore('palm-plus')`.
 *    NEVER touches the `(default)` clinic desk database (`patients` collection on Pult V2).
 * 2. Safeguards all clinic staff & admin accounts (`role === 'admin'` and protected clinic emails).
 * 3. Cascades across `users/{uid}` subcollections (`cycleData`, `dailyEvents`, `notifications`, `resultNotes`),
 *    `email_link_challenges/{uid}`, user-linked `ai_feedback`, `ai_conversations`, `ai_logs`,
 *    Firebase Storage `files/{uid}/`, and Firebase Authentication.
 */
export async function deleteOwnPalmPlusAccount(
  idToken: string,
  confirmationText: string
): Promise<DeleteOwnAccountResult> {
  let authInfo: { uid: string; role: string; email: string | null; emailVerified: boolean };
  try {
    authInfo = await requireAuth(idToken);
  } catch {
    return {
      success: false,
      code: 'UNAUTHORIZED',
      error: 'Sesija je istekla. Prijavite se ponovo pre brisanja naloga.',
    };
  }

  const { uid } = authInfo;

  const rate = checkRateLimit({
    key: `delete-own-account:${uid}`,
    maxRequests: 5,
    windowMs: 15 * 60 * 1000,
  });
  if (!rate.allowed) {
    return {
      success: false,
      code: 'RATE_LIMITED',
      error: 'Previše pokušaja. Sačekajte nekoliko minuta i pokušajte ponovo.',
    };
  }

  try {
    // Hardcoded named database 'palm-plus' guarantees `(default)` clinic database can NEVER be touched
    const palmPlusDb = getAdminFirestore('palm-plus');
    const userDocRef = palmPlusDb.collection('users').doc(uid);

    const [userSnap, authUser] = await Promise.all([
      userDocRef.get(),
      authAdmin.getUser(uid).catch(() => null),
    ]);

    const userData = userSnap.exists ? (userSnap.data() as Record<string, unknown>) : {};
    const effectiveRole =
      typeof userData.role === 'string' && userData.role.trim()
        ? userData.role.trim()
        : authInfo.role;

    const candidateEmails: string[] = [];
    const pushIfValid = (val: unknown) => {
      const norm = normalizeAccountEmail(val);
      if (norm) candidateEmails.push(norm);
    };

    pushIfValid(authInfo.email);
    pushIfValid(authUser?.email);
    if (Array.isArray(authUser?.providerData)) {
      for (const provider of authUser.providerData) {
        pushIfValid(provider?.email);
      }
    }
    pushIfValid(userData.email);
    if (Array.isArray(userData.linkedEmails)) {
      for (const linked of userData.linkedEmails) {
        pushIfValid(linked);
      }
    }

    const eligibility = checkAccountDeletionEligibility({
      uid,
      role: effectiveRole,
      emails: candidateEmails,
      confirmationText,
    });

    if (!eligibility.allowed) {
      if (eligibility.code === 'PROTECTED_ACCOUNT') {
        return {
          success: false,
          code: 'PROTECTED_ACCOUNT',
          error:
            'Službeni i administratorski nalozi ordinacije Palmotićeva su zaštićeni od samostalnog brisanja u aplikaciji.',
        };
      }
      if (eligibility.code === 'INVALID_CONFIRMATION') {
        return {
          success: false,
          code: 'INVALID_CONFIRMATION',
          error: 'Potvrdna reč nije ispravno uneta (unesite OBRIŠI ili DELETE).',
        };
      }
      return {
        success: false,
        code: 'UNAUTHORIZED',
        error: 'Nevažeći korisnički identifikator.',
      };
    }

    // Reusable Google Play Reviewer Demo Sandbox:
    // Allows Google Play reviewers to exercise the full in-app deletion UI, typed DELETE confirmation,
    // session sign-out, and transient data reset without destroying the shared review credentials
    // needed by subsequent Google Play review queues.
    if (isPlayReviewerDemoAccount(candidateEmails)) {
      const transientRefs: FirebaseFirestore.DocumentReference[] = [];
      const dailySnap = await userDocRef.collection('dailyEvents').get();
      for (const docSnap of dailySnap.docs) {
        transientRefs.push(docSnap.ref);
      }
      for (const colName of USER_LINKED_TOP_COLLECTIONS) {
        try {
          const snap = await palmPlusDb.collection(colName).where('userId', '==', uid).get();
          for (const docSnap of snap.docs) {
            transientRefs.push(docSnap.ref);
          }
        } catch {
          // ignore optional collection cleanup warnings
        }
      }
      for (let i = 0; i < transientRefs.length; i += BATCH_CHUNK_SIZE) {
        const chunk = transientRefs.slice(i, i + BATCH_CHUNK_SIZE);
        const batch = palmPlusDb.batch();
        for (const ref of chunk) {
          batch.delete(ref);
        }
        await batch.commit();
      }
      return { success: true };
    }

    const refsToDelete: FirebaseFirestore.DocumentReference[] = [];
    const seenPaths = new Set<string>();
    const addRef = (ref: FirebaseFirestore.DocumentReference) => {
      if (!seenPaths.has(ref.path)) {
        seenPaths.add(ref.path);
        refsToDelete.push(ref);
      }
    };

    // 1. Subcollections under users/{uid}
    const subSnaps = await Promise.all(
      USER_SUBCOLLECTIONS.map((sub) => userDocRef.collection(sub).get())
    );
    for (const snap of subSnaps) {
      for (const docSnap of snap.docs) {
        addRef(docSnap.ref);
      }
    }

    // 2. OTP email link challenge doc
    addRef(palmPlusDb.collection('email_link_challenges').doc(uid));

    // 3. Top-level AI collections linked to userId in `palm-plus`
    for (const colName of USER_LINKED_TOP_COLLECTIONS) {
      try {
        const snap = await palmPlusDb.collection(colName).where('userId', '==', uid).get();
        for (const docSnap of snap.docs) {
          addRef(docSnap.ref);
        }
      } catch (queryErr) {
        console.warn(`[deleteOwnPalmPlusAccount] Could not query ${colName} for ${uid}:`, queryErr);
      }
    }

    // 4. Verified preverified_emails/{email} staging docs & any unclaimed pending_results/ PDFs in palm-plus
    const verifiedOwnedEmails = collectVerifiedDeletionEmails({
      tokenEmail: authInfo.email,
      tokenEmailVerified: authInfo.emailVerified,
      authEmail: authUser?.email,
      authEmailVerified: authUser?.emailVerified,
      providers: authUser?.providerData,
      linkedEmails: userData.linkedEmails,
    });
    const pendingStoragePathsToDelete = new Set<string>();
    if (verifiedOwnedEmails.length > 0) {
      const preSnaps = await Promise.all(
        verifiedOwnedEmails.map((em) =>
          palmPlusDb
            .collection('preverified_emails')
            .doc(em)
            .get()
            .catch(() => null)
        )
      );
      for (const preSnap of preSnaps) {
        if (!preSnap || !preSnap.exists) continue;
        const cleanup = evaluatePreverifiedCleanup(
          preSnap.data() as Record<string, unknown>,
          uid
        );
        if (cleanup.shouldDeleteDoc) {
          addRef(preSnap.ref);
          for (const sp of cleanup.pendingStoragePaths) {
            pendingStoragePathsToDelete.add(sp);
          }
        }
      }
    }

    // 5. Primary users/{uid} profile doc
    addRef(userDocRef);

    // Commit Firestore deletes in safe chunks (< 500 ops per batch)
    for (let i = 0; i < refsToDelete.length; i += BATCH_CHUNK_SIZE) {
      const chunk = refsToDelete.slice(i, i + BATCH_CHUNK_SIZE);
      const batch = palmPlusDb.batch();
      for (const ref of chunk) {
        batch.delete(ref);
      }
      await batch.commit();
    }

    // 6. Delete digital PDF copies in Firebase Storage under files/{uid}/ and staged pending_results/
    const bucket = storageAdmin.bucket(RESULT_STORAGE_BUCKET);
    try {
      await bucket.deleteFiles({ prefix: `files/${uid}/`, force: true });
    } catch (storageErr) {
      console.warn(`[deleteOwnPalmPlusAccount] Could not delete Storage files for ${uid}:`, storageErr);
    }
    for (const pendingPath of pendingStoragePathsToDelete) {
      try {
        await bucket.file(pendingPath).delete({ ignoreNotFound: true });
      } catch (pendingErr) {
        console.warn(`[deleteOwnPalmPlusAccount] Could not delete pending PDF ${pendingPath}:`, pendingErr);
      }
    }

    // 6. Delete Firebase Authentication account
    try {
      await authAdmin.deleteUser(uid);
    } catch (authErr: any) {
      if (authErr?.code !== 'auth/user-not-found') {
        console.error(`[deleteOwnPalmPlusAccount] Auth user deletion failed for ${uid}:`, authErr);
        return {
          success: false,
          code: 'SERVER_ERROR',
          error: 'Podaci su uklonjeni, ali brisanje prijemnog tokena zahteva ponovni pokušaj.',
        };
      }
    }

    return { success: true };
  } catch (error: any) {
    console.error('[deleteOwnPalmPlusAccount] Unexpected error:', error);
    return {
      success: false,
      code: 'SERVER_ERROR',
      error: 'Došlo je do greške na serveru prilikom brisanja naloga. Pokušajte ponovo.',
    };
  }
}
