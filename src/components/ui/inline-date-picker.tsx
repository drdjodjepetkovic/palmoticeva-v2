"use client";

import React, { useRef, useState } from 'react';
import { CalendarIcon, ChevronDown, ChevronUp } from 'lucide-react';
import { format } from 'date-fns';
import { enUS, sr, srLatn, ru, type Locale } from 'date-fns/locale';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import type { LanguageCode } from '@/types/content';
import { addCalendarDays, diffCalendarDays, fromPickerDate, getTodayBelgrade } from '@/lib/cycle-utils';

const LOCALE_MAP: Record<LanguageCode, Locale> = {
  en: enUS,
  'se-lat': srLatn,
  se: sr,
  ru: ru,
};

const QUICK_COPY: Record<
  LanguageCode,
  { today: string; yesterday: string; twoDaysAgo: string; closeCalendar: string }
> = {
  'se-lat': {
    today: 'Danas',
    yesterday: 'Juče',
    twoDaysAgo: 'Pre 2 dana',
    closeCalendar: 'Sakrij kalendar',
  },
  se: {
    today: 'Данас',
    yesterday: 'Јуче',
    twoDaysAgo: 'Пре 2 дана',
    closeCalendar: 'Сакриј календар',
  },
  en: {
    today: 'Today',
    yesterday: 'Yesterday',
    twoDaysAgo: '2 days ago',
    closeCalendar: 'Hide calendar',
  },
  ru: {
    today: 'Сегодня',
    yesterday: 'Вчера',
    twoDaysAgo: '2 дня назад',
    closeCalendar: 'Скрыть календарь',
  },
};

export interface InlineDatePickerProps {
  id?: string;
  value?: Date;
  onChange: (date: Date | undefined) => void;
  language: LanguageCode;
  placeholder?: string;
  dateFormat?: string;
  disabledDate?: (date: Date) => boolean;
  showQuickChips?: boolean;
  allowClear?: boolean;
  clearLabel?: string;
  triggerVariant?: 'default' | 'compact' | 'pill';
  className?: string;
  defaultMonth?: Date;
}

/**
 * iOS Safari & Standalone PWA-safe inline date picker for use inside Dialogs/Modals.
 * Renders the Calendar inline (no nested Radix Portal/Popover) so touches, scrolling,
 * and focus trapping never break on iPhone or Android.
 */
export function InlineDatePicker({
  id,
  value,
  onChange,
  language,
  placeholder = 'Izaberite datum',
  dateFormat = 'd. MMM yyyy.',
  disabledDate,
  showQuickChips = false,
  allowClear = false,
  clearLabel,
  triggerVariant = 'default',
  className,
  defaultMonth,
}: InlineDatePickerProps) {
  const [open, setOpen] = useState(false);
  const calendarPanelRef = useRef<HTMLDivElement | null>(null);
  const langKey: LanguageCode = language in LOCALE_MAP ? language : 'se-lat';
  const locale = LOCALE_MAP[langKey] || srLatn;
  const quick = QUICK_COPY[langKey] || QUICK_COPY['se-lat'];
  const today = getTodayBelgrade();

  const toggleOpen = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        setTimeout(() => {
          calendarPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, 60);
      }
      return next;
    });
  };

  const handleSelect = (picked: Date | undefined) => {
    if (!picked) {
      if (allowClear) onChange(undefined);
      setOpen(false);
      return;
    }
    onChange(fromPickerDate(picked));
    setOpen(false);
  };

  const quickOptions = [
    { label: quick.today, date: today },
    { label: quick.yesterday, date: addCalendarDays(today, -1) },
    { label: quick.twoDaysAgo, date: addCalendarDays(today, -2) },
  ].filter((opt) => !disabledDate || !disabledDate(opt.date));

  return (
    <div className={cn('w-full space-y-2', className)}>
      {triggerVariant === 'pill' ? (
        <button
          id={id}
          type="button"
          onClick={toggleOpen}
          aria-expanded={open}
          className={cn(
            'px-3 py-2 min-h-[36px] rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors touch-manipulation',
            open
              ? 'bg-[#003561] text-white'
              : 'bg-white text-[#003561] hover:bg-[#003561]/10'
          )}
        >
          <CalendarIcon className="h-3.5 w-3.5 shrink-0" />
          <span>{value ? format(value, dateFormat, { locale }) : placeholder}</span>
          {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      ) : (
        <button
          id={id}
          type="button"
          onClick={toggleOpen}
          aria-expanded={open}
          className={cn(
            'w-full flex items-center justify-between gap-2.5 rounded-xl border border-[#003561]/18 bg-[#F2F6FA]/75 hover:bg-[#EAF3F8] active:bg-[#EAF3F8] px-3.5 text-left transition-colors touch-manipulation',
            triggerVariant === 'compact' ? 'min-h-[44px] py-2 text-sm' : 'min-h-[48px] py-2.5 text-base',
            open && 'ring-2 ring-[#00A3AD] border-[#00A3AD] bg-white'
          )}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-[#003561] shadow-sm border border-[#003561]/10">
              <CalendarIcon className="h-4 w-4" />
            </span>
            <span
              className={cn(
                'truncate font-semibold',
                value ? 'text-[#003561]' : 'text-[#42474f]/80 font-normal'
              )}
            >
              {value ? format(value, dateFormat, { locale }) : placeholder}
            </span>
          </span>
          {open ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-[#003561]" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-[#003561]/70" />
          )}
        </button>
      )}

      {showQuickChips && quickOptions.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {quickOptions.map((opt) => {
            const isSelected = Boolean(value && diffCalendarDays(value, opt.date) === 0);
            return (
              <button
                key={opt.label}
                type="button"
                onClick={() => {
                  onChange(opt.date);
                  setOpen(false);
                }}
                className={cn(
                  'px-3 py-1.5 min-h-[34px] rounded-full text-xs font-semibold transition-colors touch-manipulation',
                  isSelected
                    ? 'bg-[#003561] text-white shadow-sm'
                    : 'bg-[#EAF3F8] text-[#003561] hover:bg-[#003561]/15'
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      )}

      {open && (
        <div
          ref={calendarPanelRef}
          className="rounded-2xl border border-[#003561]/15 bg-white p-2 shadow-atelier flex flex-col items-center touch-manipulation animate-in fade-in slide-in-from-top-1 duration-150"
        >
          <Calendar
            mode="single"
            selected={value}
            defaultMonth={value || defaultMonth || today}
            onSelect={handleSelect}
            disabled={disabledDate}
            locale={locale}
            weekStartsOn={1}
            className="p-1"
          />
          <div className="w-full flex items-center justify-between gap-2 px-2 pb-1 pt-1 border-t border-[#003561]/10">
            {allowClear && value ? (
              <button
                type="button"
                onClick={() => {
                  onChange(undefined);
                  setOpen(false);
                }}
                className="text-xs font-medium text-[#C86D6D] hover:underline py-1 px-2"
              >
                {clearLabel || 'Ukloni'}
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-xs font-semibold text-[#003561] hover:underline py-1 px-2"
            >
              {quick.closeCalendar}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
