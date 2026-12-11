import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/server-auth';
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

function extractBearerToken(request: Request): string | undefined {
  const authHeader = request.headers.get('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return undefined;
  return authHeader.slice(7).trim() || undefined;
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
    const recipientName = String(formData.get('recipientName') || '')
      .replace(/[\r\n]+/g, ' ')
      .trim()
      .slice(0, 120);
    const targetUidRaw = String(formData.get('targetUid') || '').trim();
    const categoryRaw = String(formData.get('category') || 'auto').trim() as UploadCategoryChoice;
    const rawLangVal = formData.get('language');
    const languageRaw = String(rawLangVal || 'se-lat').trim() as ResultsEmailLanguage;
    const sendEmail = String(formData.get('sendEmail') ?? 'true') !== 'false';
    const sendPush = String(formData.get('sendPush') ?? 'true') !== 'false';

    let approvedNote: ApprovedNoteInput | null = null;
    const approvedNoteRaw = formData.get('approvedNoteJson');
    if (typeof approvedNoteRaw === 'string' && approvedNoteRaw.trim()) {
      try {
        approvedNote = JSON.parse(approvedNoteRaw) as ApprovedNoteInput;
      } catch {
        return NextResponse.json(
          { error: 'Neispravan format komentara lekara.' },
          { status: 400 }
        );
      }
    }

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
    const preparedFiles: Array<{ originalName: string; buffer: Buffer }> = [];

    for (const file of rawFiles) {
      if (file.size > MAX_SINGLE_PDF_BYTES) {
        return NextResponse.json(
          { error: `Fajl „${file.name}“ prelazi maksimalnih 15 MB po dokumentu.` },
          { status: 400 }
        );
      }

      totalBytes += file.size;
      if (totalBytes > MAX_TOTAL_PDF_BYTES) {
        return NextResponse.json(
          {
            error:
              'Ukupna veličina priloga prelazi 18 MB (limit za email dostavu). Pošaljite fajlove u dve poruke.',
          },
          { status: 400 }
        );
      }

      const nameLooksPdf = file.name.toLowerCase().endsWith('.pdf');
      const mimeLooksPdf =
        !file.type || file.type === 'application/pdf' || file.type === 'application/octet-stream';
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

      preparedFiles.push({ originalName: file.name, buffer });
    }

    const result = await deliverPatientResult({
      actorUid: adminInfo.uid,
      actorEmail: adminInfo.email,
      source: 'admin-send-result',
      recipientEmailRaw,
      recipientName: recipientName || null,
      targetUid: targetUidRaw || null,
      categoryChoice,
      language: emailLanguage,
      languageExplicit: Boolean(rawLangVal),
      files: preparedFiles,
      approvedNote,
      sendEmail,
      sendPush,
    });

    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    console.error('[api/admin/send-result] Unexpected error:', error);
    return NextResponse.json(
      { error: `Greška na serveru prilikom slanja nalaza: ${error?.message || 'Nepoznata greška'}` },
      { status: 500 }
    );
  }
}
