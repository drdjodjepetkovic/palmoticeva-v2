import { randomUUID } from 'crypto';
import { NextResponse } from 'next/server';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { dbAdmin, storageAdmin } from '@/lib/firebase/admin';
import { requireAuth } from '@/lib/auth/server-auth';
import {
  RESULT_STORAGE_BUCKET,
  detectResultCategory,
  normalizeEmail,
  sanitizePdfFileName,
  type ResultCategoryKey,
} from '@/lib/results/result-utils';

export const runtime = 'nodejs';

interface PendingFileEntry {
  storagePath: string;
  fileName: string;
  originalName?: string;
  category?: ResultCategoryKey;
  size?: number;
  uploadedAt?: string;
}

const CLAIM_LOCK_TTL_MS = 60_000;

const CLAIMED_NOTIFICATION_BY_LANG: Record<string, (count: number) => string> = {
  'se-lat': (c) =>
    c > 1
      ? `Vaš nalog je automatski verifikovan i ${c} PDF nalaza iz ordinacije Palmotićeva Vas čekaju u sekciji Moji nalazi.`
      : c === 1
      ? 'Vaš nalog je automatski verifikovan i Vaš PDF nalaz iz ordinacije Palmotićeva Vas čeka u sekciji Moji nalazi.'
      : 'Vaš nalog je automatski verifikovan kao pacijentkinja ordinacije Palmotićeva.',
  se: (c) =>
    c > 1
      ? `Ваш налог је аутоматски верификован и ${c} PDF налаза из ординације Палмотићева Вас чекају у секцији Моји налази.`
      : c === 1
      ? 'Ваш налог је аутоматски верификован и Ваш PDF налаз из ординације Палмотићева Вас чека у секцији Моји налази.'
      : 'Ваш налог је аутоматски верификован као пацијенткиња ординације Палмотићева.',
  en: (c) =>
    c > 1
      ? `Your profile has been automatically verified and ${c} PDF reports from Palmotićeva Clinic are ready in My Results.`
      : c === 1
      ? 'Your profile has been automatically verified and your PDF report from Palmotićeva Clinic is ready in My Results.'
      : 'Your profile has been automatically verified as a Palmotićeva Clinic patient.',
  ru: (c) =>
    c > 1
      ? `Ваш профиль автоматически верифицирован, и ${c} PDF-анализа из клиники «Палмотичева» доступны в разделе «Мои анализы».`
      : c === 1
      ? 'Ваш профиль автоматически верифицирован, и ваш PDF-анализ из клиники «Палмотичева» доступен в разделе «Мои анализы».'
      : 'Ваш профиль автоматически верифицирован как пациентка клиники «Палмотичева».',
};

function extractBearerToken(request: Request): string | undefined {
  const authHeader = request.headers.get('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return undefined;
  return authHeader.slice(7).trim() || undefined;
}

async function resolveUniqueDestName(
  bucket: ReturnType<typeof storageAdmin.bucket>,
  uid: string,
  preferredName: string
): Promise<string> {
  const safeName = sanitizePdfFileName(preferredName);
  const stem = safeName.replace(/\.pdf$/i, '');
  for (let attempt = 0; attempt < 20; attempt++) {
    const candidate = attempt === 0 ? `${stem}.pdf` : `${stem}_${attempt + 1}.pdf`;
    const [exists] = await bucket.file(`files/${uid}/${candidate}`).exists();
    if (!exists) return candidate;
  }
  return `${stem}_${Date.now()}.pdf`;
}

export async function POST(request: Request) {
  try {
    const idToken = extractBearerToken(request);
    let authInfo: { uid: string; role: string; email: string | null; emailVerified: boolean };
    try {
      authInfo = await requireAuth(idToken);
    } catch {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Strict security invariant: NEVER auto-verify or claim medical files for an unverified email
    if (!authInfo.email || !authInfo.emailVerified) {
      return NextResponse.json({ claimed: false, reason: 'email_not_verified' });
    }

    const emailLower = normalizeEmail(authInfo.email);
    const preverifyRef = dbAdmin.collection('preverified_emails').doc(emailLower);

    // Quick read first to avoid transaction overhead for the 99% normal logins
    const quickSnap = await preverifyRef.get();
    if (!quickSnap.exists) {
      return NextResponse.json({ claimed: false });
    }

    const quickData = quickSnap.data() || {};
    const quickFiles = Array.isArray(quickData.pendingFiles) ? quickData.pendingFiles : [];
    if (quickData.claimed === true && quickFiles.length === 0) {
      return NextResponse.json({ claimed: false });
    }

    // Acquire atomic short-lived claim lock via Firestore transaction so concurrent tabs never duplicate copies
    const lockResult = await dbAdmin.runTransaction(async (tx) => {
      const snap = await tx.get(preverifyRef);
      if (!snap.exists) {
        return { proceed: false as const, files: [] as PendingFileEntry[], language: 'se-lat' };
      }
      const data = snap.data() || {};
      const files = (Array.isArray(data.pendingFiles) ? data.pendingFiles : []) as PendingFileEntry[];
      if (data.claimed === true && files.length === 0) {
        return { proceed: false as const, files: [] as PendingFileEntry[], language: 'se-lat' };
      }

      const lockAt = data.claimingAt && typeof data.claimingAt.toMillis === 'function'
        ? data.claimingAt.toMillis()
        : 0;
      if (data.claimingInProgress === true && Date.now() - lockAt < CLAIM_LOCK_TTL_MS) {
        return { proceed: false as const, files: [] as PendingFileEntry[], language: 'se-lat' };
      }

      tx.update(preverifyRef, {
        claimingInProgress: true,
        claimingAt: Timestamp.now(),
        claimingByUid: authInfo.uid,
      });

      return {
        proceed: true as const,
        files,
        language: typeof data.language === 'string' ? data.language : 'se-lat',
      };
    });

    if (!lockResult.proceed) {
      return NextResponse.json({ claimed: false });
    }

    try {
      const bucket = storageAdmin.bucket(RESULT_STORAGE_BUCKET);
      let movedCount = 0;
      let hasPapaFile = false;
      const movedEntries: PendingFileEntry[] = [];

      for (const entry of lockResult.files) {
        if (!entry?.storagePath) continue;
        const srcFile = bucket.file(entry.storagePath);
        const [exists] = await srcFile.exists();
        if (!exists) {
          // Already moved on a previous attempt; safe to mark processed
          movedEntries.push(entry);
          continue;
        }

        const resolvedCat = detectResultCategory(entry.fileName || entry.originalName || '', entry.category);
        if (resolvedCat === 'papa') hasPapaFile = true;

        const destFileName = await resolveUniqueDestName(bucket, authInfo.uid, entry.fileName || 'nalaz.pdf');
        const destFile = bucket.file(`files/${authInfo.uid}/${destFileName}`);

        await srcFile.copy(destFile);
        await destFile.setMetadata({
          contentType: 'application/pdf',
          metadata: {
            category: resolvedCat,
            originalName: entry.originalName || entry.fileName || destFileName,
            claimedFromPending: 'true',
            firebaseStorageDownloadTokens: randomUUID(),
          },
        });

        try {
          await srcFile.delete();
        } catch (delErr) {
          console.warn('[claim-pending-results] Could not delete pending file:', entry.storagePath, delErr);
        }

        movedCount += 1;
        movedEntries.push(entry);
      }

      // Upgrade user profile to verified (never demote admin) and add notification
      const userDocRef = dbAdmin.collection('users').doc(authInfo.uid);
      const userSnap = await userDocRef.get();
      if (userSnap.exists) {
        const userData = userSnap.data() || {};
        const updates: Record<string, unknown> = {
          unreadNotifications: FieldValue.increment(1),
        };
        if (userData.role !== 'admin') {
          updates.role = 'verified';
          updates.verificationRequested = false;
        }
        if (movedCount > 0) {
          updates.lastResultUploadedAt = FieldValue.serverTimestamp();
        }
        if (hasPapaFile) {
          updates.lastPapaDate = Timestamp.now();
        }

        const userLang =
          typeof userData.preferredLanguage === 'string' &&
          userData.preferredLanguage in CLAIMED_NOTIFICATION_BY_LANG
            ? userData.preferredLanguage
            : lockResult.language in CLAIMED_NOTIFICATION_BY_LANG
            ? lockResult.language
            : 'se-lat';

        const notifText = (
          CLAIMED_NOTIFICATION_BY_LANG[userLang] || CLAIMED_NOTIFICATION_BY_LANG['se-lat']
        )(movedCount);

        const batch = dbAdmin.batch();
        batch.update(userDocRef, updates);
        batch.set(userDocRef.collection('notifications').doc(), {
          userId: authInfo.uid,
          type: 'new_result',
          text: notifText,
          link: '/my-profile/results',
          createdAt: new Date().toISOString(),
          read: false,
        });
        await batch.commit();
      }

      // Finalize preverified_emails record — preserve any brand-new file uploaded concurrently
      await dbAdmin.runTransaction(async (tx) => {
        const latestSnap = await tx.get(preverifyRef);
        if (!latestSnap.exists) return;
        const latestFiles = (Array.isArray(latestSnap.data()?.pendingFiles)
          ? latestSnap.data()!.pendingFiles
          : []) as PendingFileEntry[];
        const movedPaths = new Set(movedEntries.map((m) => m.storagePath));
        const remainingFiles = latestFiles.filter((f) => !movedPaths.has(f.storagePath));

        tx.update(preverifyRef, {
          claimed: remainingFiles.length === 0,
          claimingInProgress: false,
          claimedByUid: authInfo.uid,
          claimedAt: Timestamp.now(),
          pendingFiles: remainingFiles,
        });
      });

      return NextResponse.json({
        claimed: true,
        filesClaimed: movedCount,
        verified: true,
      });
    } catch (innerErr) {
      // Release lock so next retry can succeed
      await preverifyRef
        .update({ claimingInProgress: false })
        .catch(() => {});
      throw innerErr;
    }
  } catch (error: any) {
    console.error('[api/auth/claim-pending-results] Error:', error);
    return NextResponse.json(
      { claimed: false, error: 'Claim check failed' },
      { status: 500 }
    );
  }
}
