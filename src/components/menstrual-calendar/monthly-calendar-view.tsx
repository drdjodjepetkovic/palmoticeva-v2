"use client";

import React, { useState, useMemo } from 'react';
import {
  format,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  addMonths,
  subMonths,
  isSameMonth,
  startOfWeek,
  endOfWeek,
} from 'date-fns';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  ChevronLeft,
  ChevronRight,
  Heart,
  Droplet,
  Frown,
  Smile,
  Sun,
  Moon,
  UserCheck,
  ShieldAlert,
} from 'lucide-react';
import type { DailyEvent } from '@/types/user';
import { enUS, sr, srLatn, ru, type Locale } from 'date-fns/locale';
import { fromPickerDate, getTodayBelgrade, toBelgradeDateKey } from '@/lib/cycle-utils';

const localeMap: Record<string, Locale> = {
  en: enUS,
  'se-lat': srLatn,
  se: sr,
  ru: ru,
};

const eventIcons: { [key in keyof Omit<DailyEvent, 'id' | 'date'>]: React.ElementType } = {
  intercourse: Heart,
  pain: Frown,
  spotting: Droplet,
  mood: Smile,
  hotFlashes: Sun,
  insomnia: Moon,
  routineCheckup: UserCheck,
  problemCheckup: ShieldAlert,
};

interface MonthlyCalendarViewProps {
  periodDays: Set<string>;
  predictedPeriodDays: Set<string>;
  fertileDays: Set<string>;
  ovulationDays: Set<string>;
  dailyEvents: Record<string, DailyEvent>;
  onDayClick: (day: Date) => void;
  language: string;
}

const weekDaysMap: Record<string, string[]> = {
  en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  'se-lat': ['Pon', 'Uto', 'Sre', 'Čet', 'Pet', 'Sub', 'Ned'],
  se: ['Пон', 'Уто', 'Сре', 'Чет', 'Пет', 'Суб', 'Нед'],
  ru: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'],
};

const MONTH_LEGEND: Record<
  string,
  { period: string; predicted: string; fertile: string; ovulation: string; today: string; prev: string; next: string }
> = {
  'se-lat': {
    period: 'Menstruacija',
    predicted: 'Očekivana',
    fertile: 'Plodni dani',
    ovulation: 'Ovulacija',
    today: 'Danas',
    prev: 'Prethodni mesec',
    next: 'Sledeći mesec',
  },
  se: {
    period: 'Менструација',
    predicted: 'Очекивана',
    fertile: 'Плодни дани',
    ovulation: 'Овулација',
    today: 'Данас',
    prev: 'Претходни месец',
    next: 'Следећи месец',
  },
  en: {
    period: 'Period',
    predicted: 'Expected',
    fertile: 'Fertile',
    ovulation: 'Ovulation',
    today: 'Today',
    prev: 'Previous month',
    next: 'Next month',
  },
  ru: {
    period: 'Менструация',
    predicted: 'Ожидается',
    fertile: 'Фертильные',
    ovulation: 'Овуляция',
    today: 'Сегодня',
    prev: 'Предыдущий месяц',
    next: 'Следующий месяц',
  },
};

export function MonthlyCalendarView({
  periodDays,
  predictedPeriodDays,
  fertileDays,
  ovulationDays,
  dailyEvents,
  onDayClick,
  language,
}: MonthlyCalendarViewProps) {
  const [currentMonth, setCurrentMonth] = useState(() => fromPickerDate(startOfMonth(getTodayBelgrade())));
  const todayKey = toBelgradeDateKey(getTodayBelgrade());
  const legend = MONTH_LEGEND[language] || MONTH_LEGEND['se-lat'];

  const calendarGridDays = useMemo(() => {
    const start = startOfMonth(currentMonth);
    const end = endOfMonth(currentMonth);
    const startDate = startOfWeek(start, { weekStartsOn: 1 });
    const endDate = endOfWeek(end, { weekStartsOn: 1 });
    // Normalize every grid cell to local noon so UTC+3..+11 timezones never shift -1 day in Belgrade TZ
    return eachDayOfInterval({ start: startDate, end: endDate }).map(fromPickerDate);
  }, [currentMonth]);

  const weekDays = weekDaysMap[language] || weekDaysMap['se-lat'];

  const getDayClassNames = (day: Date) => {
    const dateKey = toBelgradeDateKey(day);
    const isCurrentDay = dateKey === todayKey;
    const isPeriod = periodDays.has(dateKey);
    const isPredicted = predictedPeriodDays.has(dateKey);
    const isFertile = fertileDays.has(dateKey);
    const isOvulation = ovulationDays.has(dateKey);

    return cn(
      'w-full aspect-square max-w-[44px] min-h-[38px] flex flex-col items-center justify-center rounded-full text-xs sm:text-sm relative transition-colors',
      !isSameMonth(day, currentMonth) && 'text-[#42474f]/40',
      isPredicted && !isPeriod && 'bg-[#C86D6D]/25 text-[#003561]',
      isFertile && !isPeriod && 'bg-[#00A3AD]/25 text-[#003561] font-medium',
      isPeriod && 'bg-[#C86D6D] text-white font-semibold',
      isOvulation && !isPeriod && 'bg-[#FDF4D7] border-2 border-[#F2C94C] text-[#003561] font-bold',
      isCurrentDay &&
        cn(
          'ring-2 ring-[#003561] ring-offset-2 ring-offset-white font-bold',
          !isPeriod && !isPredicted && !isFertile && !isOvulation && 'bg-[#EAF3F8] text-[#003561]'
        )
    );
  };

  const renderEventDots = (day: Date) => {
    const dateKey = toBelgradeDateKey(day);
    const event = dailyEvents[dateKey];
    if (!event) return null;

    const loggedSymptoms = Object.entries(event)
      .filter(([key, value]) => key !== 'id' && key !== 'date' && value === true)
      .map(([key]) => key);

    if (loggedSymptoms.length === 0) return null;
    const isPeriod = periodDays.has(dateKey);

    return (
      <div className="absolute bottom-1 flex gap-0.5">
        {loggedSymptoms.slice(0, 3).map((symptom) => {
          const Icon = eventIcons[symptom as keyof typeof eventIcons];
          if (Icon) {
            return (
              <Icon
                key={symptom}
                className={cn(
                  'h-2 w-2',
                  isPeriod ? 'text-destructive-foreground' : 'text-foreground/80'
                )}
              />
            );
          }
          return <div key={symptom} className="h-1.5 w-1.5 rounded-full bg-current" />;
        })}
      </div>
    );
  };

  return (
    <div className="space-y-4 max-w-md mx-auto">
      <div className="flex items-center justify-between">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={legend.prev}
          onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}
        >
          <ChevronLeft className="h-5 w-5" />
        </Button>
        <h3 className="text-base sm:text-lg font-semibold capitalize">
          {format(currentMonth, language === 'ru' ? 'LLLL yyyy' : 'MMMM yyyy', {
            locale: localeMap[language] || srLatn,
          })}
        </h3>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={legend.next}
          onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}
        >
          <ChevronRight className="h-5 w-5" />
        </Button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground font-medium">
        {weekDays.map((day) => (
          <div key={day}>{day}</div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1">
        {calendarGridDays.map((day) => {
          const dateKey = toBelgradeDateKey(day);
          return (
            <div key={dateKey} className="flex justify-center items-center">
              <button
                type="button"
                aria-label={format(day, 'PPP', { locale: localeMap[language] || srLatn })}
                onClick={() => onDayClick(day)}
                className={getDayClassNames(day)}
              >
                <span>{format(day, 'd')}</span>
                {renderEventDots(day)}
              </button>
            </div>
          );
        })}
      </div>

      <div className="pt-3 border-t border-[#003561]/10 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-[11px] sm:text-xs text-[#42474f]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#C86D6D]" />
          {legend.period}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#C86D6D]/30" />
          {legend.predicted}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#00A3AD]/35" />
          {legend.fertile}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#FDF4D7] border-2 border-[#F2C94C]" />
          {legend.ovulation}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full ring-2 ring-[#003561]" />
          {legend.today}
        </span>
      </div>
    </div>
  );
}
