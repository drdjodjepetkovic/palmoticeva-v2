import 'server-only';
import { randomUUID } from 'crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { authAdmin, dbAdmin, messagingAdmin, storageAdmin } from '@/lib/firebase/admin';
import {
  isResultsMailerConfigured,
  sendResultsEmail,
  type ResultsEmailAttachment,
  type ResultsEmailLanguage,
} from '@/lib/email/results-mailer';
import {
  RESULT_STORAGE_BUCKET,
  detectResultCategory,
  getBelgradeDateSlug,
  hashEmailForStorage,
  normalizeEmail,
  sanitizePdfFileName,
  type ResultCategoryKey,
  type UploadCategoryChoice,
} from '@/lib/results/result-utils';
import type { ResultNoteMedication } from '@/types/user';

const ALLOWED_LANGUAGES = new Set<ResultsEmailLanguage>(['se-lat', 'se', 'en', 'ru']);

export interface ApprovedNoteInput {
  approvedSummary?: string;
  recommendations?: string[];
  medications?: Array<ResultNoteMedication | string>;
  doctorNote?: string | null;
  followUpDate?: string | null;
  doctorName?: string;
}

export interface PreparedPdfInput {
  originalName: string;
  buffer: Buffer;
  category?: ResultCategoryKey;
}

export interface DeliverPatientResultInput {
  actorUid: string;
  actorEmail: string | null;
  source: 'medicinski-analizator' | 'admin-send-result';
  recipientEmailRaw: string;
  recipientName?: string | null;
  targetUid?: string | null;
  categoryChoice: UploadCategoryChoice;
  language: ResultsEmailLanguage;
  languageExplicit?: boolean;
  files: PreparedPdfInput[];
  approvedNote?: ApprovedNoteInput | null;
  sendEmail: boolean;
  sendPush: boolean;
}

export interface DeliverPatientResultOutput {
  logId: string;
  deliveryMode: 'portal_and_email' | 'preupload_and_email';
  targetUid: string | null;
  recipientEmail: string;
  recipientName: string | null;
  fileNames: string[];
  categories: ResultCategoryKey[];
  autoVerified: boolean;
  papaDateUpdated: boolean;
  noteSaved: boolean;
  pushSentCount: number;
  emailStatus: 'sent' | 'skipped' | 'not_configured' | 'failed';
  emailError: string | null;
}

const NEW_RESULT_NOTIFICATION_TEXT: Record<
  ResultsEmailLanguage,
  (count: number, hasNote: boolean) => string
> = {
  'se-lat': (c, hasNote) =>
    hasNote
      ? c > 1
        ? `Stigli su novi nalazi (${c} PDF dokumenta) i preporuka lekara iz ordinacije Palmotićeva. Otvorite ih u sekciji Moji nalazi.`
        : 'Stigao je novi nalaz sa preporukom lekara iz ordinacije Palmotićeva. Otvorite ga u sekciji Moji nalazi.'
      : c > 1
      ? `Stigli su novi nalazi (${c} PDF dokumenta) iz ordinacije Palmotićeva. Otvorite ih u sekciji Moji nalazi.`
      : 'Stigao je novi nalaz iz ordinacije Palmotićeva. Možete ga otvoriti u sekciji Moji nalazi.',
  se: (c, hasNote) =>
    hasNote
      ? c > 1
        ? `Стигли су нови налази (${c} PDF документа) и препорука лекара из ординације Палмотићева. Отворите их у секцији Моји налази.`
        : 'Стигао је нови налаз са препоруком лекара из ординације Палмотићева. Отворите га у секцији Моји налази.'
      : c > 1
      ? `Стигли су нови налази (${c} PDF документа) из ординације Палмотићева. Отворите их у секцији Моји налази.`
      : 'Стигао је нови налаз из ординације Палмотићева. Можете га отворити у секцији Моји налази.',
  en: (c, hasNote) =>
    hasNote
      ? c > 1
        ? `New medical reports (${c} PDF files) and your doctor's recommendations from Palmotićeva Clinic are ready in My Results.`
        : "A new medical report and your doctor's recommendations from Palmotićeva Clinic are ready in My Results."
      : c > 1
      ? `New medical reports (${c} PDF files) from Palmotićeva Clinic are ready in My Results.`
      : 'A new medical report from Palmotićeva Clinic is ready in My Results.',
  ru: (c, hasNote) =>
    hasNote
      ? c > 1
        ? `Новые результаты анализов (${c} PDF-файла) и рекомендации врача из клиники «Палмотичева» доступны в разделе «Мои анализы».`
        : 'Новый результат анализа и рекомендации врача из клиники «Палмотичева» доступны в разделе «Мои анализы».'
      : c > 1
      ? `Новые результаты анализов (${c} PDF-файла) из клиники «Палмотичева» доступны в разделе «Мои анализы».`
      : 'Новый результат анализа из клиники «Палмотичева» доступен в разделе «Мои анализы».',
};

// Always discreet — NEVER includes diagnosis, medication names, or sensitive details on lock screen
const DISCREET_PUSH_COPY: Record<ResultsEmailLanguage, { title: string; body: string }> = {
  'se-lat': {
    title: 'Palm + · Novi nalaz',
    body: 'Vaš novi nalaz iz ordinacije Palmotićeva je spreman u aplikaciji.',
  },
  se: {
    title: 'Palm + · Нови налаз',
    body: 'Ваш нови налаз из ординације Палмотићева је спреман у апликацији.',
  },
  en: {
    title: 'Palm + · New report',
    body: 'Your new medical report from Palmotićeva Clinic is ready in the app.',
  },
  ru: {
    title: 'Palm + · Новый результат',
    body: 'Ваш новый результат анализа из клиники «Палмотичева» готов в приложении.',
  },
};

function sanitizeApprovedNote(
  raw: ApprovedNoteInput | null | undefined,
  fileNames: string[],
  source: 'medicinski-analizator' | 'admin-send-result'
) {
  if (!raw) return null;
  const approvedSummary = String(raw.approvedSummary || '').trim().slice(0, 4000);
  const recommendations = Array.isArray(raw.recommendations)
    ? raw.recommendations
        .map((r) => String(r || '').trim())
        .filter(Boolean)
        .slice(0, 20)
    : [];
  const medications: ResultNoteMedication[] = Array.isArray(raw.medications)
    ? raw.medications
        .map((m) => {
          if (typeof m === 'string') {
            const name = m.trim();
            return name ? { name } : null;
          }
          if (m && typeof m === 'object' && typeof m.name === 'string' && m.name.trim()) {
            const dosage = typeof m.dosage === 'string' ? m.dosage.trim() : '';
            return dosage ? { name: m.name.trim(), dosage } : { name: m.name.trim() };
          }
          return null;
        })
        .filter((m): m is ResultNoteMedication => m !== null)
        .slice(0, 20)
    : [];
  const doctorNote = raw.doctorNote ? String(raw.doctorNote).trim().slice(0, 2000) : null;
  const followUpDate = raw.followUpDate ? String(raw.followUpDate).trim().slice(0, 60) : null;
  const doctorName =
    String(raw.doctorName || '').trim().slice(0, 120) || 'Ginekološka ordinacija Palmotićeva';

  const hasAnyContent =
    Boolean(approvedSummary) ||
    recommendations.length > 0 ||
    medications.length > 0 ||
    Boolean(doctorNote) ||
    Boolean(followUpDate);

  if (!hasAnyContent) return null;

  return {
    fileNames,
    approvedSummary,
    recommendations,
    medications,
    doctorNote,
    followUpDate,
    doctorName,
    approvedAt: new Date().toISOString(),
    source,
  };
}

async function resolveUniqueUserStorageFileName(
  bucket: ReturnType<typeof storageAdmin.bucket>,
  uid: string,
  baseSafeName: string
): Promise<string> {
  const datePrefix = getBelgradeDateSlug();
  const hasDatePrefix = /^\d{4}-\d{2}-\d{2}[_-]/.test(baseSafeName);
  const initialName = hasDatePrefix ? baseSafeName : `${datePrefix}_${baseSafeName}`;
  const stem = initialName.replace(/\.pdf$/i, '');

  for (let attempt = 0; attempt < 20; attempt++) {
    const candidate = attempt === 0 ? `${stem}.pdf` : `${stem}_${attempt + 1}.pdf`;
    const [exists] = await bucket.file(`files/${uid}/${candidate}`).exists();
    if (!exists) return candidate;
  }

  return `${stem}_${Date.now()}.pdf`;
}

async function resolveExistingPatient(
  targetUid: string | null,
  emailLower: string
): Promise<{ uid: string; data: Record<string, unknown> } | null> {
  // 1. If a targetUid was supplied, strictly verify ownership via Firebase Auth email
  //    OR server-only users/{uid}.linkedEmails[] (prevents P0 PHI hijacking).
  if (targetUid) {
    try {
      const [authUser, snap] = await Promise.all([
        authAdmin.getUser(targetUid).catch(() => null),
        dbAdmin.collection('users').doc(targetUid).get(),
      ]);
      if (snap.exists) {
        const userData = (snap.data() || {}) as Record<string, unknown>;
        const authEmailLower =
          typeof authUser?.email === 'string' ? normalizeEmail(authUser.email) : '';
        const linkedList = Array.isArray(userData.linkedEmails)
          ? userData.linkedEmails
              .filter((e): e is string => typeof e === 'string')
              .map((e) => normalizeEmail(e))
          : [];
        if (authEmailLower === emailLower || linkedList.includes(emailLower)) {
          return { uid: snap.id, data: userData };
        }
        console.warn(
          '[deliver-result] Ignoring targetUid mismatch for recipient email:',
          targetUid
        );
      }
    } catch (err) {
      console.warn('[deliver-result] Failed to verify targetUid ownership:', targetUid, err);
    }
  }

  // 2. ALWAYS first resolve via authoritative Firebase Auth email (never unverified users.email)
  try {
    const authUser = await authAdmin.getUserByEmail(emailLower);
    if (authUser?.uid) {
      const snap = await dbAdmin.collection('users').doc(authUser.uid).get();
      if (snap.exists) {
        return { uid: snap.id, data: (snap.data() || {}) as Record<string, unknown> };
      }
    }
  } catch {
    // auth/user-not-found is expected for patients without a Palm+ account yet
  }

  // 3. Second check server-only verified linkedEmails[] (populated via 6-digit OTP challenge)
  try {
    const linkedSnap = await dbAdmin
      .collection('users')
      .where('linkedEmails', 'array-contains', emailLower)
      .limit(1)
      .get();
    if (!linkedSnap.empty) {
      const docSnap = linkedSnap.docs[0];
      return { uid: docSnap.id, data: (docSnap.data() || {}) as Record<string, unknown> };
    }
  } catch (err) {
    console.warn('[deliver-result] linkedEmails lookup warning:', err);
  }

  return null;
}

/**
 * Optional email delivery via the already-connected Gmail OAuth inside Medicinski Analizator
 * when SMTP App Password is not configured on Palm+.
 */
async function trySendEmailViaAnalyzerBridge(params: {
  to: string;
  patientName: string | null;
  language: ResultsEmailLanguage;
  isPreRegistered: boolean;
  attachments: ResultsEmailAttachment[];
  approvedNote: ReturnType<typeof sanitizeApprovedNote>;
}): Promise<{ attempted: boolean; sent: boolean; status: 'sent' | 'failed'; error?: string }> {
  const analyzerUrl = (process.env.ANALYZER_BRIDGE_URL || '').trim().replace(/\/+$/, '');
  const bridgeSecret = (process.env.PALM_BRIDGE_SECRET || '').trim();
  if (!analyzerUrl || !bridgeSecret) {
    return { attempted: false, sent: false, status: 'failed' };
  }

  try {
    const response = await fetch(`${analyzerUrl}/api/bridge/send-email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Palm-Bridge-Secret': bridgeSecret,
      },
      body: JSON.stringify({
        to: params.to,
        patientName: params.patientName,
        language: params.language,
        isPreRegistered: params.isPreRegistered,
        approvedNote: params.approvedNote,
        attachments: params.attachments.map((a) => ({
          filename: a.filename,
          contentBase64: a.content.toString('base64'),
        })),
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.success) {
      return {
        attempted: true,
        sent: false,
        status: 'failed',
        error: data.error || `Analyzer Gmail bridge HTTP ${response.status}`,
      };
    }
    return { attempted: true, sent: true, status: 'sent' };
  } catch (err: any) {
    return {
      attempted: true,
      sent: false,
      status: 'failed',
      error: err?.message || 'Analyzer Gmail bridge nedostupan.',
    };
  }
}

export async function deliverPatientResult(
  input: DeliverPatientResultInput
): Promise<DeliverPatientResultOutput> {
  const recipientEmail = normalizeEmail(input.recipientEmailRaw);
  const prepared = input.files.map((f) => {
    const safeName = sanitizePdfFileName(f.originalName);
    const resolvedCategory: ResultCategoryKey =
      f.category ||
      (input.categoryChoice === 'auto'
        ? detectResultCategory(f.originalName)
        : input.categoryChoice);
    return {
      originalName: f.originalName,
      safeName,
      buffer: f.buffer,
      size: f.buffer.length,
      category: resolvedCategory,
    };
  });

  const totalBytes = prepared.reduce((sum, f) => sum + f.size, 0);

  const existingPatient = await resolveExistingPatient(
    input.targetUid || null,
    recipientEmail
  );

  const bucket = storageAdmin.bucket(RESULT_STORAGE_BUCKET);
  const emailAttachments: ResultsEmailAttachment[] = [];
  const uploadedFileNames: string[] = [];
  const uploadedCategories: ResultCategoryKey[] = [];

  let autoVerified = false;
  let papaDateUpdated = false;
  let noteSaved = false;
  let pushSentCount = 0;
  let targetUid: string | null = null;
  let effectivePatientName = (input.recipientName || '').trim();
  let effectiveLang: ResultsEmailLanguage =
    ALLOWED_LANGUAGES.has(input.language) && input.language !== 'se'
      ? input.language
      : 'se-lat';

  if (existingPatient) {
    targetUid = existingPatient.uid;
    const profile = existingPatient.data;
    if (!effectivePatientName && typeof profile.displayName === 'string') {
      effectivePatientName = profile.displayName;
    }
    const userPrefLang = profile.preferredLanguage as ResultsEmailLanguage | undefined;
    if (userPrefLang && ALLOWED_LANGUAGES.has(userPrefLang) && !input.languageExplicit) {
      effectiveLang = userPrefLang === 'se' ? 'se-lat' : userPrefLang;
    }

    // 1. Upload PDF(s) to files/{uid}/{uniqueName}
    for (const item of prepared) {
      const finalName = await resolveUniqueUserStorageFileName(bucket, targetUid, item.safeName);
      const destPath = `files/${targetUid}/${finalName}`;
      const downloadToken = randomUUID();

      await bucket.file(destPath).save(item.buffer, {
        resumable: false,
        metadata: {
          contentType: 'application/pdf',
          metadata: {
            category: item.category,
            originalName: item.originalName,
            uploadedBy: input.actorUid,
            source: input.source,
            firebaseStorageDownloadTokens: downloadToken,
          },
        },
      });

      uploadedFileNames.push(finalName);
      uploadedCategories.push(item.category);
      emailAttachments.push({ filename: finalName, content: item.buffer });
    }

    const sanitizedNote = sanitizeApprovedNote(input.approvedNote, uploadedFileNames, input.source);

    // 2. Auto-verify, save approved doctor note, update PAPA date if PAPA, write notification
    const userDocRef = dbAdmin.collection('users').doc(targetUid);
    const updates: Record<string, unknown> = {
      lastResultUploadedAt: FieldValue.serverTimestamp(),
      unreadNotifications: FieldValue.increment(1),
    };
    if (uploadedFileNames.length > 0) {
      updates.unreadResultsCount = FieldValue.increment(uploadedFileNames.length);
    }

    const existingRole = typeof profile.role === 'string' ? profile.role : 'authenticated';
    if (existingRole !== 'admin' && existingRole !== 'verified') {
      updates.role = 'verified';
      updates.verificationRequested = false;
      autoVerified = true;
    } else if (existingRole === 'verified' && profile.verificationRequested) {
      updates.verificationRequested = false;
    }

    if (uploadedCategories.includes('papa')) {
      updates.lastPapaDate = Timestamp.now();
      papaDateUpdated = true;
    }

    const notifTextFn =
      NEW_RESULT_NOTIFICATION_TEXT[effectiveLang] || NEW_RESULT_NOTIFICATION_TEXT['se-lat'];
    const notifRef = userDocRef.collection('notifications').doc();

    const batch = dbAdmin.batch();
    batch.update(userDocRef, updates);
    batch.set(notifRef, {
      userId: targetUid,
      type: 'new_result',
      text: notifTextFn(uploadedFileNames.length, Boolean(sanitizedNote)),
      link: '/my-profile/results',
      createdAt: new Date().toISOString(),
      read: false,
    });

    if (sanitizedNote) {
      const noteRef = userDocRef.collection('resultNotes').doc();
      batch.set(noteRef, sanitizedNote);
      noteSaved = true;
    }

    await batch.commit();

    // 3. Discreet Web Push
    if (input.sendPush) {
      try {
        const tokenSet = new Set<string>();
        if (typeof profile.fcmToken === 'string' && profile.fcmToken.trim()) {
          tokenSet.add(profile.fcmToken.trim());
        }
        if (Array.isArray(profile.fcmTokens)) {
          for (const tok of profile.fcmTokens) {
            if (typeof tok === 'string' && tok.trim()) tokenSet.add(tok.trim());
          }
        }

        const tokens = Array.from(tokenSet);
        if (tokens.length > 0) {
          const pushCopy = DISCREET_PUSH_COPY[effectiveLang] || DISCREET_PUSH_COPY['se-lat'];
          const tag = `palm-result-${Date.now()}`;
          const messages = tokens.map((token) => ({
            token,
            data: {
              title: pushCopy.title,
              body: pushCopy.body,
              link: `/${effectiveLang}/my-profile/results`,
              tag,
            },
            webpush: {
              headers: {
                Urgency: 'high',
                TTL: '86400',
              },
            },
          }));

          const sendRes = await messagingAdmin.sendEach(messages);
          pushSentCount = sendRes.successCount;

          const deadTokens: string[] = [];
          sendRes.responses.forEach((resp, idx) => {
            if (!resp.success) {
              const code = resp.error?.code || '';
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
            await userDocRef.update({
              fcmTokens: remaining,
              fcmToken: remaining[0] || null,
            });
          }
        }
      } catch (pushErr) {
        console.error('[deliver-result] Web push warning:', pushErr);
      }
    }
  } else {
    // Option B: Patient does NOT have a Palm+ account yet -> private pre-upload + pending note
    const emailHash = hashEmailForStorage(recipientEmail);
    const datePrefix = getBelgradeDateSlug();
    const pendingRecords: Array<{
      storagePath: string;
      fileName: string;
      originalName: string;
      category: ResultCategoryKey;
      size: number;
      uploadedAt: string;
    }> = [];

    const nowIso = new Date().toISOString();
    const batchStamp = Date.now();

    for (let i = 0; i < prepared.length; i++) {
      const item = prepared[i];
      const hasDatePrefix = /^\d{4}-\d{2}-\d{2}[_-]/.test(item.safeName);
      const displayFileName = hasDatePrefix ? item.safeName : `${datePrefix}_${item.safeName}`;
      const storagePath = `pending_results/${emailHash}/${batchStamp}_${i}_${displayFileName}`;

      await bucket.file(storagePath).save(item.buffer, {
        resumable: false,
        metadata: {
          contentType: 'application/pdf',
          metadata: {
            category: item.category,
            originalName: item.originalName,
            targetEmail: recipientEmail,
            uploadedBy: input.actorUid,
            source: input.source,
          },
        },
      });

      pendingRecords.push({
        storagePath,
        fileName: displayFileName,
        originalName: item.originalName,
        category: item.category,
        size: item.size,
        uploadedAt: nowIso,
      });

      uploadedFileNames.push(displayFileName);
      uploadedCategories.push(item.category);
      emailAttachments.push({ filename: displayFileName, content: item.buffer });
    }

    const sanitizedNote = sanitizeApprovedNote(input.approvedNote, uploadedFileNames, input.source);
    const preverifyRef = dbAdmin.collection('preverified_emails').doc(recipientEmail);
    const preverifyPayload: Record<string, unknown> = {
      email: recipientEmail,
      language: effectiveLang,
      claimed: false,
      pendingFiles: FieldValue.arrayUnion(...pendingRecords),
      updatedAt: Timestamp.now(),
      createdBy: input.actorUid,
    };
    if (effectivePatientName) {
      preverifyPayload.patientName = effectivePatientName;
    }
    if (sanitizedNote) {
      preverifyPayload.pendingNotes = FieldValue.arrayUnion({
        ...sanitizedNote,
        fileStoragePaths: pendingRecords.map((r) => r.storagePath),
        pendingNoteId: randomUUID(),
      });
      noteSaved = true;
    }
    await preverifyRef.set(preverifyPayload, { merge: true });
  }

  // 4. Email delivery (skipped when called from Medicinski Analizator because Analizator already sent Gmail)
  const sanitizedNoteForEmail = sanitizeApprovedNote(
    input.approvedNote,
    uploadedFileNames,
    input.source
  );
  let emailStatus: 'sent' | 'skipped' | 'not_configured' | 'failed' = 'skipped';
  let emailError: string | null = null;
  let emailMessageId: string | null = null;

  if (input.sendEmail) {
    // Prefer Analyzer Gmail bridge (ordinacija@palmoticeva.com) if configured, otherwise fallback to direct SMTP
    const bridgeAttempt = await trySendEmailViaAnalyzerBridge({
      to: recipientEmail,
      patientName: effectivePatientName || null,
      language: effectiveLang,
      isPreRegistered: !existingPatient,
      attachments: emailAttachments,
      approvedNote: sanitizedNoteForEmail,
    });

    if (bridgeAttempt.attempted && bridgeAttempt.sent) {
      emailStatus = 'sent';
      emailError = null;
    } else if (bridgeAttempt.attempted && !bridgeAttempt.sent) {
      if (isResultsMailerConfigured()) {
        console.warn(
          '[deliver-result] Analyzer bridge failed, falling back to SMTP:',
          bridgeAttempt.error
        );
        const mailRes = await sendResultsEmail({
          to: recipientEmail,
          patientName: effectivePatientName || null,
          language: effectiveLang,
          attachments: emailAttachments,
          isPreRegistered: !existingPatient,
          approvedNote: sanitizedNoteForEmail,
        });
        emailStatus = mailRes.status;
        emailError = mailRes.sent ? null : mailRes.error || bridgeAttempt.error || null;
        emailMessageId = mailRes.messageId || null;
      } else {
        emailStatus = bridgeAttempt.status;
        emailError = bridgeAttempt.error || null;
      }
    } else {
      const mailRes = await sendResultsEmail({
        to: recipientEmail,
        patientName: effectivePatientName || null,
        language: effectiveLang,
        attachments: emailAttachments,
        isPreRegistered: !existingPatient,
        approvedNote: sanitizedNoteForEmail,
      });
      emailStatus = mailRes.status;
      emailError = mailRes.error || null;
      emailMessageId = mailRes.messageId || null;
    }
  } else if (input.source === 'medicinski-analizator') {
    // Email was sent by Medicinski Analizator right before invoking the bridge
    emailStatus = 'sent';
  }

  // 5. Write server-only audit log
  const deliveryMode = existingPatient ? 'portal_and_email' : 'preupload_and_email';
  const logRef = dbAdmin.collection('sent_results_log').doc();
  await logRef.set({
    sentAt: Timestamp.now(),
    sentByUid: input.actorUid,
    sentByEmail: input.actorEmail,
    source: input.source,
    recipientEmail,
    recipientName: effectivePatientName || null,
    targetUid,
    deliveryMode,
    fileNames: uploadedFileNames,
    categories: uploadedCategories,
    totalBytes,
    autoVerified,
    papaDateUpdated,
    noteSaved,
    pushSentCount,
    emailStatus,
    emailError,
    emailMessageId,
    language: effectiveLang,
  });

  return {
    logId: logRef.id,
    deliveryMode,
    targetUid,
    recipientEmail,
    recipientName: effectivePatientName || null,
    fileNames: uploadedFileNames,
    categories: uploadedCategories,
    autoVerified,
    papaDateUpdated,
    noteSaved,
    pushSentCount,
    emailStatus,
    emailError,
  };
}
