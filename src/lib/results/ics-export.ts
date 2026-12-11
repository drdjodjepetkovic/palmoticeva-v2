/**
 * Pure client-side RFC 5545 `.ics` calendar generator for follow-up exams and therapy reminders.
 * Produces UTF-8 CRLF output with `Europe/Belgrade` VTIMEZONE and dual alarms (1 day + 2 hours prior)
 * compatible with Apple Calendar (iOS/macOS), Google Calendar (Android/Web), and Outlook.
 */

export interface FollowUpIcsOptions {
  title: string;
  dateIso: string;
  description?: string;
  location?: string;
  durationMinutes?: number;
  fileName?: string;
}

const DEFAULT_LOCATION = 'Ginekološka ordinacija Palmotićeva, Palmotićeva 33, Beograd';
const BELGRADE_TZ = 'Europe/Belgrade';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/**
 * RFC 5545 Section 3.1 line folding: max 75 UTF-8 octets per line,
 * folded with CRLF + single space without splitting multi-byte UTF-8 characters.
 */
function foldIcsLine(line: string): string {
  const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
  if (!encoder) {
    // Fallback character-based folding
    if (line.length <= 70) return line;
    const chunks: string[] = [];
    let pos = 0;
    while (pos < line.length) {
      const limit = chunks.length === 0 ? 70 : 69;
      chunks.push(line.slice(pos, pos + limit));
      pos += limit;
    }
    return chunks.join('\r\n ');
  }

  if (encoder.encode(line).length <= 75) return line;

  const chunks: string[] = [];
  let current = '';
  let currentBytes = 0;
  let maxBytes = 75;

  for (const ch of line) {
    const chBytes = encoder.encode(ch).length;
    if (currentBytes + chBytes > maxBytes && current.length > 0) {
      chunks.push(current);
      current = ch;
      currentBytes = chBytes;
      maxBytes = 74; // continuation line starts with a 1-byte space
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks.join('\r\n ');
}

interface ParsedBelgradeDateTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

function getCurrentBelgradeParts(date: Date = new Date()): ParsedBelgradeDateTime {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: BELGRADE_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const num = (type: string, fallback: number) => {
    const raw = parts.find((p) => p.type === type)?.value;
    const parsed = raw ? Number(raw) : Number.NaN;
    return Number.isFinite(parsed) ? parsed : fallback;
  };

  let hour = num('hour', 9);
  if (hour === 24) hour = 0;

  return {
    year: num('year', date.getFullYear()),
    month: num('month', date.getMonth() + 1),
    day: num('day', date.getDate()),
    hour,
    minute: num('minute', 0),
  };
}

function parseBelgradeDateTime(dateIso: string): ParsedBelgradeDateTime {
  const trimmed = (dateIso || '').trim();

  // 1. Pure YYYY-MM-DD -> 09:00 Europe/Belgrade
  const dateOnly = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnly) {
    return {
      year: Number(dateOnly[1]),
      month: Number(dateOnly[2]),
      day: Number(dateOnly[3]),
      hour: 9,
      minute: 0,
    };
  }

  // 2. Serbian DD.MM.YYYY (optionally with HH:mm)
  const srDate = trimmed.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})\.?(?:\s+(\d{1,2}):(\d{2}))?$/);
  if (srDate) {
    const hour = srDate[4] ? Number(srDate[4]) : 9;
    const minute = srDate[5] ? Number(srDate[5]) : 0;
    return {
      year: Number(srDate[3]),
      month: Number(srDate[2]),
      day: Number(srDate[1]),
      hour: hour === 0 && minute === 0 ? 9 : hour,
      minute,
    };
  }

  // 3. Naive ISO datetime without timezone suffix: YYYY-MM-DDTHH:mm(:ss)?
  const naiveIso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})(?::\d{2})?$/);
  if (naiveIso) {
    const hour = Number(naiveIso[4]);
    const minute = Number(naiveIso[5]);
    return {
      year: Number(naiveIso[1]),
      month: Number(naiveIso[2]),
      day: Number(naiveIso[3]),
      hour: hour === 0 && minute === 0 ? 9 : hour,
      minute,
    };
  }

  // 4. Full ISO with Z or offset -> project into Europe/Belgrade
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    const isUtcMidnight = /T00:00(:00(\.0+)?)?Z$/i.test(trimmed);
    if (isUtcMidnight) {
      return {
        year: parsed.getUTCFullYear(),
        month: parsed.getUTCMonth() + 1,
        day: parsed.getUTCDate(),
        hour: 9,
        minute: 0,
      };
    }
    const parts = getCurrentBelgradeParts(parsed);
    if (parts.hour === 0 && parts.minute === 0) {
      parts.hour = 9;
    }
    return parts;
  }

  // Fallback: today 09:00 Europe/Belgrade
  const today = getCurrentBelgradeParts(new Date());
  return {
    year: today.year,
    month: today.month,
    day: today.day,
    hour: 9,
    minute: 0,
  };
}

function addMinutesLocal(
  dt: ParsedBelgradeDateTime,
  minutesToAdd: number
): ParsedBelgradeDateTime {
  const baseUtc = new Date(
    Date.UTC(dt.year, dt.month - 1, dt.day, dt.hour, dt.minute, 0, 0) +
      minutesToAdd * 60 * 1000
  );
  return {
    year: baseUtc.getUTCFullYear(),
    month: baseUtc.getUTCMonth() + 1,
    day: baseUtc.getUTCDate(),
    hour: baseUtc.getUTCHours(),
    minute: baseUtc.getUTCMinutes(),
  };
}

function formatIcsLocalDateTime(dt: ParsedBelgradeDateTime): string {
  return `${dt.year}${pad2(dt.month)}${pad2(dt.day)}T${pad2(dt.hour)}${pad2(dt.minute)}00`;
}

/**
 * Extracts a clean `YYYY-MM-DD` date string (Europe/Belgrade) from a followUpDate value
 * suitable for pre-filling booking URLs and calendar titles.
 */
export function extractBelgradeDateKeyFromIso(dateIso: string | null | undefined): string | null {
  const trimmed = (dateIso || '').trim();
  if (!trimmed) return null;

  const dateOnly = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (dateOnly) {
    return `${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}`;
  }

  const srDate = trimmed.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (srDate) {
    return `${srDate[3]}-${pad2(Number(srDate[2]))}-${pad2(Number(srDate[1]))}`;
  }

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    const parts = getCurrentBelgradeParts(parsed);
    return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;
  }

  return null;
}

/**
 * Returns the recommended YYYY-MM-DD date in Europe/Belgrade for starting a therapy reminder
 * (today if before 09:00 Belgrade time, otherwise tomorrow so 09:00 and 2h alarms fire cleanly).
 */
export function getNextTherapyStartDateKey(): string {
  const nowParts = getCurrentBelgradeParts(new Date());
  if (nowParts.hour < 9) {
    return `${nowParts.year}-${pad2(nowParts.month)}-${pad2(nowParts.day)}`;
  }
  const tomorrow = addMinutesLocal(
    { year: nowParts.year, month: nowParts.month, day: nowParts.day, hour: 9, minute: 0 },
    24 * 60
  );
  return `${tomorrow.year}-${pad2(tomorrow.month)}-${pad2(tomorrow.day)}`;
}

/**
 * Builds a complete RFC 5545 `.ics` string with `Europe/Belgrade` VTIMEZONE,
 * CRLF line endings, UTF-8 byte-safe line folding, and two alarms (1 day & 2 hours prior).
 */
export function buildFollowUpIcs({
  title,
  dateIso,
  description,
  location,
  durationMinutes = 30,
}: FollowUpIcsOptions): string {
  const start = parseBelgradeDateTime(dateIso);
  const safeDuration = Math.max(15, Math.min(240, Math.round(durationMinutes)));
  const end = addMinutesLocal(start, safeDuration);

  const startStr = formatIcsLocalDateTime(start);
  const endStr = formatIcsLocalDateTime(end);
  const dtStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const randomSuffix = Math.random().toString(36).slice(2, 8);
  const uid = `palmplus-${startStr}-${randomSuffix}@palmoticeva.com`;

  const cleanTitle = (title || 'Kontrolni pregled — Palmotićeva').trim();
  const cleanLocation = (location || DEFAULT_LOCATION).trim();
  const cleanDescription = (
    description ||
    'Podsetnik iz Palm + · Ginekološka ordinacija Palmotićeva, Palmotićeva 33, Beograd · Tel: +381 11 322 60 40'
  ).trim();

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Palmoticeva//Palm +//SR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VTIMEZONE',
    `TZID:${BELGRADE_TZ}`,
    `X-LIC-LOCATION:${BELGRADE_TZ}`,
    'BEGIN:DAYLIGHT',
    'TZOFFSETFROM:+0100',
    'TZOFFSETTO:+0200',
    'TZNAME:CEST',
    'DTSTART:19700329T020000',
    'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
    'END:DAYLIGHT',
    'BEGIN:STANDARD',
    'TZOFFSETFROM:+0200',
    'TZOFFSETTO:+0100',
    'TZNAME:CET',
    'DTSTART:19701025T030000',
    'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
    'END:STANDARD',
    'END:VTIMEZONE',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART;TZID=${BELGRADE_TZ}:${startStr}`,
    `DTEND;TZID=${BELGRADE_TZ}:${endStr}`,
    `SUMMARY:${escapeIcsText(cleanTitle)}`,
    `DESCRIPTION:${escapeIcsText(cleanDescription)}`,
    `LOCATION:${escapeIcsText(cleanLocation)}`,
    'STATUS:CONFIRMED',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(cleanTitle)}`,
    'TRIGGER:-P1D',
    'END:VALARM',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(cleanTitle)}`,
    'TRIGGER:-PT2H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}

/**
 * Generates an RFC 5545 `.ics` file and triggers browser download / handoff to
 * Apple Calendar (iOS/macOS) or Google Calendar (Android).
 */
export function downloadFollowUpIcs(options: FollowUpIcsOptions): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }

  const icsContent = buildFollowUpIcs(options);
  const dateSlug = extractBelgradeDateKeyFromIso(options.dateIso) || 'podsetnik';
  const fileName = options.fileName || `palmoticeva_podsetnik_${dateSlug}.ics`;

  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);

  return true;
}
