
import 'server-only';
/**
 * @fileoverview Server-side cycle notification logic triggered by scheduled cron
 * (/api/cron/check-cycles) or safe admin dry-run preview.
 */

import { Timestamp, FieldValue } from 'firebase-admin/firestore';
import { dbAdmin, messagingAdmin } from '@/lib/firebase/admin';
import type { UserProfile, Cycle, Notification } from '@/types/user';
import {
  addCalendarDays,
  diffCalendarDays,
  getTodayBelgrade,
  parseCyclesSafe,
  toBelgradeDateKey,
} from '@/lib/cycle-utils';

// Gentle clinical window: remind once between 5 and 21 days late (never harass long-paused users)
const LATE_MIN_DAYS = 5;
const LATE_MAX_DAYS = 21;

const CRON_PUSH_COPY: Record<string, { title: string; body: string }> = {
  'se-lat': {
    title: 'Podsetnik iz Palmotićeve',
    body: 'Primetili smo da Vam ciklus kasni. Da li ste zaboravili da unesete početak menstruacije?',
  },
  se: {
    title: 'Подсетник из Палмотићеве',
    body: 'Приметили смо да Вам циклус касни. Да ли сте заборавили да унесете почетак менструације?',
  },
  en: {
    title: 'Palmotićeva Reminder',
    body: 'Your cycle looks delayed. Did you forget to log the start of your period?',
  },
  ru: {
    title: 'Напоминание «Палмотичева»',
    body: 'Похоже, ваш цикл задерживается. Возможно, вы забыли отметить начало менструации?',
  },
};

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

type UserWithCycleData = {
  profile: UserProfile & { lastLateNotifCycleKey?: string };
  cycles: Cycle[];
  avgCycleLength: number;
};

export type CronCandidatePreview = {
  uid: string;
  displayName: string;
  daysLate: number;
  lastCycleDate: string;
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
    invalidTokensCleaned: number;
    candidates: CronCandidatePreview[];
  };
};

/**
 * Checks eligible cycling users for late periods and optionally sends push + in-app notifications.
 * - Uses single-field query (`fcmToken != null`) so ZERO Firestore composite indexes are required.
 * - Includes legacy users whose `trackingMode` is undefined (excludes pregnancy & menopause).
 * - Deduplicates per cycle (`lastLateNotifCycleKey`) so no patient is ever spammed daily.
 * - Supports `{ dryRun: true }` for 100% read-only verification before enabling live cron.
 */
export async function checkLateCyclesAndNotify(options?: {
  dryRun?: boolean;
}): Promise<CronCheckResult> {
  const dryRun = Boolean(options?.dryRun);
  console.log(`Starting cron job: checkLateCyclesAndNotify (dryRun=${dryRun})`);
  let notifiedUsersCount = 0;
  let invalidTokensCleaned = 0;

  try {
    // 1. Single-field query on fcmToken (works with default Firestore indexes; no composite index needed)
    const usersSnapshot = await dbAdmin
      .collection('users')
      .where('fcmToken', '!=', null)
      .get();

    const usersWithTokens = usersSnapshot.docs
      .map((docSnap) => ({
        ...(docSnap.data() as UserProfile & { lastLateNotifCycleKey?: string }),
        uid: docSnap.id,
      }))
      .filter((u) => typeof u.fcmToken === 'string' && u.fcmToken.trim().length > 0);

    const eligibleProfiles = usersWithTokens.filter((u) => {
      if (u.trackingMode === 'pregnancy' || u.trackingMode === 'menopause') return false;
      if (u.reminderSettings?.nextPeriod?.enabled === false) return false;
      return true;
    });

    if (eligibleProfiles.length === 0) {
      return {
        success: true,
        dryRun,
        message: 'No eligible cycling users with active push tokens.',
        stats: {
          usersWithFcmToken: usersWithTokens.length,
          eligibleCyclingUsers: 0,
          wouldNotifyCount: 0,
          notifiedUsersCount: 0,
          invalidTokensCleaned: 0,
          candidates: [],
        },
      };
    }

    // 2. Fetch cycleData in safe batches of 25 (isolated per user)
    const allUsersData: UserWithCycleData[] = [];
    const FETCH_BATCH = 25;
    for (let i = 0; i < eligibleProfiles.length; i += FETCH_BATCH) {
      const slice = eligibleProfiles.slice(i, i + FETCH_BATCH);
      const loaded = await Promise.all(
        slice.map(async (user) => {
          try {
            const cycleDocSnap = await dbAdmin
              .collection('users')
              .doc(user.uid)
              .collection('cycleData')
              .doc('main')
              .get();
            if (!cycleDocSnap.exists) return null;

            const cycleData = cycleDocSnap.data();
            if (!cycleData || !Array.isArray(cycleData.cycles) || cycleData.cycles.length === 0) {
              return null;
            }

            const cycles = parseCyclesSafe(cycleData.cycles);
            if (cycles.length === 0) return null;

            return {
              profile: user,
              cycles,
              avgCycleLength: Math.max(15, Math.min(60, cycleData.avgCycleLength || 28)),
            };
          } catch (userErr) {
            console.error(`[cron] Skipping user ${user.uid} due to cycle parse error:`, userErr);
            return null;
          }
        })
      );
      for (const item of loaded) {
        if (item) allUsersData.push(item);
      }
    }

    // 3. Determine who is 5..21 days late AND has NOT already been reminded for this cycle
    const notificationsToCreate: {
      userId: string;
      cycleKey: string;
      lang: string;
      tokens: string[];
      primaryToken: string | null;
      notification: Omit<Notification, 'id'>;
    }[] = [];
    const candidates: CronCandidatePreview[] = [];
    const today = getTodayBelgrade();

    for (const userData of allUsersData) {
      const regularCycles = userData.cycles
        .filter((c) => c.type === 'regular')
        .sort((a, b) => diffCalendarDays(b.startDate, a.startDate));
      if (regularCycles.length === 0) continue;

      const lastCycle = regularCycles[0];
      const cycleKey = toBelgradeDateKey(lastCycle.startDate);

      // Deduplicate: never remind twice for the exact same cycle
      if (userData.profile.lastLateNotifCycleKey === cycleKey) {
        continue;
      }

      const expectedNextPeriodStart = addCalendarDays(lastCycle.startDate, userData.avgCycleLength);
      const daysLate = diffCalendarDays(today, expectedNextPeriodStart);

      if (daysLate >= LATE_MIN_DAYS && daysLate <= LATE_MAX_DAYS) {
        const tokens = getUserTokens(userData.profile);
        if (tokens.length === 0) continue;

        const prefLang =
          userData.profile.preferredLanguage && userData.profile.preferredLanguage in CRON_PUSH_COPY
            ? userData.profile.preferredLanguage
            : 'se-lat';
        const localized = CRON_PUSH_COPY[prefLang];

        candidates.push({
          uid: userData.profile.uid,
          displayName: userData.profile.displayName || userData.profile.email || userData.profile.uid,
          daysLate,
          lastCycleDate: cycleKey,
        });

        const notification: Omit<Notification, 'id'> = {
          userId: userData.profile.uid,
          type: 'cycle_late',
          text: localized.body,
          link: '/menstrual-calendar',
          createdAt: Timestamp.now().toDate().toISOString(),
          read: false,
        };

        notificationsToCreate.push({
          userId: userData.profile.uid,
          cycleKey,
          lang: prefLang,
          tokens,
          primaryToken: userData.profile.fcmToken || null,
          notification,
        });
      }
    }

    if (dryRun) {
      return {
        success: true,
        dryRun: true,
        message: `Dry-run završen (0 poslato): ${candidates.length} kandidatkinja od ${usersWithTokens.length} sa push tokenom.`,
        stats: {
          usersWithFcmToken: usersWithTokens.length,
          eligibleCyclingUsers: eligibleProfiles.length,
          wouldNotifyCount: candidates.length,
          notifiedUsersCount: 0,
          invalidTokensCleaned: 0,
          candidates,
        },
      };
    }

    // 4. Batch write notifications & dedupe markers (chunked at 200 users = 400 ops < 500 limit)
    if (notificationsToCreate.length > 0) {
      const CHUNK_SIZE = 200;
      for (let i = 0; i < notificationsToCreate.length; i += CHUNK_SIZE) {
        const chunk = notificationsToCreate.slice(i, i + CHUNK_SIZE);
        const batch = dbAdmin.batch();
        for (const { userId, cycleKey, notification } of chunk) {
          const userRef = dbAdmin.collection('users').doc(userId);
          const notificationRef = userRef.collection('notifications').doc();
          batch.set(notificationRef, notification);
          batch.update(userRef, {
            unreadNotifications: FieldValue.increment(1),
            lastLateNotifCycleKey: cycleKey,
          });
        }
        await batch.commit();
      }
    }

    // 5. Send Web Push notifications to ALL registered devices per user (chunked <= 400 per FCM sendEach) & clean dead tokens
    if (notificationsToCreate.length > 0) {
      const flatTargets: {
        userId: string;
        token: string;
        primaryToken: string | null;
        allUserTokens: string[];
        lang: string;
        cycleKey: string;
      }[] = [];

      for (const item of notificationsToCreate) {
        for (const token of item.tokens) {
          flatTargets.push({
            userId: item.userId,
            token,
            primaryToken: item.primaryToken,
            allUserTokens: item.tokens,
            lang: item.lang,
            cycleKey: item.cycleKey,
          });
        }
      }

      const deadTokensByUid = new Map<
        string,
        { deadTokens: Set<string>; primaryToken: string | null; allUserTokens: string[] }
      >();
      const notifiedUidSet = new Set<string>();
      const FCM_CHUNK = 400;

      for (let i = 0; i < flatTargets.length; i += FCM_CHUNK) {
        const slice = flatTargets.slice(i, i + FCM_CHUNK);
        const messages = slice.map((target) => {
          const localized = CRON_PUSH_COPY[target.lang] || CRON_PUSH_COPY['se-lat'];
          return {
            token: target.token,
            data: {
              title: localized.title,
              body: localized.body,
              link: `/${target.lang}/menstrual-calendar`,
              tag: `palm-cycle-${target.cycleKey}`,
            },
            webpush: {
              headers: {
                Urgency: 'high',
                TTL: '86400',
              },
            },
          };
        });

        const response = await messagingAdmin.sendEach(messages);

        response.responses.forEach((resp, idx) => {
          const target = slice[idx];
          if (resp.success) {
            notifiedUidSet.add(target.userId);
          } else {
            const code = resp.error?.code || '';
            console.error(`[cron] Push failed for ${target.userId}:`, code, resp.error?.message);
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
      }

      notifiedUsersCount = notifiedUidSet.size;

      // Remove ONLY dead FCM tokens from fcmTokens[] and update primary fcmToken safely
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
    }

    console.log(
      `Cron job finished. Created ${notificationsToCreate.length} notifications. Sent ${notifiedUsersCount} pushes. Cleaned ${invalidTokensCleaned} stale tokens.`
    );
    return {
      success: true,
      dryRun: false,
      message: `Successfully notified ${notifiedUsersCount} users.`,
      stats: {
        usersWithFcmToken: usersWithTokens.length,
        eligibleCyclingUsers: eligibleProfiles.length,
        wouldNotifyCount: candidates.length,
        notifiedUsersCount,
        invalidTokensCleaned,
        candidates,
      },
    };
  } catch (error: any) {
    console.error('Error in checkLateCyclesAndNotify cron job:', error);
    return { success: false, dryRun, error: error.message };
  }
}
