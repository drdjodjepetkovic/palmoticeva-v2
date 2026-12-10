'use client';

import React, { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { getAiLogs, type AiLog } from '@/app/actions/admin-actions';
import { useAuth } from '@/hooks/use-auth';
import { Loader2, MessageSquare, Activity, Calendar } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';

function formatPlainAnswer(text: string): string {
    return (text || '')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/\s+/g, ' ')
        .trim();
}

export default function AiInsights() {
    const { user } = useAuth();
    const [logs, setLogs] = useState<AiLog[]>([]);
    const [loading, setLoading] = useState(true);
    const [stats, setStats] = useState({ total: 0, topTopic: '', actionCount: 0 });
    const [topTopics, setTopTopics] = useState<{ word: string, count: number }[]>([]);
    const [onlyActions, setOnlyActions] = useState(false);
    const [visibleCount, setVisibleCount] = useState(15);

    useEffect(() => {
        if (!user) return;
        const fetchLogs = async () => {
            try {
                const idToken = await user.getIdToken();
                const data = await getAiLogs(idToken, 100);
                setLogs(data);
                calculateStats(data);
            } catch (error) {
                console.error('Failed to fetch AI logs', error);
            } finally {
                setLoading(false);
            }
        };

        fetchLogs();
    }, [user]);

    const calculateStats = (data: AiLog[]) => {
        const total = data.length;
        const actionCount = data.filter(l => l.action).length;

        // Simple word frequency analysis
        const stopWords = new Set(['je', 'da', 'u', 'i', 'se', 'na', 'za', 'od', 'ili', 'ali', 'pa', 'te', 'ni', 'ne', 'a', 'the', 'is', 'to', 'in', 'of', 'and', 'for', 'kakvo', 'kako', 'šta', 'kad', 'kada', 'gde', 'koji', 'koja', 'koje', 'imam', 'li', 'mi', 'me', 'moje', 'moj', 'moja', 'sam', 'si', 'su', 'bi', 'bih', 'bismo', 'biste', 'će', 'ću', 'ćemo', 'ćete', 'ćeš']);

        const wordCounts: Record<string, number> = {};

        data.forEach(log => {
            if (!log.question) return;
            const words = log.question.toLowerCase()
                .replace(/[.,?!;()"']/g, '')
                .split(/\s+/);

            words.forEach(word => {
                if (word.length > 2 && !stopWords.has(word)) {
                    wordCounts[word] = (wordCounts[word] || 0) + 1;
                }
            });
        });

        const sortedTopics = Object.entries(wordCounts)
            .sort(([, a], [, b]) => b - a)
            .slice(0, 10)
            .map(([word, count]) => ({ word, count }));

        setTopTopics(sortedTopics);
        setStats({
            total,
            actionCount,
            topTopic: sortedTopics[0]?.word || 'N/A'
        });
    };

    if (loading) {
        return <div className="flex justify-center p-8"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;
    }

    return (
        <div className="space-y-6">
            <div className="grid gap-4 md:grid-cols-3">
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Ukupno Interakcija</CardTitle>
                        <MessageSquare className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{stats.total}</div>
                        <p className="text-xs text-muted-foreground">u poslednjih 100 upita</p>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Izvršene Akcije</CardTitle>
                        <Calendar className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{stats.actionCount}</div>
                        <p className="text-xs text-muted-foreground">Logovanje ciklusa / Zakazivanje</p>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Top Tema</CardTitle>
                        <Activity className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold capitalize">{stats.topTopic}</div>
                        <p className="text-xs text-muted-foreground">Najčešća ključna reč</p>
                    </CardContent>
                </Card>
            </div>

            <div className="grid gap-4 md:grid-cols-7">
                <Card className="md:col-span-4">
                    <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                            <CardTitle>Nedavne Interakcije</CardTitle>
                            <CardDescription>
                                Šta korisnici pitaju AI asistenta.
                            </CardDescription>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <Button
                                type="button"
                                size="sm"
                                variant={!onlyActions ? 'default' : 'outline'}
                                onClick={() => { setOnlyActions(false); setVisibleCount(15); }}
                                className="h-8 text-xs"
                            >
                                Sve ({logs.length})
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                variant={onlyActions ? 'default' : 'outline'}
                                onClick={() => { setOnlyActions(true); setVisibleCount(15); }}
                                className="h-8 text-xs"
                            >
                                Akcije ({stats.actionCount})
                            </Button>
                        </div>
                    </CardHeader>
                    <CardContent>
                        {(() => {
                            const filtered = onlyActions ? logs.filter((l) => Boolean(l.action)) : logs;
                            const displayed = filtered.slice(0, visibleCount);
                            return (
                                <>
                                    <ScrollArea className="h-[400px] pr-4">
                                        <div className="space-y-4">
                                            {displayed.map((log) => {
                                                const cleanAnswer = formatPlainAnswer(log.answer);
                                                return (
                                                    <div key={log.id} className="flex flex-col space-y-2 border-b pb-4 last:border-0 last:pb-0">
                                                        <div className="flex items-center justify-between">
                                                            <span className="text-xs text-muted-foreground">
                                                                {log.timestamp ? new Date(log.timestamp).toLocaleString('sr-RS') : 'N/A'}
                                                            </span>
                                                            {log.action && (
                                                                <Badge variant="secondary" className="text-[10px]">
                                                                    {log.action.type}
                                                                </Badge>
                                                            )}
                                                        </div>
                                                        <div className="font-medium text-sm">
                                                            Q: {log.question}
                                                        </div>
                                                        <div className="text-xs text-muted-foreground bg-muted/30 p-2 rounded-md">
                                                            A: {cleanAnswer.substring(0, 170)}{cleanAnswer.length > 170 ? '…' : ''}
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                            {displayed.length === 0 && (
                                                <p className="text-xs text-muted-foreground text-center py-8">
                                                    Nema zabeleženih interakcija za ovaj filter.
                                                </p>
                                            )}
                                        </div>
                                    </ScrollArea>
                                    {filtered.length > visibleCount && (
                                        <div className="pt-3 flex justify-center">
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                onClick={() => setVisibleCount((c) => c + 20)}
                                                className="text-xs"
                                            >
                                                Prikaži još ({filtered.length - visibleCount} preostalo)
                                            </Button>
                                        </div>
                                    )}
                                </>
                            );
                        })()}
                    </CardContent>
                </Card>

                <Card className="md:col-span-3">
                    <CardHeader>
                        <CardTitle>Popularne Teme</CardTitle>
                        <CardDescription>
                            Ključne reči iz pitanja korisnika.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="flex flex-wrap gap-2">
                            {topTopics.map((topic) => (
                                <Badge key={topic.word} variant="outline" className="text-sm py-1 px-3">
                                    {topic.word} <span className="ml-1 text-xs text-muted-foreground opacity-70">({topic.count})</span>
                                </Badge>
                            ))}
                        </div>
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}
