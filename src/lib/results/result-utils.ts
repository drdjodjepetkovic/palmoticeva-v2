import { createHash } from 'crypto';

export const RESULT_STORAGE_BUCKET =
  process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET?.trim() ||
  'palmoticeva-portal.firebasestorage.app';

export type ResultCategoryKey = 'papa' | 'ultrazvuk' | 'brisevi' | 'hp' | 'ostalo';
export type UploadCategoryChoice = 'auto' | ResultCategoryKey;

export const MAX_RESULT_FILES_PER_SEND = 5;
export const MAX_SINGLE_PDF_BYTES = 15 * 1024 * 1024; // 15 MB per file
// Gmail SMTP rejects MIME messages > 25 MB; Base64 adds ~33%, so cap total binary at 18 MB
export const MAX_TOTAL_PDF_BYTES = 18 * 1024 * 1024;

export function detectResultCategory(
  fileName: string,
  metaCategory?: string | null
): ResultCategoryKey {
  if (
    metaCategory === 'papa' ||
    metaCategory === 'ultrazvuk' ||
    metaCategory === 'brisevi' ||
    metaCategory === 'hp' ||
    metaCategory === 'ostalo'
  ) {
    return metaCategory;
  }
  const lower = fileName.toLowerCase();
  // Check brisevi & HP before PAPA so files like "cervikalni_bris.pdf" or "polip_hp.pdf" never misclassify
  if (/bris|pcr|mikro|hlamid|chlam|mikoplaz|myco|ureaplaz|hpv|bakter|kandid|sekret/.test(lower)) {
    return 'brisevi';
  }
  if (/\bhp\b|hp[\s_.-]|patohis|biops|histolog/.test(lower)) return 'hp';
  if (/papa|pap[\s_.-]|citolog/.test(lower)) return 'papa';
  if (/ultrazvuk|uz[\s_.-]|4d|3d|folikul|sonograf/.test(lower)) return 'ultrazvuk';
  return 'ostalo';
}

const SERBIAN_TRANSLIT: Record<string, string> = {
  č: 'c',
  ć: 'c',
  ž: 'z',
  š: 's',
  đ: 'dj',
  Č: 'C',
  Ć: 'C',
  Ž: 'Z',
  Š: 'S',
  Đ: 'Dj',
};

/**
 * Produces a clean, ASCII-safe PDF filename (preserving human readability)
 * without path traversal, control characters, or awkward encoding in email clients.
 */
export function sanitizePdfFileName(rawName: string): string {
  const baseName = rawName.split(/[/\\]/).pop() || 'nalaz.pdf';
  const transliterated = baseName.replace(/[čćžšđČĆŽŠĐ]/g, (ch) => SERBIAN_TRANSLIT[ch] || ch);
  const withoutExt = transliterated.replace(/\.pdf$/i, '');
  const cleaned = withoutExt
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_.-]+|[_.-]+$/g, '')
    .slice(0, 80);

  return `${cleaned || 'nalaz'}.pdf`;
}

/**
 * Formats today's date in Europe/Belgrade as YYYY-MM-DD for readable file prefixes.
 */
export function getBelgradeDateSlug(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Belgrade',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value || '2026';
  const m = parts.find((p) => p.type === 'month')?.value || '01';
  const d = parts.find((p) => p.type === 'day')?.value || '01';
  return `${y}-${m}-${d}`;
}

export function normalizeEmail(email: string): string {
  return email.replace(/[\r\n]+/g, '').trim().toLowerCase();
}

export function hashEmailForStorage(emailLower: string): string {
  return createHash('sha256').update(emailLower).digest('hex').slice(0, 40);
}

/**
 * Validates that a Buffer actually contains a PDF magic header (%PDF- within first 1024 bytes).
 */
export function hasPdfMagicBytes(buffer: Buffer): boolean {
  if (!buffer || buffer.length < 5) return false;
  const headerSlice = buffer.subarray(0, Math.min(buffer.length, 1024)).toString('latin1');
  return headerSlice.includes('%PDF-');
}

/**
 * Validates that an admin result deletion target (`files/{uid}/{fileName}`) cannot perform
 * path traversal or escape the patient's dedicated Storage prefix.
 */
export function validateSafePatientResultTarget(
  uidRaw: unknown,
  fileNameRaw: unknown
): { ok: true; uid: string; fileName: string; storagePath: string } | { ok: false; error: string } {
  if (typeof uidRaw !== 'string' || typeof fileNameRaw !== 'string') {
    return { ok: false, error: 'Nedostaju podaci o fajlu.' };
  }
  const uid = uidRaw.trim();
  const fileName = fileNameRaw.trim();

  if (
    !uid ||
    uid.length > 128 ||
    uid.includes('/') ||
    uid.includes('\\') ||
    uid.includes('..') ||
    /[\u0000-\u001F\u007F]/.test(uid)
  ) {
    return { ok: false, error: 'Neispravan ID korisnice.' };
  }

  if (
    !fileName ||
    fileName.length > 220 ||
    fileName === '.' ||
    fileName === '..' ||
    fileName.includes('/') ||
    fileName.includes('\\') ||
    fileName.includes('..') ||
    /[\u0000-\u001F\u007F]/.test(fileName)
  ) {
    return { ok: false, error: 'Neispravan naziv fajla.' };
  }

  return {
    ok: true,
    uid,
    fileName,
    storagePath: `files/${uid}/${fileName}`,
  };
}

/**
 * Reconciles `seenResults` and `unreadResultsCount` after deleting a patient's PDF file
 * so no stale "Stigao je novi nalaz" badge ever remains on the patient's profile.
 */
export function reconcileResultBadgeAfterDelete(params: {
  deletedFileName: string;
  remainingStorageFileNames: string[];
  existingSeenResults: unknown;
}): { nextSeenResults: string[]; nextUnreadResultsCount: number } {
  const remainingSet = new Set(
    params.remainingStorageFileNames
      .map((n) => n.trim())
      .filter((n) => n.length > 0 && n !== params.deletedFileName)
  );

  const rawSeen = Array.isArray(params.existingSeenResults)
    ? params.existingSeenResults.filter((s): s is string => typeof s === 'string')
    : [];

  const nextSeenResults = Array.from(
    new Set(rawSeen.filter((name) => name !== params.deletedFileName && remainingSet.has(name)))
  );
  const seenSet = new Set(nextSeenResults);

  let unseenCount = 0;
  for (const fileName of remainingSet) {
    if (!seenSet.has(fileName)) {
      unseenCount += 1;
    }
  }

  return {
    nextSeenResults,
    nextUnreadResultsCount: Math.max(0, Math.min(1000, unseenCount)),
  };
}

/**
 * Reconciles `users/{uid}/resultNotes` documents when an admin deletes a PDF report so no
 * orphaned doctor summary, medication list, or follow-up cron reminder remains attached to a
 * deleted single-PDF upload, and multi-PDF visit packages strip the deleted filename cleanly.
 */
export function reconcileResultNotesAfterDelete(
  notes: ReadonlyArray<{ id: string; fileNames?: unknown }>,
  deletedFileName: string
): {
  noteIdsToDelete: string[];
  noteUpdates: Array<{ id: string; fileNames: string[] }>;
} {
  const target = deletedFileName.trim();
  const noteIdsToDelete: string[] = [];
  const noteUpdates: Array<{ id: string; fileNames: string[] }> = [];

  if (!target) {
    return { noteIdsToDelete, noteUpdates };
  }

  for (const note of notes) {
    if (!Array.isArray(note.fileNames)) continue;
    const rawNames = note.fileNames
      .filter((fn): fn is string => typeof fn === 'string')
      .map((fn) => fn.trim())
      .filter(Boolean);

    if (!rawNames.includes(target)) continue;

    const nextFileNames = rawNames.filter((fn) => fn !== target);
    if (nextFileNames.length === 0) {
      noteIdsToDelete.push(note.id);
    } else {
      noteUpdates.push({ id: note.id, fileNames: nextFileNames });
    }
  }

  return { noteIdsToDelete, noteUpdates };
}
