import 'server-only';
import { randomUUID } from 'crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { dbAdmin, storageAdmin } from '@/lib/firebase/admin';
import { findClinicPatientByEmailReadOnly } from '@/lib/firebase/clinic-patients-readonly';
import {
  RESULT_STORAGE_BUCKET,
  detectResultCategory,
  normalizeEmail,
  sanitizePdfFileName,
  type ResultCategoryKey,
} from '@/lib/results/result-utils';
import type { ResultNoteMedication } from '@/types/user';

interface PendingFileEntry {
  storagePath: string;
  fileName: string;
  originalName?: string;
  category?: ResultCategoryKey;
  size?: number;
  uploadedAt?: string;
}

interface PendingNoteEntry {
  pendingNoteId?: string;
  fileNames: string[];
  fileStoragePaths?: string[];
  approvedSummary: string;
  recommendations: string[];
  medications: ResultNoteMedication[];
  doctorNote?: string | null;
  followUpDate?: string | null;
  doctorName: string;
  approvedAt: string;
  source: 'medicinski-analizator' | 'admin-send-result';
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

const CHART_VERIFIED_NOTIFICATION_BY_LANG: Record<string, string> = {
  'se-lat':
    'Pronašli smo Vaš karton u ordinaciji Palmotićeva — Vaš profil je automatski verifikovan! Sada imate pristup svim pogodnostima i sekciji Moji nalazi.',
  se: 'Пронашли смо Ваш картон у ординацији Палмотићева — Ваш профил је аутоматски верификован! Сада имате приступ секцији Моји налази.',
  en: 'We matched your clinic record at Palmotićeva Gynecology Clinic — your profile has been automatically verified! You now have full access to My Results.',
  ru: 'Мы нашли вашу карту в клинике «Палмотичева» — ваш профиль автоматически верифицирован! Теперь вам доступен раздел «Мои анализы».',
};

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

function parseIsoMs(value?: string): number {
  if (!value) return 0;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? 0 : ms;
}

export interface ClaimPendingResult {
  userMissing: boolean;
  claimed: boolean;
  filesClaimed: number;
  notesClaimed: number;
  verified: boolean;
  verifiedByClinicChart: boolean;
  clinicChartId: number | string | null;
}

/**
 * Claims any pending Option B PDF files & doctor notes from `preverified_emails/{email}`
 * and performs read-only clinic chart auto-verification across all verified emails for `uid`.
 *
 * Security & data-safety invariants:
 * - Verifies `users/{uid}` exists BEFORE touching/copying/deleting any pending Storage files.
 * - Maps renamed files strictly by unique `entry.storagePath` (never `entry.fileName`).
 * - Deletes pending notes ONLY after `batch.commit()` writes them to `users/{uid}/resultNotes`,
 *   and NEVER drops unprocessed notes or notes lacking `pendingNoteId`.
 */
export async function claimPendingResultsForEmails(params: {
  uid: string;
  emails: string[];
  checkClinicChart?: boolean;
  sendNotifications?: boolean;
}): Promise<ClaimPendingResult> {
  const { uid, checkClinicChart = true, sendNotifications = true } = params;
  const userDocRef = dbAdmin.collection('users').doc(uid);

  // P0 #2: Check users/{uid} existence BEFORE moving/deleting any pending files or notes
  let userSnap = await userDocRef.get();
  if (!userSnap.exists) {
    return {
      userMissing: true,
      claimed: false,
      filesClaimed: 0,
      notesClaimed: 0,
      verified: false,
      verifiedByClinicChart: false,
      clinicChartId: null,
    };
  }

  const normalizedEmails = Array.from(
    new Set(
      params.emails
        .map((e) => normalizeEmail(e || ''))
        .filter((e) => e.length > 0 && e.includes('@'))
    )
  );

  let claimedAny = false;
  let totalMovedCount = 0;
  let totalNotesClaimed = 0;
  let verifiedByClinicChart = false;
  let linkedClinicChartId: number | string | null =
    (userSnap.data()?.clinicChartId as number | string | null) ?? null;

  const bucket = storageAdmin.bucket(RESULT_STORAGE_BUCKET);

  for (const emailLower of normalizedEmails) {
    const preverifyRef = dbAdmin.collection('preverified_emails').doc(emailLower);

    const quickSnap = await preverifyRef.get();
    const quickData = quickSnap.exists ? quickSnap.data() || {} : null;
    const quickFiles = Array.isArray(quickData?.pendingFiles) ? quickData.pendingFiles : [];
    const quickNotes = Array.isArray(quickData?.pendingNotes) ? quickData.pendingNotes : [];
    const hasPendingWork =
      Boolean(quickData) &&
      (quickData?.claimed !== true || quickFiles.length > 0 || quickNotes.length > 0);

    if (!hasPendingWork) continue;

    const lockResult = await dbAdmin.runTransaction(async (tx) => {
      const snap = await tx.get(preverifyRef);
      if (!snap.exists) {
        return {
          proceed: false as const,
          files: [] as PendingFileEntry[],
          notes: [] as PendingNoteEntry[],
          language: 'se-lat',
        };
      }
      const data = snap.data() || {};
      const files = (Array.isArray(data.pendingFiles) ? data.pendingFiles : []) as PendingFileEntry[];
      const notes = (Array.isArray(data.pendingNotes) ? data.pendingNotes : []) as PendingNoteEntry[];
      if (data.claimed === true && files.length === 0 && notes.length === 0) {
        return {
          proceed: false as const,
          files: [] as PendingFileEntry[],
          notes: [] as PendingNoteEntry[],
          language: 'se-lat',
        };
      }

      const lockAt =
        data.claimingAt && typeof data.claimingAt.toMillis === 'function'
          ? data.claimingAt.toMillis()
          : 0;
      if (data.claimingInProgress === true && Date.now() - lockAt < CLAIM_LOCK_TTL_MS) {
        return {
          proceed: false as const,
          files: [] as PendingFileEntry[],
          notes: [] as PendingNoteEntry[],
          language: 'se-lat',
        };
      }

      tx.update(preverifyRef, {
        claimingInProgress: true,
        claimingAt: Timestamp.now(),
        claimingByUid: uid,
      });

      return {
        proceed: true as const,
        files,
        notes,
        language: typeof data.language === 'string' ? data.language : 'se-lat',
      };
    });

    if (!lockResult.proceed) continue;

    try {
      // Re-verify user doc still exists before copying any files
      userSnap = await userDocRef.get();
      if (!userSnap.exists) {
        await preverifyRef.update({ claimingInProgress: false }).catch(() => {});
        return {
          userMissing: true,
          claimed: claimedAny,
          filesClaimed: totalMovedCount,
          notesClaimed: totalNotesClaimed,
          verified: claimedAny,
          verifiedByClinicChart,
          clinicChartId: linkedClinicChartId,
        };
      }

      let hasPapaFile = false;
      let emailMovedCount = 0;

      // P0 #3: Map renamed destinations strictly by unique `entry.storagePath` (never `entry.fileName`)
      const renamedByStoragePath = new Map<string, string>();
      const movedRecords: Array<{
        entry: PendingFileEntry;
        destFileName: string;
        srcExists: boolean;
        uploadedAtMs: number;
      }> = [];

      for (const entry of lockResult.files) {
        if (!entry?.storagePath) continue;
        const srcFile = bucket.file(entry.storagePath);
        const [exists] = await srcFile.exists();
        if (!exists) {
          movedRecords.push({
            entry,
            destFileName: entry.fileName || 'nalaz.pdf',
            srcExists: false,
            uploadedAtMs: parseIsoMs(entry.uploadedAt),
          });
          continue;
        }

        const resolvedCat = detectResultCategory(
          entry.fileName || entry.originalName || '',
          entry.category
        );
        if (resolvedCat === 'papa') hasPapaFile = true;

        const destFileName = await resolveUniqueDestName(
          bucket,
          uid,
          entry.fileName || 'nalaz.pdf'
        );
        renamedByStoragePath.set(entry.storagePath, destFileName);

        const destFile = bucket.file(`files/${uid}/${destFileName}`);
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

        emailMovedCount += 1;
        movedRecords.push({
          entry,
          destFileName,
          srcExists: true,
          uploadedAtMs: parseIsoMs(entry.uploadedAt),
        });
      }

      const userData = userSnap.data() || {};
      const updates: Record<string, unknown> = {};
      if (sendNotifications) {
        updates.unreadNotifications = FieldValue.increment(1);
      }
      if (userData.role !== 'admin') {
        updates.role = 'verified';
        updates.verificationRequested = false;
      }
      if (emailMovedCount > 0) {
        updates.lastResultUploadedAt = FieldValue.serverTimestamp();
        updates.unreadResultsCount = FieldValue.increment(emailMovedCount);
      }
      if (hasPapaFile) {
        updates.lastPapaDate = Timestamp.now();
      }

      const rawUserLang =
        typeof userData.preferredLanguage === 'string' &&
        userData.preferredLanguage in CLAIMED_NOTIFICATION_BY_LANG
          ? userData.preferredLanguage
          : lockResult.language in CLAIMED_NOTIFICATION_BY_LANG
          ? lockResult.language
          : 'se-lat';
      const userLang = rawUserLang === 'se' ? 'se-lat' : rawUserLang;

      const notifText = (
        CLAIMED_NOTIFICATION_BY_LANG[userLang] || CLAIMED_NOTIFICATION_BY_LANG['se-lat']
      )(emailMovedCount);

      const batch = dbAdmin.batch();
      if (Object.keys(updates).length > 0) {
        batch.update(userDocRef, updates);
      }
      if (sendNotifications) {
        batch.set(userDocRef.collection('notifications').doc(), {
          userId: uid,
          type: 'new_result',
          text: notifText,
          link: '/my-profile/results',
          createdAt: new Date().toISOString(),
          read: false,
        });
      }

      // Track distinct storagePath consumption for legacy notes that lack fileStoragePaths[]
      const consumedLegacyStoragePaths = new Set<string>();
      const candidateWrittenNoteIds: string[] = [];

      for (const note of lockResult.notes) {
        const noteTimeMs = parseIsoMs(note.approvedAt);
        let remappedFileNames: string[] = [];

        if (Array.isArray(note.fileStoragePaths) && note.fileStoragePaths.length > 0) {
          remappedFileNames = note.fileStoragePaths.map((sp, idx) => {
            const mapped = renamedByStoragePath.get(sp);
            if (mapped) return mapped;
            return Array.isArray(note.fileNames) && note.fileNames[idx]
              ? note.fileNames[idx]
              : sp.split('/').pop() || 'nalaz.pdf';
          });
        } else if (Array.isArray(note.fileNames)) {
          remappedFileNames = note.fileNames.map((fn) => {
            const matching = movedRecords.filter(
              (rec) =>
                rec.entry.fileName === fn &&
                renamedByStoragePath.has(rec.entry.storagePath) &&
                !consumedLegacyStoragePaths.has(rec.entry.storagePath)
            );
            if (matching.length === 0) return fn;
            // Pick the moved entry whose upload timestamp is closest to note.approvedAt
            let best = matching[0];
            if (matching.length > 1 && noteTimeMs > 0) {
              let bestDiff = Math.abs(best.uploadedAtMs - noteTimeMs);
              for (let i = 1; i < matching.length; i++) {
                const diff = Math.abs(matching[i].uploadedAtMs - noteTimeMs);
                if (diff < bestDiff) {
                  best = matching[i];
                  bestDiff = diff;
                }
              }
            }
            consumedLegacyStoragePaths.add(best.entry.storagePath);
            return renamedByStoragePath.get(best.entry.storagePath) || fn;
          });
        }

        const {
          pendingNoteId: _omitId,
          fileStoragePaths: _omitPaths,
          ...cleanNote
        } = note;

        batch.set(userDocRef.collection('resultNotes').doc(), {
          ...cleanNote,
          fileNames: remappedFileNames,
        });

        if (typeof note.pendingNoteId === 'string' && note.pendingNoteId.length > 0) {
          candidateWrittenNoteIds.push(note.pendingNoteId);
        }
      }

      // Commit Firestore updates & resultNotes FIRST before deleting source files or pendingNotes
      await batch.commit();

      const writtenNoteIds = new Set<string>(candidateWrittenNoteIds);
      totalMovedCount += emailMovedCount;
      totalNotesClaimed += lockResult.notes.length;
      claimedAny = true;

      // Best-effort cleanup of copied pending_results/ objects after durable Firestore commit
      for (const rec of movedRecords) {
        if (!rec.srcExists) continue;
        try {
          await bucket.file(rec.entry.storagePath).delete();
        } catch (delErr) {
          console.warn(
            '[claim-pending] Could not delete pending file:',
            rec.entry.storagePath,
            delErr
          );
        }
      }

      // Cleanup transaction: remove ONLY moved files (by storagePath) and ONLY notes actually written
      await dbAdmin.runTransaction(async (tx) => {
        const latestSnap = await tx.get(preverifyRef);
        if (!latestSnap.exists) return;
        const latestData = latestSnap.data() || {};
        const latestFiles = (Array.isArray(latestData.pendingFiles)
          ? latestData.pendingFiles
          : []) as PendingFileEntry[];
        const latestNotes = (Array.isArray(latestData.pendingNotes)
          ? latestData.pendingNotes
          : []) as PendingNoteEntry[];

        const movedPaths = new Set(movedRecords.map((m) => m.entry.storagePath));
        const remainingFiles = latestFiles.filter((f) => !movedPaths.has(f.storagePath));
        // Strictly remove ONLY notes with a pendingNoteId that was actually written to resultNotes
        // (NEVER delete unprocessed notes or notes without pendingNoteId)
        const remainingNotes = latestNotes.filter(
          (n) => !(typeof n.pendingNoteId === 'string' && writtenNoteIds.has(n.pendingNoteId))
        );

        tx.update(preverifyRef, {
          claimed: remainingFiles.length === 0 && remainingNotes.length === 0,
          claimingInProgress: false,
          claimedByUid: uid,
          claimedAt: Timestamp.now(),
          pendingFiles: remainingFiles,
          pendingNotes: remainingNotes,
        });
      });
    } catch (innerErr) {
      await preverifyRef.update({ claimingInProgress: false }).catch(() => {});
      throw innerErr;
    }
  }

  // Strictly READ-ONLY cross-reference against the 19.976 live clinic charts (`(default)/patients`)
  if (checkClinicChart && normalizedEmails.length > 0) {
    try {
      userSnap = await userDocRef.get();
      if (userSnap.exists) {
        const userData = userSnap.data() || {};
        const needsVerify = userData.role === 'authenticated' || !userData.role;
        const needsChartLink = !userData.clinicChartId;

        if (needsVerify || needsChartLink) {
          for (const emailLower of normalizedEmails) {
            const clinicChart = await findClinicPatientByEmailReadOnly(emailLower);
            if (!clinicChart) continue;

            linkedClinicChartId = clinicChart.chartId;
            if (needsVerify) {
              const rawUserLang =
                typeof userData.preferredLanguage === 'string' &&
                userData.preferredLanguage in CHART_VERIFIED_NOTIFICATION_BY_LANG
                  ? userData.preferredLanguage
                  : 'se-lat';
              const userLang = rawUserLang === 'se' ? 'se-lat' : rawUserLang;

              const batch = dbAdmin.batch();
              const chartUpdates: Record<string, unknown> = {
                role: 'verified',
                verificationRequested: false,
                clinicChartId: clinicChart.chartId,
              };
              if (sendNotifications) {
                chartUpdates.unreadNotifications = FieldValue.increment(1);
                batch.set(userDocRef.collection('notifications').doc(), {
                  userId: uid,
                  type: 'welcome',
                  text:
                    CHART_VERIFIED_NOTIFICATION_BY_LANG[userLang] ||
                    CHART_VERIFIED_NOTIFICATION_BY_LANG['se-lat'],
                  link: '/my-profile/results',
                  createdAt: new Date().toISOString(),
                  read: false,
                });
              }
              batch.update(userDocRef, chartUpdates);
              await batch.commit();
              verifiedByClinicChart = true;
            } else if (needsChartLink) {
              await userDocRef.update({ clinicChartId: clinicChart.chartId });
            }
            break;
          }
        }
      }
    } catch (chartErr) {
      console.warn('[claim-pending] Clinic chart read-only verification skipped:', chartErr);
    }
  }

  return {
    userMissing: false,
    claimed: claimedAny,
    filesClaimed: totalMovedCount,
    notesClaimed: totalNotesClaimed,
    verified: claimedAny || verifiedByClinicChart,
    verifiedByClinicChart,
    clinicChartId: linkedClinicChartId,
  };
}
