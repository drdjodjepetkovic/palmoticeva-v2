
import 'server-only';
/**
 * @fileoverview This file contains server-side logic that is meant to be
 * run on a schedule (cron jobs) via /api/cron/check-cycles only.
 */

import { Timestamp, FieldValue } from 'firebase-admin/firestore';
import { dbAdmin, messagingAdmin } from '@/lib/firebase/admin';
import type { UserProfile, Cycle, Notification } from '@/types/user';
import {
    addCalendarDays,
    diffCalendarDays,
    getTodayBelgrade,
    parseCyclesSafe,
} from '@/lib/cycle-utils';

const LATE_THRESHOLD_DAYS = 5; // Send notification if period is this many days late

type UserWithCycleData = {
    profile: UserProfile;
    cycles: Cycle[];
    avgCycleLength: number;
};

/**
 * Checks all users for late periods and sends push notifications.
 * This function is designed to be called by a cron job.
 */
export async function checkLateCyclesAndNotify() {
    console.log('Starting cron job: checkLateCyclesAndNotify');
    let notifiedUsersCount = 0;

    try {
        // 1. Get all users who have an FCM token and are in 'cycling' mode
        const usersRef = dbAdmin.collection('users');
        const q = usersRef.where('fcmToken', '!=', null).where('trackingMode', '==', 'cycling');
        const usersSnapshot = await q.get();

        if (usersSnapshot.empty) {
            console.log('No users with FCM tokens in cycling mode found. Exiting.');
            return { success: true, message: "No relevant users to notify." };
        }

        const usersWithTokens = usersSnapshot.docs.map(docSnap => ({
            ...(docSnap.data() as UserProfile),
            uid: docSnap.id,
        }));

        // 2. For each user, get their cycle data (isolated per user so one bad doc never aborts the cron)
        const cycleDataPromises = usersWithTokens.map(async (user) => {
            try {
                const cycleDocRef = dbAdmin.collection('users').doc(user.uid).collection('cycleData').doc('main');
                const cycleDocSnap = await cycleDocRef.get();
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
        });

        const allUsersData = (await Promise.all(cycleDataPromises)).filter(Boolean) as UserWithCycleData[];

        // 3. Determine who is late and needs a notification
        const notificationsToCreate: { userId: string, notification: Omit<Notification, 'id'> }[] = [];
        const today = getTodayBelgrade();

        for (const userData of allUsersData) {
            const regularCycles = userData.cycles
                .filter(c => c.type === 'regular')
                .sort((a, b) => diffCalendarDays(b.startDate, a.startDate));
            if (regularCycles.length === 0) continue;

            const lastCycle = regularCycles[0];
            const expectedNextPeriodStart = addCalendarDays(lastCycle.startDate, userData.avgCycleLength);
            const daysLate = diffCalendarDays(today, expectedNextPeriodStart);

            if (daysLate > LATE_THRESHOLD_DAYS) {
                const notification: Omit<Notification, 'id'> = {
                    userId: userData.profile.uid,
                    type: 'cycle_late',
                    text: `Primetili smo da vam ciklus kasni. Da li ste zaboravili da unesete početak menstruacije?`,
                    link: '/menstrual-calendar',
                    createdAt: Timestamp.now().toDate().toISOString(),
                    read: false,
                };
                notificationsToCreate.push({ userId: userData.profile.uid, notification });
            }
        }

        // 4. Batch write notifications to Firestore (chunked at 200 users = 400 ops < 500 batch limit)
        if (notificationsToCreate.length > 0) {
            const CHUNK_SIZE = 200;
            for (let i = 0; i < notificationsToCreate.length; i += CHUNK_SIZE) {
                const chunk = notificationsToCreate.slice(i, i + CHUNK_SIZE);
                const batch = dbAdmin.batch();
                for (const { userId, notification } of chunk) {
                    const userRef = dbAdmin.collection('users').doc(userId);
                    const notificationRef = userRef.collection('notifications').doc();
                    batch.set(notificationRef, notification);
                    batch.update(userRef, { unreadNotifications: FieldValue.increment(1) });
                }
                await batch.commit();
            }
        }
        
        // 5. Send push notifications
        const usersToNotify = allUsersData.filter(ud => notificationsToCreate.some(n => n.userId === ud.profile.uid));
        
        if (usersToNotify.length > 0) {
            const messages = usersToNotify.map(({ profile }) => ({
                notification: {
                    title: 'Podsetnik iz Palmotićeve',
                    body: 'Primetili smo da vam ciklus kasni. Da li ste zaboravili da unesete početak menstruacije?',
                },
                token: profile.fcmToken!,
                webpush: {
                    fcmOptions: {
                      link: '/menstrual-calendar'
                    }
                }
            })).filter(m => m.token); // Ensure token exists
            
            if (messages.length > 0) {
                const response = await messagingAdmin.sendEach(messages);
                notifiedUsersCount = response.successCount;
                if (response.failureCount > 0) {
                    response.responses.forEach(resp => {
                        if (!resp.success) {
                            console.error(`Failed to send notification: ${resp.error}`);
                        }
                    });
                }
            }
        }
        
        console.log(`Cron job finished. Created ${notificationsToCreate.length} notifications. Sent ${notifiedUsersCount} push notifications.`);
        return { success: true, message: `Successfully notified ${notifiedUsersCount} users.` };

    } catch (error: any) {
        console.error('Error in checkLateCyclesAndNotify cron job:', error);
        return { success: false, error: error.message };
    }
}
