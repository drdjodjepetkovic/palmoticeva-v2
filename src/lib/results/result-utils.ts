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
