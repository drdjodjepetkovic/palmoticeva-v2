'use server';

import { dbAdmin } from '@/lib/firebase/admin';
import { requireAdmin } from '@/lib/auth/server-auth';
import { safeToDate } from '@/lib/cycle-utils';

export interface AiLog {
    id: string;
    timestamp: Date | null;
    question: string;
    answer: string;
    action?: any;
    language: string;
    model?: string;
}

export async function getAiLogs(idToken: string, limitCount: number = 50): Promise<AiLog[]> {
    try {
        await requireAdmin(idToken);
        const safeLimit = Math.max(1, Math.min(200, Math.floor(Number(limitCount) || 50)));
        const snapshot = await dbAdmin.collection('ai_logs')
            .orderBy('timestamp', 'desc')
            .limit(safeLimit)
            .get();

        const logs: AiLog[] = snapshot.docs.map(doc => {
            const data = doc.data();
            return {
                id: doc.id,
                timestamp: safeToDate(data.timestamp),
                question: data.question || '',
                answer: data.answer || '',
                action: data.action || null,
                language: data.language || 'unknown',
                model: data.model
            };
        });

        return logs;
    } catch (error) {
        console.error('Error fetching AI logs:', error);
        return [];
    }
}
