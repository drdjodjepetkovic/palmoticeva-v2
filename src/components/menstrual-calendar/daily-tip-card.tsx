"use client";

import { Card, CardContent } from '@/components/ui/card';
import { Lightbulb } from 'lucide-react';
import type { Cycle } from '@/types/user';
import { diffCalendarDays, getTodayBelgrade, toBelgradeDateKey } from '@/lib/cycle-utils';

interface DailyTipCardProps {
  periodDays: Set<string>;
  fertileDays: Set<string>;
  avgCycleLength: number;
  activeCycle: Cycle | undefined;
  t: (key: string) => string;
}

export function DailyTipCard({
  periodDays,
  fertileDays,
  avgCycleLength,
  activeCycle,
  t,
}: DailyTipCardProps) {
  const today = getTodayBelgrade();
  const todayKey = toBelgradeDateKey(today);
  const variant = parseInt(todayKey.slice(-2), 10) % 2;

  const getTip = () => {
    if (periodDays.has(todayKey)) {
      return variant === 0 ? t('tip_period_1') : t('tip_period_2');
    }
    if (fertileDays.has(todayKey)) {
      return variant === 0 ? t('tip_fertile_1') : t('tip_fertile_2');
    }
    if (activeCycle && avgCycleLength > 7) {
      const currentDay = diffCalendarDays(today, activeCycle.startDate) + 1;
      if (currentDay > avgCycleLength - 7 && currentDay <= avgCycleLength) {
        return variant === 0 ? t('tip_pms_1') : t('tip_pms_2');
      }
    }
    return t('tip_default');
  };

  const tip = getTip();
  if (!tip) return null;

  return (
    <Card className="atelier-card border-0 bg-[#FDF4D7] rounded-2xl">
      <CardContent className="p-4 sm:p-5 flex items-start gap-3.5">
        <div className="h-10 w-10 rounded-xl bg-[#F2C94C] text-[#003561] flex items-center justify-center shrink-0 shadow-sm">
          <Lightbulb className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <h3 className="font-headline text-base text-[#003561] font-normal">
            {t('daily_tip_title')}
          </h3>
          <p className="text-xs sm:text-sm text-[#003561]/85 leading-relaxed mt-1">{tip}</p>
        </div>
      </CardContent>
    </Card>
  );
}
