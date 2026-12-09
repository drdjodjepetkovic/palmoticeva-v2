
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
      fcmToken: string;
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
        candidates.push({
          uid: userData.profile.uid,
          displayName: userData.profile.displayName || userData.profile.email || userData.profile.uid,
          daysLate,
          lastCycleDate: cycleKey,
        });

        const notification: Omit<Notification, 'id'> = {
          userId: userData.profile.uid,
          type: 'cycle_late',
          text: 'Primetili smo da Vam ciklus kasni. Da li ste zaboravili da unesete početak menstruacije?',
          link: '/menstrual-calendar',
          createdAt: Timestamp.now().toDate().toISOString(),
          read: false,
        };

        notificationsToCreate.push({
          userId: userData.profile.uid,
          cycleKey,
          fcmToken: userData.profile.fcmToken!,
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

    // 5. Send Web Push notifications (chunked <= 500 per FCM sendEach limit) & clean dead tokens
    if (notificationsToCreate.length > 0) {
      const staleTokenUids: string[] = [];
      const FCM_CHUNK = 400;

      for (let i = 0; i < notificationsToCreate.length; i += FCM_CHUNK) {
        const slice = notificationsToCreate.slice(i, i + FCM_CHUNK);
        const messages = slice.map((item) => ({
          notification: {
            title: 'Podsetnik iz Palmotićeve',
            body: 'Primetili smo da Vam ciklus kasni. Da li ste zaboravili da unesete početak menstruacije?',
          },
          token: item.fcmToken,
          webpush: {
            headers: { Urgency: 'high' },
            notification: {
              title: 'Podsetnik iz Palmotićeve',
              body: 'Primetili smo da Vam ciklus kasni. Da li ste zaboravili da unesete početak menstruacije?',
              icon: '/pwa/icon-192x192.png',
              badge: '/pwa/icon-72x72.png',
            },
            fcmOptions: {
              link: '/se-lat/menstrual-calendar',
            },
          },
        }));

        const response = await messagingAdmin.sendEach(messages);
        notifiedUsersCount += response.successCount;

        if (response.failureCount > 0) {
          response.responses.forEach((resp, idx) => {
            if (!resp.success) {
              const code = resp.error?.code || '';
              console.error(`[cron] Push failed for ${slice[idx].userId}:`, code, resp.error?.message);
              if (
                code === 'messaging/registration-token-not-registered' ||
                code === 'messaging/invalid-registration-token'
              ) {
                staleTokenUids.push(slice[idx].userId);
              }
            }
          });
        }
      }

      // Remove dead FCM tokens so future runs stay fast and clean
      if (staleTokenUids.length > 0) {
        for (let i = 0; i < staleTokenUids.length; i += 400) {
          const batch = dbAdmin.batch();
          staleTokenUids.slice(i, i + 400).forEach((uid) => {
            batch.update(dbAdmin.collection('users').doc(uid), { fcmToken: null });
          });
          await batch.commit();
        }
        invalidTokensCleaned = staleTokenUids.length;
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
