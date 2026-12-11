import { toBelgradeDateKey } from '@/lib/cycle-utils';

export const ADMIN_PDF_CANVAS_WIDTH = 1240; // A4 @ 150 DPI
export const ADMIN_PDF_CANVAS_HEIGHT = 1754;
const PDF_PAGE_WIDTH_PT = 595.28; // A4 210mm in PDF points
const PDF_PAGE_HEIGHT_PT = 841.89; // A4 297mm in PDF points
const JPEG_QUALITY = 0.9;

const HEADING_FONT_STACK =
  '"Outfit", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const BODY_FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

const BELGRADE_TIMEZONE = 'Europe/Belgrade';

// ============================================================================
// Public Types
// ============================================================================

export interface AdminUserReportRow {
  uid: string;
  displayName: string;
  email: string;
  role: string;
  createdAt: string;
  pushEnabled?: boolean;
}

export interface AdminAiConversationRow {
  conversationId: string;
  userId: string;
  userName: string;
  language: string;
  userQuestion: string;
  modelAnswer: string;
  followUpQuestions: string;
  timestamp: string;
}

export interface AdminUsersSummary {
  total: number;
  verified: number;
  unverified: number;
  admins: number;
  verifiedRate: number;
  withEmail: number;
  pushEnabledCount: number | null;
}

export interface AdminAiLanguageStat {
  code: string;
  label: string;
  shortLabel: string;
  count: number;
  pct: number;
}

export interface AdminAiTopicStat {
  key: string;
  label: string;
  count: number;
  pct: number;
}

export interface AdminAiSummary {
  total: number;
  uniqueUsers: number;
  anonymousMessages: number;
  languages: AdminAiLanguageStat[];
  topTopics: AdminAiTopicStat[];
  activeDays: number;
}

export interface PdfPageImage {
  jpegBytes: Uint8Array;
  pixelWidth: number;
  pixelHeight: number;
}

export interface AdminUsersPdfInput {
  rows: AdminUserReportRow[];
  startDate: Date;
  endDate: Date;
  generatedAt?: Date;
}

export interface AdminAiPdfInput {
  rows: AdminAiConversationRow[];
  startDate: Date;
  endDate: Date;
  generatedAt?: Date;
}

export interface AdminPdfReportOutput {
  blob: Blob;
  file: File;
  fileName: string;
  pageCount: number;
  recordCount: number;
}

// ============================================================================
// Date, Formatting & Filename Helpers
// ============================================================================

const belgradeDateFormatter = new Intl.DateTimeFormat('sr-Latn-RS', {
  timeZone: BELGRADE_TIMEZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const belgradeTimeFormatter = new Intl.DateTimeFormat('sr-Latn-RS', {
  timeZone: BELGRADE_TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function formatDateBelgrade(date: Date): string {
  const parts = belgradeDateFormatter.formatToParts(date);
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  return `${d}.${m}.${y}.`;
}

function formatTimeBelgrade(date: Date): string {
  const parts = belgradeTimeFormatter.formatToParts(date);
  const h = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const min = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${h}:${min}`;
}

function parseIsoDateSafe(raw: string): Date | null {
  if (!raw || raw === 'Invalid Date' || raw === 'N/A') return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatIsoDateTime(raw: string): { dateText: string; timeText: string } {
  const d = parseIsoDateSafe(raw);
  if (!d) return { dateText: '—', timeText: '' };
  return {
    dateText: formatDateBelgrade(d),
    timeText: formatTimeBelgrade(d),
  };
}

export function formatReportPeriod(startDate: Date, endDate: Date): string {
  const s = formatDateBelgrade(startDate);
  const e = formatDateBelgrade(endDate);
  return s === e ? s : `${s} – ${e}`;
}

export function buildAdminUsersPdfFileName(date: Date = new Date()): string {
  return `PalmPlus_Izvestaj_Korisnici_${toBelgradeDateKey(date)}.pdf`;
}

export function buildAdminAiPdfFileName(date: Date = new Date()): string {
  return `PalmPlus_Izvestaj_AI_Razgovori_${toBelgradeDateKey(date)}.pdf`;
}

export function pluralSr(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(Math.trunc(n));
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

// ============================================================================
// RFC-4180 CSV Parser & Typed Report Parsers
// ============================================================================

/**
 * Parses RFC-4180 CSV text safely, preserving embedded commas, escaped quotes (""),
 * and multi-line fields inside double-quoted strings (common in AI answers).
 */
export function parseCsv(csvText: string): string[][] {
  if (!csvText) return [];
  const cleaned = csvText.charCodeAt(0) === 0xfeff ? csvText.slice(1) : csvText;

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];

    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < cleaned.length && cleaned[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"' && currentField.length === 0) {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField);
      currentField = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && i + 1 < cleaned.length && cleaned[i + 1] === '\n') {
        i++;
      }
      currentRow.push(currentField);
      currentField = '';
      if (currentRow.length > 1 || currentRow[0].trim().length > 0) {
        rows.push(currentRow);
      }
      currentRow = [];
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    if (currentRow.length > 1 || currentRow[0].trim().length > 0) {
      rows.push(currentRow);
    }
  }

  return rows;
}

/**
 * Removes the leading single-quote formula-injection guard added by `escapeCsvField`
 * when the original field started with `=`, `+`, `-`, `@`, `\t`, or `\r`.
 */
function unprotectCsvField(value: string | undefined): string {
  if (!value) return '';
  if (value.length >= 2 && value[0] === "'" && /^[=+\-@\t\r]/.test(value[1])) {
    return value.slice(1);
  }
  return value;
}

function parseOptionalBool(raw: string | undefined): boolean | undefined {
  if (!raw) return undefined;
  const v = raw.trim().toLowerCase();
  if (v === 'true' || v === '1' || v === 'yes' || v === 'da') return true;
  if (v === 'false' || v === '0' || v === 'no' || v === 'ne') return false;
  return undefined;
}

export function parseUsersReportCsv(csvData: string): AdminUserReportRow[] {
  const matrix = parseCsv(csvData);
  if (matrix.length < 2) return [];

  const headerMap = new Map<string, number>();
  matrix[0].forEach((h, idx) => {
    headerMap.set(h.trim().toLowerCase(), idx);
  });

  // Guard against empty-period sentinel strings like "No users found for selected period."
  const hasKnownHeader =
    headerMap.has('uid') || headerMap.has('email') || headerMap.has('display name');
  if (!hasKnownHeader) return [];

  const idxUid = headerMap.get('uid') ?? 0;
  const idxName = headerMap.get('display name') ?? 1;
  const idxEmail = headerMap.get('email') ?? 2;
  const idxRole = headerMap.get('role') ?? 3;
  const idxCreated = headerMap.get('created at') ?? 4;
  const idxPush =
    headerMap.get('push') ??
    headerMap.get('push enabled') ??
    headerMap.get('fcm') ??
    headerMap.get('notifications');

  const rows: AdminUserReportRow[] = [];
  for (let i = 1; i < matrix.length; i++) {
    const cols = matrix[i];
    if (!cols || cols.every((c) => !c.trim())) continue;

    const uid = unprotectCsvField(cols[idxUid]).trim();
    const displayName = unprotectCsvField(cols[idxName]).trim();
    const email = unprotectCsvField(cols[idxEmail]).trim();
    const role = unprotectCsvField(cols[idxRole]).trim() || 'authenticated';
    const createdAt = unprotectCsvField(cols[idxCreated]).trim();
    const pushEnabled = idxPush !== undefined ? parseOptionalBool(cols[idxPush]) : undefined;

    rows.push({
      uid,
      displayName,
      email,
      role,
      createdAt,
      ...(pushEnabled !== undefined ? { pushEnabled } : {}),
    });
  }

  // Sort newest registrations first
  rows.sort((a, b) => {
    const da = parseIsoDateSafe(a.createdAt)?.getTime() ?? 0;
    const db = parseIsoDateSafe(b.createdAt)?.getTime() ?? 0;
    return db - da;
  });

  return rows;
}

export function parseAiConversationsReportCsv(csvData: string): AdminAiConversationRow[] {
  const matrix = parseCsv(csvData);
  if (matrix.length < 2) return [];

  const headerMap = new Map<string, number>();
  matrix[0].forEach((h, idx) => {
    headerMap.set(h.trim().toLowerCase(), idx);
  });

  // Guard against empty-period sentinel strings like "No data for selected period."
  const hasKnownHeader =
    headerMap.has('conversation id') ||
    headerMap.has('user question') ||
    headerMap.has('model answer');
  if (!hasKnownHeader) return [];

  const idxConvoId = headerMap.get('conversation id') ?? 0;
  const idxUserId = headerMap.get('user id') ?? 1;
  const idxUserName = headerMap.get('user name') ?? 2;
  const idxLang = headerMap.get('language') ?? 3;
  const idxQuestion = headerMap.get('user question') ?? 4;
  const idxAnswer = headerMap.get('model answer') ?? 5;
  const idxFollowUp = headerMap.get('follow-up questions') ?? 6;
  const idxTimestamp = headerMap.get('timestamp') ?? 7;

  const rows: AdminAiConversationRow[] = [];
  for (let i = 1; i < matrix.length; i++) {
    const cols = matrix[i];
    if (!cols || cols.every((c) => !c.trim())) continue;

    rows.push({
      conversationId: unprotectCsvField(cols[idxConvoId]).trim(),
      userId: unprotectCsvField(cols[idxUserId]).trim() || 'anonymous',
      userName: unprotectCsvField(cols[idxUserName]).trim() || 'Anonymous',
      language: unprotectCsvField(cols[idxLang]).trim() || 'se-lat',
      userQuestion: unprotectCsvField(cols[idxQuestion]).trim(),
      modelAnswer: unprotectCsvField(cols[idxAnswer]).trim(),
      followUpQuestions: unprotectCsvField(cols[idxFollowUp]).trim(),
      timestamp: unprotectCsvField(cols[idxTimestamp]).trim(),
    });
  }

  return rows;
}

// ============================================================================
// Report Analytics & KPI Summarizers
// ============================================================================

export function summarizeUsersReport(rows: AdminUserReportRow[]): AdminUsersSummary {
  let verified = 0;
  let unverified = 0;
  let admins = 0;
  let withEmail = 0;
  let pushKnownCount = 0;
  let pushEnabledCount = 0;

  for (const row of rows) {
    const role = row.role.toLowerCase();
    if (role === 'verified') {
      verified += 1;
    } else if (role === 'admin') {
      admins += 1;
    } else {
      unverified += 1;
    }

    if (row.email && row.email.includes('@')) {
      withEmail += 1;
    }

    if (typeof row.pushEnabled === 'boolean') {
      pushKnownCount += 1;
      if (row.pushEnabled) pushEnabledCount += 1;
    }
  }

  const nonAdminTotal = verified + unverified;
  const verifiedRate = nonAdminTotal > 0 ? Math.round((verified / nonAdminTotal) * 100) : 0;

  return {
    total: rows.length,
    verified,
    unverified,
    admins,
    verifiedRate,
    withEmail,
    pushEnabledCount: pushKnownCount > 0 ? pushEnabledCount : null,
  };
}

const LANGUAGE_META: Record<string, { label: string; shortLabel: string }> = {
  'se-lat': { label: 'Srpski (lat)', shortLabel: 'SR (lat)' },
  sr: { label: 'Srpski (lat)', shortLabel: 'SR (lat)' },
  se: { label: 'Srpski (ćir)', shortLabel: 'SR (ćir)' },
  en: { label: 'Engleski', shortLabel: 'EN' },
  ru: { label: 'Ruski', shortLabel: 'RU' },
};

function getLanguageDisplay(code: string): { code: string; label: string; shortLabel: string } {
  const normalized = (code || 'se-lat').trim().toLowerCase();
  const meta = LANGUAGE_META[normalized];
  if (meta) return { code: normalized, ...meta };
  const upper = normalized.toUpperCase().slice(0, 6) || 'SR';
  return { code: normalized, label: upper, shortLabel: upper };
}

const AI_TOPIC_RULES: Array<{ key: string; label: string; pattern: RegExp }> = [
  {
    key: 'cycle',
    label: 'Ciklus i menstruacija',
    pattern:
      /(ciklus|menstruac|kasni|ovulac|plodn|krvarenj|menopauz|valung|циклус|менструац|овулац|cycle|period|menstrual|ovulat|bleed|менструал|цикл|задержк)/i,
  },
  {
    key: 'appointments',
    label: 'Zakazivanje i radno vreme',
    pattern:
      /(zakaz|termin|radno vreme|otvoren|adresa|lokacij|telefon|kontakt|kako da dođ|заказ|термин|радно време|адрес|appointment|book|schedule|open|hours|location|phone|запис|прием|время работы)/i,
  },
  {
    key: 'pricing',
    label: 'Cenovnik i usluge',
    pattern:
      /(cenovnik|cena|cene|košta|kosta|koliko je|plaćan|placan|popust|ценовник|цена|кошта|price|cost|pricing|fee|how much|цен|стоимост|прайс)/i,
  },
  {
    key: 'results',
    label: 'Nalazi, PAPA i testovi',
    pattern:
      /(nalaz|papa|bris|kolposkop|hpv|biopsij|hormon|laborator|rezultat|ultrazvuk|uz |налаз|папа|брис|резултат|result|pap test|smear|colposcop|ultrasound|lab|анализ|результат|узи|мазок)/i,
  },
  {
    key: 'pregnancy',
    label: 'Trudnoća i plodnost',
    pattern:
      /(trudnoć|trudnoc|trudna|beba|plod|beta hcg|porođ|porod|vanteles|sterilitet|трудноћ|трудна|беба|pregnan|fertility|baby|obstetr|беремен|роды|плод)/i,
  },
  {
    key: 'symptoms',
    label: 'Simptomi i tegobe',
    pattern:
      /(bol |bolovi|boli |svrab|peckanj|sekret|infekcij|kandid|cista|miom|upala|gljivic|болов|свраб|секрет|инфекц|pain|itch|discharge|infection|cyst|fibroid|symptom|боль|зуд|выделен|инфекц|кист)/i,
  },
  {
    key: 'therapy',
    label: 'Kontracepcija i terapija',
    pattern:
      /(pilul|kontracep|spirala|terapij|lek |lekovi|antibiot|vaginalet|пилул|контрацеп|спирал|терапиј|pill|contracept|iud|medication|therapy|antibiotic|контрацеп|таблет|спирал|лечен)/i,
  },
  {
    key: 'doctors',
    label: 'Lekari i ordinacija',
    pattern:
      /(doktor|dr\.|lekar|ginekolog|ordinacij|tim |specijalist|доктор|лекар|гинеколог|doctor|physician|gynecolog|clinic|team|врач|гинеколог|клиник)/i,
  },
];

export function summarizeAiConversationsReport(rows: AdminAiConversationRow[]): AdminAiSummary {
  const uniqueUserIds = new Set<string>();
  const activeDayKeys = new Set<string>();
  const langCounts = new Map<string, number>();
  const topicCounts = new Map<string, { label: string; count: number }>();
  let anonymousMessages = 0;

  for (const row of rows) {
    const uid = row.userId.trim();
    if (!uid || uid.toLowerCase() === 'anonymous') {
      anonymousMessages += 1;
    } else {
      uniqueUserIds.add(uid);
    }

    const parsedDate = parseIsoDateSafe(row.timestamp);
    if (parsedDate) {
      activeDayKeys.add(toBelgradeDateKey(parsedDate));
    }

    const langInfo = getLanguageDisplay(row.language);
    langCounts.set(langInfo.code, (langCounts.get(langInfo.code) ?? 0) + 1);

    const textToClassify = `${row.userQuestion} ${row.followUpQuestions}`.trim();
    if (textToClassify) {
      for (const rule of AI_TOPIC_RULES) {
        if (rule.pattern.test(textToClassify)) {
          const existing = topicCounts.get(rule.key);
          if (existing) {
            existing.count += 1;
          } else {
            topicCounts.set(rule.key, { label: rule.label, count: 1 });
          }
        }
      }
    }
  }

  const total = rows.length;
  const languages: AdminAiLanguageStat[] = Array.from(langCounts.entries())
    .map(([code, count]) => {
      const display = getLanguageDisplay(code);
      return {
        code,
        label: display.label,
        shortLabel: display.shortLabel,
        count,
        pct: total > 0 ? Math.round((count / total) * 100) : 0,
      };
    })
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  const topTopics: AdminAiTopicStat[] = Array.from(topicCounts.entries())
    .map(([key, info]) => ({
      key,
      label: info.label,
      count: info.count,
      pct: total > 0 ? Math.round((info.count / total) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, 4);

  return {
    total,
    uniqueUsers: uniqueUserIds.size,
    anonymousMessages,
    languages,
    topTopics,
    activeDays: activeDayKeys.size,
  };
}

// ============================================================================
// Multi-Page PDF 1.4 Encoder (Zero Dependencies)
// ============================================================================

function encodeAscii(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    out[i] = text.charCodeAt(i) & 0x7f;
  }
  return out;
}

function sanitizePdfAscii(text: string): string {
  return text
    .replace(/[čć]/g, 'c')
    .replace(/[ČĆ]/g, 'C')
    .replace(/š/g, 's')
    .replace(/Š/g, 'S')
    .replace(/ž/g, 'z')
    .replace(/Ž/g, 'Z')
    .replace(/đ/g, 'dj')
    .replace(/Đ/g, 'Dj')
    .replace(/[^\x20-\x7e]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function formatPdfCreationDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `D:${date.getUTCFullYear()}` +
    `${pad(date.getUTCMonth() + 1)}` +
    `${pad(date.getUTCDate())}` +
    `${pad(date.getUTCHours())}` +
    `${pad(date.getUTCMinutes())}` +
    `${pad(date.getUTCSeconds())}Z`
  );
}

/**
 * Wraps one or more baseline JPEG page images into a 100% compliant multi-page
 * A4 PDF 1.4 document (`/Subtype /Image /Filter /DCTDecode`, 595.28 x 841.89 pt)
 * with exact byte-offset cross-reference (`xref`) table and zero external libraries.
 */
export function wrapJpegsInPdf14(
  pages: PdfPageImage[],
  metadata?: { title?: string; createdAt?: Date }
): Uint8Array {
  if (!Array.isArray(pages) || pages.length === 0) {
    throw new Error('At least one JPEG page is required for PDF generation');
  }

  for (let i = 0; i < pages.length; i++) {
    const jpeg = pages[i]?.jpegBytes;
    if (!jpeg || jpeg.length < 4 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) {
      throw new Error(`Invalid JPEG payload on PDF page ${i + 1}`);
    }
    if (pages[i].pixelWidth <= 0 || pages[i].pixelHeight <= 0) {
      throw new Error(`Invalid image dimensions on PDF page ${i + 1}`);
    }
  }

  const pageCount = pages.length;
  const infoObjId = 3 + pageCount * 3;
  const totalObjects = infoObjId + 1; // object 0 + objects 1..infoObjId

  const chunks: Uint8Array[] = [];
  let offset = 0;

  const push = (bytes: Uint8Array) => {
    chunks.push(bytes);
    offset += bytes.length;
  };
  const pushStr = (str: string) => push(encodeAscii(str));

  // PDF 1.4 binary header (includes 4 high-bit comment bytes per PDF spec 7.5.2)
  push(
    new Uint8Array([
      0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a,
      0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a,
    ])
  );

  const offsets: number[] = new Array(totalObjects).fill(0);

  // 1: Document Catalog
  offsets[1] = offset;
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // 2: Pages Tree listing all A4 pages
  const kidRefs = pages.map((_, idx) => `${3 + idx * 3} 0 R`).join(' ');
  offsets[2] = offset;
  pushStr(`2 0 obj\n<< /Type /Pages /Kids [${kidRefs}] /Count ${pageCount} >>\nendobj\n`);

  // 3..infoObjId-1: Per-page (Page dict, JPEG Image XObject, Content stream)
  for (let p = 0; p < pageCount; p++) {
    const page = pages[p];
    const pageObjId = 3 + p * 3;
    const imgObjId = 4 + p * 3;
    const contentObjId = 5 + p * 3;
    const imgName = `/Im${p}`;

    // Page Dictionary
    offsets[pageObjId] = offset;
    pushStr(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PDF_PAGE_WIDTH_PT} ${PDF_PAGE_HEIGHT_PT}] ` +
        `/Resources << /XObject << ${imgName} ${imgObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`
    );

    // JPEG Image XObject
    offsets[imgObjId] = offset;
    pushStr(
      `${imgObjId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${page.pixelWidth} /Height ${page.pixelHeight} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpegBytes.length} >>\nstream\n`
    );
    push(page.jpegBytes);
    pushStr('\nendstream\nendobj\n');

    // Page Content Stream scaling the A4 JPEG to full MediaBox
    const contentStream = `q\n${PDF_PAGE_WIDTH_PT} 0 0 ${PDF_PAGE_HEIGHT_PT} 0 0 cm\n${imgName} Do\nQ\n`;
    const contentBytes = encodeAscii(contentStream);
    offsets[contentObjId] = offset;
    pushStr(`${contentObjId} 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`);
    push(contentBytes);
    pushStr('endstream\nendobj\n');
  }

  // Document Info Dictionary (strict 7-bit ASCII for universal viewer compatibility)
  const title = sanitizePdfAscii(metadata?.title || 'Palm+ Admin Report');
  const createdAt = formatPdfCreationDate(metadata?.createdAt || new Date());
  offsets[infoObjId] = offset;
  pushStr(
    `${infoObjId} 0 obj\n<< /Title (${title}) /Author (Ginekoloska ordinacija Palmoticeva) ` +
      `/Creator (Palm+) /Producer (Palm+) /CreationDate (${createdAt}) >>\nendobj\n`
  );

  // Cross-reference table (strict 20-byte entries per PDF spec 7.5.4)
  const xrefOffset = offset;
  pushStr(`xref\n0 ${totalObjects}\n0000000000 65535 f \n`);
  for (let i = 1; i < totalObjects; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }

  pushStr(
    `trailer\n<< /Size ${totalObjects} /Root 1 0 R /Info ${infoObjId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  const result = new Uint8Array(offset);
  let pos = 0;
  for (const chunk of chunks) {
    result.set(chunk, pos);
    pos += chunk.length;
  }
  return result;
}

// ============================================================================
// Text Wrapping & Multi-Page Pagination Engine (Testable without DOM)
// ============================================================================

function truncateWithMeasure(
  measureWidth: (s: string) => number,
  text: string,
  maxWidth: number
): string {
  if (measureWidth(text) <= maxWidth) return text;
  const ellipsis = '…';
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const candidate = `${text.slice(0, mid).trimEnd()}${ellipsis}`;
    if (measureWidth(candidate) <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo > 0 ? `${text.slice(0, lo).trimEnd()}${ellipsis}` : ellipsis;
}

/**
 * Splits a single unbroken token (such as a long email address or URL) into segments
 * that fit within `maxWidth`, preferring natural delimiters (`@`, `.`, `/`, `-`, `_`).
 */
function splitLongToken(
  measureWidth: (s: string) => number,
  token: string,
  maxWidth: number
): string[] {
  if (measureWidth(token) <= maxWidth) return [token];
  const parts: string[] = [];
  let rest = token;

  while (rest.length > 0 && measureWidth(rest) > maxWidth) {
    let lo = 1;
    let hi = rest.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (measureWidth(rest.slice(0, mid)) <= maxWidth) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }

    let splitAt = Math.max(1, lo);
    // Prefer breaking right after a natural punctuation separator in the back half
    const slice = rest.slice(0, splitAt);
    const minBreak = Math.floor(splitAt * 0.45);
    for (let j = slice.length - 1; j >= minBreak; j--) {
      if ('@./-_'.includes(slice[j])) {
        splitAt = j + 1;
        break;
      }
    }

    parts.push(rest.slice(0, splitAt));
    rest = rest.slice(splitAt);
  }

  if (rest.length > 0) parts.push(rest);
  return parts;
}

/**
 * Smart multi-line wrapper supporting Serbian/Cyrillic text, paragraph newlines,
 * and long unbroken strings (emails/URLs), capped at `maxLines` with clean ellipsis.
 */
export function wrapTextSmart(
  measureWidth: (s: string) => number,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  if (maxLines <= 0) return [];
  const normalized = (text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) return [];

  const paragraphs = normalized
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (paragraphs.length === 0) return [];
  if (maxLines === 1) {
    return [truncateWithMeasure(measureWidth, paragraphs.join(' '), maxWidth)];
  }

  const lines: string[] = [];

  for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
    // If only 1 line remains, collapse the rest of the text cleanly with ellipsis
    if (lines.length === maxLines - 1) {
      const remaining = paragraphs.slice(pIdx).join(' ');
      lines.push(truncateWithMeasure(measureWidth, remaining, maxWidth));
      return lines;
    }

    const rawWords = paragraphs[pIdx].split(/\s+/).filter(Boolean);
    if (rawWords.length === 0) continue;

    // Expand oversized tokens (e.g. long emails/URLs) while tracking join behavior
    const tokens: Array<{ text: string; glueToPrev: boolean }> = [];
    for (const word of rawWords) {
      if (measureWidth(word) > maxWidth) {
        const parts = splitLongToken(measureWidth, word, maxWidth);
        parts.forEach((part, idx) => {
          tokens.push({ text: part, glueToPrev: idx > 0 });
        });
      } else {
        tokens.push({ text: word, glueToPrev: false });
      }
    }

    let current = tokens[0].text;
    for (let i = 1; i < tokens.length; i++) {
      const joiner = tokens[i].glueToPrev ? '' : ' ';
      const candidate = `${current}${joiner}${tokens[i].text}`;
      if (measureWidth(candidate) <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        if (lines.length === maxLines - 1) {
          let restOfPara = tokens[i].text;
          for (let j = i + 1; j < tokens.length; j++) {
            restOfPara += (tokens[j].glueToPrev ? '' : ' ') + tokens[j].text;
          }
          const remaining = [restOfPara, ...paragraphs.slice(pIdx + 1)].join(' ');
          lines.push(truncateWithMeasure(measureWidth, remaining, maxWidth));
          return lines;
        }
        current = tokens[i].text;
      }
    }

    if (lines.length === maxLines - 1 && pIdx < paragraphs.length - 1) {
      const remaining = [current, ...paragraphs.slice(pIdx + 1)].join(' ');
      lines.push(truncateWithMeasure(measureWidth, remaining, maxWidth));
      return lines;
    }

    lines.push(truncateWithMeasure(measureWidth, current, maxWidth));
    if (lines.length >= maxLines) {
      return lines.slice(0, maxLines);
    }
  }

  return lines.slice(0, maxLines);
}

/**
 * Lightly cleans markdown syntax from AI answers so printed PDF cells read as crisp prose.
 */
export function cleanAiTextForPdf(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export interface PaginatedRowEntry<T> {
  item: T;
  index: number;
  height: number;
}

/**
 * Splits table rows across A4 pages so no row is ever clipped or split in half.
 * Always returns at least 1 page (an empty array when `items` is empty).
 */
export function paginateTableRows<T>(
  items: T[],
  measureRowHeight: (item: T, index: number) => number,
  options: {
    firstPageAvailableHeight: number;
    nextPageAvailableHeight: number;
  }
): Array<Array<PaginatedRowEntry<T>>> {
  if (items.length === 0) return [[]];

  const pages: Array<Array<PaginatedRowEntry<T>>> = [];
  let currentPage: Array<PaginatedRowEntry<T>> = [];
  let usedHeight = 0;

  for (let i = 0; i < items.length; i++) {
    const height = Math.max(1, Math.ceil(measureRowHeight(items[i], i)));
    const limit =
      pages.length === 0
        ? options.firstPageAvailableHeight
        : options.nextPageAvailableHeight;

    if (currentPage.length > 0 && usedHeight + height > limit) {
      pages.push(currentPage);
      currentPage = [];
      usedHeight = 0;
    }

    currentPage.push({ item: items[i], index: i, height });
    usedHeight += height;
  }

  if (currentPage.length > 0) {
    pages.push(currentPage);
  }

  return pages;
}

// ============================================================================
// Canvas Drawing Primitives & Shared Chrome (Header, KPI Strip, Footer)
// ============================================================================

const MARGIN_X = 64;
const CONTENT_W = ADMIN_PDF_CANVAS_WIDTH - MARGIN_X * 2; // 1112px
const FOOTER_LINE_Y = 1662;
const MAX_TABLE_BOTTOM_Y = 1636;
const TABLE_HEADER_H = 50;

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
) {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function truncateCtx(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  return truncateWithMeasure((s) => ctx.measureText(s).width, text, maxWidth);
}

async function waitForFontsBriefly(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  if (document.fonts.status === 'loaded') return;
  try {
    await Promise.race([
      document.fonts.ready,
      new Promise<void>((resolve) => setTimeout(resolve, 150)),
    ]);
  } catch {
    // System font fallback works cleanly without custom web fonts
  }
}

async function canvasToJpegBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  if (typeof canvas.toBlob === 'function') {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', JPEG_QUALITY)
    );
    if (blob) {
      const buffer = await blob.arrayBuffer();
      return new Uint8Array(buffer);
    }
  }

  const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('Failed to encode PDF canvas image');
  }
  const binaryStr = atob(dataUrl.slice(commaIdx + 1));
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  return bytes;
}

function drawPageBackground(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, ADMIN_PDF_CANVAS_WIDTH, ADMIN_PDF_CANVAS_HEIGHT);
}

/**
 * Draws the London Navy (#003561) + Gold (#F2C94C) header.
 * Page 1 uses a full executive banner; continuation pages use a compact Navy+Gold banner.
 * Returns the bottom Y coordinate of the header (including gold bar).
 */
function drawPageHeader(
  ctx: CanvasRenderingContext2D,
  opts: {
    reportTitle: string;
    periodLabel: string;
    generatedDate: Date;
    isFirstPage: boolean;
  }
): number {
  const { reportTitle, periodLabel, generatedDate, isFirstPage } = opts;
  const genDateStr = formatDateBelgrade(generatedDate);
  const genTimeStr = formatTimeBelgrade(generatedDate);

  if (isFirstPage) {
    const HEADER_H = 192;
    ctx.fillStyle = '#003561';
    ctx.fillRect(0, 0, ADMIN_PDF_CANVAS_WIDTH, HEADER_H);

    // Subtle geometric clinical accents inside header
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, ADMIN_PDF_CANVAS_WIDTH, HEADER_H);
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.beginPath();
    ctx.arc(ADMIN_PDF_CANVAS_WIDTH - 90, 24, 210, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(242, 201, 76, 0.075)';
    ctx.beginPath();
    ctx.arc(ADMIN_PDF_CANVAS_WIDTH - 250, 194, 130, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Gold accent stripe
    ctx.fillStyle = '#F2C94C';
    ctx.fillRect(0, HEADER_H, ADMIN_PDF_CANVAS_WIDTH, 8);

    // Brand lockup: PALMOTIĆEVA +
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.font = `700 25px ${HEADING_FONT_STACK}`;
    const brandWord = 'PALMOTIĆEVA';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(brandWord, MARGIN_X, 58);
    const brandWordW = ctx.measureText(brandWord).width;

    ctx.font = `800 29px ${HEADING_FONT_STACK}`;
    ctx.fillStyle = '#F2C94C';
    ctx.fillText(' +', MARGIN_X + brandWordW, 59);

    ctx.font = `600 12.5px ${BODY_FONT_STACK}`;
    ctx.fillStyle = '#B5CEE3';
    ctx.fillText('GINEKOLOŠKA ORDINACIJA · BEOGRAD · ADMIN IZVEŠTAJ', MARGIN_X, 82);

    // Report title
    const titleMaxW = 810;
    let titleSize = 32;
    ctx.font = `700 ${titleSize}px ${HEADING_FONT_STACK}`;
    while (titleSize > 23 && ctx.measureText(reportTitle).width > titleMaxW) {
      titleSize -= 1;
      ctx.font = `700 ${titleSize}px ${HEADING_FONT_STACK}`;
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(truncateCtx(ctx, reportTitle, titleMaxW), MARGIN_X, 132);

    // Selected date period badge
    ctx.font = `700 13px ${BODY_FONT_STACK}`;
    const periodPrefix = 'PERIOD: ';
    const periodPrefixW = ctx.measureText(periodPrefix).width;
    ctx.font = `600 15px ${BODY_FONT_STACK}`;
    const periodValW = ctx.measureText(periodLabel).width;
    const pillW = Math.min(titleMaxW, periodPrefixW + periodValW + 28);
    const pillY = 148;
    roundedRectPath(ctx, MARGIN_X, pillY, pillW, 30, 15);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.fill();

    ctx.font = `700 12.5px ${BODY_FONT_STACK}`;
    ctx.fillStyle = '#F2C94C';
    ctx.fillText(periodPrefix, MARGIN_X + 14, pillY + 20);
    ctx.font = `600 14.5px ${BODY_FONT_STACK}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(
      truncateCtx(ctx, periodLabel, pillW - periodPrefixW - 28),
      MARGIN_X + 14 + periodPrefixW,
      pillY + 20
    );

    // Top-right Generation Date Card
    const dateBoxW = 248;
    const dateBoxH = 92;
    const dateBoxX = ADMIN_PDF_CANVAS_WIDTH - MARGIN_X - dateBoxW;
    const dateBoxY = 50;
    roundedRectPath(ctx, dateBoxX, dateBoxY, dateBoxW, dateBoxH, 14);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(242, 201, 76, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'right';
    ctx.font = `700 12px ${BODY_FONT_STACK}`;
    ctx.fillStyle = '#F2C94C';
    ctx.fillText('DATUM GENERISANJA', dateBoxX + dateBoxW - 18, dateBoxY + 28);

    ctx.font = `700 23px ${HEADING_FONT_STACK}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(genDateStr, dateBoxX + dateBoxW - 18, dateBoxY + 59);

    ctx.font = `500 13px ${BODY_FONT_STACK}`;
    ctx.fillStyle = '#B5CEE3';
    ctx.fillText(`u ${genTimeStr} · Beograd`, dateBoxX + dateBoxW - 18, dateBoxY + 80);

    return HEADER_H + 8; // 200
  }

  // Continuation Page Compact Navy + Gold Header
  const COMPACT_H = 104;
  ctx.fillStyle = '#003561';
  ctx.fillRect(0, 0, ADMIN_PDF_CANVAS_WIDTH, COMPACT_H);

  ctx.fillStyle = '#F2C94C';
  ctx.fillRect(0, COMPACT_H, ADMIN_PDF_CANVAS_WIDTH, 6);

  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  // Row 1: PALMOTIĆEVA + · Report Title
  ctx.font = `700 19px ${HEADING_FONT_STACK}`;
  const brandWord = 'PALMOTIĆEVA';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(brandWord, MARGIN_X, 46);
  const wBrand = ctx.measureText(brandWord).width;

  ctx.font = `800 22px ${HEADING_FONT_STACK}`;
  ctx.fillStyle = '#F2C94C';
  ctx.fillText(' +', MARGIN_X + wBrand, 47);
  const wPlus = ctx.measureText(' +').width;

  ctx.font = `600 19px ${HEADING_FONT_STACK}`;
  ctx.fillStyle = '#B5CEE3';
  const sep = '  ·  ';
  ctx.fillText(sep, MARGIN_X + wBrand + wPlus, 46);
  const wSep = ctx.measureText(sep).width;

  ctx.fillStyle = '#FFFFFF';
  const titleX = MARGIN_X + wBrand + wPlus + wSep;
  const maxTitleW = ADMIN_PDF_CANVAS_WIDTH - MARGIN_X - titleX - 270;
  ctx.fillText(truncateCtx(ctx, reportTitle, maxTitleW), titleX, 46);

  // Row 2: Period
  ctx.font = `600 13.5px ${BODY_FONT_STACK}`;
  ctx.fillStyle = '#B5CEE3';
  ctx.fillText(`Period: ${periodLabel}`, MARGIN_X, 78);

  // Right side: Generated date
  ctx.textAlign = 'right';
  ctx.font = `700 12px ${BODY_FONT_STACK}`;
  ctx.fillStyle = '#F2C94C';
  ctx.fillText('GENERISANO', ADMIN_PDF_CANVAS_WIDTH - MARGIN_X, 42);

  ctx.font = `600 16px ${HEADING_FONT_STACK}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(`${genDateStr} · ${genTimeStr}`, ADMIN_PDF_CANVAS_WIDTH - MARGIN_X, 74);

  return COMPACT_H + 6; // 110
}

function drawPageFooter(
  ctx: CanvasRenderingContext2D,
  pageNumber: number,
  totalPages: number
): void {
  ctx.strokeStyle = '#D6E4F0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(MARGIN_X, FOOTER_LINE_Y);
  ctx.lineTo(ADMIN_PDF_CANVAS_WIDTH - MARGIN_X, FOOTER_LINE_Y);
  ctx.stroke();

  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.font = `700 16px ${HEADING_FONT_STACK}`;
  ctx.fillStyle = '#003561';
  ctx.fillText('Ginekološka ordinacija Palmotićeva · Palm +', MARGIN_X, FOOTER_LINE_Y + 34);

  ctx.font = `400 13px ${BODY_FONT_STACK}`;
  ctx.fillStyle = '#64748B';
  ctx.fillText(
    'Palmotićeva 33, Beograd · +381 11 322 60 40 · Poverljiv administrativni izveštaj',
    MARGIN_X,
    FOOTER_LINE_Y + 58
  );

  // Right-aligned page indicator pill: Strana X od Y
  const pageLabel = `Strana ${pageNumber} od ${totalPages}`;
  ctx.font = `700 14.5px ${BODY_FONT_STACK}`;
  const pillW = ctx.measureText(pageLabel).width + 28;
  const pillX = ADMIN_PDF_CANVAS_WIDTH - MARGIN_X - pillW;
  const pillY = FOOTER_LINE_Y + 18;
  roundedRectPath(ctx, pillX, pillY, pillW, 32, 16);
  ctx.fillStyle = '#EAF3F8';
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#003561';
  ctx.fillText(pageLabel, pillX + pillW / 2, pillY + 21);
}

interface KpiCardSpec {
  label: string;
  value: string;
  subLines?: string[];
  tone: 'navy' | 'teal' | 'caution' | 'muted';
  weight?: number; // relative width weight
}

function drawKpiBar(
  ctx: CanvasRenderingContext2D,
  topY: number,
  height: number,
  cards: KpiCardSpec[]
): number {
  roundedRectPath(ctx, MARGIN_X, topY, CONTENT_W, height, 16);
  ctx.fillStyle = '#F2F6FA';
  ctx.fill();
  ctx.strokeStyle = '#D6E4F0';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Left Navy accent stripe
  ctx.save();
  roundedRectPath(ctx, MARGIN_X, topY, CONTENT_W, height, 16);
  ctx.clip();
  ctx.fillStyle = '#003561';
  ctx.fillRect(MARGIN_X, topY, 8, height);
  ctx.restore();

  const padX = 24;
  const padY = 18;
  const gap = 14;
  const innerW = CONTENT_W - padX * 2;
  const cardH = height - padY * 2;
  const totalWeight = cards.reduce((acc, c) => acc + (c.weight ?? 1), 0);
  const usableW = innerW - gap * (cards.length - 1);

  let cx = MARGIN_X + padX;
  const cy = topY + padY;

  for (const card of cards) {
    const cw = (usableW * (card.weight ?? 1)) / totalWeight;
    roundedRectPath(ctx, cx, cy, cw, cardH, 12);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#E1EBF4';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.font = `700 11.5px ${BODY_FONT_STACK}`;
    ctx.fillStyle = '#5A6C7D';
    ctx.fillText(truncateCtx(ctx, card.label, cw - 28), cx + 14, cy + 25);

    const valMaxW = cw - 28;
    let valSize = card.value.length <= 6 ? 28 : 21;
    ctx.font = `700 ${valSize}px ${HEADING_FONT_STACK}`;
    while (valSize > 14 && ctx.measureText(card.value).width > valMaxW) {
      valSize -= 1;
      ctx.font = `700 ${valSize}px ${HEADING_FONT_STACK}`;
    }

    ctx.fillStyle =
      card.tone === 'teal'
        ? '#007A82'
        : card.tone === 'caution'
        ? '#B45309'
        : card.tone === 'muted'
        ? '#64748B'
        : '#003561';
    ctx.fillText(truncateCtx(ctx, card.value, valMaxW), cx + 14, cy + 60);

    if (card.subLines && card.subLines.length > 0) {
      ctx.font = `500 13px ${BODY_FONT_STACK}`;
      ctx.fillStyle = '#475569';
      card.subLines.slice(0, 2).forEach((line, idx) => {
        ctx.fillText(truncateCtx(ctx, line, valMaxW), cx + 14, cy + 84 + idx * 18);
      });
    }

    cx += cw + gap;
  }

  return topY + height;
}

function drawSectionHeading(
  ctx: CanvasRenderingContext2D,
  baselineY: number,
  title: string,
  badgeText: string
): void {
  roundedRectPath(ctx, MARGIN_X, baselineY - 21, 6, 26, 3);
  ctx.fillStyle = '#00A3AD';
  ctx.fill();

  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.font = `700 22px ${HEADING_FONT_STACK}`;
  ctx.fillStyle = '#003561';
  ctx.fillText(title, MARGIN_X + 16, baselineY);

  ctx.font = `600 14px ${BODY_FONT_STACK}`;
  const badgeW = ctx.measureText(badgeText).width + 26;
  const badgeX = ADMIN_PDF_CANVAS_WIDTH - MARGIN_X - badgeW;
  roundedRectPath(ctx, badgeX, baselineY - 22, badgeW, 30, 15);
  ctx.fillStyle = '#EAF3F8';
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#003561';
  ctx.fillText(badgeText, badgeX + badgeW / 2, baselineY - 2);
}

// ============================================================================
// Report 1: Users Multi-Page PDF Generator
// ============================================================================

interface PreparedUserRow {
  rowNumber: number;
  nameLines: string[];
  isEmptyName: boolean;
  emailLines: string[];
  isEmptyEmail: boolean;
  roleLabel: string;
  roleTone: 'verified' | 'admin' | 'unverified';
  dateText: string;
  timeText: string;
}

function getUserRoleDisplay(role: string): {
  label: string;
  tone: 'verified' | 'admin' | 'unverified';
} {
  const normalized = role.trim().toLowerCase();
  if (normalized === 'verified') return { label: 'Verifikovana', tone: 'verified' };
  if (normalized === 'admin') return { label: 'Administrator', tone: 'admin' };
  return { label: 'Neverifikovana', tone: 'unverified' };
}

/**
 * Generates a clean multi-page A4 PDF report of registered users for a selected period.
 */
export async function generateUsersPdfReport(
  input: AdminUsersPdfInput
): Promise<AdminPdfReportOutput> {
  if (typeof document === 'undefined') {
    throw new Error('Admin PDF generation requires a browser environment');
  }

  await waitForFontsBriefly();

  const generatedAt = input.generatedAt ?? new Date();
  const periodLabel = formatReportPeriod(input.startDate, input.endDate);
  const summary = summarizeUsersReport(input.rows);

  const canvas = document.createElement('canvas');
  canvas.width = ADMIN_PDF_CANVAS_WIDTH;
  canvas.height = ADMIN_PDF_CANVAS_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context');
  }

  try {
    // Column widths summing to CONTENT_W (1112px)
    const colW = {
      idx: 56,
      name: 280,
      email: 346,
      role: 210,
      created: 220,
    };
    const colX = {
      idx: MARGIN_X,
      name: MARGIN_X + colW.idx,
      email: MARGIN_X + colW.idx + colW.name,
      role: MARGIN_X + colW.idx + colW.name + colW.email,
      created: MARGIN_X + colW.idx + colW.name + colW.email + colW.role,
    };

    const CELL_PAD_X = 14;
    const CELL_PAD_Y = 13;
    const LINE_H = 22;
    const MIN_ROW_H = 54;

    const measure = (s: string) => ctx.measureText(s).width;

    // Pass 1: Pre-wrap text and measure exact height per row
    const preparedRows: Array<{ prepared: PreparedUserRow; height: number }> = input.rows.map(
      (row, idx) => {
        const isEmptyName = !row.displayName.trim();
        ctx.font = isEmptyName
          ? `italic 500 15px ${BODY_FONT_STACK}`
          : `600 15.5px ${BODY_FONT_STACK}`;
        const nameLines = wrapTextSmart(
          measure,
          isEmptyName ? 'Bez unetog imena' : row.displayName,
          colW.name - CELL_PAD_X * 2,
          3
        );

        const isEmptyEmail = !row.email.trim();
        ctx.font = `400 15px ${BODY_FONT_STACK}`;
        const emailLines = wrapTextSmart(
          measure,
          isEmptyEmail ? '—' : row.email,
          colW.email - CELL_PAD_X * 2,
          3
        );

        const roleDisplay = getUserRoleDisplay(row.role);
        const { dateText, timeText } = formatIsoDateTime(row.createdAt);

        const maxLines = Math.max(nameLines.length, emailLines.length, timeText ? 2 : 1);
        const height = Math.max(MIN_ROW_H, CELL_PAD_Y * 2 + maxLines * LINE_H);

        return {
          prepared: {
            rowNumber: idx + 1,
            nameLines,
            isEmptyName,
            emailLines,
            isEmptyEmail,
            roleLabel: roleDisplay.label,
            roleTone: roleDisplay.tone,
            dateText,
            timeText,
          },
          height,
        };
      }
    );

    const PAGE1_HEADER_BOTTOM = 200;
    const KPI_TOP = PAGE1_HEADER_BOTTOM + 22; // 222
    const KPI_H = 144;
    const SECTION_BASELINE_Y = KPI_TOP + KPI_H + 46; // 412
    const PAGE1_TABLE_TOP = SECTION_BASELINE_Y + 18; // 430
    const NEXT_PAGE_TABLE_TOP = 110 + 24; // 134

    const pages = paginateTableRows(
      preparedRows,
      (entry) => entry.height,
      {
        firstPageAvailableHeight: MAX_TABLE_BOTTOM_Y - (PAGE1_TABLE_TOP + TABLE_HEADER_H),
        nextPageAvailableHeight: MAX_TABLE_BOTTOM_Y - (NEXT_PAGE_TABLE_TOP + TABLE_HEADER_H),
      }
    );

    const totalPages = pages.length;
    const pageImages: PdfPageImage[] = [];

    // Build KPI card specs for Page 1
    const kpiCards: KpiCardSpec[] = [
      {
        label: 'UKUPNO U PERIODU',
        value: String(summary.total),
        subLines: [
          `${pluralSr(summary.total, 'registrovan nalog', 'registrovana naloga', 'registrovanih naloga')}`,
        ],
        tone: 'navy',
      },
      {
        label: 'VERIFIKOVANE',
        value: String(summary.verified),
        subLines: [
          summary.total > 0 ? `${summary.verifiedRate}% pacijentkinja` : 'nema verifikovanih',
        ],
        tone: 'teal',
      },
      {
        label: 'NEVERIFIKOVANE',
        value: String(summary.unverified),
        subLines: [
          summary.unverified > 0 ? 'čeka verifikaciju' : 'sve verifikovane',
        ],
        tone: summary.unverified > 0 ? 'caution' : 'muted',
      },
      summary.pushEnabledCount !== null
        ? {
            label: 'SA PUSH OBAVEŠTENJIMA',
            value: String(summary.pushEnabledCount),
            subLines: [
              summary.total > 0
                ? `${Math.round((summary.pushEnabledCount / summary.total) * 100)}% ukupno`
                : '0%',
            ],
            tone: 'teal',
          }
        : {
            label: 'STOPA VERIFIKACIJE',
            value: `${summary.verifiedRate}%`,
            subLines: [
              summary.admins > 0
                ? `Admin nalozi: ${summary.admins}`
                : `Sa email adresom: ${summary.withEmail}`,
            ],
            tone: summary.verifiedRate >= 70 ? 'teal' : 'navy',
          },
    ];

    // Pass 2: Paint each A4 page and encode as JPEG
    for (let pIdx = 0; pIdx < totalPages; pIdx++) {
      const isFirstPage = pIdx === 0;
      const pageRows = pages[pIdx];

      drawPageBackground(ctx);
      drawPageHeader(ctx, {
        reportTitle: 'Izveštaj o korisnicima',
        periodLabel,
        generatedDate: generatedAt,
        isFirstPage,
      });

      let tableTopY = NEXT_PAGE_TABLE_TOP;
      if (isFirstPage) {
        drawKpiBar(ctx, KPI_TOP, KPI_H, kpiCards);
        drawSectionHeading(
          ctx,
          SECTION_BASELINE_Y,
          'Pregled registrovanih korisnika',
          `${summary.total} ${pluralSr(summary.total, 'korisnik', 'korisnika', 'korisnika')}`
        );
        tableTopY = PAGE1_TABLE_TOP;
      }

      const emptyRowH = 74;
      const bodyHeight =
        pageRows.length === 0
          ? emptyRowH
          : pageRows.reduce((acc, r) => acc + r.height, 0);
      const tableTotalH = TABLE_HEADER_H + bodyHeight;

      // Clipped rounded table box
      ctx.save();
      roundedRectPath(ctx, MARGIN_X, tableTopY, CONTENT_W, tableTotalH, 12);
      ctx.clip();

      // Table Header Band (London Navy)
      ctx.fillStyle = '#003561';
      ctx.fillRect(MARGIN_X, tableTopY, CONTENT_W, TABLE_HEADER_H);

      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
      ctx.font = `700 14.5px ${BODY_FONT_STACK}`;
      ctx.fillStyle = '#FFFFFF';
      const headY = tableTopY + 31;
      ctx.fillText('#', colX.idx + CELL_PAD_X, headY);
      ctx.fillText('Ime i prezime', colX.name + CELL_PAD_X, headY);
      ctx.fillText('Email adresa', colX.email + CELL_PAD_X, headY);
      ctx.fillText('Status / Uloga', colX.role + CELL_PAD_X, headY);
      ctx.fillText('Datum registracije', colX.created + CELL_PAD_X, headY);

      if (pageRows.length === 0) {
        const ey = tableTopY + TABLE_HEADER_H;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(MARGIN_X, ey, CONTENT_W, emptyRowH);
        ctx.textAlign = 'center';
        ctx.font = `500 17px ${BODY_FONT_STACK}`;
        ctx.fillStyle = '#64748B';
        ctx.fillText(
          'Nema registrovanih korisnika u izabranom periodu.',
          MARGIN_X + CONTENT_W / 2,
          ey + 43
        );
      } else {
        let rowY = tableTopY + TABLE_HEADER_H;
        pageRows.forEach((entry, localIdx) => {
          const r = entry.item.prepared;
          const rh = entry.height;

          // Zebra row shading (#FFFFFF / #F8FAFC)
          ctx.fillStyle = localIdx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
          ctx.fillRect(MARGIN_X, rowY, CONTENT_W, rh);

          if (localIdx > 0) {
            ctx.strokeStyle = '#E2E8F0';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(MARGIN_X, rowY);
            ctx.lineTo(MARGIN_X + CONTENT_W, rowY);
            ctx.stroke();
          }

          ctx.textBaseline = 'alphabetic';
          ctx.textAlign = 'left';

          // Row number
          ctx.font = `600 14.5px ${BODY_FONT_STACK}`;
          ctx.fillStyle = '#64748B';
          ctx.fillText(`${r.rowNumber}.`, colX.idx + CELL_PAD_X, rowY + CELL_PAD_Y + 16);

          // Display Name
          ctx.font = r.isEmptyName
            ? `italic 500 15px ${BODY_FONT_STACK}`
            : `600 15.5px ${BODY_FONT_STACK}`;
          ctx.fillStyle = r.isEmptyName ? '#94A3B8' : '#003561';
          r.nameLines.forEach((line, lIdx) => {
            ctx.fillText(line, colX.name + CELL_PAD_X, rowY + CELL_PAD_Y + 16 + lIdx * LINE_H);
          });

          // Email
          ctx.font = `400 15px ${BODY_FONT_STACK}`;
          ctx.fillStyle = r.isEmptyEmail ? '#94A3B8' : '#1E293B';
          r.emailLines.forEach((line, lIdx) => {
            ctx.fillText(line, colX.email + CELL_PAD_X, rowY + CELL_PAD_Y + 16 + lIdx * LINE_H);
          });

          // Status badge pill
          ctx.font = `700 13px ${BODY_FONT_STACK}`;
          const pillTextW = ctx.measureText(r.roleLabel).width;
          const badgeW = Math.min(colW.role - CELL_PAD_X * 2, pillTextW + 24);
          const badgeH = 28;
          const badgeX = colX.role + CELL_PAD_X;
          const badgeY = rowY + Math.round((Math.min(rh, 56) - badgeH) / 2);

          roundedRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 14);
          if (r.roleTone === 'verified') {
            ctx.fillStyle = '#E6F6F7';
            ctx.fill();
            ctx.fillStyle = '#007A82';
          } else if (r.roleTone === 'admin') {
            ctx.fillStyle = '#003561';
            ctx.fill();
            ctx.fillStyle = '#F2C94C';
          } else {
            ctx.fillStyle = '#FEF3C7';
            ctx.fill();
            ctx.fillStyle = '#92400E';
          }
          ctx.textAlign = 'center';
          ctx.fillText(r.roleLabel, badgeX + badgeW / 2, badgeY + 19);

          // Created At (date + time)
          ctx.textAlign = 'left';
          ctx.font = `600 15px ${BODY_FONT_STACK}`;
          ctx.fillStyle = '#0F172A';
          ctx.fillText(r.dateText, colX.created + CELL_PAD_X, rowY + CELL_PAD_Y + 16);
          if (r.timeText) {
            ctx.font = `400 13px ${BODY_FONT_STACK}`;
            ctx.fillStyle = '#64748B';
            ctx.fillText(`${r.timeText} h`, colX.created + CELL_PAD_X, rowY + CELL_PAD_Y + 37);
          }

          rowY += rh;
        });
      }

      ctx.restore();

      // Outer rounded border
      roundedRectPath(ctx, MARGIN_X, tableTopY, CONTENT_W, tableTotalH, 12);
      ctx.strokeStyle = '#CFDDE9';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      drawPageFooter(ctx, pIdx + 1, totalPages);

      const jpegBytes = await canvasToJpegBytes(canvas);
      pageImages.push({
        jpegBytes,
        pixelWidth: ADMIN_PDF_CANVAS_WIDTH,
        pixelHeight: ADMIN_PDF_CANVAS_HEIGHT,
      });
    }

    const fileName = buildAdminUsersPdfFileName(generatedAt);
    const pdfBytes = wrapJpegsInPdf14(pageImages, {
      title: `Palm+ Izvestaj o korisnicima ${toBelgradeDateKey(generatedAt)}`,
      createdAt: generatedAt,
    });

    const pdfBuffer = pdfBytes.buffer.slice(
      pdfBytes.byteOffset,
      pdfBytes.byteOffset + pdfBytes.byteLength
    ) as ArrayBuffer;
    const blob = new Blob([pdfBuffer], { type: 'application/pdf' });
    const file = new File([blob], fileName, { type: 'application/pdf' });

    return {
      blob,
      file,
      fileName,
      pageCount: totalPages,
      recordCount: input.rows.length,
    };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

// ============================================================================
// Report 2: AI Conversations Multi-Page PDF Generator
// ============================================================================

interface PreparedAiRow {
  rowNumber: number;
  dateText: string;
  timeText: string;
  userLines: string[];
  isAnonymous: boolean;
  langBadge: string;
  questionLines: string[];
  answerLines: string[];
  followUpLines: string[];
}

/**
 * Generates a clean multi-page A4 PDF report of AI assistant conversations for a selected period.
 */
export async function generateAiConversationsPdfReport(
  input: AdminAiPdfInput
): Promise<AdminPdfReportOutput> {
  if (typeof document === 'undefined') {
    throw new Error('Admin PDF generation requires a browser environment');
  }

  await waitForFontsBriefly();

  const generatedAt = input.generatedAt ?? new Date();
  const periodLabel = formatReportPeriod(input.startDate, input.endDate);
  const summary = summarizeAiConversationsReport(input.rows);

  const canvas = document.createElement('canvas');
  canvas.width = ADMIN_PDF_CANVAS_WIDTH;
  canvas.height = ADMIN_PDF_CANVAS_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context');
  }

  try {
    // Column widths summing to CONTENT_W (1112px)
    const colW = {
      idx: 48,
      meta: 216,
      question: 348,
      answer: 500,
    };
    const colX = {
      idx: MARGIN_X,
      meta: MARGIN_X + colW.idx,
      question: MARGIN_X + colW.idx + colW.meta,
      answer: MARGIN_X + colW.idx + colW.meta + colW.question,
    };

    const CELL_PAD_X = 13;
    const CELL_PAD_Y = 14;
    const META_LINE_H = 19;
    const Q_LINE_H = 21;
    const A_LINE_H = 20.5;
    const FU_LINE_H = 18;
    const MIN_ROW_H = 84;

    const measure = (s: string) => ctx.measureText(s).width;

    // Pass 1: Pre-wrap text and measure exact row height
    const preparedRows: Array<{ prepared: PreparedAiRow; height: number }> = input.rows.map(
      (row, idx) => {
        const { dateText, timeText } = formatIsoDateTime(row.timestamp);
        const isAnonymous =
          !row.userId ||
          row.userId.toLowerCase() === 'anonymous' ||
          row.userName.toLowerCase() === 'anonymous';
        const displayUser = isAnonymous ? 'Anonimni korisnik' : row.userName;

        ctx.font = isAnonymous
          ? `italic 500 14px ${BODY_FONT_STACK}`
          : `600 14.5px ${BODY_FONT_STACK}`;
        const userLines = wrapTextSmart(measure, displayUser, colW.meta - CELL_PAD_X * 2, 2);
        const langBadge = getLanguageDisplay(row.language).shortLabel;

        ctx.font = `500 14.5px ${BODY_FONT_STACK}`;
        const questionText = cleanAiTextForPdf(row.userQuestion) || '—';
        const questionLines = wrapTextSmart(
          measure,
          questionText,
          colW.question - CELL_PAD_X * 2,
          10
        );

        ctx.font = `400 14px ${BODY_FONT_STACK}`;
        const answerText = cleanAiTextForPdf(row.modelAnswer) || '—';
        const answerLines = wrapTextSmart(
          measure,
          answerText,
          colW.answer - CELL_PAD_X * 2,
          16
        );

        let followUpLines: string[] = [];
        if (row.followUpQuestions.trim()) {
          ctx.font = `italic 400 12.5px ${BODY_FONT_STACK}`;
          followUpLines = wrapTextSmart(
            measure,
            `Predložena pitanja: ${row.followUpQuestions.trim()}`,
            colW.answer - CELL_PAD_X * 2,
            2
          );
        }

        // Meta column height: date+time line + user lines + language pill
        const metaH = 22 + userLines.length * META_LINE_H + 30;
        const questionH = Math.max(1, questionLines.length) * Q_LINE_H;
        const answerH =
          Math.max(1, answerLines.length) * A_LINE_H +
          (followUpLines.length > 0 ? 8 + followUpLines.length * FU_LINE_H : 0);

        const contentH = Math.max(metaH, questionH, answerH);
        const height = Math.max(MIN_ROW_H, CELL_PAD_Y * 2 + contentH);

        return {
          prepared: {
            rowNumber: idx + 1,
            dateText,
            timeText,
            userLines,
            isAnonymous,
            langBadge,
            questionLines,
            answerLines,
            followUpLines,
          },
          height,
        };
      }
    );

    const PAGE1_HEADER_BOTTOM = 200;
    const KPI_TOP = PAGE1_HEADER_BOTTOM + 22; // 222
    const KPI_H = 158;
    const SECTION_BASELINE_Y = KPI_TOP + KPI_H + 46; // 426
    const PAGE1_TABLE_TOP = SECTION_BASELINE_Y + 18; // 444
    const NEXT_PAGE_TABLE_TOP = 110 + 24; // 134

    const pages = paginateTableRows(
      preparedRows,
      (entry) => entry.height,
      {
        firstPageAvailableHeight: MAX_TABLE_BOTTOM_Y - (PAGE1_TABLE_TOP + TABLE_HEADER_H),
        nextPageAvailableHeight: MAX_TABLE_BOTTOM_Y - (NEXT_PAGE_TABLE_TOP + TABLE_HEADER_H),
      }
    );

    const totalPages = pages.length;
    const pageImages: PdfPageImage[] = [];

    // Prepare KPI strings for Page 1
    const primaryLang = summary.languages[0];
    const otherLangsText = summary.languages
      .slice(1, 4)
      .map((l) => `${l.shortLabel}: ${l.count} (${l.pct}%)`)
      .join(' · ');

    const primaryTopic = summary.topTopics[0];
    const secondaryTopicsText = summary.topTopics
      .slice(1, 3)
      .map((t) => `${t.label} (${t.count})`)
      .join(' · ');

    const kpiCards: KpiCardSpec[] = [
      {
        label: 'UKUPNO RAZGOVORA',
        value: String(summary.total),
        subLines: [
          `${summary.uniqueUsers} ${pluralSr(summary.uniqueUsers, 'prijavljen korisnik', 'prijavljena korisnika', 'prijavljenih korisnika')}`,
          `${summary.anonymousMessages} ${pluralSr(summary.anonymousMessages, 'anonimna poruka', 'anonimne poruke', 'anonimnih poruka')}`,
        ],
        tone: 'navy',
        weight: 0.9,
      },
      {
        label: 'JEZICI RAZGOVORA',
        value: primaryLang ? `${primaryLang.shortLabel} · ${primaryLang.pct}%` : '—',
        subLines: primaryLang
          ? [
              `${primaryLang.label}: ${primaryLang.count} ${pluralSr(primaryLang.count, 'poruka', 'poruke', 'poruka')}`,
              otherLangsText || 'Svi razgovori na jednom jeziku',
            ]
          : ['Nema zabeleženih jezika'],
        tone: 'teal',
        weight: 1.05,
      },
      {
        label: 'NAJČEŠĆE TEME',
        value: primaryTopic ? `${primaryTopic.label}` : 'Opšta pitanja',
        subLines: primaryTopic
          ? [
              `Vodeća tema: ${primaryTopic.count} ${pluralSr(primaryTopic.count, 'pitanje', 'pitanja', 'pitanja')} (${primaryTopic.pct}%)`,
              secondaryTopicsText || `Aktivnih dana u periodu: ${summary.activeDays}`,
            ]
          : [`Aktivnih dana u periodu: ${summary.activeDays}`],
        tone: 'navy',
        weight: 1.25,
      },
    ];

    // Pass 2: Paint each A4 page and encode as JPEG
    for (let pIdx = 0; pIdx < totalPages; pIdx++) {
      const isFirstPage = pIdx === 0;
      const pageRows = pages[pIdx];

      drawPageBackground(ctx);
      drawPageHeader(ctx, {
        reportTitle: 'Izveštaj o razgovorima sa asistentom',
        periodLabel,
        generatedDate: generatedAt,
        isFirstPage,
      });

      let tableTopY = NEXT_PAGE_TABLE_TOP;
      if (isFirstPage) {
        drawKpiBar(ctx, KPI_TOP, KPI_H, kpiCards);
        drawSectionHeading(
          ctx,
          SECTION_BASELINE_Y,
          'Transkript razgovora sa AI asistentom',
          `${summary.total} ${pluralSr(summary.total, 'razgovor', 'razgovora', 'razgovora')}`
        );
        tableTopY = PAGE1_TABLE_TOP;
      }

      const emptyRowH = 74;
      const bodyHeight =
        pageRows.length === 0
          ? emptyRowH
          : pageRows.reduce((acc, r) => acc + r.height, 0);
      const tableTotalH = TABLE_HEADER_H + bodyHeight;

      ctx.save();
      roundedRectPath(ctx, MARGIN_X, tableTopY, CONTENT_W, tableTotalH, 12);
      ctx.clip();

      // Table Header Band (London Navy)
      ctx.fillStyle = '#003561';
      ctx.fillRect(MARGIN_X, tableTopY, CONTENT_W, TABLE_HEADER_H);

      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
      ctx.font = `700 14.5px ${BODY_FONT_STACK}`;
      ctx.fillStyle = '#FFFFFF';
      const headY = tableTopY + 31;
      ctx.fillText('#', colX.idx + CELL_PAD_X, headY);
      ctx.fillText('Datum i korisnik', colX.meta + CELL_PAD_X, headY);
      ctx.fillText('Pitanje korisnika', colX.question + CELL_PAD_X, headY);
      ctx.fillText('Odgovor AI asistenta', colX.answer + CELL_PAD_X, headY);

      if (pageRows.length === 0) {
        const ey = tableTopY + TABLE_HEADER_H;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(MARGIN_X, ey, CONTENT_W, emptyRowH);
        ctx.textAlign = 'center';
        ctx.font = `500 17px ${BODY_FONT_STACK}`;
        ctx.fillStyle = '#64748B';
        ctx.fillText(
          'Nema zabeleženih razgovora sa AI asistentom u izabranom periodu.',
          MARGIN_X + CONTENT_W / 2,
          ey + 43
        );
      } else {
        let rowY = tableTopY + TABLE_HEADER_H;
        pageRows.forEach((entry, localIdx) => {
          const r = entry.item.prepared;
          const rh = entry.height;

          // Zebra rows (#FFFFFF / #F8FAFC)
          ctx.fillStyle = localIdx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
          ctx.fillRect(MARGIN_X, rowY, CONTENT_W, rh);

          // Horizontal divider
          if (localIdx > 0) {
            ctx.strokeStyle = '#E2E8F0';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(MARGIN_X, rowY);
            ctx.lineTo(MARGIN_X + CONTENT_W, rowY);
            ctx.stroke();
          }

          // Subtle vertical separators for dense multi-line AI columns
          ctx.strokeStyle = '#EDF2F7';
          ctx.lineWidth = 1;
          for (const dividerX of [colX.question, colX.answer]) {
            ctx.beginPath();
            ctx.moveTo(dividerX, rowY);
            ctx.lineTo(dividerX, rowY + rh);
            ctx.stroke();
          }

          ctx.textBaseline = 'alphabetic';
          ctx.textAlign = 'left';

          // Row #
          ctx.font = `600 14px ${BODY_FONT_STACK}`;
          ctx.fillStyle = '#64748B';
          ctx.fillText(`${r.rowNumber}.`, colX.idx + CELL_PAD_X, rowY + CELL_PAD_Y + 15);

          // Meta column: Date + Time, User Name, Language pill
          let metaY = rowY + CELL_PAD_Y + 15;
          ctx.font = `700 13.5px ${BODY_FONT_STACK}`;
          ctx.fillStyle = '#003561';
          const dtLine = r.timeText ? `${r.dateText} · ${r.timeText}` : r.dateText;
          ctx.fillText(dtLine, colX.meta + CELL_PAD_X, metaY);
          metaY += 22;

          ctx.font = r.isAnonymous
            ? `italic 500 14px ${BODY_FONT_STACK}`
            : `600 14.5px ${BODY_FONT_STACK}`;
          ctx.fillStyle = r.isAnonymous ? '#64748B' : '#0F172A';
          r.userLines.forEach((line) => {
            ctx.fillText(line, colX.meta + CELL_PAD_X, metaY);
            metaY += META_LINE_H;
          });

          // Language pill
          const pillY = metaY - 9;
          ctx.font = `700 11.5px ${BODY_FONT_STACK}`;
          const pillW = Math.max(46, ctx.measureText(r.langBadge).width + 18);
          roundedRectPath(ctx, colX.meta + CELL_PAD_X, pillY, pillW, 22, 11);
          ctx.fillStyle = '#EAF3F8';
          ctx.fill();
          ctx.textAlign = 'center';
          ctx.fillStyle = '#003561';
          ctx.fillText(r.langBadge, colX.meta + CELL_PAD_X + pillW / 2, pillY + 15);

          // Question column
          ctx.textAlign = 'left';
          ctx.font = `500 14.5px ${BODY_FONT_STACK}`;
          ctx.fillStyle = '#0F172A';
          r.questionLines.forEach((line, lIdx) => {
            ctx.fillText(
              line,
              colX.question + CELL_PAD_X,
              rowY + CELL_PAD_Y + 15 + lIdx * Q_LINE_H
            );
          });

          // Answer column
          ctx.font = `400 14px ${BODY_FONT_STACK}`;
          ctx.fillStyle = '#334155';
          let ansY = rowY + CELL_PAD_Y + 15;
          r.answerLines.forEach((line) => {
            ctx.fillText(line, colX.answer + CELL_PAD_X, ansY);
            ansY += A_LINE_H;
          });

          if (r.followUpLines.length > 0) {
            ansY += 6;
            ctx.font = `italic 400 12.5px ${BODY_FONT_STACK}`;
            ctx.fillStyle = '#64748B';
            r.followUpLines.forEach((line) => {
              ctx.fillText(line, colX.answer + CELL_PAD_X, ansY);
              ansY += FU_LINE_H;
            });
          }

          rowY += rh;
        });
      }

      ctx.restore();

      // Outer rounded border
      roundedRectPath(ctx, MARGIN_X, tableTopY, CONTENT_W, tableTotalH, 12);
      ctx.strokeStyle = '#CFDDE9';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      drawPageFooter(ctx, pIdx + 1, totalPages);

      const jpegBytes = await canvasToJpegBytes(canvas);
      pageImages.push({
        jpegBytes,
        pixelWidth: ADMIN_PDF_CANVAS_WIDTH,
        pixelHeight: ADMIN_PDF_CANVAS_HEIGHT,
      });
    }

    const fileName = buildAdminAiPdfFileName(generatedAt);
    const pdfBytes = wrapJpegsInPdf14(pageImages, {
      title: `Palm+ Izvestaj o AI razgovorima ${toBelgradeDateKey(generatedAt)}`,
      createdAt: generatedAt,
    });

    const pdfBuffer = pdfBytes.buffer.slice(
      pdfBytes.byteOffset,
      pdfBytes.byteOffset + pdfBytes.byteLength
    ) as ArrayBuffer;
    const blob = new Blob([pdfBuffer], { type: 'application/pdf' });
    const file = new File([blob], fileName, { type: 'application/pdf' });

    return {
      blob,
      file,
      fileName,
      pageCount: totalPages,
      recordCount: input.rows.length,
    };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

// ============================================================================
// Browser Download Trigger
// ============================================================================

export function downloadAdminPdfBlob(blob: Blob, fileName: string): void {
  if (typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
