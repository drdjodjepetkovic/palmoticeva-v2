import { randomUUID } from 'crypto';
import { NextResponse } from 'next/server';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { authAdmin, dbAdmin, messagingAdmin, storageAdmin } from '@/lib/firebase/admin';
import { requireAdmin } from '@/lib/auth/server-auth';
import {
  sendResultsEmail,
  type ResultsEmailLanguage,
  type ResultsEmailAttachment,
} from '@/lib/email/results-mailer';
import {
  RESULT_STORAGE_BUCKET,
  MAX_RESULT_FILES_PER_SEND,
  MAX_SINGLE_PDF_BYTES,
  MAX_TOTAL_PDF_BYTES,
  detectResultCategory,
  getBelgradeDateSlug,
  hasPdfMagicBytes,
  hashEmailForStorage,
  normalizeEmail,
  sanitizePdfFileName,
  type ResultCategoryKey,
  type UploadCategoryChoice,
} from '@/lib/results/result-utils';

export const runtime = 'nodejs';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const ALLOWED_CATEGORIES = new Set<UploadCategoryChoice>([
  'auto',
  'papa',
  'ultrazvuk',
  'brisevi',
  'hp',
  'ostalo',
]);

const ALLOWED_LANGUAGES = new Set<ResultsEmailLanguage>(['se-lat', 'se', 'en', 'ru']);

const NEW_RESULT_NOTIFICATION_TEXT: Record<ResultsEmailLanguage, (count: number) => string> = {
  'se-lat': (c) =>
    c > 1
      ? `Stigli su novi nalazi (${c} PDF dokumenta) iz ordinacije Palmotićeva. Otvorite ih u sekciji Moji nalazi.`
      : 'Stigao je novi nalaz iz ordinacije Palmotićeva. Možete ga otvoriti u sekciji Moji nalazi.',
  se: (c) =>
    c > 1
      ? `Стигли су нови налази (${c} PDF документа) из ординације Палмотићева. Отворите их у секцији Моји налази.`
      : 'Стигао је нови налаз из ординације Палмотићева. Можете га отворити у секцији Моји налази.',
  en: (c) =>
    c > 1
      ? `New medical reports (${c} PDF files) from Palmotićeva Clinic are ready in My Results.`
      : 'A new medical report from Palmotićeva Clinic is ready in My Results.',
  ru: (c) =>
    c > 1
      ? `Новые результаты анализов (${c} PDF-файла) из клиники «Палмотичева» доступны в разделе «Мои анализы».`
      : 'Новый результат анализа из клиники «Палмотичева» доступен в разделе «Мои анализы».',
};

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

function extractBearerToken(request: Request): string | undefined {
  const authHeader = request.headers.get('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return undefined;
  return authHeader.slice(7).trim() || undefined;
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
  emailLower: string,
  emailRaw: string
): Promise<{ uid: string; data: Record<string, unknown> } | null> {
  if (targetUid) {
    const snap = await dbAdmin.collection('users').doc(targetUid).get();
    if (snap.exists) {
      return { uid: snap.id, data: (snap.data() || {}) as Record<string, unknown> };
    }
  }

  // Exact match on normalized lowercase email
  const lowerSnap = await dbAdmin
    .collection('users')
    .where('email', '==', emailLower)
    .limit(1)
    .get();
  if (!lowerSnap.empty) {
    const docSnap = lowerSnap.docs[0];
    return { uid: docSnap.id, data: (docSnap.data() || {}) as Record<string, unknown> };
  }

  // Match on raw casing if different
  if (emailRaw && emailRaw !== emailLower) {
    const rawSnap = await dbAdmin
      .collection('users')
      .where('email', '==', emailRaw)
      .limit(1)
      .get();
    if (!rawSnap.empty) {
      const docSnap = rawSnap.docs[0];
      return { uid: docSnap.id, data: (docSnap.data() || {}) as Record<string, unknown> };
    }
  }

  // Fallback via Firebase Auth (case-insensitive email lookup)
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

  return null;
}

export async function POST(request: Request) {
  try {
    const idToken = extractBearerToken(request);
    let adminInfo: { uid: string; email: string | null };
    try {
      adminInfo = await requireAdmin(idToken);
    } catch (authErr: any) {
      const msg = authErr?.message || 'Unauthorized';
      const status = msg.startsWith('Forbidden') ? 403 : 401;
      return NextResponse.json({ error: msg }, { status });
    }

    const formData = await request.formData();

    const recipientEmailRaw = String(formData.get('recipientEmail') || '').trim();
    const recipientEmail = normalizeEmail(recipientEmailRaw);
    const recipientName = String(formData.get('recipientName') || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 120);
    const targetUidRaw = String(formData.get('targetUid') || '').trim();
    const categoryRaw = String(formData.get('category') || 'auto').trim() as UploadCategoryChoice;
    const languageRaw = String(formData.get('language') || 'se-lat').trim() as ResultsEmailLanguage;
    const sendEmail = String(formData.get('sendEmail') ?? 'true') !== 'false';
    const sendPush = String(formData.get('sendPush') ?? 'true') !== 'false';

    if (!recipientEmail || !EMAIL_REGEX.test(recipientEmail)) {
      return NextResponse.json(
        { error: 'Unesite ispravnu email adresu pacijentkinje.' },
        { status: 400 }
      );
    }

    const categoryChoice: UploadCategoryChoice = ALLOWED_CATEGORIES.has(categoryRaw)
      ? categoryRaw
      : 'auto';
    const emailLanguage: ResultsEmailLanguage = ALLOWED_LANGUAGES.has(languageRaw)
      ? languageRaw
      : 'se-lat';

    const rawFiles = formData
      .getAll('files')
      .filter((entry): entry is File => entry instanceof File && entry.size > 0);

    if (rawFiles.length === 0) {
      return NextResponse.json(
        { error: 'Dodajte bar jedan PDF nalaz pre slanja.' },
        { status: 400 }
      );
    }

    if (rawFiles.length > MAX_RESULT_FILES_PER_SEND) {
      return NextResponse.json(
        { error: `Možete poslati najviše ${MAX_RESULT_FILES_PER_SEND} PDF dokumenata odjednom.` },
        { status: 400 }
      );
    }

    let totalBytes = 0;
    const preparedFiles: Array<{
      originalName: string;
      safeName: string;
      buffer: Buffer;
      size: number;
      category: ResultCategoryKey;
    }> = [];

    for (const file of rawFiles) {
      if (file.size > MAX_SINGLE_PDF_BYTES) {
        return NextResponse.json(
          {
            error: `Fajl „${file.name}“ prelazi maksimalnih 15 MB po dokumentu.`,
          },
          { status: 400 }
        );
      }

      totalBytes += file.size;
      if (totalBytes > MAX_TOTAL_PDF_BYTES) {
        return NextResponse.json(
          {
            error: 'Ukupna veličina priloga prelazi 18 MB (limit za email dostavu). Pošaljite fajlove u dve poruke.',
          },
          { status: 400 }
        );
      }

      const nameLooksPdf = file.name.toLowerCase().endsWith('.pdf');
      const mimeLooksPdf = !file.type || file.type === 'application/pdf' || file.type === 'application/octet-stream';
      if (!nameLooksPdf && file.type !== 'application/pdf') {
        return NextResponse.json(
          { error: `Fajl „${file.name}“ nije PDF dokument. Dozvoljeni su samo PDF fajlovi.` },
          { status: 400 }
        );
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      if (!mimeLooksPdf || !hasPdfMagicBytes(buffer)) {
        return NextResponse.json(
          { error: `Fajl „${file.name}“ nije validan PDF sadržaj (oštećen ili pogrešan format).` },
          { status: 400 }
        );
      }

      const safeName = sanitizePdfFileName(file.name);
      const resolvedCategory: ResultCategoryKey =
        categoryChoice === 'auto' ? detectResultCategory(file.name) : categoryChoice;

      preparedFiles.push({
        originalName: file.name,
        safeName,
        buffer,
        size: buffer.length,
        category: resolvedCategory,
      });
    }

    const existingPatient = await resolveExistingPatient(
      targetUidRaw || null,
      recipientEmail,
      recipientEmailRaw
    );

    const bucket = storageAdmin.bucket(RESULT_STORAGE_BUCKET);
    const emailAttachments: ResultsEmailAttachment[] = [];
    const uploadedFileNames: string[] = [];
    const uploadedCategories: ResultCategoryKey[] = [];

    let autoVerified = false;
    let papaDateUpdated = false;
    let pushSentCount = 0;
    let targetUid: string | null = null;
    let effectivePatientName = recipientName;
    let effectiveLang: ResultsEmailLanguage = emailLanguage;

    if (existingPatient) {
      targetUid = existingPatient.uid;
      const profile = existingPatient.data;
      if (!effectivePatientName && typeof profile.displayName === 'string') {
        effectivePatientName = profile.displayName;
      }
      const userPrefLang = profile.preferredLanguage as ResultsEmailLanguage | undefined;
      if (userPrefLang && ALLOWED_LANGUAGES.has(userPrefLang) && !formData.get('language')) {
        effectiveLang = userPrefLang;
      }

      // 1. Upload each PDF to files/{uid}/{uniqueName}
      for (const item of preparedFiles) {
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
              uploadedBy: adminInfo.uid,
              source: 'admin-send-result',
              firebaseStorageDownloadTokens: downloadToken,
            },
          },
        });

        uploadedFileNames.push(finalName);
        uploadedCategories.push(item.category);
        emailAttachments.push({ filename: finalName, content: item.buffer });
      }

      // 2. Auto-verify patient, update lastResultUploadedAt & lastPapaDate (if PAPA), write in-app notification
      const userDocRef = dbAdmin.collection('users').doc(targetUid);
      const updates: Record<string, unknown> = {
        lastResultUploadedAt: FieldValue.serverTimestamp(),
        unreadNotifications: FieldValue.increment(1),
      };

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
        text: notifTextFn(uploadedFileNames.length),
        link: '/my-profile/results',
        createdAt: new Date().toISOString(),
        read: false,
      });
      await batch.commit();

      // 3. Send discreet Web Push (no clinical details in notification text)
      if (sendPush) {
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

            // Prune dead tokens cleanly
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
          console.error('[send-result] Web push warning:', pushErr);
        }
      }
    } else {
      // Option B: Patient does NOT have a Palm+ account yet -> private pre-upload + pre-verification record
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

      for (let i = 0; i < preparedFiles.length; i++) {
        const item = preparedFiles[i];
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
              uploadedBy: adminInfo.uid,
              source: 'admin-send-result-pending',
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

      const preverifyRef = dbAdmin.collection('preverified_emails').doc(recipientEmail);
      const preverifyPayload: Record<string, unknown> = {
        email: recipientEmail,
        language: effectiveLang,
        claimed: false,
        claimingInProgress: false,
        pendingFiles: FieldValue.arrayUnion(...pendingRecords),
        updatedAt: Timestamp.now(),
        createdBy: adminInfo.uid,
      };
      if (effectivePatientName) {
        preverifyPayload.patientName = effectivePatientName;
      }
      await preverifyRef.set(preverifyPayload, { merge: true });
    }

    // 4. Send Email with PDF attachment(s) from danka@palmoticeva.com
    let emailStatus: 'sent' | 'skipped' | 'not_configured' | 'failed' = 'skipped';
    let emailError: string | null = null;
    let emailMessageId: string | null = null;

    if (sendEmail) {
      const mailRes = await sendResultsEmail({
        to: recipientEmail,
        patientName: effectivePatientName || null,
        language: effectiveLang,
        attachments: emailAttachments,
        isPreRegistered: !existingPatient,
      });
      emailStatus = mailRes.status;
      emailError = mailRes.error || null;
      emailMessageId = mailRes.messageId || null;
    }

    // 5. Write server-only audit log
    const deliveryMode = existingPatient ? 'portal_and_email' : 'preupload_and_email';
    const logRef = dbAdmin.collection('sent_results_log').doc();
    await logRef.set({
      sentAt: Timestamp.now(),
      sentByUid: adminInfo.uid,
      sentByEmail: adminInfo.email || null,
      recipientEmail,
      recipientName: effectivePatientName || null,
      targetUid,
      deliveryMode,
      fileNames: uploadedFileNames,
      categories: uploadedCategories,
      totalBytes,
      autoVerified,
      papaDateUpdated,
      pushSentCount,
      emailStatus,
      emailError,
      emailMessageId,
      language: effectiveLang,
    });

    return NextResponse.json({
      success: true,
      logId: logRef.id,
      deliveryMode,
      targetUid,
      recipientEmail,
      recipientName: effectivePatientName || null,
      fileNames: uploadedFileNames,
      categories: uploadedCategories,
      autoVerified,
      papaDateUpdated,
      pushSentCount,
      emailStatus,
      emailError,
    });
  } catch (error: any) {
    console.error('[api/admin/send-result] Unexpected error:', error);
    return NextResponse.json(
      { error: `Greška na serveru prilikom slanja nalaza: ${error?.message || 'Nepoznata greška'}` },
      { status: 500 }
    );
  }
}
