import { dbAdmin } from './admin';
import {
  diffCalendarDays,
  isSameCalendarDay,
  parseCyclesSafe,
  recalculateAverages,
} from '@/lib/cycle-utils';
import type { Cycle } from '@/types/user';
import { Timestamp } from 'firebase-admin/firestore';

export async function logPeriodToFirestoreServer(userId: string, date: Date) {
    const dataRef = dbAdmin.collection('users').doc(userId).collection('cycleData').doc('main');
    const dataSnap = await dataRef.get();

    let cycles: Cycle[] = [];
    let avgCycleLength = 28;
    let avgPeriodLength = 5;

    if (dataSnap.exists) {
        const data = dataSnap.data();
        if (data) {
            cycles = parseCyclesSafe(data.cycles);
            avgCycleLength = data.avgCycleLength || 28;
            avgPeriodLength = data.avgPeriodLength || 5;
        }
    }

    // Use UTC getters to preserve canonical YYYY-MM-DD at noon UTC without server-TZ drift
    const dayStart = new Date(
        Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 12, 0, 0, 0)
    );

    // Check if cycle already exists on this Belgrade calendar day
    const existingCycle = cycles.find(
        (c) => c.id !== 'predicted' && isSameCalendarDay(c.startDate, dayStart)
    );
    if (existingCycle) {
        return { success: true, message: 'Cycle already logged for this date.' };
    }

    const newCycle: Cycle = {
        id: dbAdmin.collection('users').doc().id,
        startDate: dayStart,
        endDate: null,
        type: 'regular',
    };

    const newCycles = [...cycles, newCycle].sort((a, b) =>
        diffCalendarDays(a.startDate, b.startDate)
    );
    const { newAvgCycleLength, newAvgPeriodLength } = recalculateAverages(
        newCycles,
        avgCycleLength,
        avgPeriodLength
    );

    // Convert dates back to Timestamps (UTC noon for each Belgrade date)
    const cyclesForStorage = newCycles.map((c) => ({
        ...c,
        startDate: Timestamp.fromDate(c.startDate),
        endDate: c.endDate ? Timestamp.fromDate(c.endDate) : null,
    }));

    await dataRef.set(
        {
            cycles: cyclesForStorage,
            avgCycleLength: newAvgCycleLength,
            avgPeriodLength: newAvgPeriodLength,
        },
        { merge: true }
    );

    return {
        success: true,
        message: 'Period logged successfully.',
        newAvgCycleLength,
        newAvgPeriodLength,
    };
}
