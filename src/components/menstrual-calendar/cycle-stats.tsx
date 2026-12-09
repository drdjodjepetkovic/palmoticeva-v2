"use client";

import React, { useMemo } from 'react';
import Link from 'next/link';
import { CalendarDays, Droplet, Activity } from 'lucide-react';
import { format } from 'date-fns';
import { enUS, sr, srLatn, ru, type Locale } from 'date-fns/locale';
import { Card, CardContent } from '@/components/ui/card';
import type { Cycle } from '@/types/user';
import type { LanguageCode } from '@/types/content';
import { diffCalendarDays } from '@/lib/cycle-utils';

const localeMap: Record<LanguageCode, Locale> = {
  en: enUS,
  'se-lat': srLatn,
  se: sr,
  ru: ru,
};

const STATS_COPY: Record<
  LanguageCode,
  {
    overviewTitle: string;
    normalRangePeriod: string;
    normalRangeCycle: string;
    trendTitle: string;
    trendSubtitle: string;
    regular: string;
    variable: string;
    fewEntries: string;
    dayShort: string;
  }
> = {
  'se-lat': {
    overviewTitle: 'Pregled ciklusa',
    normalRangePeriod: 'Uobičajeno 2–7 dana',
    normalRangeCycle: 'Uobičajeno 21–35 dana',
    trendTitle: 'Stabilnost poslednjih ciklusa',
    trendSubtitle: 'Raspon normalnog ciklusa: 21–35 dana',
    regular: 'Redovan ritam',
    variable: 'Blage varijacije',
    fewEntries: 'Učimo vaš ritam',
    dayShort: 'd',
  },
  se: {
    overviewTitle: 'Преглед циклуса',
    normalRangePeriod: 'Уобичајено 2–7 дана',
    normalRangeCycle: 'Уобичајено 21–35 дана',
    trendTitle: 'Стабилност последњих циклуса',
    trendSubtitle: 'Распон нормалног циклуса: 21–35 дана',
    regular: 'Редован ритам',
    variable: 'Благе варијације',
    fewEntries: 'Учимо ваш ритам',
    dayShort: 'д',
  },
  en: {
    overviewTitle: 'Cycle overview',
    normalRangePeriod: 'Typical 2–7 days',
    normalRangeCycle: 'Typical 21–35 days',
    trendTitle: 'Recent cycle stability',
    trendSubtitle: 'Typical range: 21–35 days',
    regular: 'Regular rhythm',
    variable: 'Mild variation',
    fewEntries: 'Learning your rhythm',
    dayShort: 'd',
  },
  ru: {
    overviewTitle: 'Обзор цикла',
    normalRangePeriod: 'Обычно 2–7 дней',
    normalRangeCycle: 'Обычно 21–35 дней',
    trendTitle: 'Стабильность последних циклов',
    trendSubtitle: 'Обычный диапазон: 21–35 дней',
    regular: 'Регулярный ритм',
    variable: 'Небольшие колебания',
    fewEntries: 'Изучаем ваш ритм',
    dayShort: 'д',
  },
};

export function CycleStats({
  avgPeriodLength,
  avgCycleLength,
  t,
  language,
  cycles,
  localeLang = 'se-lat',
}: {
  avgPeriodLength: number;
  avgCycleLength: number;
  t: (id: string) => string | React.ReactNode;
  language?: string;
  cycles?: Cycle[];
  localeLang?: LanguageCode;
}) {
  const langKey: LanguageCode = localeLang in STATS_COPY ? localeLang : 'se-lat';
  const copy = STATS_COPY[langKey];
  const locale = localeMap[langKey];

  // Compute last up to 6 real cycle intervals for the mini stability trend
  const recentIntervals = useMemo(() => {
    if (!cycles || cycles.length < 2) return [];
    const regular = cycles
      .filter((c) => c.type === 'regular')
      .slice()
      .sort((a, b) => diffCalendarDays(a.startDate, b.startDate));
    const intervals: { id: string; label: string; length: number; isOutlier: boolean }[] = [];
    for (let i = 1; i < regular.length; i++) {
      const len = diffCalendarDays(regular[i].startDate, regular[i - 1].startDate);
      if (len >= 12 && len <= 90) {
        intervals.push({
          id: regular[i - 1].id,
          label: format(regular[i - 1].startDate, 'MMM', { locale }),
          length: len,
          isOutlier: len < 21 || len > 35,
        });
      }
    }
    return intervals.slice(-6);
  }, [cycles, locale]);

  const stabilityStatus = useMemo(() => {
    if (recentIntervals.length < 2) return { label: copy.fewEntries, tone: 'neutral' as const };
    const lengths = recentIntervals.map((r) => r.length);
    const spread = Math.max(...lengths) - Math.min(...lengths);
    const hasOutlier = recentIntervals.some((r) => r.isOutlier);
    if (!hasOutlier && spread <= 6) {
      return { label: copy.regular, tone: 'good' as const };
    }
    return { label: copy.variable, tone: 'warn' as const };
  }, [recentIntervals, copy]);

  if (avgPeriodLength === 0 && avgCycleLength === 0) return null;

  const periodTile = (
    <Card
      className={`atelier-card border-0 rounded-2xl p-4 ${
        language ? 'hover:shadow-md transition-shadow cursor-pointer' : ''
      }`}
    >
      <div className="flex justify-between items-center mb-2">
        <span className="text-xs sm:text-sm font-semibold text-[#003561]">{t('averagePeriod')}</span>
        <span className="h-8 w-8 rounded-xl bg-[#C86D6D]/15 text-[#C86D6D] flex items-center justify-center shrink-0">
          <Droplet className="h-4 w-4" />
        </span>
      </div>
      <div className="text-2xl sm:text-3xl font-headline font-normal text-[#003561]">
        {avgPeriodLength}{' '}
        <span className="text-sm font-body font-medium text-[#42474f]">{t('days')}</span>
      </div>
      <p className="text-[11px] text-[#42474f] mt-1">{copy.normalRangePeriod}</p>
    </Card>
  );

  const cycleTile = (
    <Card
      className={`atelier-card border-0 rounded-2xl p-4 ${
        language ? 'hover:shadow-md transition-shadow cursor-pointer' : ''
      }`}
    >
      <div className="flex justify-between items-center mb-2">
        <span className="text-xs sm:text-sm font-semibold text-[#003561]">{t('averageCycle')}</span>
        <span className="h-8 w-8 rounded-xl bg-[#EAF3F8] text-[#003561] flex items-center justify-center shrink-0">
          <CalendarDays className="h-4 w-4" />
        </span>
      </div>
      <div className="text-2xl sm:text-3xl font-headline font-normal text-[#003561]">
        {avgCycleLength}{' '}
        <span className="text-sm font-body font-medium text-[#42474f]">{t('days')}</span>
      </div>
      <p className="text-[11px] text-[#42474f] mt-1">{copy.normalRangeCycle}</p>
    </Card>
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3.5 sm:gap-4">
        {language ? (
          <>
            <Link href={`/${language}/menstrual-calendar`} className="block">
              {periodTile}
            </Link>
            <Link href={`/${language}/menstrual-calendar`} className="block">
              {cycleTile}
            </Link>
          </>
        ) : (
          <>
            {periodTile}
            {cycleTile}
          </>
        )}
      </div>

      {!language && recentIntervals.length >= 2 && (
        <Card className="atelier-card border-0 rounded-2xl">
          <CardContent className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="font-headline text-base text-[#003561] font-normal flex items-center gap-2">
                  <Activity className="h-4 w-4 text-[#00A3AD]" />
                  {copy.trendTitle}
                </h3>
                <p className="text-[11px] text-[#42474f] mt-0.5">{copy.trendSubtitle}</p>
              </div>
              <span
                className={
                  stabilityStatus.tone === 'good'
                    ? 'rounded-full bg-[#00A3AD]/15 text-[#007A82] px-2.5 py-1 text-[11px] font-semibold'
                    : stabilityStatus.tone === 'warn'
                    ? 'rounded-full bg-[#FDF4D7] text-[#003561] ring-1 ring-[#F2C94C] px-2.5 py-1 text-[11px] font-semibold'
                    : 'rounded-full bg-[#EAF3F8] text-[#003561] px-2.5 py-1 text-[11px] font-semibold'
                }
              >
                {stabilityStatus.label}
              </span>
            </div>

            <div className="grid grid-cols-6 gap-2 items-end h-28 pt-2">
              {recentIntervals.map((item) => {
                const clamped = Math.max(18, Math.min(45, item.length));
                const pct = Math.round(((clamped - 14) / 34) * 100);
                return (
                  <div key={item.id} className="flex flex-col items-center justify-end h-full gap-1">
                    <span className="text-[11px] font-semibold text-[#003561]">
                      {item.length}
                      {copy.dayShort}
                    </span>
                    <div className="w-full max-w-[34px] h-16 bg-[#EAF3F8] rounded-lg flex items-end overflow-hidden p-0.5">
                      <div
                        className="w-full rounded-md transition-all"
                        style={{
                          height: `${Math.max(22, Math.min(100, pct))}%`,
                          backgroundColor: item.isOutlier ? '#C86D6D' : '#003561',
                        }}
                      />
                    </div>
                    <span className="text-[10px] text-[#42474f] capitalize">{item.label}</span>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
