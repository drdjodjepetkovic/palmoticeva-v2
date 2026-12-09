"use client";

import { useMemo, useCallback } from 'react';
import { useLanguage } from "@/context/language-context";
import { format, isSameDay } from 'date-fns';
import { enUS, sr, srLatn, ru } from 'date-fns/locale';
import type { LanguageCode as ContentLanguageCode } from '@/types/content';
import type { Cycle } from '@/types/user';
import { cn } from '@/lib/utils';
import type { Locale } from 'date-fns';
import {
  addCalendarDays,
  diffCalendarDays,
  getTodayBelgrade,
  toBelgradeDateKey,
} from '@/lib/cycle-utils';

const localeMap: Record<ContentLanguageCode, Locale> = {
  en: enUS,
  'se-lat': srLatn,
  se: sr,
  ru: ru,
};

const LATE_LABELS: Record<ContentLanguageCode, string> = {
  'se-lat': 'Kasni',
  se: 'Касни',
  en: 'Late',
  ru: 'Задержка',
};

function formatDaysNoun(days: number, language: ContentLanguageCode): string {
  const abs = Math.abs(days);
  if (language === 'en') return `${abs} ${abs === 1 ? 'day' : 'days'}`;
  if (language === 'ru') {
    const mod10 = abs % 10;
    const mod100 = abs % 100;
    if (mod10 === 1 && mod100 !== 11) return `${abs} день`;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${abs} дня`;
    return `${abs} дней`;
  }
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  const singular = mod10 === 1 && mod100 !== 11;
  if (language === 'se') return `${abs} ${singular ? 'дан' : 'дана'}`;
  return `${abs} ${singular ? 'dan' : 'dana'}`;
}

interface CycleWheelProps {
  avgCycleLength: number;
  daysUntilPeriod: number | null;
  activeCycle: Cycle | undefined;
  periodDays: Set<string>;
  predictedPeriodDays: Set<string>;
  fertileDays: Set<string>;
  ovulationDays: Set<string>;
  t: (id: string) => string;
}

export function CycleWheel({
  avgCycleLength,
  daysUntilPeriod,
  activeCycle,
  periodDays,
  predictedPeriodDays,
  fertileDays,
  ovulationDays,
  t,
}: CycleWheelProps) {
  const { language } = useLanguage();
  const size = 300;
  const center = size / 2;
  const strokeWidth = 30;
  const radius = center - strokeWidth / 2;
  const today = getTodayBelgrade();
  const todayKey = toBelgradeDateKey(today);

  const currentCycleDay = activeCycle
    ? diffCalendarDays(today, activeCycle.startDate) + 1
    : null;

  const colors = {
    default: 'hsl(var(--muted))',
    period: 'hsl(350, 90%, 70%)',
    predicted: 'hsl(350, 90%, 70% / 0.5)',
    fertile: 'hsl(250, 80%, 80%)',
    ovulation: 'hsl(270, 90%, 70%)',
  };

  const segments = useMemo(() => {
    if (avgCycleLength <= 0) return [];
    const segs = [];
    const safeLength = Math.max(2, avgCycleLength);
    const dayAngle = 360 / safeLength;

    for (let i = 1; i <= safeLength; i++) {
      // polarToCartesian already subtracts 90deg so 0deg sits at 12 o'clock.
      const startAngle = (i - 1) * dayAngle;
      const endAngle = i * dayAngle;
      const midAngle = startAngle + dayAngle / 2;

      let dayDate: Date;
      if (activeCycle) {
        dayDate = addCalendarDays(activeCycle.startDate, i - 1);
      } else if (daysUntilPeriod !== null) {
        const nextPeriodStart = addCalendarDays(today, daysUntilPeriod);
        const cycleStart = addCalendarDays(nextPeriodStart, -safeLength);
        dayDate = addCalendarDays(cycleStart, i - 1);
      } else {
        dayDate = addCalendarDays(today, i - 1);
      }
      const dateKey = toBelgradeDateKey(dayDate);

      let type: 'default' | 'period' | 'predicted' | 'fertile' | 'ovulation' = 'default';
      if (ovulationDays.has(dateKey)) {
        type = 'ovulation';
      } else if (periodDays.has(dateKey)) {
        type = 'period';
      } else if (fertileDays.has(dateKey)) {
        type = 'fertile';
      } else if (predictedPeriodDays.has(dateKey)) {
        type = 'predicted';
      }

      segs.push({
        day: i,
        pathD: describeArc(center, center, radius, startAngle + 0.8, endAngle - 0.8),
        textPos: polarToCartesian(center, center, radius, midAngle),
        type,
        isCurrent: i === currentCycleDay,
      });
    }
    return segs;
  }, [
    avgCycleLength,
    daysUntilPeriod,
    currentCycleDay,
    periodDays,
    predictedPeriodDays,
    fertileDays,
    ovulationDays,
    activeCycle,
    today,
    center,
    radius,
  ]);

  const getCycleStatus = useCallback(() => {
    const locale = localeMap[language] || srLatn;

    if (periodDays.has(todayKey)) {
      const periodDayNumber = activeCycle
        ? Math.max(1, diffCalendarDays(today, activeCycle.startDate) + 1)
        : 1;
      const isEnd = activeCycle?.endDate && isSameDay(today, activeCycle.endDate);
      if (periodDayNumber === 1) {
        return {
          title: t('firstDayOfPeriod'),
          subtitle: format(today, 'd. MMMM', { locale }),
          dayNumber: periodDayNumber,
        };
      }
      if (isEnd) {
        return {
          title: t('lastDayOfPeriod'),
          subtitle: format(today, 'd. MMMM', { locale }),
          dayNumber: periodDayNumber,
        };
      }
      return {
        title: t('yourPeriod'),
        subtitle: format(today, 'd. MMMM', { locale }),
        dayNumber: periodDayNumber,
      };
    }

    if (daysUntilPeriod !== null && daysUntilPeriod < 0) {
      const lateDays = Math.abs(daysUntilPeriod);
      const langKey: ContentLanguageCode = language in LATE_LABELS ? language : 'se-lat';
      return {
        title: LATE_LABELS[langKey],
        subtitle: formatDaysNoun(lateDays, langKey),
        dayNumber: lateDays,
      };
    }

    if (ovulationDays.has(todayKey)) {
      return {
        title: t('ovulationDay'),
        subtitle: format(today, 'd. MMMM', { locale }),
        dayNumber: '!',
      };
    }

    if (fertileDays.has(todayKey)) {
      const prevDayKey = toBelgradeDateKey(addCalendarDays(today, -1));
      const nextDayKey = toBelgradeDateKey(addCalendarDays(today, 1));
      if (!fertileDays.has(prevDayKey)) {
        return {
          title: t('fertileWindowStarts'),
          subtitle: format(today, 'd. MMMM', { locale }),
          dayNumber: t('fertile'),
        };
      }
      if (!fertileDays.has(nextDayKey)) {
        return {
          title: t('fertileWindowEnds'),
          subtitle: format(today, 'd. MMMM', { locale }),
          dayNumber: t('fertile'),
        };
      }
      return {
        title: t('fertileWindow'),
        subtitle: format(today, 'd. MMMM', { locale }),
        dayNumber: t('fertile'),
      };
    }

    if (activeCycle && currentCycleDay && currentCycleDay > 0) {
      return {
        title: t('currentCycle'),
        subtitle: format(today, 'd. MMMM', { locale }),
        dayNumber: currentCycleDay,
      };
    }

    if (daysUntilPeriod !== null && daysUntilPeriod >= 0) {
      const nextPeriodDate = addCalendarDays(today, daysUntilPeriod);
      return {
        title: t('daysUntilNextPeriod'),
        subtitle: format(nextPeriodDate, 'd. MMMM', { locale }),
        dayNumber: daysUntilPeriod,
      };
    }

    return { title: t('calendarStartPrompt'), subtitle: '', dayNumber: '?' };
  }, [
    language,
    t,
    activeCycle,
    currentCycleDay,
    periodDays,
    ovulationDays,
    fertileDays,
    daysUntilPeriod,
    today,
    todayKey,
  ]);

  const status = getCycleStatus();
  const isLongCenterValue = String(status.dayNumber).length > 3;

  return (
    <div className="relative w-full max-w-[300px] aspect-square mx-auto flex items-center justify-center">
      <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-full">
        <g>
          {segments.map(({ day, pathD, textPos, type, isCurrent }) => (
            <g key={day}>
              <path d={pathD} stroke={colors[type]} strokeWidth={strokeWidth} fill="none" />
              {isCurrent && (
                <circle
                  cx={textPos.x}
                  cy={textPos.y}
                  r={14}
                  fill="hsl(var(--primary))"
                  stroke="hsl(var(--background))"
                  strokeWidth={2}
                />
              )}
              <text
                x={textPos.x}
                y={textPos.y}
                dy="0.35em"
                textAnchor="middle"
                className={cn(
                  "text-[11px] select-none",
                  isCurrent ? "font-bold fill-primary-foreground" : "fill-foreground"
                )}
              >
                {day}
              </text>
            </g>
          ))}
        </g>
      </svg>
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <div className="w-[60%] h-[60%] rounded-full bg-gradient-to-br from-primary/90 to-purple-500/85 shadow-2xl flex flex-col items-center justify-center text-center text-primary-foreground p-3 sm:p-4">
          <span
            className={cn(
              "font-bold leading-none",
              isLongCenterValue ? "text-2xl sm:text-3xl" : "text-4xl sm:text-5xl"
            )}
          >
            {status.dayNumber}
          </span>
          <span className="text-xs sm:text-sm font-medium leading-tight mt-1">{status.title}</span>
          {status.subtitle && (
            <span className="text-[11px] sm:text-xs text-primary-foreground/90 mt-1">
              {status.subtitle}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function polarToCartesian(centerX: number, centerY: number, radius: number, angleInDegrees: number) {
  const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180.0;
  return {
    x: centerX + radius * Math.cos(angleInRadians),
    y: centerY + radius * Math.sin(angleInRadians),
  };
}

function describeArc(x: number, y: number, radius: number, startAngle: number, endAngle: number) {
  const start = polarToCartesian(x, y, radius, endAngle);
  const end = polarToCartesian(x, y, radius, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
  return ['M', start.x, start.y, 'A', radius, radius, 0, largeArcFlag, 0, end.x, end.y].join(' ');
}
