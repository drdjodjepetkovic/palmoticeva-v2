import { NextResponse } from 'next/server';
import { verifyBridgeSecret } from '@/lib/results/bridge-auth';
import {
  deliverPatientResult,
  type ApprovedNoteInput,
} from '@/lib/results/deliver-result';
import type { ResultsEmailLanguage } from '@/lib/email/results-mailer';
import {
  MAX_RESULT_FILES_PER_SEND,
  MAX_SINGLE_PDF_BYTES,
  MAX_TOTAL_PDF_BYTES,
  hasPdfMagicBytes,
  normalizeEmail,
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

export async function POST(request: Request) {
  const auth = verifyBridgeSecret(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status || 401 });
  }

  try {
    const formData = await request.formData();

    const recipientEmailRaw = String(formData.get('recipientEmail') || '').trim();
    const recipientEmail = normalizeEmail(recipientEmailRaw);
    if (!recipientEmail || !EMAIL_REGEX.test(recipientEmail)) {
      return NextResponse.json(
        { error: 'Neispravna email adresa pacijentkinje.' },
        { status: 400 }
      );
    }

    const recipientName = String(formData.get('recipientName') || '')
      .replace(/[\r\n]+/g, ' ')
      .trim()
      .slice(0, 120);
    const actorEmail = String(formData.get('actorEmail') || 'medicinski-analizator')
      .trim()
      .slice(0, 150);
    const categoryRaw = String(formData.get('category') || 'auto').trim() as UploadCategoryChoice;
    const categoryChoice: UploadCategoryChoice = ALLOWED_CATEGORIES.has(categoryRaw)
      ? categoryRaw
      : 'auto';
    const rawLangVal = formData.get('language');
    const langCandidate = String(rawLangVal || 'se-lat').trim() as ResultsEmailLanguage;
    const language: ResultsEmailLanguage = ALLOWED_LANGUAGES.has(langCandidate)
      ? langCandidate
      : 'se-lat';
    const sendPush = String(formData.get('sendPush') ?? 'true') !== 'false';

    let approvedNote: ApprovedNoteInput | null = null;
    const approvedNoteRaw = formData.get('approvedNoteJson');
    if (typeof approvedNoteRaw === 'string' && approvedNoteRaw.trim()) {
      try {
        approvedNote = JSON.parse(approvedNoteRaw) as ApprovedNoteInput;
      } catch {
        return NextResponse.json(
          { error: 'Neispravan JSON za approvedNoteJson.' },
          { status: 400 }
        );
      }
    }

    const rawFiles = formData
      .getAll('files')
      .filter((entry): entry is File => entry instanceof File && entry.size > 0);

    if (rawFiles.length === 0) {
      return NextResponse.json({ error: 'Nedostaje PDF dokument.' }, { status: 400 });
    }
    if (rawFiles.length > MAX_RESULT_FILES_PER_SEND) {
      return NextResponse.json(
        { error: `Maksimalno ${MAX_RESULT_FILES_PER_SEND} PDF fajlova.` },
        { status: 400 }
      );
    }

    let totalBytes = 0;
    const preparedFiles: Array<{ originalName: string; buffer: Buffer }> = [];
    for (const file of rawFiles) {
      if (file.size > MAX_SINGLE_PDF_BYTES) {
        return NextResponse.json(
          { error: `Fajl „${file.name}“ prelazi 15 MB.` },
          { status: 400 }
        );
      }
      totalBytes += file.size;
      if (totalBytes > MAX_TOTAL_PDF_BYTES) {
        return NextResponse.json(
          { error: 'Ukupna veličina PDF priloga prelazi 18 MB.' },
          { status: 400 }
        );
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      if (!hasPdfMagicBytes(buffer)) {
        return NextResponse.json(
          { error: `Fajl „${file.name}“ nije validan PDF.` },
          { status: 400 }
        );
      }
      preparedFiles.push({ originalName: file.name || 'nalaz.pdf', buffer });
    }

    const result = await deliverPatientResult({
      actorUid: 'bridge:medicinski-analizator',
      actorEmail,
      source: 'medicinski-analizator',
      recipientEmailRaw,
      recipientName: recipientName || null,
      targetUid: null,
      categoryChoice,
      language,
      languageExplicit: Boolean(rawLangVal),
      files: preparedFiles,
      approvedNote,
      // Medicinski Analizator already sent the branded Gmail with doctor therapy & PDF
      sendEmail: false,
      sendPush,
    });

    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    console.error('[api/integrations/lab-result] Unexpected error:', error);
    return NextResponse.json(
      { error: `Greška pri upisu nalaza u Palm +: ${error?.message || 'Nepoznata greška'}` },
      { status: 500 }
    );
  }
}
