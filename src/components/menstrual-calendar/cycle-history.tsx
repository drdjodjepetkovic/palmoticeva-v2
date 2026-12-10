"use client";

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { format } from 'date-fns';
import type { Cycle } from '@/types/user';
import type { LanguageCode } from '@/types/content';
import { enUS, sr, srLatn, ru, type Locale } from 'date-fns/locale';
import {
  addCalendarDays,
  diffCalendarDays,
  getCycleDisplayMeta,
  getTodayBelgrade,
} from '@/lib/cycle-utils';

const localeMap: Record<LanguageCode, Locale> = {
  en: enUS,
  'se-lat': srLatn,
  se: sr,
  ru: ru,
};

const SR_LAT_MONTHS_LOCATIVE = [
  'januaru',
  'februaru',
  'martu',
  'aprilu',
  'maju',
  'junu',
  'julu',
  'avgustu',
  'septembru',
  'oktobru',
  'novembru',
  'decembru',
];

const SR_CYR_MONTHS_LOCATIVE = [
  'јануару',
  'фебруару',
  'марту',
  'априлу',
  'мају',
  'јуну',
  'јулу',
  'августу',
  'септембру',
  'октобру',
  'новембру',
  'децембру',
];

function formatGapQuestion(date: Date, language: LanguageCode): string {
  const monthIdx = date.getMonth();
  const year = date.getFullYear();
  if (language === 'en') {
    return `Did you have a period in ${format(date, 'MMMM yyyy', { locale: enUS })}?`;
  }
  if (language === 'ru') {
    return `Была ли у вас менструация (${format(date, 'LLLL yyyy', { locale: ru })})?`;
  }
  if (language === 'se') {
    return `Да ли сте имали менструацију у ${SR_CYR_MONTHS_LOCATIVE[monthIdx]} ${year}.?`;
  }
  return `Da li ste imali menstruaciju u ${SR_LAT_MONTHS_LOCATIVE[monthIdx]} ${year}.?`;
}

function CycleHistoryItem({
  cycle,
  nextCycle,
  hasIrregularInGap,
  avgPeriodLength,
  avgCycleLength,
  t,
  language,
  onLogMissedPeriod,
  onLogIrregularPeriod,
}: {
  cycle: Cycle;
  nextCycle?: Cycle;
  hasIrregularInGap: boolean;
  avgPeriodLength: number;
  avgCycleLength: number;
  t: (key: string) => string;
  language: LanguageCode;
  onLogMissedPeriod: (date: Date) => void;
  onLogIrregularPeriod: (date: Date) => void;
}) {
  const langKey: LanguageCode = language in localeMap ? language : 'se-lat';
  const locale = localeMap[langKey];
  const today = getTodayBelgrade();

  if (cycle.type === 'irregular') {
    return (
      <div className="p-3 my-2 rounded-md border border-dashed border-muted-foreground/50 text-center">
        <p className="text-sm text-muted-foreground">
          {langKey === 'en'
            ? `Irregular cycle logged for ${format(cycle.startDate, 'MMMM yyyy', { locale })}.`
            : langKey === 'ru'
            ? `Нерегулярный цикл отмечен за ${format(cycle.startDate, 'LLLL yyyy', { locale })}.`
            : langKey === 'se'
            ? `Нерегуларан циклус забележен за ${format(cycle.startDate, 'MMMM yyyy', { locale })}.`
            : `Neregularan ciklus zabeležen za ${format(cycle.startDate, 'MMMM yyyy', { locale })}.`}
        </p>
      </div>
    );
  }

  if (cycle.type !== 'regular') {
    return null;
  }

  const meta = getCycleDisplayMeta(cycle, nextCycle, avgPeriodLength, today);
  const periodLength = meta.bleedingDays;
  const rawIntervalLength = meta.intervalDays;
  const isGap = meta.intervalStatus === 'tracking_gap';

  const cycleLength =
    rawIntervalLength !== null
      ? Math.max(1, rawIntervalLength)
      : Math.max(1, diffCalendarDays(today, cycle.startDate) + 1);

  const barScaleLength =
    rawIntervalLength !== null && rawIntervalLength <= 60
      ? Math.max(15, rawIntervalLength)
      : Math.max(avgCycleLength || 28, Math.min(45, cycleLength));

  const ovulationDay = Math.max(1, barScaleLength - 14);
  const periodWidth = Math.min(100, Math.max(4, (periodLength / barScaleLength) * 100));
  const rawFertileStartPct = Math.max(0, Math.min(92, ((ovulationDay - 4) / barScaleLength) * 100));
  const rawFertileEndPct = Math.min(100, rawFertileStartPct + (6 / barScaleLength) * 100);
  const fertileWindowStart = Math.max(periodWidth, rawFertileStartPct);
  const fertileWindowWidth = Math.max(0, rawFertileEndPct - fertileWindowStart);
  const ovulationPosition = Math.max(4, Math.min(96, (ovulationDay / barScaleLength) * 100));
  const showOvulationDot = ovulationPosition >= periodWidth;

  const rightLabel =
    meta.intervalStatus === 'tracking_gap'
      ? langKey === 'en'
        ? 'Tracking gap'
        : langKey === 'ru'
        ? 'Пауза'
        : langKey === 'se'
        ? 'Пауза у уносу'
        : 'Pauza u unosu'
      : meta.intervalStatus === 'short_gap' && rawIntervalLength !== null
      ? langKey === 'en'
        ? `Gap ${cycleLength}d`
        : langKey === 'ru'
        ? `Интервал ${cycleLength} д.`
        : langKey === 'se'
        ? `Размак ${cycleLength} д.`
        : `Razmak ${cycleLength} d.`
      : rawIntervalLength !== null
      ? `${cycleLength} ${t('days') || 'dana'}`
      : langKey === 'en'
      ? `Day ${cycleLength}`
      : langKey === 'ru'
      ? `День ${cycleLength}`
      : langKey === 'se'
      ? `Дан ${cycleLength}`
      : `Dan ${cycleLength}`;

  const endDisplayLabel = meta.isActuallyOngoing
    ? langKey === 'en'
      ? 'ongoing'
      : langKey === 'ru'
      ? 'идёт'
      : langKey === 'se'
      ? 'у току'
      : 'u toku'
    : meta.effectiveEndDate
    ? `${meta.isEstimatedEnd ? '~' : ''}${format(meta.effectiveEndDate, 'd. MMM', { locale })}`
    : '';

  let gapSuggestedDate = addCalendarDays(cycle.startDate, Math.round(avgCycleLength || 28));
  // If the first predicted next cycle falls in the same calendar month as the period's own end date
  // (e.g. period Mar 30 – Apr 10 → +28d = Apr 27), advance by one cycle so we never ask about
  // a month that already has bleeding recorded.
  if (
    meta.effectiveEndDate &&
    gapSuggestedDate.getFullYear() === meta.effectiveEndDate.getFullYear() &&
    gapSuggestedDate.getMonth() === meta.effectiveEndDate.getMonth()
  ) {
    const advanced = addCalendarDays(gapSuggestedDate, Math.round(avgCycleLength || 28));
    if (!nextCycle || diffCalendarDays(nextCycle.startDate, advanced) > 14) {
      gapSuggestedDate = advanced;
    }
  }
  const showGapPrompt = isGap && !hasIrregularInGap && diffCalendarDays(gapSuggestedDate, today) <= 0;

  return (
    <div className="space-y-2">
      <div>
        <div className="flex justify-between items-baseline mb-2 gap-2">
          <div className="font-semibold text-sm text-[#003561]">
            {format(cycle.startDate, 'd. MMM yyyy.', { locale })}
            {' – '}
            {endDisplayLabel}
          </div>
          <span className="text-sm text-muted-foreground whitespace-nowrap">{rightLabel}</span>
        </div>
        <div className="w-full h-3 bg-[#EAF3F8] rounded-full relative overflow-hidden">
          <div
            className="absolute top-0 left-0 h-full bg-[#C86D6D] rounded-l-full"
            style={{ width: `${periodWidth}%` }}
          />
          {fertileWindowWidth > 0 && (
            <div
              className="absolute top-0 h-full bg-[#00A3AD]/40"
              style={{ left: `${fertileWindowStart}%`, width: `${fertileWindowWidth}%` }}
            />
          )}
          {showOvulationDot && (
            <div
              className="absolute top-1/2 -translate-y-1/2 h-3 w-3 rounded-full bg-[#F2C94C] ring-1 ring-[#003561]/25"
              style={{ left: `calc(${ovulationPosition}% - 6px)` }}
            />
          )}
        </div>
      </div>

      {showGapPrompt && (
        <div className="p-3.5 rounded-xl border border-dashed border-[#F2C94C] bg-[#FDF4D7]/80">
          <div className="flex flex-col md:flex-row items-center justify-between gap-2">
            <div className="text-center md:text-left">
              <p className="font-semibold text-sm text-[#003561]">
                {formatGapQuestion(gapSuggestedDate, langKey)}
              </p>
              <p className="text-xs text-[#42474f]">
                {langKey === 'en'
                  ? 'There appears to be a gap between entries.'
                  : langKey === 'ru'
                  ? 'Похоже, между записями есть пропуск.'
                  : langKey === 'se'
                  ? 'Изгледа да постоји пауза у уносима.'
                  : 'Izgleda da postoji pauza u unosima.'}
              </p>
            </div>
            <div className="flex gap-2 flex-shrink-0">
              <Button size="sm" variant="default" onClick={() => onLogMissedPeriod(gapSuggestedDate)}>
                {langKey === 'en' ? 'Yes' : langKey === 'ru' ? 'Да' : langKey === 'se' ? 'Да' : 'Da'}
              </Button>
              <Button size="sm" variant="outline" onClick={() => onLogIrregularPeriod(gapSuggestedDate)}>
                {langKey === 'en' ? 'No' : langKey === 'ru' ? 'Нет' : langKey === 'se' ? 'Не' : 'Ne'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function CycleHistory({
  cycles,
  avgPeriodLength,
  avgCycleLength,
  t,
  language,
  onLogMissedPeriod,
  onLogIrregularPeriod,
}: {
  cycles: Cycle[];
  avgPeriodLength: number;
  avgCycleLength: number;
  t: (key: string) => string;
  language: LanguageCode;
  onLogMissedPeriod: (date: Date) => void;
  onLogIrregularPeriod: (date: Date) => void;
}) {
  const sortedCycles = [...cycles].sort((a, b) => diffCalendarDays(a.startDate, b.startDate));
  const reversedCycles = [...sortedCycles].reverse();

  if (cycles.length === 0) {
    return (
      <Card className="atelier-card border-0 rounded-2xl">
        <CardHeader>
          <CardTitle className="font-headline font-normal text-[#003561] text-lg">{t('history')}</CardTitle>
        </CardHeader>
        <CardContent className="text-center text-[#42474f] p-4 text-sm">
          {t('history_empty_placeholder') || 'Istorija će se prikazati nakon unosa prvog ciklusa.'}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="atelier-card border-0 rounded-2xl">
      <CardHeader className="pb-3">
        <CardTitle className="font-headline font-normal text-[#003561] text-lg">{t('history')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {reversedCycles.map((cycle, index) => {
          let nextCycle: Cycle | undefined;
          for (let k = index - 1; k >= 0; k--) {
            if (reversedCycles[k].type === 'regular') {
              nextCycle = reversedCycles[k];
              break;
            }
          }
          const hasIrregularInGap = Boolean(
            nextCycle &&
              sortedCycles.some(
                (c) =>
                  c.type === 'irregular' &&
                  diffCalendarDays(c.startDate, cycle.startDate) > 0 &&
                  diffCalendarDays(nextCycle!.startDate, c.startDate) > 0
              )
          );
          return (
            <CycleHistoryItem
              key={cycle.id}
              cycle={cycle}
              nextCycle={nextCycle}
              hasIrregularInGap={hasIrregularInGap}
              avgPeriodLength={avgPeriodLength}
              avgCycleLength={avgCycleLength}
              t={t}
              language={language}
              onLogMissedPeriod={onLogMissedPeriod}
              onLogIrregularPeriod={onLogIrregularPeriod}
            />
          );
        })}
      </CardContent>
    </Card>
  );
}
