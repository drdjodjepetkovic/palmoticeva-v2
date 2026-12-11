"use client";

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useLanguage } from '@/context/language-context';
import { format } from 'date-fns';
import { enUS, sr, srLatn, ru } from 'date-fns/locale';
import type { LanguageCode as ContentLanguageCode } from '@/types/content';
import type { Cycle } from '@/types/user';
import { cn } from '@/lib/utils';
import type { Locale } from 'date-fns';
import { Plus } from 'lucide-react';
import {
  addCalendarDays,
  diffCalendarDays,
  getTodayBelgrade,
  isSameCalendarDay,
  toBelgradeDateKey,
} from '@/lib/cycle-utils';

const localeMap: Record<ContentLanguageCode, Locale> = {
  en: enUS,
  'se-lat': srLatn,
  se: sr,
  ru: ru,
};

const WHEEL_COPY: Record<
  ContentLanguageCode,
  {
    late: string;
    pauseTitle: string;
    pauseSub: string;
    tapToLog: string;
    tapToUpdate: string;
    centerAria: string;
  }
> = {
  'se-lat': {
    late: 'Kasni',
    pauseTitle: 'Pauza u unosu',
    pauseSub: 'Ažurirajte datum',
    tapToLog: 'Unesi danas',
    tapToUpdate: 'Unesi ciklus',
    centerAria: 'Kliknite za brz unos menstruacije ili simptoma',
  },
  se: {
    late: 'Касни',
    pauseTitle: 'Пауза у уносу',
    pauseSub: 'Ажурирајте датум',
    tapToLog: 'Унеси данас',
    tapToUpdate: 'Унеси циклус',
    centerAria: 'Кликните за брз унос менструације или симптома',
  },
  en: {
    late: 'Late',
    pauseTitle: 'Tracking paused',
    pauseSub: 'Update start date',
    tapToLog: 'Log today',
    tapToUpdate: 'Log cycle',
    centerAria: 'Tap to log your period or daily symptoms',
  },
  ru: {
    late: 'Задержка',
    pauseTitle: 'Пауза в записях',
    pauseSub: 'Обновите дату',
    tapToLog: 'Записать',
    tapToUpdate: 'Обновить цикл',
    centerAria: 'Нажмите, чтобы отметить менструацию или симптомы',
  },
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
  onCenterClick?: () => void;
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
  onCenterClick,
}: CycleWheelProps) {
  const { language } = useLanguage();
  const langKey: ContentLanguageCode = language in WHEEL_COPY ? language : 'se-lat';
  const copy = WHEEL_COPY[langKey];

  const size = 310;
  const center = size / 2;
  const strokeWidth = 28;
  const radius = center - strokeWidth / 2 - 4;
  const [today, setToday] = useState<Date>(() => getTodayBelgrade());

  useEffect(() => {
    const refreshToday = () => {
      const next = getTodayBelgrade();
      setToday((prev) => (toBelgradeDateKey(prev) === toBelgradeDateKey(next) ? prev : next));
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshToday();
      }
    };

    window.addEventListener('focus', refreshToday);
    window.addEventListener('pageshow', refreshToday);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshToday();
      }
    }, 60_000);

    return () => {
      window.removeEventListener('focus', refreshToday);
      window.removeEventListener('pageshow', refreshToday);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.clearInterval(intervalId);
    };
  }, []);

  const todayKey = toBelgradeDateKey(today);

  const currentCycleDay = activeCycle
    ? diffCalendarDays(today, activeCycle.startDate) + 1
    : null;

  const isPausedTracking = daysUntilPeriod !== null && daysUntilPeriod < -45;

  // Approved London Clinical Atelier palette (Navy + Warm Yellow + Coral + Teal)
  const colors = {
    default: '#E6EEF5',
    period: '#C86D6D',
    predicted: 'rgba(200, 109, 109, 0.35)',
    fertile: '#00A3AD',
    ovulation: '#F2C94C',
  };

  const segments = useMemo(() => {
    const segs = [];
    const safeLength = Math.max(15, Math.min(60, Math.round(avgCycleLength || 28)));
    const dayAngle = 360 / safeLength;

    for (let i = 1; i <= safeLength; i++) {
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
      // Confirmed bleeding always takes priority so Wheel and Monthly Grid never contradict
      if (periodDays.has(dateKey)) {
        type = 'period';
      } else if (ovulationDays.has(dateKey)) {
        type = 'ovulation';
      } else if (fertileDays.has(dateKey)) {
        type = 'fertile';
      } else if (predictedPeriodDays.has(dateKey)) {
        type = 'predicted';
      }

      segs.push({
        day: i,
        pathD: describeArc(center, center, radius, startAngle + 0.9, endAngle - 0.9),
        textPos: polarToCartesian(center, center, radius, midAngle),
        type,
        isCurrent: !isPausedTracking && i === currentCycleDay,
      });
    }
    return segs;
  }, [
    avgCycleLength,
    daysUntilPeriod,
    currentCycleDay,
    isPausedTracking,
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
    const locale = localeMap[langKey] || srLatn;

    if (periodDays.has(todayKey)) {
      const periodDayNumber = activeCycle
        ? Math.max(1, diffCalendarDays(today, activeCycle.startDate) + 1)
        : 1;
      const isEnd = activeCycle?.endDate && isSameCalendarDay(today, activeCycle.endDate);
      if (periodDayNumber === 1) {
        return {
          title: t('firstDayOfPeriod'),
          subtitle: format(today, 'd. MMMM', { locale }),
          dayNumber: String(periodDayNumber),
          cta: copy.tapToLog,
          isPaused: false,
        };
      }
      if (isEnd) {
        return {
          title: t('lastDayOfPeriod'),
          subtitle: format(today, 'd. MMMM', { locale }),
          dayNumber: String(periodDayNumber),
          cta: copy.tapToLog,
          isPaused: false,
        };
      }
      return {
        title: t('yourPeriod'),
        subtitle: format(today, 'd. MMMM', { locale }),
        dayNumber: String(periodDayNumber),
        cta: copy.tapToLog,
        isPaused: false,
      };
    }

    // Calm overdue mode when > 45 days without an entry (avoids alarming "354" giant number)
    if (isPausedTracking) {
      return {
        title: copy.pauseTitle,
        subtitle: copy.pauseSub,
        dayNumber: '',
        cta: copy.tapToUpdate,
        isPaused: true,
      };
    }

    if (daysUntilPeriod !== null && daysUntilPeriod < 0) {
      const lateDays = Math.abs(daysUntilPeriod);
      return {
        title: copy.late,
        subtitle: formatDaysNoun(lateDays, langKey),
        dayNumber: String(lateDays),
        cta: copy.tapToLog,
        isPaused: false,
      };
    }

    if (ovulationDays.has(todayKey)) {
      return {
        title: t('ovulationDay'),
        subtitle: format(today, 'd. MMMM', { locale }),
        dayNumber: String(currentCycleDay || '14'),
        cta: copy.tapToLog,
        isPaused: false,
      };
    }

    if (fertileDays.has(todayKey)) {
      const prevDayKey = toBelgradeDateKey(addCalendarDays(today, -1));
      const nextDayKey = toBelgradeDateKey(addCalendarDays(today, 1));
      const title = !fertileDays.has(prevDayKey)
        ? t('fertileWindowStarts')
        : !fertileDays.has(nextDayKey)
        ? t('fertileWindowEnds')
        : t('fertileWindow');
      return {
        title,
        subtitle: format(today, 'd. MMMM', { locale }),
        dayNumber: currentCycleDay ? String(currentCycleDay) : t('fertile'),
        cta: copy.tapToLog,
        isPaused: false,
      };
    }

    if (activeCycle && currentCycleDay && currentCycleDay > 0) {
      return {
        title: t('currentCycle'),
        subtitle: format(today, 'd. MMMM', { locale }),
        dayNumber: String(currentCycleDay),
        cta: copy.tapToLog,
        isPaused: false,
      };
    }

    if (daysUntilPeriod !== null && daysUntilPeriod >= 0) {
      const nextPeriodDate = addCalendarDays(today, daysUntilPeriod);
      return {
        title: t('daysUntilNextPeriod'),
        subtitle: format(nextPeriodDate, 'd. MMMM', { locale }),
        dayNumber: String(daysUntilPeriod),
        cta: copy.tapToLog,
        isPaused: false,
      };
    }

    return {
      title: t('calendarStartPrompt'),
      subtitle: '',
      dayNumber: '+',
      cta: copy.tapToUpdate,
      isPaused: false,
    };
  }, [
    langKey,
    t,
    copy,
    activeCycle,
    currentCycleDay,
    isPausedTracking,
    periodDays,
    ovulationDays,
    fertileDays,
    daysUntilPeriod,
    today,
    todayKey,
  ]);

  const status = getCycleStatus();
  const isLongCenterValue = status.dayNumber.length > 3;

  return (
    <div className="relative w-full max-w-[310px] aspect-square mx-auto flex items-center justify-center">
      <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-full">
        <g>
          {segments.map(({ day, pathD, textPos, type, isCurrent }) => {
            const isLightFill = type === 'default' || type === 'predicted' || type === 'ovulation';
            return (
              <g key={day}>
                <path d={pathD} stroke={colors[type]} strokeWidth={strokeWidth} fill="none" />
                {isCurrent && (
                  <circle
                    cx={textPos.x}
                    cy={textPos.y}
                    r={13}
                    fill="#003561"
                    stroke="#FFFFFF"
                    strokeWidth={2.5}
                  />
                )}
                <text
                  x={textPos.x}
                  y={textPos.y}
                  dy="0.35em"
                  textAnchor="middle"
                  className={cn(
                    'text-[10.5px] select-none',
                    isCurrent
                      ? 'font-bold fill-white'
                      : isLightFill
                      ? 'font-medium fill-[#003561]'
                      : 'font-semibold fill-white'
                  )}
                >
                  {day}
                </text>
              </g>
            );
          })}
        </g>
      </svg>

      {/* Big tappable London Navy center button — replaces tiny pencil icon */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <button
          type="button"
          onClick={onCenterClick}
          aria-label={copy.centerAria}
          className={cn(
            'pointer-events-auto w-[60%] h-[60%] rounded-full flex flex-col items-center justify-center text-center p-3.5 transition-all duration-200',
            'bg-[#003561] text-white shadow-[0_14px_34px_rgba(0,53,97,0.28)] ring-4 ring-[#FDF4D7]',
            'hover:bg-[#004175] hover:scale-[1.02] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-[#F2C94C]'
          )}
        >
          {status.isPaused ? (
            <>
              <span className="font-headline text-lg sm:text-xl font-medium leading-tight text-white">
                {status.title}
              </span>
              <span className="text-[11px] sm:text-xs text-white/80 mt-1 leading-snug">
                {status.subtitle}
              </span>
            </>
          ) : (
            <>
              <span
                className={cn(
                  'font-headline font-normal leading-none tracking-tight text-white',
                  isLongCenterValue ? 'text-2xl sm:text-3xl' : 'text-4xl sm:text-5xl'
                )}
              >
                {status.dayNumber}
              </span>
              <span className="text-[11px] sm:text-xs font-semibold leading-tight mt-1.5 text-white/95 line-clamp-2">
                {status.title}
              </span>
              {status.subtitle && (
                <span className="text-[10.5px] text-white/75 mt-0.5">{status.subtitle}</span>
              )}
            </>
          )}

          <span className="mt-2.5 inline-flex items-center gap-1 rounded-full bg-[#F2C94C] px-3 py-1 text-[11px] font-semibold text-[#003561] shadow-sm">
            <Plus className="h-3 w-3 stroke-[2.5]" />
            {status.cta}
          </span>
        </button>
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
