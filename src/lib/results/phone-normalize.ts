export interface ParsedClinicPhone {
  raw: string;
  canonical: string;
  annotation: string | null;
  hasRelativeNote: boolean;
}

const SERBIAN_CHAR_FOLD: Record<string, string> = {
  č: 'c',
  ć: 'c',
  ž: 'z',
  š: 's',
  đ: 'dj',
  Č: 'c',
  Ć: 'c',
  Ž: 'z',
  Š: 's',
  Đ: 'dj',
};

function foldSerbianLower(input: string): string {
  if (!input) return '';
  return input
    .replace(/[čćžšđČĆŽŠĐ]/g, (ch) => SERBIAN_CHAR_FOLD[ch] || ch)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

const RELATIVE_WORD_SET = new Set<string>([
  'majka',
  'majke',
  'majcin',
  'mama',
  'mame',
  'mamin',
  'otac',
  'oca',
  'ocev',
  'tata',
  'tate',
  'tatin',
  'suprug',
  'supruga',
  'suprugov',
  'muz',
  'muza',
  'muzevljev',
  'sin',
  'sina',
  'cerka',
  'cerke',
  'cerkin',
  'kcerka',
  'kcerke',
  'kceri',
  'sestra',
  'sestre',
  'sestrin',
  'brat',
  'brata',
  'bratov',
  'baba',
  'babe',
  'baka',
  'bake',
  'deda',
  'dede',
]);

const CHANNEL_WORD_SET = new Set<string>([
  'viber',
  'whatsapp',
  'wa',
  'posao',
  'kuca',
  'kuci',
  'mob',
  'mobilni',
  'fix',
  'fiksni',
]);

const EMAIL_TOKEN_REGEX = /[^\s,;()[\]]+@[^\s,;()[\]]+\.[^\s,;()[\]]+/g;

function countDigits(value: string): number {
  let count = 0;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code >= 48 && code <= 57) count += 1;
  }
  return count;
}

/**
 * Canonicalizes a single raw phone string into bare international digits (no leading `+`).
 * Handles Serbian mobile/landline domestic formats (`06x`, `011`, `021`), Pult V2 missing-zero
 * mobile numbers (`641234567`), `+381 064...` / `00381 064...` typos, and international E.164 numbers.
 * Returns `''` when input is invalid, an email address, or too short.
 */
export function normalizeCanonicalPhone(raw: string): string {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return '';

  const rawDigitCount = countDigits(trimmed);
  if (trimmed.includes('@') && rawDigitCount < 6) {
    return '';
  }

  // Strip embedded email tokens (e.g. "064/123-4567 ana85@gmail.com") so email digits never pollute phone digits
  const withoutEmails = trimmed.replace(EMAIL_TOKEN_REGEX, ' ').trim();
  if (!withoutEmails) return '';
  if (withoutEmails.includes('@') && countDigits(withoutEmails) < 6) {
    return '';
  }

  // Detect leading `+` before the very first digit (supports "+381...", "(+381)...", "mob: +381...")
  const startsWithPlus = /^[^\d+]*\+/.test(withoutEmails);
  const digits = withoutEmails.replace(/\D/g, '');
  if (!digits) return '';

  if (startsWithPlus) {
    let d = digits;
    if (d.startsWith('3810')) {
      d = '381' + d.slice(4);
    }
    return d.length >= 8 ? d : '';
  }

  if (digits.startsWith('00')) {
    let rest = digits.slice(2);
    if (rest.startsWith('3810')) {
      rest = '381' + rest.slice(4);
    }
    return rest.length >= 8 ? rest : '';
  }

  if (digits.startsWith('381')) {
    let d = digits;
    if (d.startsWith('3810') && d.length >= 11) {
      d = '381' + d.slice(4);
    }
    if (d.length >= 10 && d.length <= 12) {
      return d;
    }
    return d.length > 12 ? d : '';
  }

  if (digits.startsWith('0') && digits.length >= 8 && digits.length <= 11) {
    return '381' + digits.slice(1);
  }

  if (digits.startsWith('6') && (digits.length === 8 || digits.length === 9)) {
    return '381' + digits;
  }

  return digits.length >= 8 ? digits : '';
}

/**
 * Splits a segment on `/` ONLY at slash positions where BOTH left and right sides
 * contain `>= 6` digits. Keeps `064/123-4567` and `011/322-60-40` intact as a single
 * phone while splitting `064/111-2222 / 063/333-4444` or `0641234567 / 0637654321`.
 */
function splitOnDualNumberSlashes(segment: string): string[] {
  for (let i = 0; i < segment.length; i++) {
    if (segment[i] !== '/') continue;
    const left = segment.slice(0, i);
    const right = segment.slice(i + 1);
    if (countDigits(left) >= 6 && countDigits(right) >= 6) {
      return [left, ...splitOnDualNumberSlashes(right)];
    }
  }
  return [segment];
}

/**
 * Splits a single segment containing `>= 17` digits when two phone numbers
 * (`06...`, `01...`, `+381...`, `00381...`, `3816...`, or `6xxxxxxxx`) were separated only by spaces.
 */
function splitOnSpaceSeparatedDualNumbers(segment: string): string[] {
  if (countDigits(segment) < 17) return [segment];

  // Look for whitespace boundaries where the right side starts a new phone number
  // (optionally preceded by a `label:` like `majka: 063...`) and both sides have >= 8 digits.
  const boundaryRegex =
    /\s+(?=(?:[A-Za-zČĆŽŠĐčćžšđ]+\s*:\s*)?(?:\(\s*)?(?:\+381|00381|381[1-9]|0[1-9]\d|6\d{7,8}\b|\+[1-9]\d))/g;

  let match: RegExpExecArray | null;
  while ((match = boundaryRegex.exec(segment)) !== null) {
    const left = segment.slice(0, match.index);
    const right = segment.slice(match.index + match[0].length);
    if (countDigits(left) >= 8 && countDigits(right) >= 8) {
      return [left, ...splitOnSpaceSeparatedDualNumbers(right)];
    }
  }

  return [segment];
}

function extractAnnotationInfo(tokenWithoutEmails: string): {
  annotation: string | null;
  hasRelativeNote: boolean;
} {
  // Keep letters (including Serbian Latin/Cyrillic if any) and spaces to inspect note words
  const noteLettersOnly = tokenWithoutEmails
    .replace(/[0-9+/\\._-]+/g, ' ')
    .replace(/[()[\]{}:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!noteLettersOnly) {
    return { annotation: null, hasRelativeNote: false };
  }

  const folded = foldSerbianLower(noteLettersOnly);
  const words = folded.split(/[^a-z0-9]+/).filter(Boolean);
  if (words.length === 0) {
    return { annotation: null, hasRelativeNote: false };
  }

  const hasRelativeNote = words.some((w) => RELATIVE_WORD_SET.has(w));
  if (hasRelativeNote) {
    return {
      annotation: noteLettersOnly,
      hasRelativeNote: true,
    };
  }

  const hasChannelNote = words.some((w) => CHANNEL_WORD_SET.has(w));
  if (hasChannelNote) {
    return {
      annotation: noteLettersOnly,
      hasRelativeNote: false,
    };
  }

  return {
    annotation: noteLettersOnly,
    hasRelativeNote: false,
  };
}

/**
 * Parses a raw Pult V2 phone field (`phone1` or `phone2`) into one or more canonicalized
 * phone entries with relative (`majka`, `otac`, `suprug`, `muž`, `ćerka`, ...) vs channel
 * (`viber`, `whatsapp`, `posao`, `kuća`, ...) annotation detection.
 */
export function parseClinicPhoneField(rawField: string): ParsedClinicPhone[] {
  const input = String(rawField ?? '').trim();
  if (!input) return [];

  const primarySegments = input
    .split(/[;,\r\n|]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const tokens: string[] = [];
  for (const seg of primarySegments) {
    for (const slashPart of splitOnDualNumberSlashes(seg)) {
      const trimmedSlash = slashPart.trim();
      if (!trimmedSlash) continue;
      for (const spacePart of splitOnSpaceSeparatedDualNumbers(trimmedSlash)) {
        const trimmedSpace = spacePart.trim();
        if (trimmedSpace) tokens.push(trimmedSpace);
      }
    }
  }

  const byCanonical = new Map<string, ParsedClinicPhone>();

  for (const token of tokens) {
    if (token.includes('@') && countDigits(token) < 6) {
      continue;
    }
    const tokenWithoutEmails = token.replace(EMAIL_TOKEN_REGEX, ' ').trim();
    if (!tokenWithoutEmails) continue;

    const canonical = normalizeCanonicalPhone(tokenWithoutEmails);
    if (!canonical) continue;

    const { annotation, hasRelativeNote } = extractAnnotationInfo(tokenWithoutEmails);
    const existing = byCanonical.get(canonical);

    if (!existing) {
      byCanonical.set(canonical, {
        raw: token,
        canonical,
        annotation,
        hasRelativeNote,
      });
    } else {
      if (hasRelativeNote && !existing.hasRelativeNote) {
        existing.hasRelativeNote = true;
        existing.annotation = annotation || existing.annotation;
      } else if (!existing.annotation && annotation) {
        existing.annotation = annotation;
      }
    }
  }

  return Array.from(byCanonical.values());
}
