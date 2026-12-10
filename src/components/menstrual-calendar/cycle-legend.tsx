"use client";

import { useMemo } from 'react';
import { format } from 'date-fns';
import { enUS, sr, srLatn, ru } from 'date-fns/locale';
import type { LanguageCode } from '@/types/content';
import type { Cycle } from '@/types/user';
import type { Locale } from 'date-fns';
import { Sparkles } from 'lucide-react';
import { addCalendarDays, diffCalendarDays, getTodayBelgrade, toBelgradeDateKey } from '@/lib/cycle-utils';

const localeMap: Record<LanguageCode, Locale> = {
  en: enUS,
  'se-lat': srLatn,
  se: sr,
  ru: ru,
};

const LEGEND_COPY: Record<
  LanguageCode,
  {
    today: string;
    tomorrow: string;
    inPrefix: string;
    dayOne: string;
    daysMany: string;
    expectedPeriodWas: string;
    latePrefix: string;
    pausedNotice: string;
    irregularNotice: string;
    keyPeriod: string;
    keyFertile: string;
    keyOvulation: string;
  }
> = {
  'se-lat': {
    today: 'danas',
    tomorrow: 'sutra',
    inPrefix: 'za',
    dayOne: 'dan',
    daysMany: 'dana',
    expectedPeriodWas: 'Očekivana menstruacija',
    latePrefix: 'kasni',
    pausedNotice: 'Poslednji unos je stariji od 45 dana — kliknite u centar kruga da ažurirate prognoze.',
    irregularNotice: 'Označili ste neredovne cikluse — procene ovulacije i naredne menstruacije su okvirne.',
    keyPeriod: 'Menstruacija',
    keyFertile: 'Plodni dani',
    keyOvulation: 'Ovulacija',
  },
  se: {
    today: 'данас',
    tomorrow: 'сутра',
    inPrefix: 'за',
    dayOne: 'дан',
    daysMany: 'дана',
    expectedPeriodWas: 'Очекивана менструација',
    latePrefix: 'касни',
    pausedNotice: 'Последњи унос је старији од 45 дана — кликните у центар круга да ажурирате прогнозе.',
    irregularNotice: 'Означили сте нередовне циклусе — процене овулације и наредне менструације су оквирне.',
    keyPeriod: 'Менструација',
    keyFertile: 'Плодни дани',
    keyOvulation: 'Овулација',
  },
  en: {
    today: 'today',
    tomorrow: 'tomorrow',
    inPrefix: 'in',
    dayOne: 'day',
    daysMany: 'days',
    expectedPeriodWas: 'Expected period',
    latePrefix: 'late by',
    pausedNotice: 'Last entry is older than 45 days — tap the center of the wheel to refresh predictions.',
    irregularNotice: 'Irregular cycles enabled — ovulation and next-period estimates are approximate.',
    keyPeriod: 'Period',
    keyFertile: 'Fertile window',
    keyOvulation: 'Ovulation',
  },
  ru: {
    today: 'сегодня',
    tomorrow: 'завтра',
    inPrefix: 'через',
    dayOne: 'день',
    daysMany: 'дней',
    expectedPeriodWas: 'Ожидаемая менструация',
    latePrefix: 'задержка',
    pausedNotice: 'Последняя запись старше 45 дней — нажмите в центр круга, чтобы обновить прогнозы.',
    irregularNotice: 'Отмечен нерегулярный цикл — прогнозы овуляции и следующей менструации ориентировочные.',
    keyPeriod: 'Менструация',
    keyFertile: 'Фертильные дни',
    keyOvulation: 'Овуляция',
  },
};

function formatDaysCount(count: number, lang: LanguageCode): string {
  const abs = Math.abs(count);
  const copy = LEGEND_COPY[lang] || LEGEND_COPY['se-lat'];
  if (lang === 'en') {
    return `${abs} ${abs === 1 ? 'day' : 'days'}`;
  }
  if (lang === 'ru') {
    const mod10 = abs % 10;
    const mod100 = abs % 100;
    if (mod10 === 1 && mod100 !== 11) return `${abs} день`;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${abs} дня`;
    return `${abs} дней`;
  }
  const noun = abs % 10 === 1 && abs % 100 !== 11 ? copy.dayOne : copy.daysMany;
  return `${abs} ${noun}`;
}

function formatCountdown(daysUntil: number, lang: LanguageCode): string {
  const copy = LEGEND_COPY[lang] || LEGEND_COPY['se-lat'];
  if (daysUntil === 0) return copy.today;
  if (daysUntil === 1) return copy.tomorrow;
  return `${copy.inPrefix} ${formatDaysCount(daysUntil, lang)}`;
}

export function CycleLegend({
  cycles,
  avgCycleLength,
  periodDays,
  isIrregular = false,
  language,
  t,
}: {
  cycles: Cycle[];
  avgCycleLength: number;
  periodDays?: Set<string>;
  isIrregular?: boolean;
  language: LanguageCode;
  t: (key: string) => string;
}) {
  const langKey: LanguageCode = language in LEGEND_COPY ? language : 'se-lat';
  const locale = localeMap[langKey];
  const copy = LEGEND_COPY[langKey];
  const today = useMemo(() => getTodayBelgrade(), []);

  const lastCycle = useMemo(() => {
    const regularCycles = cycles.filter((c) => c.type === 'regular');
    if (regularCycles.length === 0) return null;
    return regularCycles
      .slice()
      .sort((a, b) => diffCalendarDays(b.startDate, a.startDate))[0];
  }, [cycles]);

  if (!lastCycle || !avgCycleLength) return null;

  const safeAvgCycle = Math.max(15, Math.min(60, Math.round(avgCycleLength || 28)));
  const nextPredictedPeriodStart = addCalendarDays(lastCycle.startDate, safeAvgCycle);
  const ovulationDate = addCalendarDays(nextPredictedPeriodStart, -14);
  const rawFertileStart = addCalendarDays(ovulationDate, -4);
  const fertileEnd = addCalendarDays(ovulationDate, 1);

  // Align displayed fertile start with actual non-bleeding days so summary card never contradicts Wheel/Calendar
  let fertileStart: Date | null = rawFertileStart;
  if (periodDays && periodDays.size > 0) {
    let probe = rawFertileStart;
    while (diffCalendarDays(probe, fertileEnd) <= 0 && periodDays.has(toBelgradeDateKey(probe))) {
      probe = addCalendarDays(probe, 1);
    }
    fertileStart = diffCalendarDays(probe, fertileEnd) <= 0 ? probe : null;
  }
  const showOvulation = !periodDays || !periodDays.has(toBelgradeDateKey(ovulationDate));
  const showFertileEnd = Boolean(fertileStart) && (!periodDays || !periodDays.has(toBelgradeDateKey(fertileEnd)));

  const colors = {
    period: '#C86D6D',
    fertile: '#00A3AD',
    ovulation: '#F2C94C',
  };

  const legendItems = [
    { label: t('legendPeriodStart'), date: nextPredictedPeriodStart, id: 'start', color: colors.period },
    ...(fertileStart
      ? [{ label: t('legendFertileStart'), date: fertileStart, id: 'fertileStart', color: colors.fertile }]
      : []),
    ...(showOvulation
      ? [{ label: t('legendOvulation'), date: ovulationDate, id: 'ovulation', color: colors.ovulation, icon: Sparkles }]
      : []),
    ...(showFertileEnd
      ? [{ label: t('legendFertileEnd'), date: fertileEnd, id: 'fertileEnd', color: colors.fertile }]
      : []),
  ];

  const upcomingItems = legendItems.filter((item) => diffCalendarDays(item.date, today) >= 0);
  const daysToExpected = diffCalendarDays(nextPredictedPeriodStart, today);
  const isPausedTracking = daysToExpected < -45;

  return (
    <div className="p-3.5 sm:p-4 mt-5 bg-[#EAF3F8]/70 text-xs sm:text-sm space-y-2.5 rounded-xl border border-[#003561]/8">
      {upcomingItems.length > 0 ? (
        upcomingItems.map((item) => {
          const daysUntil = diffCalendarDays(item.date, today);
          return (
            <div key={item.id} className="flex justify-between items-center gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {item.icon ? (
                  <span
                    className="h-4 w-4 rounded-full flex items-center justify-center shrink-0"
                    style={{ backgroundColor: colors.ovulation }}
                  >
                    <item.icon className="h-2.5 w-2.5 text-[#003561]" />
                  </span>
                ) : (
                  <div className="h-3 w-3 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                )}
                <span className="text-[#42474f] truncate">{item.label}</span>
              </div>
              <div className="text-right whitespace-nowrap shrink-0">
                <span className="font-semibold text-[#003561]">{format(item.date, 'd. MMM', { locale })}</span>
                <span className="text-xs text-[#42474f] ml-1.5">
                  ({formatCountdown(daysUntil, langKey)})
                </span>
              </div>
            </div>
          );
        })
      ) : isPausedTracking ? (
        <p className="text-xs text-[#003561] text-center leading-relaxed">{copy.pausedNotice}</p>
      ) : (
        <div className="flex justify-between items-center gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="h-3 w-3 rounded-full shrink-0" style={{ backgroundColor: colors.period }} />
            <span className="text-[#42474f] truncate">{copy.expectedPeriodWas}</span>
          </div>
          <div className="text-right whitespace-nowrap shrink-0">
            <span className="font-semibold text-[#003561]">
              {format(nextPredictedPeriodStart, 'd. MMM', { locale })}
            </span>
            <span className="text-xs text-[#C86D6D] font-medium ml-1.5">
              ({copy.latePrefix} {formatDaysCount(daysToExpected, langKey)})
            </span>
          </div>
        </div>
      )}

      {isIrregular && (
        <p className="text-[11px] text-[#003561]/80 bg-[#FDF4D7]/80 border border-[#F2C94C]/50 rounded-lg px-2.5 py-1.5 leading-snug">
          {copy.irregularNotice}
        </p>
      )}

      <div className="pt-2.5 border-t border-[#003561]/10 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11px] text-[#42474f]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: colors.period }} />
          {copy.keyPeriod}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: colors.fertile }} />
          {copy.keyFertile}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: colors.ovulation }} />
          {copy.keyOvulation}
        </span>
      </div>
    </div>
  );
}
