import 'server-only';
/**
 * @fileoverview Server-side proactive push & in-app notification engine triggered by
 * scheduled cron (/api/cron/check-cycles) or safe read-only admin dry-run preview.
 *
 * Covers 5 discreet, localized reminder categories (all computed in Europe/Belgrade):
 *  1. Upcoming period reminder (0..7 days before expected next period)
 *  2. Fertile window & ovulation reminders
 *  3. Late cycle reminder (5..21 days late)
 *  4. Follow-up exam reminder (7 days or 1 day before `followUpDate` in resultNotes)
 *  5. Annual PAPA checkup reminder (30 days or 0 days before 12 months from `lastPapaDate`)
 *
 * P1 reliability invariant: dedup markers (`cronNotifSent` / `lastLateNotifCycleKey`)
 * and in-app notifications are written ONLY AFTER FCM `sendEach` confirms successful
 * delivery to at least one device token.
 */

import { Timestamp, FieldValue } from 'firebase-admin/firestore';
import { dbAdmin, messagingAdmin } from '@/lib/firebase/admin';
import type {
  UserProfile,
  Cycle,
  Notification,
  ReminderSettings,
} from '@/types/user';
import type { LanguageCode } from '@/types/content';
import {
  addCalendarDays,
  diffCalendarDays,
  getTodayBelgrade,
  parseCyclesSafe,
  parseDateKeyToLocalNoon,
  safeToDate,
  toBelgradeDateKey,
  toCalendarDate,
} from '@/lib/cycle-utils';

// Gentle clinical window: remind once between 5 and 21 days late (never harass long-paused users)
const LATE_MIN_DAYS = 5;
const LATE_MAX_DAYS = 21;
const FOLLOW_UP_OFFSETS = new Set([7, 1]);
const PAPA_OFFSETS = new Set([30, 0]);
const DEDUP_RETENTION_DAYS = 400;

export type CronReminderKind =
  | 'period_upcoming'
  | 'fertile_window'
  | 'ovulation'
  | 'cycle_late'
  | 'follow_up'
  | 'papa_annual';

export type CronBreakdown = Record<CronReminderKind, number>;

export type CronCandidatePreview = {
  uid: string;
  displayName: string;
  kind: CronReminderKind;
  daysLate: number;
  lastCycleDate: string;
  targetDate?: string;
};

export type CronCheckResult = {
  success: boolean;
  message?: string;
  error?: string;
  dryRun?: boolean;
  stats?: {
    usersWithFcmToken: number;
    eligibleCyclingUsers: number;
    wouldNotifyCount: number;
    notifiedUsersCount: number;
    sent: number;
    skipped: number;
    failedPushCount: number;
    invalidTokensCleaned: number;
    breakdown: CronBreakdown;
    candidates: CronCandidatePreview[];
  };
};

type ExtendedUserProfile = UserProfile & {
  lastLateNotifCycleKey?: string;
  cronNotifSent?: Record<string, string>;
  cycleReminders?: Partial<ReminderSettings>;
};

type LocalizedCopyBuilder = {
  title: string;
  periodUpcoming: (daysBefore: number) => string;
  fertileWindow: (daysBefore: number) => string;
  ovulation: (daysBefore: number) => string;
  cycleLate: string;
  followUp: (daysUntil: number) => string;
  papaAnnual: (daysUntil: number) => string;
};

function ruDaysPhrase(days: number): string {
  const mod10 = days % 10;
  const mod100 = days % 100;
  if (mod10 === 1 && mod100 !== 11) return `${days} день`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${days} дня`;
  return `${days} дней`;
}

const PUSH_COPY: Record<LanguageCode, LocalizedCopyBuilder> = {
  'se-lat': {
    title: 'Podsetnik iz Palmotićeve',
    periodUpcoming: (daysBefore) =>
      daysBefore === 0
        ? 'Podsetnik iz kalendara: očekivani početak novog ciklusa je danas.'
        : daysBefore === 1
          ? 'Podsetnik iz kalendara: očekivani početak novog ciklusa je za 1 dan.'
          : `Podsetnik iz kalendara: očekivani početak novog ciklusa je za ${daysBefore} dana.`,
    fertileWindow: (daysBefore) =>
      daysBefore === 0
        ? 'Podsetnik iz kalendara: danas počinju Vaši plodni dani.'
        : daysBefore === 1
          ? 'Podsetnik iz kalendara: sutra počinju Vaši plodni dani.'
          : `Podsetnik iz kalendara: Vaši plodni dani počinju za ${daysBefore} dana.`,
    ovulation: (daysBefore) =>
      daysBefore === 0
        ? 'Podsetnik iz kalendara: danas je očekivani dan ovulacije.'
        : daysBefore === 1
          ? 'Podsetnik iz kalendara: sutra je očekivani dan ovulacije.'
          : `Podsetnik iz kalendara: očekivani dan ovulacije je za ${daysBefore} dana.`,
    cycleLate:
      'Primetili smo da Vam ciklus kasni. Da li ste zaboravili da unesete početak menstruacije?',
    followUp: (daysUntil) =>
      daysUntil === 1
        ? 'Podsetnik za kontrolni pregled u ordinaciji Palmotićeva — preporučeni termin je sutra.'
        : `Podsetnik za kontrolni pregled u ordinaciji Palmotićeva — preporučeni termin je za ${daysUntil} dana.`,
    papaAnnual: (daysUntil) =>
      daysUntil === 0
        ? 'Vreme je za godišnji PAPA pregled u ordinaciji Palmotićeva.'
        : `Vreme je za godišnji PAPA pregled u ordinaciji Palmotićeva — preporučeni termin je za ${daysUntil} dana.`,
  },
  se: {
    title: 'Подсетник из Палмотићеве',
    periodUpcoming: (daysBefore) =>
      daysBefore === 0
        ? 'Подсетник из календара: очекивани почетак новог циклуса је данас.'
        : daysBefore === 1
          ? 'Подсетник из календара: очекивани почетак новог циклуса је за 1 дан.'
          : `Подсетник из календара: очекивани почетак новог циклуса је за ${daysBefore} дана.`,
    fertileWindow: (daysBefore) =>
      daysBefore === 0
        ? 'Подсетник из календара: данас почињу Ваши плодни дани.'
        : daysBefore === 1
          ? 'Подсетник из календара: сутра почињу Ваши плодни дани.'
          : `Подсетник из календара: Ваши плодни дани почињу за ${daysBefore} дана.`,
    ovulation: (daysBefore) =>
      daysBefore === 0
        ? 'Подсетник из календара: данас је очекивани дан овулације.'
        : daysBefore === 1
          ? 'Подсетник из календара: сутра је очекивани дан овулације.'
          : `Подсетник из календара: очекивани дан овулације је за ${daysBefore} дана.`,
    cycleLate:
      'Приметили смо да Вам циклус касни. Да ли сте заборавили да унесете почетак менструације?',
    followUp: (daysUntil) =>
      daysUntil === 1
        ? 'Подсетник за контролни преглед у ординацији Палмотићева — препоручени термин је сутра.'
        : `Подсетник за контролни преглед у ординацији Палмотићева — препоручени термин је за ${daysUntil} дана.`,
    papaAnnual: (daysUntil) =>
      daysUntil === 0
        ? 'Време је за годишњи ПАПА преглед у ординацији Палмотићева.'
        : `Време је за годишњи ПАПА преглед у ординацији Палмотићева — препоручени термин је за ${daysUntil} дана.`,
  },
  en: {
    title: 'Palmotićeva Reminder',
    periodUpcoming: (daysBefore) =>
      daysBefore === 0
        ? 'Calendar reminder: your next cycle is expected to start today.'
        : daysBefore === 1
          ? 'Calendar reminder: your next cycle is expected to start in 1 day.'
          : `Calendar reminder: your next cycle is expected to start in ${daysBefore} days.`,
    fertileWindow: (daysBefore) =>
      daysBefore === 0
        ? 'Calendar reminder: your fertile window starts today.'
        : daysBefore === 1
          ? 'Calendar reminder: your fertile window starts tomorrow.'
          : `Calendar reminder: your fertile window starts in ${daysBefore} days.`,
    ovulation: (daysBefore) =>
      daysBefore === 0
        ? 'Calendar reminder: today is your estimated ovulation day.'
        : daysBefore === 1
          ? 'Calendar reminder: tomorrow is your estimated ovulation day.'
          : `Calendar reminder: estimated ovulation day is in ${daysBefore} days.`,
    cycleLate: 'Your cycle looks delayed. Did you forget to log the start of your period?',
    followUp: (daysUntil) =>
      daysUntil === 1
        ? 'Reminder for your follow-up checkup at Palmotićeva Clinic tomorrow.'
        : `Reminder for your follow-up checkup at Palmotićeva Clinic in ${daysUntil} days.`,
    papaAnnual: (daysUntil) =>
      daysUntil === 0
        ? 'Time for your annual PAP checkup at Palmotićeva Clinic.'
        : `Time for your annual PAP checkup at Palmotićeva Clinic — recommended in ${daysUntil} days.`,
  },
  ru: {
    title: 'Напоминание «Палмотичева»',
    periodUpcoming: (daysBefore) =>
      daysBefore === 0
        ? 'Напоминание календаря: ожидаемое начало нового цикла — сегодня.'
        : `Напоминание календаря: ожидаемое начало нового цикла — через ${ruDaysPhrase(daysBefore)}.`,
    fertileWindow: (daysBefore) =>
      daysBefore === 0
        ? 'Напоминание календаря: сегодня начинаются фертильные дни.'
        : daysBefore === 1
          ? 'Напоминание календаря: завтра начинаются фертильные дни.'
          : `Напоминание календаря: фертильные дни начнутся через ${ruDaysPhrase(daysBefore)}.`,
    ovulation: (daysBefore) =>
      daysBefore === 0
        ? 'Напоминание календаря: сегодня ожидаемый день овуляции.'
        : daysBefore === 1
          ? 'Напоминание календаря: завтра ожидаемый день овуляции.'
          : `Напоминание календаря: ожидаемый день овуляции — через ${ruDaysPhrase(daysBefore)}.`,
    cycleLate:
      'Похоже, ваш цикл задерживается. Возможно, вы забыли отметить начало менструации?',
    followUp: (daysUntil) =>
      daysUntil === 1
        ? 'Напоминание о контрольном приёме в клинике «Палмотичева» завтра.'
        : `Напоминание о контрольном приёме в клинике «Палмотичева» через ${ruDaysPhrase(daysUntil)}.`,
    papaAnnual: (daysUntil) =>
      daysUntil === 0
        ? 'Пора на ежегодный ПАП-осмотр в клинике «Палмотичева».'
        : `Пора запланировать ежегодный ПАП-осмотр в клинике «Палмотичева» — через ${ruDaysPhrase(daysUntil)}.`,
  },
};

function createEmptyBreakdown(): CronBreakdown {
  return {
    period_upcoming: 0,
    fertile_window: 0,
    ovulation: 0,
    cycle_late: 0,
    follow_up: 0,
    papa_annual: 0,
  };
}

function getUserTokens(profile: UserProfile): string[] {
  const tokenSet = new Set<string>();
  if (Array.isArray(profile.fcmTokens)) {
    for (const tk of profile.fcmTokens) {
      if (typeof tk === 'string' && tk.trim().length > 0) {
        tokenSet.add(tk.trim());
      }
    }
  }
  if (typeof profile.fcmToken === 'string' && profile.fcmToken.trim().length > 0) {
    tokenSet.add(profile.fcmToken.trim());
  }
  return Array.from(tokenSet);
}

function resolveLang(raw?: unknown): LanguageCode {
  if (typeof raw === 'string' && raw in PUSH_COPY) {
    return raw as LanguageCode;
  }
  return 'se-lat';
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

function isValidCalendarYmd(year: number, month: number, day: number): boolean {
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

/**
 * Safely parses `followUpDate` from `users/{uid}/resultNotes` into YYYY-MM-DD.
 * Supports canonical `YYYY-MM-DD`, ISO timestamps (`YYYY-MM-DDT...`), and Serbian `DD.MM.YYYY.`.
 */
function parseFollowUpDateKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T|\s)/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (isValidCalendarYmd(y, m, d)) {
      return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    }
    return null;
  }

  const srMatch = trimmed.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})\.?$/);
  if (srMatch) {
    const d = Number(srMatch[1]);
    const m = Number(srMatch[2]);
    const y = Number(srMatch[3]);
    if (isValidCalendarYmd(y, m, d)) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  return null;
}

/**
 * Adds exactly 12 calendar months in Europe/Belgrade (clamping Feb 29 -> Feb 28 on non-leap years).
 */
function addOneCalendarYearBelgrade(date: Date): Date {
  const [y, m, d] = toBelgradeDateKey(date).split('-').map(Number);
  const nextYear = y + 1;
  const maxDay = new Date(Date.UTC(nextYear, m, 0)).getUTCDate();
  const clampedDay = Math.min(d, maxDay);
  return parseDateKeyToLocalNoon(
    `${nextYear}-${String(m).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`
  );
}

function resolveLatestPapaDate(profileRaw: unknown, cycleDocRaw: unknown): Date | null {
  const candidates: Date[] = [];
  const d1 = safeToDate(profileRaw);
  if (d1) candidates.push(toCalendarDate(d1));
  const d2 = safeToDate(cycleDocRaw);
  if (d2) candidates.push(toCalendarDate(d2));
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => diffCalendarDays(b, a));
  return candidates[0];
}

function readSentDedupMap(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof k === 'string' && typeof v === 'string') {
      result[k] = v;
    }
  }
  return result;
}

function pruneDedupMap(
  existing: Record<string, string>,
  additions: Record<string, string>,
  today: Date
): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const [k, dateKey] of Object.entries(existing)) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
      const age = diffCalendarDays(today, parseDateKeyToLocalNoon(dateKey));
      if (age >= -7 && age <= DEDUP_RETENTION_DAYS) {
        merged[k] = dateKey;
      }
    }
  }
  for (const [k, dateKey] of Object.entries(additions)) {
    merged[k] = dateKey;
  }
  return merged;
}

type LoadedUserData = {
  profile: ExtendedUserProfile;
  tokens: string[];
  isCycling: boolean;
  cycles: Cycle[];
  avgCycleLength: number;
  lastPapaDate: Date | null;
  followUpDateKeys: string[];
};

type PendingPushItem = {
  userId: string;
  kind: CronReminderKind;
  dedupKey: string;
  cycleKey?: string;
  lang: LanguageCode;
  tokens: string[];
  primaryToken: string | null;
  existingDedupMap: Record<string, string>;
  pushTitle: string;
  pushBody: string;
  pushLink: string;
  notification: Omit<Notification, 'id'>;
};

/**
 * Evaluates all proactive patient reminders (cycle pre-period, fertile window, ovulation,
 * late cycle, follow-up exam, and annual PAPA) and sends discreet Web Push + in-app notifications.
 *
 * - Uses single-field query (`fcmToken != null`) so ZERO Firestore composite indexes are required.
 * - Excludes pregnancy & menopause users from cycle reminders, while still delivering follow-up
 *   and annual PAPA reminders to all eligible modes.
 * - Deduplicates every reminder per cycle/date and writes dedup markers ONLY AFTER `sendEach`
 *   confirms successful delivery.
 * - Supports `{ dryRun: true }` for 100% read-only admin preview.
 */
export async function checkLateCyclesAndNotify(options?: {
  dryRun?: boolean;
}): Promise<CronCheckResult> {
  const dryRun = Boolean(options?.dryRun);
  console.log(`Starting cron job: checkLateCyclesAndNotify (dryRun=${dryRun})`);

  let invalidTokensCleaned = 0;

  try {
    // 1. Single-field query on fcmToken (works with default Firestore indexes; no composite index needed)
    const usersSnapshot = await dbAdmin
      .collection('users')
      .where('fcmToken', '!=', null)
      .get();

    const usersWithTokens = usersSnapshot.docs
      .map((docSnap) => ({
        ...(docSnap.data() as ExtendedUserProfile),
        uid: docSnap.id,
      }))
      .filter((u) => getUserTokens(u).length > 0);

    const eligibleCyclingUsers = usersWithTokens.filter(
      (u) => u.trackingMode !== 'pregnancy' && u.trackingMode !== 'menopause'
    ).length;

    if (usersWithTokens.length === 0) {
      return {
        success: true,
        dryRun,
        message: 'No users with active push tokens.',
        stats: {
          usersWithFcmToken: 0,
          eligibleCyclingUsers: 0,
          wouldNotifyCount: 0,
          notifiedUsersCount: 0,
          sent: 0,
          skipped: 0,
          failedPushCount: 0,
          invalidTokensCleaned: 0,
          breakdown: createEmptyBreakdown(),
          candidates: [],
        },
      };
    }

    // 2. Fetch cycleData/main (and resultNotes for verified/admin users) in safe batches of 25
    const loadedUsers: LoadedUserData[] = [];
    const FETCH_BATCH = 25;

    for (let i = 0; i < usersWithTokens.length; i += FETCH_BATCH) {
      const slice = usersWithTokens.slice(i, i + FETCH_BATCH);
      const batchResults = await Promise.all(
        slice.map(async (user): Promise<LoadedUserData | null> => {
          try {
            const isCycling =
              user.trackingMode !== 'pregnancy' && user.trackingMode !== 'menopause';
            const isVerifiedOrAdmin = user.role === 'verified' || user.role === 'admin';
            const userRef = dbAdmin.collection('users').doc(user.uid);

            const [cycleSnap, notesSnap] = await Promise.all([
              userRef.collection('cycleData').doc('main').get(),
              isVerifiedOrAdmin
                ? userRef.collection('resultNotes').get()
                : Promise.resolve(null),
            ]);

            const cycleDoc = cycleSnap.exists ? cycleSnap.data() : undefined;
            const cycles =
              cycleDoc && Array.isArray(cycleDoc.cycles)
                ? parseCyclesSafe(cycleDoc.cycles)
                : [];
            const avgCycleLength = clampInt(cycleDoc?.avgCycleLength, 15, 60, 28);
            const lastPapaDate = resolveLatestPapaDate(
              user.lastPapaDate,
              cycleDoc?.lastPapaDate
            );

            const followUpKeySet = new Set<string>();
            if (notesSnap && !notesSnap.empty) {
              for (const noteDoc of notesSnap.docs) {
                const rawFollowUp = noteDoc.data()?.followUpDate;
                const parsedKey = parseFollowUpDateKey(rawFollowUp);
                if (parsedKey) {
                  followUpKeySet.add(parsedKey);
                }
              }
            }

            return {
              profile: user,
              tokens: getUserTokens(user),
              isCycling,
              cycles,
              avgCycleLength,
              lastPapaDate,
              followUpDateKeys: Array.from(followUpKeySet),
            };
          } catch (userErr) {
            console.error(`[cron] Skipping user ${user.uid} due to fetch/parse error:`, userErr);
            return null;
          }
        })
      );

      for (const item of batchResults) {
        if (item) loadedUsers.push(item);
      }
    }

    // 3. Evaluate all 5 reminder categories in Europe/Belgrade timezone
    const today = getTodayBelgrade();
    const todayKey = toBelgradeDateKey(today);
    const createdAtIso = Timestamp.now().toDate().toISOString();

    const pendingItems: PendingPushItem[] = [];
    const candidates: CronCandidatePreview[] = [];
    const previewBreakdown = createEmptyBreakdown();

    let dedupedSkippedCount = 0;
    let usersWithNoMatchesCount = 0;

    for (const userData of loadedUsers) {
      const { profile, tokens, isCycling, cycles, avgCycleLength, lastPapaDate, followUpDateKeys } =
        userData;
      const lang = resolveLang(profile.preferredLanguage);
      const copy = PUSH_COPY[lang];
      const sentMap = readSentDedupMap(profile.cronNotifSent);
      const displayName = profile.displayName || profile.email || profile.uid;

      let userQueuedCount = 0;
      let userDedupedCount = 0;

      const queueItem = (params: {
        kind: CronReminderKind;
        dedupKey: string;
        alreadySentExtra?: boolean;
        cycleKey?: string;
        daysLate?: number;
        refDateKey: string;
        targetDateKey?: string;
        body: string;
        notifType: Notification['type'];
        relativeLink: string;
      }) => {
        if (params.alreadySentExtra || Boolean(sentMap[params.dedupKey])) {
          dedupedSkippedCount += 1;
          userDedupedCount += 1;
          return;
        }

        userQueuedCount += 1;
        previewBreakdown[params.kind] += 1;

        candidates.push({
          uid: profile.uid,
          displayName,
          kind: params.kind,
          daysLate: params.daysLate ?? 0,
          lastCycleDate: params.refDateKey,
          targetDate: params.targetDateKey,
        });

        pendingItems.push({
          userId: profile.uid,
          kind: params.kind,
          dedupKey: params.dedupKey,
          cycleKey: params.cycleKey,
          lang,
          tokens,
          primaryToken: profile.fcmToken || null,
          existingDedupMap: sentMap,
          pushTitle: copy.title,
          pushBody: params.body,
          pushLink: `/${lang}${params.relativeLink}`,
          notification: {
            userId: profile.uid,
            type: params.notifType,
            text: params.body,
            link: params.relativeLink,
            createdAt: createdAtIso,
            read: false,
          },
        });
      };

      // --- A. Cycle reminders (STRICTLY excluded for pregnancy & menopause) ---
      if (isCycling && cycles.length > 0) {
        const regularCycles = cycles
          .filter((c) => c.type === 'regular')
          .sort((a, b) => diffCalendarDays(b.startDate, a.startDate));

        if (regularCycles.length > 0) {
          const lastCycle = regularCycles[0];
          const cycleKey = toBelgradeDateKey(lastCycle.startDate);
          const expectedNextPeriodStart = addCalendarDays(lastCycle.startDate, avgCycleLength);
          const expectedNextKey = toBelgradeDateKey(expectedNextPeriodStart);

          const rawRem = profile.reminderSettings ?? profile.cycleReminders;
          const nextPeriodEnabled = rawRem?.nextPeriod?.enabled !== false;
          const nextPeriodDaysBefore = clampInt(rawRem?.nextPeriod?.daysBefore, 0, 7, 3);

          const fertileEnabled = rawRem?.fertileWindow?.enabled !== false;
          const fertileDaysBefore =
            typeof rawRem?.fertileWindow?.daysBefore === 'number'
              ? clampInt(rawRem.fertileWindow.daysBefore, 0, 7, 0)
              : 0;

          const ovulationEnabled = rawRem?.ovulation?.enabled !== false;
          const ovulationDaysBefore =
            typeof rawRem?.ovulation?.daysBefore === 'number'
              ? clampInt(rawRem.ovulation.daysBefore, 0, 7, 0)
              : 0;

          // 1. Pre-period reminder (0..7 days before expected next period)
          if (nextPeriodEnabled) {
            const daysUntilNextPeriod = diffCalendarDays(expectedNextPeriodStart, today);
            if (daysUntilNextPeriod === nextPeriodDaysBefore) {
              queueItem({
                kind: 'period_upcoming',
                dedupKey: `period_upcoming_${cycleKey}_${nextPeriodDaysBefore}d`,
                cycleKey,
                refDateKey: cycleKey,
                targetDateKey: expectedNextKey,
                body: copy.periodUpcoming(nextPeriodDaysBefore),
                notifType: 'cycle_late',
                relativeLink: '/menstrual-calendar',
              });
            }
          }

          // 2. Fertile window & Ovulation reminders
          const ovulationDate = addCalendarDays(expectedNextPeriodStart, -14);
          const fertileStartDate = addCalendarDays(ovulationDate, -4);

          if (fertileEnabled && diffCalendarDays(fertileStartDate, lastCycle.startDate) >= 1) {
            const daysUntilFertile = diffCalendarDays(fertileStartDate, today);
            if (daysUntilFertile === fertileDaysBefore) {
              queueItem({
                kind: 'fertile_window',
                dedupKey: `fertile_window_${cycleKey}`,
                cycleKey,
                refDateKey: cycleKey,
                targetDateKey: toBelgradeDateKey(fertileStartDate),
                body: copy.fertileWindow(fertileDaysBefore),
                notifType: 'cycle_late',
                relativeLink: '/menstrual-calendar',
              });
            }
          }

          if (ovulationEnabled && diffCalendarDays(ovulationDate, lastCycle.startDate) >= 1) {
            const daysUntilOvulation = diffCalendarDays(ovulationDate, today);
            if (daysUntilOvulation === ovulationDaysBefore) {
              queueItem({
                kind: 'ovulation',
                dedupKey: `ovulation_${cycleKey}`,
                cycleKey,
                refDateKey: cycleKey,
                targetDateKey: toBelgradeDateKey(ovulationDate),
                body: copy.ovulation(ovulationDaysBefore),
                notifType: 'cycle_late',
                relativeLink: '/menstrual-calendar',
              });
            }
          }

          // 3. Late cycle reminder (5..21 days late)
          if (nextPeriodEnabled) {
            const daysLate = diffCalendarDays(today, expectedNextPeriodStart);
            if (daysLate >= LATE_MIN_DAYS && daysLate <= LATE_MAX_DAYS) {
              queueItem({
                kind: 'cycle_late',
                dedupKey: `cycle_late_${cycleKey}`,
                alreadySentExtra: profile.lastLateNotifCycleKey === cycleKey,
                cycleKey,
                daysLate,
                refDateKey: cycleKey,
                targetDateKey: expectedNextKey,
                body: copy.cycleLate,
                notifType: 'cycle_late',
                relativeLink: '/menstrual-calendar',
              });
            }
          }
        }
      }

      // --- B. Follow-up appointment reminder (7 days or 1 day before resultNotes.followUpDate) ---
      if (followUpDateKeys.length > 0) {
        for (const followUpKey of followUpDateKeys) {
          const followUpDate = parseDateKeyToLocalNoon(followUpKey);
          const daysUntil = diffCalendarDays(followUpDate, today);
          if (FOLLOW_UP_OFFSETS.has(daysUntil)) {
            queueItem({
              kind: 'follow_up',
              dedupKey: `follow_up_${followUpKey}_${daysUntil}d`,
              refDateKey: followUpKey,
              targetDateKey: followUpKey,
              body: copy.followUp(daysUntil),
              notifType: 'appointment_reminder',
              relativeLink: '/appointments?usluga=Kontrolni%20pregled',
            });
          }
        }
      }

      // --- C. Annual PAPA reminder (30 days or 0 days before 12 months from lastPapaDate) ---
      if (lastPapaDate) {
        const papaDueDate = addOneCalendarYearBelgrade(lastPapaDate);
        const papaDueKey = toBelgradeDateKey(papaDueDate);
        const daysUntilPapa = diffCalendarDays(papaDueDate, today);
        if (PAPA_OFFSETS.has(daysUntilPapa)) {
          queueItem({
            kind: 'papa_annual',
            dedupKey: `papa_${papaDueKey}_${daysUntilPapa}d`,
            refDateKey: toBelgradeDateKey(lastPapaDate),
            targetDateKey: papaDueKey,
            body: copy.papaAnnual(daysUntilPapa),
            notifType: 'appointment_reminder',
            relativeLink: '/appointments?usluga=Kompletan%20pregled',
          });
        }
      }

      if (userQueuedCount === 0 && userDedupedCount === 0) {
        usersWithNoMatchesCount += 1;
      }
    }

    if (dryRun) {
      return {
        success: true,
        dryRun: true,
        message: `Dry-run završen (0 poslato): ${candidates.length} podsetnika spremno za ${usersWithTokens.length} korisnica sa push tokenom.`,
        stats: {
          usersWithFcmToken: usersWithTokens.length,
          eligibleCyclingUsers,
          wouldNotifyCount: candidates.length,
          notifiedUsersCount: 0,
          sent: 0,
          skipped: usersWithNoMatchesCount + dedupedSkippedCount,
          failedPushCount: 0,
          invalidTokensCleaned: 0,
          breakdown: previewBreakdown,
          candidates,
        },
      };
    }

    // 4. Send Web Push FIRST via FCM sendEach (chunked <= 400) — NEVER stamp dedup keys before confirmed delivery!
    const succeededItemIndices = new Set<number>();
    const deadTokensByUid = new Map<
      string,
      { deadTokens: Set<string>; primaryToken: string | null; allUserTokens: string[] }
    >();

    if (pendingItems.length > 0) {
      const flatTargets: {
        itemIndex: number;
        userId: string;
        token: string;
        primaryToken: string | null;
        allUserTokens: string[];
        title: string;
        body: string;
        link: string;
        tag: string;
      }[] = [];

      pendingItems.forEach((item, itemIndex) => {
        for (const token of item.tokens) {
          flatTargets.push({
            itemIndex,
            userId: item.userId,
            token,
            primaryToken: item.primaryToken,
            allUserTokens: item.tokens,
            title: item.pushTitle,
            body: item.pushBody,
            link: item.pushLink,
            tag: `palm-${item.dedupKey}`,
          });
        }
      });

      const FCM_CHUNK = 400;
      let chunkErrors = 0;
      let totalChunks = 0;

      for (let i = 0; i < flatTargets.length; i += FCM_CHUNK) {
        totalChunks += 1;
        const slice = flatTargets.slice(i, i + FCM_CHUNK);
        const messages = slice.map((target) => ({
          token: target.token,
          data: {
            title: target.title,
            body: target.body,
            link: target.link,
            tag: target.tag,
          },
          webpush: {
            headers: {
              Urgency: 'high',
              TTL: '86400',
            },
          },
        }));

        try {
          const response = await messagingAdmin.sendEach(messages);

          response.responses.forEach((resp, idx) => {
            const target = slice[idx];
            if (resp.success) {
              succeededItemIndices.add(target.itemIndex);
            } else {
              const code = resp.error?.code || '';
              console.error(
                `[cron] Push failed for ${target.userId} (${target.tag}):`,
                code,
                resp.error?.message
              );
              if (
                code === 'messaging/registration-token-not-registered' ||
                code === 'messaging/invalid-registration-token'
              ) {
                const entry = deadTokensByUid.get(target.userId) || {
                  deadTokens: new Set<string>(),
                  primaryToken: target.primaryToken,
                  allUserTokens: target.allUserTokens,
                };
                entry.deadTokens.add(target.token);
                deadTokensByUid.set(target.userId, entry);
              }
            }
          });
        } catch (chunkErr) {
          chunkErrors += 1;
          console.error('[cron] FCM sendEach chunk failed:', chunkErr);
        }
      }

      if (totalChunks > 0 && chunkErrors === totalChunks && succeededItemIndices.size === 0) {
        throw new Error('All FCM sendEach batches failed; no dedup keys were written.');
      }
    }

    // 5. ONLY for confirmed delivered items: write in-app notifications + increment unread + persist dedup markers
    const deliveredItems = pendingItems.filter((_, idx) => succeededItemIndices.has(idx));
    const failedPushCount = pendingItems.length - deliveredItems.length;
    const sentBreakdown = createEmptyBreakdown();
    const notifiedUidSet = new Set<string>();

    if (deliveredItems.length > 0) {
      const deliveredByUid = new Map<string, PendingPushItem[]>();
      for (const item of deliveredItems) {
        sentBreakdown[item.kind] += 1;
        notifiedUidSet.add(item.userId);
        const list = deliveredByUid.get(item.userId) || [];
        list.push(item);
        deliveredByUid.set(item.userId, list);
      }

      const MAX_OPS_PER_BATCH = 400;
      let batch = dbAdmin.batch();
      let opsInBatch = 0;

      const flushBatch = async () => {
        if (opsInBatch === 0) return;
        await batch.commit();
        batch = dbAdmin.batch();
        opsInBatch = 0;
      };

      for (const [uid, items] of deliveredByUid.entries()) {
        const neededOps = items.length + 1;
        if (opsInBatch + neededOps > MAX_OPS_PER_BATCH) {
          await flushBatch();
        }

        const userRef = dbAdmin.collection('users').doc(uid);
        const dedupAdditions: Record<string, string> = {};
        let lateCycleKeyToStamp: string | undefined;

        for (const item of items) {
          const notifRef = userRef.collection('notifications').doc();
          batch.set(notifRef, item.notification);
          dedupAdditions[item.dedupKey] = todayKey;
          if (item.kind === 'cycle_late' && item.cycleKey) {
            lateCycleKeyToStamp = item.cycleKey;
          }
        }

        const nextDedupMap = pruneDedupMap(items[0].existingDedupMap, dedupAdditions, today);
        const userUpdates: Record<string, unknown> = {
          unreadNotifications: FieldValue.increment(items.length),
          cronNotifSent: nextDedupMap,
        };
        if (lateCycleKeyToStamp) {
          userUpdates.lastLateNotifCycleKey = lateCycleKeyToStamp;
        }

        batch.update(userRef, userUpdates);
        opsInBatch += neededOps;
      }

      await flushBatch();
    }

    // 6. Clean ONLY dead FCM tokens from fcmTokens[] and update primary fcmToken safely
    if (deadTokensByUid.size > 0) {
      const entries = Array.from(deadTokensByUid.entries());
      for (let i = 0; i < entries.length; i += 400) {
        const batch = dbAdmin.batch();
        entries.slice(i, i + 400).forEach(([uid, info]) => {
          const deadArr = Array.from(info.deadTokens);
          const remaining = info.allUserTokens.filter((tk) => !info.deadTokens.has(tk));
          const updates: Record<string, unknown> = {
            fcmTokens: FieldValue.arrayRemove(...deadArr),
          };
          if (info.primaryToken && info.deadTokens.has(info.primaryToken)) {
            updates.fcmToken = remaining[0] || null;
          }
          batch.update(dbAdmin.collection('users').doc(uid), updates);
          invalidTokensCleaned += deadArr.length;
        });
        await batch.commit();
      }
    }

    const sent = deliveredItems.length;
    const skipped = usersWithNoMatchesCount + dedupedSkippedCount + failedPushCount;
    const notifiedUsersCount = notifiedUidSet.size;

    console.log(
      `Cron job finished. Sent ${sent} notifications to ${notifiedUsersCount} users (failed=${failedPushCount}, skipped=${skipped}, cleaned=${invalidTokensCleaned}). Breakdown:`,
      sentBreakdown
    );

    return {
      success: true,
      dryRun: false,
      message: `Successfully sent ${sent} proactive notifications to ${notifiedUsersCount} users.`,
      stats: {
        usersWithFcmToken: usersWithTokens.length,
        eligibleCyclingUsers,
        wouldNotifyCount: candidates.length,
        notifiedUsersCount,
        sent,
        skipped,
        failedPushCount,
        invalidTokensCleaned,
        breakdown: sentBreakdown,
        candidates,
      },
    };
  } catch (error: any) {
    console.error('Error in checkLateCyclesAndNotify cron job:', error);
    return { success: false, dryRun, error: error?.message || 'Unknown cron error' };
  }
}
