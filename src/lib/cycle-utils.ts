import type { Cycle } from '@/types/user';
import type { LanguageCode } from '@/types/content';

export const BELGRADE_TIMEZONE = 'Europe/Belgrade';

const MS_PER_DAY = 86_400_000;

/**
 * Safely converts a Firestore Client/Admin Timestamp, serialized timestamp object,
 * Date, ISO string, or epoch ms into a valid Date (or null if invalid/missing).
 */
export function safeToDate(raw: unknown): Date | null {
  if (!raw) return null;
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? null : raw;
  }
  if (typeof raw === 'object' && raw !== null) {
    const obj = raw as { toDate?: unknown; seconds?: unknown; _seconds?: unknown };
    if (typeof obj.toDate === 'function') {
      try {
        const d = (obj.toDate as () => Date)();
        return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
      } catch {
        return null;
      }
    }
    const secs = typeof obj.seconds === 'number' ? obj.seconds : typeof obj._seconds === 'number' ? obj._seconds : null;
    if (secs !== null) {
      const d = new Date(secs * 1000);
      return Number.isNaN(d.getTime()) ? null : d;
    }
  }
  if (typeof raw === 'string' || typeof raw === 'number') {
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/**
 * Parses raw Firestore cycle entries into Belgrade-normalized Cycle objects,
 * silently skipping any malformed record with a missing/invalid startDate.
 */
export function parseCyclesSafe(rawCycles: unknown): Cycle[] {
  if (!Array.isArray(rawCycles)) return [];
  const result: Cycle[] = [];
  for (const raw of rawCycles) {
    if (!raw || typeof raw !== 'object') continue;
    const entry = raw as { id?: unknown; startDate?: unknown; endDate?: unknown; type?: unknown };
    const start = safeToDate(entry.startDate);
    if (!start) continue;
    const end = safeToDate(entry.endDate);
    result.push({
      id: typeof entry.id === 'string' && entry.id ? entry.id : String(start.getTime()),
      startDate: toCalendarDate(start),
      endDate: end ? toCalendarDate(end) : null,
      type: entry.type === 'irregular' ? 'irregular' : 'regular',
    });
  }
  return result;
}

const belgradeKeyFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: BELGRADE_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Returns the canonical YYYY-MM-DD calendar key in the clinic's Europe/Belgrade timezone.
 * Eliminates +/-1 day drift between 00:00 local midnight timestamps and 12:00Z server timestamps.
 */
export function toBelgradeDateKey(date: Date): string {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    return belgradeKeyFormatter.format(new Date());
  }
  return belgradeKeyFormatter.format(date);
}

/**
 * Parses a YYYY-MM-DD key into a local-noon Date (12:00:00) so DST transitions
 * and calendar day pickers never cross midnight boundaries.
 */
export function parseDateKeyToLocalNoon(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0, 0);
  }
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

/**
 * Normalizes any Timestamp/Date into a local-noon Date matching its Europe/Belgrade calendar date.
 */
export function toCalendarDate(date: Date): Date {
  return parseDateKeyToLocalNoon(toBelgradeDateKey(date));
}

/**
 * Normalizes a Date selected in a UI calendar picker (preserving its visible calendar day).
 */
export function fromPickerDate(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0, 0);
}

/**
 * Returns today's calendar date in Europe/Belgrade as a local-noon Date.
 */
export function getTodayBelgrade(): Date {
  return toCalendarDate(new Date());
}

function dateKeyToUtcMs(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/**
 * Computes exact whole calendar days (later - earlier) in Europe/Belgrade,
 * completely immune to 23h/25h DST transitions or mixed timestamp hours.
 */
export function diffCalendarDays(later: Date, earlier: Date): number {
  const laterMs = dateKeyToUtcMs(toBelgradeDateKey(later));
  const earlierMs = dateKeyToUtcMs(toBelgradeDateKey(earlier));
  return Math.round((laterMs - earlierMs) / MS_PER_DAY);
}

/**
 * Adds a signed integer number of calendar days in Europe/Belgrade.
 */
export function addCalendarDays(date: Date, days: number): Date {
  const baseMs = dateKeyToUtcMs(toBelgradeDateKey(date));
  const target = new Date(baseMs + Math.trunc(days) * MS_PER_DAY);
  const y = target.getUTCFullYear();
  const m = String(target.getUTCMonth() + 1).padStart(2, '0');
  const d = String(target.getUTCDate()).padStart(2, '0');
  return parseDateKeyToLocalNoon(`${y}-${m}-${d}`);
}

export function isSameCalendarDay(a: Date, b: Date): boolean {
  return toBelgradeDateKey(a) === toBelgradeDateKey(b);
}

export type CycleIntervalStatus =
  | 'ongoing'
  | 'normal'
  | 'short_cycle'
  | 'long_cycle'
  | 'short_gap'
  | 'tracking_gap';

export interface CycleDisplayMeta {
  isActuallyOngoing: boolean;
  effectiveEndDate: Date | null;
  isEstimatedEnd: boolean;
  bleedingDays: number;
  intervalDays: number | null;
  intervalStatus: CycleIntervalStatus;
}

export const MIN_TYPICAL_PERIOD_DAYS = 2;
export const MAX_TYPICAL_PERIOD_DAYS = 8;

/**
 * Returns a physiologically normal average period duration (2–8 days) for
 * predictions and unclosed-cycle estimates so an isolated prolonged bleeding
 * episode (> 8 days) never corrupts future forecasts or overwrites the fertile window.
 */
export function getEffectiveAveragePeriodLength(avgPeriodLength?: number | null): number {
  if (!avgPeriodLength || !Number.isFinite(avgPeriodLength) || avgPeriodLength <= 0) {
    return 5;
  }
  return Math.max(
    MIN_TYPICAL_PERIOD_DAYS,
    Math.min(MAX_TYPICAL_PERIOD_DAYS, Math.round(avgPeriodLength))
  );
}

/**
 * Industry-standard (Flo / Clue / Apple Health) display and clinical metadata for a regular cycle:
 * - Only the most recent cycle with endDate=null AND started within <= max(10, avgPeriod+4) days
 *   is treated as truly "ongoing" ("u toku").
 * - Older cycles with endDate=null auto-close to an estimated end date (start + safeAvgPeriod - 1,
 *   clamped before nextCycle - 1 and today) so 2024/2025 entries never display as "u toku".
 * - Intervals > 60 days are classified as tracking gaps (not 464-day cycles); intervals < 14 days
 *   are flagged as short gaps (possible accidental end-date entry or intermenstrual bleeding).
 */
export function getCycleDisplayMeta(
  cycle: Cycle,
  nextCycle: Cycle | undefined,
  avgPeriodLength: number,
  today: Date = getTodayBelgrade()
): CycleDisplayMeta {
  const safeAvgPeriod = getEffectiveAveragePeriodLength(avgPeriodLength);
  const daysSinceStart = diffCalendarDays(today, cycle.startDate);
  const ongoingWindow = Math.max(10, safeAvgPeriod + 4);

  const isActuallyOngoing =
    !nextCycle &&
    !cycle.endDate &&
    daysSinceStart >= 0 &&
    daysSinceStart <= ongoingWindow;

  let effectiveEndDate: Date | null = null;
  let isEstimatedEnd = false;
  let bleedingDays = safeAvgPeriod;

  if (cycle.endDate) {
    effectiveEndDate = cycle.endDate;
    isEstimatedEnd = false;
    bleedingDays = Math.max(1, diffCalendarDays(cycle.endDate, cycle.startDate) + 1);
  } else if (isActuallyOngoing) {
    effectiveEndDate = null;
    isEstimatedEnd = false;
    bleedingDays = Math.max(1, daysSinceStart + 1);
  } else {
    let estEnd = addCalendarDays(cycle.startDate, safeAvgPeriod - 1);
    if (nextCycle) {
      const dayBeforeNext = addCalendarDays(nextCycle.startDate, -1);
      if (diffCalendarDays(estEnd, dayBeforeNext) > 0) {
        estEnd = diffCalendarDays(dayBeforeNext, cycle.startDate) >= 0 ? dayBeforeNext : cycle.startDate;
      }
    }
    if (diffCalendarDays(estEnd, today) > 0) {
      estEnd = today;
    }
    effectiveEndDate = estEnd;
    isEstimatedEnd = true;
    bleedingDays = Math.max(1, diffCalendarDays(estEnd, cycle.startDate) + 1);
  }

  const intervalDays = nextCycle ? Math.max(1, diffCalendarDays(nextCycle.startDate, cycle.startDate)) : null;

  let intervalStatus: CycleIntervalStatus = 'ongoing';
  if (intervalDays !== null) {
    if (intervalDays > 60) intervalStatus = 'tracking_gap';
    else if (intervalDays < 14) intervalStatus = 'short_gap';
    else if (intervalDays < 21) intervalStatus = 'short_cycle';
    else if (intervalDays > 35) intervalStatus = 'long_cycle';
    else intervalStatus = 'normal';
  }

  return {
    isActuallyOngoing,
    effectiveEndDate,
    isEstimatedEnd,
    bleedingDays,
    intervalDays,
    intervalStatus,
  };
}

export const recalculateAverages = (
  allCycles: Cycle[],
  currentAvgCycleLength: number,
  currentAvgPeriodLength: number
): { newAvgCycleLength: number; newAvgPeriodLength: number } => {
  const sortedCycles = allCycles
    .filter((c) => c.type === 'regular')
    .slice()
    .sort((a, b) => diffCalendarDays(a.startDate, b.startDate));

  let newAvgCycleLength = currentAvgCycleLength || 28;
  if (sortedCycles.length > 1) {
    const cycleLengths: number[] = [];
    for (let i = 1; i < sortedCycles.length; i++) {
      const diff = diffCalendarDays(sortedCycles[i].startDate, sortedCycles[i - 1].startDate);
      if (diff >= 21 && diff <= 45) {
        cycleLengths.push(diff);
      }
    }
    const recentCycleLengths = cycleLengths.slice(-6);
    if (recentCycleLengths.length > 0) {
      newAvgCycleLength = Math.round(
        recentCycleLengths.reduce((a, b) => a + b, 0) / recentCycleLengths.length
      );
    }
  }

  let newAvgPeriodLength = getEffectiveAveragePeriodLength(currentAvgPeriodLength);
  const completedPeriods = sortedCycles
    .filter((c) => c.endDate)
    .map((c) => diffCalendarDays(c.endDate!, c.startDate) + 1)
    .filter((l) => l >= MIN_TYPICAL_PERIOD_DAYS && l <= MAX_TYPICAL_PERIOD_DAYS);
  const recentPeriodLengths = completedPeriods.slice(-6);
  if (recentPeriodLengths.length > 0) {
    newAvgPeriodLength = Math.round(
      recentPeriodLengths.reduce((a, b) => a + b, 0) / recentPeriodLengths.length
    );
  }

  return { newAvgCycleLength, newAvgPeriodLength };
};

export type CalendarExportResult = {
  google?: {
    periodUrl: string;
    fertileUrl: string;
  };
  icsData?: {
    period: string;
    fertile: string;
  };
  error?: string;
};

function formatCompactDateKey(date: Date): string {
  return toBelgradeDateKey(date).replace(/-/g, '');
}

function formatIcsTimestamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Pure RFC 5545 & Google Calendar link builder using Belgrade calendar math.
 * All-day end dates follow RFC 5545 exclusive DTEND (start + durationDays) without +1 inflation.
 */
export function buildCalendarExport(
  cycles: Cycle[],
  avgCycleLengthInput: number,
  avgPeriodLengthInput: number,
  rawLang: LanguageCode
): CalendarExportResult {
  const lang: 'sr' | 'en' | 'ru' = rawLang === 'se' || rawLang === 'se-lat' ? 'sr' : rawLang;
  const avgCycleLength = Math.max(15, Math.min(60, avgCycleLengthInput || 28));
  const avgPeriodLength = getEffectiveAveragePeriodLength(avgPeriodLengthInput);

  const regularCycles = cycles.filter((c) => c.type === 'regular');
  if (regularCycles.length === 0) {
    return { error: 'Not enough data to make predictions.' };
  }

  const lastCycle = regularCycles
    .slice()
    .sort((a, b) => diffCalendarDays(b.startDate, a.startDate))[0];

  const translations: Record<'predictedPeriod' | 'fertileWindow' | 'gcalDescription', Record<'sr' | 'en' | 'ru', string>> = {
    predictedPeriod: {
      sr: rawLang === 'se' ? 'Очекивани нови циклус' : 'Očekivani novi ciklus',
      en: 'Expected New Cycle',
      ru: 'Ожидаемый новый цикл',
    },
    fertileWindow: {
      sr: rawLang === 'se' ? 'Плодни дани' : 'Plodni dani',
      en: 'Fertile Window',
      ru: 'Фертильные дни',
    },
    gcalDescription: {
      sr:
        rawLang === 'se'
          ? 'Предвиђено на основу података из Палмотићева апликације.'
          : 'Predviđeno na osnovu podataka iz Palmotićeva aplikacije.',
      en: 'Predicted based on data from the Palmotićeva app.',
      ru: 'Прогноз на основе данных из приложения «Палмотичева».',
    },
  };

  // Exclusive end dates: Google Calendar & ICS VALUE=DATE both treat end as exclusive.
  const createGoogleLink = (summary: string, startDate: Date, exclusiveEndDate: Date) => {
    const url = new URL('https://www.google.com/calendar/render');
    url.searchParams.set('action', 'TEMPLATE');
    url.searchParams.set('text', summary);
    url.searchParams.set(
      'dates',
      `${formatCompactDateKey(startDate)}/${formatCompactDateKey(exclusiveEndDate)}`
    );
    url.searchParams.set('details', translations.gcalDescription[lang]);
    return url.toString();
  };

  const dtStamp = formatIcsTimestamp(new Date());

  const createIcsEvents = (summary: string, rule: 'period' | 'fertile') => {
    const icsRows = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Palmotićeva//Ciklus Kalendar//EN',
      'CALSCALE:GREGORIAN',
    ];
    for (let i = 0; i < 12; i++) {
      const nextPeriodStartPrediction = addCalendarDays(lastCycle.startDate, avgCycleLength * (i + 1));
      let eventStart: Date;
      let exclusiveEnd: Date;

      if (rule === 'period') {
        eventStart = nextPeriodStartPrediction;
        exclusiveEnd = addCalendarDays(eventStart, avgPeriodLength);
      } else {
        // Ovulation ~14 days before next period; fertile window is [ovulation-4 .. ovulation+1] inclusive -> +2 exclusive
        const ovulationDate = addCalendarDays(nextPeriodStartPrediction, -14);
        eventStart = addCalendarDays(ovulationDate, -4);
        exclusiveEnd = addCalendarDays(ovulationDate, 2);
      }

      const startCompact = formatCompactDateKey(eventStart);
      icsRows.push('BEGIN:VEVENT');
      icsRows.push(`UID:${startCompact}-${rule}@palmoticeva.com`);
      icsRows.push(`DTSTAMP:${dtStamp}`);
      icsRows.push(`DTSTART;VALUE=DATE:${startCompact}`);
      icsRows.push(`DTEND;VALUE=DATE:${formatCompactDateKey(exclusiveEnd)}`);
      icsRows.push(`SUMMARY:${summary}`);
      icsRows.push('END:VEVENT');
    }
    icsRows.push('END:VCALENDAR');
    return icsRows.join('\r\n');
  };

  const nextPeriodStart = addCalendarDays(lastCycle.startDate, avgCycleLength);
  const nextPeriodExclusiveEnd = addCalendarDays(nextPeriodStart, avgPeriodLength);
  const ovulationDate = addCalendarDays(nextPeriodStart, -14);
  const fertileStartDate = addCalendarDays(ovulationDate, -4);
  const fertileExclusiveEnd = addCalendarDays(ovulationDate, 2);

  return {
    google: {
      periodUrl: createGoogleLink(
        translations.predictedPeriod[lang],
        nextPeriodStart,
        nextPeriodExclusiveEnd
      ),
      fertileUrl: createGoogleLink(
        translations.fertileWindow[lang],
        fertileStartDate,
        fertileExclusiveEnd
      ),
    },
    icsData: {
      period: createIcsEvents(translations.predictedPeriod[lang], 'period'),
      fertile: createIcsEvents(translations.fertileWindow[lang], 'fertile'),
    },
  };
}

/**
 * Adds 12 calendar months in Europe/Belgrade (clamping Feb 29 -> Feb 28 on non-leap years).
 */
export function addOneCalendarYearBelgrade(date: Date): { dueDate: Date; dueDateKey: string } {
  const [y, m, d] = toBelgradeDateKey(date).split('-').map(Number);
  const nextYear = y + 1;
  const maxDay = new Date(Date.UTC(nextYear, m, 0)).getUTCDate();
  const clampedDay = Math.min(d, maxDay);
  const dueDateKey = `${nextYear}-${String(m).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
  return {
    dueDate: parseDateKeyToLocalNoon(dueDateKey),
    dueDateKey,
  };
}

export function formatDateKeyDdMmYyyy(dateKey: string): string {
  const [y, m, d] = dateKey.split('-');
  if (!y || !m || !d) return dateKey;
  return `${d}.${m}.${y}.`;
}

export function addOneDayToDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const nextUtc = new Date(Date.UTC(y, m - 1, d + 1));
  return `${nextUtc.getUTCFullYear()}-${String(nextUtc.getUTCMonth() + 1).padStart(2, '0')}-${String(nextUtc.getUTCDate()).padStart(2, '0')}`;
}

export function computePapaReminderMeta(lastPapaDate: Date, todayBelgrade: Date) {
  const lastPapaKey = toBelgradeDateKey(lastPapaDate);
  const todayKey = toBelgradeDateKey(todayBelgrade);
  const { dueDate, dueDateKey } = addOneCalendarYearBelgrade(lastPapaDate);

  const [papaY, papaM, papaD] = lastPapaKey.split('-').map(Number);
  const [todayY, todayM, todayD] = todayKey.split('-').map(Number);
  const [dueY, dueM, dueD] = dueDateKey.split('-').map(Number);

  const todayUtcDays = Math.floor(Date.UTC(todayY, todayM - 1, todayD) / MS_PER_DAY);
  const dueUtcDays = Math.floor(Date.UTC(dueY, dueM - 1, dueD) / MS_PER_DAY);
  const daysUntilDue = dueUtcDays - todayUtcDays;

  const rawMonthsElapsed = (todayY - papaY) * 12 + (todayM - papaM) - (todayD < papaD ? 1 : 0);
  const monthsElapsed = Math.max(0, rawMonthsElapsed);
  const monthsRemaining = Math.max(1, 12 - monthsElapsed);

  return {
    lastPapaKey,
    dueDate,
    dueDateKey,
    nextDayKey: addOneDayToDateKey(dueDateKey),
    daysUntilDue,
    monthsRemaining,
    isDueSoon: daysUntilDue <= 30,
  };
}

function clampReminderDays(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(7, Math.round(value)));
}

/**
 * Resolves cycle reminder enablement & daysBefore offsets consistently between UI defaults
 * (`nextPeriod: 3`, `fertileWindow: 1`, `ovulation: 1`) and server-side cron evaluation.
 */
export function resolveReminderOffsets(raw?: {
  nextPeriod?: { enabled?: boolean; daysBefore?: number };
  fertileWindow?: { enabled?: boolean; daysBefore?: number };
  ovulation?: { enabled?: boolean; daysBefore?: number };
} | null) {
  return {
    nextPeriodEnabled: raw?.nextPeriod?.enabled !== false,
    nextPeriodDaysBefore: clampReminderDays(raw?.nextPeriod?.daysBefore, 3),
    fertileEnabled: raw?.fertileWindow?.enabled !== false,
    fertileDaysBefore: clampReminderDays(raw?.fertileWindow?.daysBefore, 1),
    ovulationEnabled: raw?.ovulation?.enabled !== false,
    ovulationDaysBefore: clampReminderDays(raw?.ovulation?.daysBefore, 1),
  };
}
