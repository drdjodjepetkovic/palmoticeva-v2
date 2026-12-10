"use client";

import { useState, useEffect, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import {
  Heart,
  Droplet,
  Frown,
  Smile,
  Sun,
  Moon,
  UserCheck,
  ShieldAlert,
  CalendarIcon,
  CheckCircle2,
  Trash2,
} from 'lucide-react';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import type { Cycle, DailyEvent, TrackingMode } from '@/types/user';
import type { LanguageCode } from '@/types/content';
import { enUS, sr, srLatn, ru, type Locale } from 'date-fns/locale';
import {
  addCalendarDays,
  diffCalendarDays,
  fromPickerDate,
  getTodayBelgrade,
  isSameCalendarDay,
  toBelgradeDateKey,
  toCalendarDate,
} from '@/lib/cycle-utils';

const localeMap: Record<LanguageCode, Locale> = {
  en: enUS,
  'se-lat': srLatn,
  se: sr,
  ru: ru,
};

const DIALOG_COPY: Record<
  LanguageCode,
  {
    activePeriodTitle: string;
    loggedPeriodTitle: string;
    startedOn: string;
    endedOn: string;
    ongoingBadge: string;
    markEndedToday: string;
    markEndedOnThisDay: string;
    quickDurationLabel: string;
    stillOngoing: string;
    pickExactEnd: string;
    startNewHere: string;
    startPeriodPrimary: string;
    optionalEndHint: string;
    futureHint: string;
    daysShort: string;
    endDateLabel: string;
    startDateLabel: string;
    clearEnd: string;
    removeEntry: string;
    dayPrefix: string;
  }
> = {
  'se-lat': {
    activePeriodTitle: 'Menstruacija u toku',
    loggedPeriodTitle: 'Zabeležena menstruacija',
    startedOn: 'Početak',
    endedOn: 'Kraj',
    ongoingBadge: 'u toku',
    markEndedToday: 'Menstruacija se završila ovog dana',
    markEndedOnThisDay: 'Označi ovaj dan kao kraj menstruacije',
    quickDurationLabel: 'Brz izbor trajanja (ili tačan datum kraja):',
    stillOngoing: 'Još traje',
    pickExactEnd: 'Izaberi tačan datum kraja',
    startNewHere: 'Ili zabeleži novi početak',
    startPeriodPrimary: 'Menstruacija je počela ovog dana',
    optionalEndHint: 'Ako je već završena, možete odmah izabrati trajanje:',
    futureHint: 'Početak menstruacije može se zabeležiti zaključno sa današnjim danom.',
    daysShort: 'd',
    endDateLabel: 'Kraj menstruacije (opciono)',
    startDateLabel: 'Početak menstruacije',
    clearEnd: 'Još traje (ukloni kraj)',
    removeEntry: 'Ukloni unos',
    dayPrefix: 'dan',
  },
  se: {
    activePeriodTitle: 'Менструација у току',
    loggedPeriodTitle: 'Забележена менструација',
    startedOn: 'Почетак',
    endedOn: 'Крај',
    ongoingBadge: 'у току',
    markEndedToday: 'Менструација се завршила овог дана',
    markEndedOnThisDay: 'Означи овај дан као крај менструације',
    quickDurationLabel: 'Брз избор трајања (или тачан датум краја):',
    stillOngoing: 'Још траје',
    pickExactEnd: 'Изабери тачан датум краја',
    startNewHere: 'Или забележи нови почетак',
    startPeriodPrimary: 'Менструација је почела овог дана',
    optionalEndHint: 'Ако је већ завршена, можете одмах изабрати трајање:',
    futureHint: 'Почетак менструације може се забележити закључно са данашњим даном.',
    daysShort: 'д',
    endDateLabel: 'Крај менструације (опционо)',
    startDateLabel: 'Почетак менструације',
    clearEnd: 'Још траје (уклони крај)',
    removeEntry: 'Уклони унос',
    dayPrefix: 'дан',
  },
  en: {
    activePeriodTitle: 'Period in progress',
    loggedPeriodTitle: 'Logged period',
    startedOn: 'Started',
    endedOn: 'Ended',
    ongoingBadge: 'ongoing',
    markEndedToday: 'Period ended on this day',
    markEndedOnThisDay: 'Mark this day as period end',
    quickDurationLabel: 'Quick duration (or pick exact end date):',
    stillOngoing: 'Still ongoing',
    pickExactEnd: 'Pick exact end date',
    startNewHere: 'Or log a separate new start',
    startPeriodPrimary: 'Period started on this day',
    optionalEndHint: 'If it already ended, pick duration right away:',
    futureHint: 'Period start can only be logged up to today.',
    daysShort: 'd',
    endDateLabel: 'Period end (optional)',
    startDateLabel: 'Period start',
    clearEnd: 'Still ongoing (clear end)',
    removeEntry: 'Remove entry',
    dayPrefix: 'day',
  },
  ru: {
    activePeriodTitle: 'Менструация идет',
    loggedPeriodTitle: 'Отмеченная менструация',
    startedOn: 'Начало',
    endedOn: 'Конец',
    ongoingBadge: 'идет',
    markEndedToday: 'Менструация закончилась в этот день',
    markEndedOnThisDay: 'Отметить этот день как окончание',
    quickDurationLabel: 'Быстрый выбор длительности (или точная дата):',
    stillOngoing: 'Еще идет',
    pickExactEnd: 'Выбрать точную дату окончания',
    startNewHere: 'Или отметить новое начало',
    startPeriodPrimary: 'Менструация началась в этот день',
    optionalEndHint: 'Если уже закончилась, выберите длительность:',
    futureHint: 'Начало менструации можно отметить не позднее сегодняшнего дня.',
    daysShort: 'д',
    endDateLabel: 'Конец менструации (необязательно)',
    startDateLabel: 'Начало менструации',
    clearEnd: 'Еще идет (сбросить конец)',
    removeEntry: 'Удалить запись',
    dayPrefix: 'день',
  },
};

interface LogEntryDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  day: Date | null;
  suggestedDate?: Date | null;
  cycles: Cycle[];
  avgPeriodLength?: number;
  event?: DailyEvent;
  onSaveEvent: (event: DailyEvent) => void;
  onPeriodLog: (startDate: Date, endDate?: Date | null) => void;
  onPeriodEndToggle: (endDate: Date, cycleId: string) => void;
  onUpdateCycleEnd?: (cycleId: string, endDate: Date | null) => void;
  t: (key: string) => string;
  language: LanguageCode;
  trackingMode: TrackingMode;
}

export function LogEntryDialog({
  isOpen,
  onOpenChange,
  day,
  suggestedDate,
  cycles,
  avgPeriodLength = 5,
  event,
  onSaveEvent,
  onPeriodLog,
  onPeriodEndToggle,
  onUpdateCycleEnd,
  t,
  language,
  trackingMode,
}: LogEntryDialogProps) {
  const [currentEvent, setCurrentEvent] = useState<Omit<DailyEvent, 'date' | 'id'>>({});
  const [startDate, setStartDate] = useState<Date | undefined>();
  const [endDate, setEndDate] = useState<Date | undefined>();
  const [newStartDuration, setNewStartDuration] = useState<number | null>(null);
  const [isStartCalendarOpen, setIsStartCalendarOpen] = useState(false);
  const [isEndCalendarOpen, setIsEndCalendarOpen] = useState(false);
  const [isInlineEndPickerOpen, setIsInlineEndPickerOpen] = useState(false);

  const langKey: LanguageCode = language in DIALOG_COPY ? language : 'se-lat';
  const copy = DIALOG_COPY[langKey];
  const locale = localeMap[langKey] || srLatn;
  const today = useMemo(() => getTodayBelgrade(), []);

  useEffect(() => {
    if (event) {
      // Pick only known DailyEvent symptom keys so untouched legacy fields are never re-submitted
      const cleaned: Omit<DailyEvent, 'date' | 'id'> = {};
      if (typeof event.intercourse === 'boolean') cleaned.intercourse = event.intercourse;
      if (typeof event.pain === 'boolean') cleaned.pain = event.pain;
      if (typeof event.spotting === 'boolean') cleaned.spotting = event.spotting;
      if (typeof event.mood === 'boolean') cleaned.mood = event.mood;
      if (typeof event.hotFlashes === 'boolean') cleaned.hotFlashes = event.hotFlashes;
      if (typeof event.insomnia === 'boolean') cleaned.insomnia = event.insomnia;
      if (typeof event.routineCheckup === 'boolean') cleaned.routineCheckup = event.routineCheckup;
      if (typeof event.problemCheckup === 'boolean') cleaned.problemCheckup = event.problemCheckup;
      setCurrentEvent(cleaned);
    } else {
      setCurrentEvent({});
    }

    if (day) {
      setStartDate(toCalendarDate(day));
    } else if (suggestedDate) {
      const safeSuggested =
        diffCalendarDays(suggestedDate, today) > 0 ? today : toCalendarDate(suggestedDate);
      setStartDate(safeSuggested);
    } else {
      setStartDate(undefined);
    }
    setEndDate(undefined);
    setNewStartDuration(null);
  }, [event, isOpen, day, suggestedDate, today]);

  const handleSave = () => {
    if (!day) return;
    const dateKey = toBelgradeDateKey(day);
    onSaveEvent({ id: event?.id || dateKey, date: dateKey, ...currentEvent });
    onOpenChange(false);
  };

  const handleSaveNewCycle = () => {
    if (!startDate) return;
    if (endDate && diffCalendarDays(endDate, startDate) < 0) return;
    onPeriodLog(startDate, endDate ?? null);
  };

  const handleSymptomToggle = (symptom: keyof Omit<DailyEvent, 'date' | 'id'>) => {
    setCurrentEvent((prev) => ({ ...prev, [symptom]: !prev[symptom] }));
  };

  const symptomConfig = useMemo(() => {
    const general: {
      key: keyof Omit<DailyEvent, 'date' | 'id'>;
      icon: React.ElementType;
      label: string;
    }[] = [
      { key: 'routineCheckup', icon: UserCheck, label: t('symptomRoutineCheckup') },
      { key: 'problemCheckup', icon: ShieldAlert, label: t('symptomProblemCheckup') },
    ];
    if (trackingMode === 'cycling') {
      return [
        ...general,
        { key: 'intercourse' as const, icon: Heart, label: t('symptomIntercourse') },
        { key: 'pain' as const, icon: Frown, label: t('symptomPain') },
        { key: 'spotting' as const, icon: Droplet, label: t('symptomSpotting') },
        { key: 'mood' as const, icon: Smile, label: t('symptomMood') },
      ];
    }
    if (trackingMode === 'menopause') {
      return [
        ...general,
        { key: 'hotFlashes' as const, icon: Sun, label: t('symptomHotFlashes') },
        { key: 'insomnia' as const, icon: Moon, label: t('symptomInsomnia') },
        { key: 'mood' as const, icon: Smile, label: t('symptomMood') },
        { key: 'spotting' as const, icon: Droplet, label: t('symptomSpotting') },
      ];
    }
    return general;
  }, [trackingMode, t]);

  if (day) {
    const dayStart = toCalendarDate(day);
    const isFutureDay = diffCalendarDays(dayStart, today) > 0;

    const sortedRegularCycles = cycles
      .filter((c) => c.type === 'regular')
      .slice()
      .sort((a, b) => diffCalendarDays(b.startDate, a.startDate));

    const cycleOnDay = sortedRegularCycles.find((c) => isSameCalendarDay(dayStart, c.startDate));
    const latestPrecedingCycle = sortedRegularCycles.find(
      (c) => diffCalendarDays(dayStart, c.startDate) > 0
    );

    const safeAvgPeriod = Math.max(1, Math.min(10, avgPeriodLength || 5));
    const activeWindow = Math.max(10, safeAvgPeriod + 4);
    const cycleContainingDay =
      cycleOnDay ||
      (latestPrecedingCycle &&
      ((latestPrecedingCycle.endDate &&
        diffCalendarDays(latestPrecedingCycle.endDate, dayStart) >= 0) ||
        (!latestPrecedingCycle.endDate &&
          diffCalendarDays(dayStart, latestPrecedingCycle.startDate) <= activeWindow))
        ? latestPrecedingCycle
        : undefined);

    const currentDuration = cycleContainingDay
      ? cycleContainingDay.endDate
        ? diffCalendarDays(cycleContainingDay.endDate, cycleContainingDay.startDate) + 1
        : diffCalendarDays(dayStart, cycleContainingDay.startDate) + 1
      : null;

    const handleStartNewPeriod = () => {
      let computedEnd: Date | null = null;
      if (newStartDuration && newStartDuration >= 1) {
        const candidateEnd = addCalendarDays(dayStart, newStartDuration - 1);
        computedEnd = diffCalendarDays(candidateEnd, today) > 0 ? today : candidateEnd;
      }
      onPeriodLog(dayStart, computedEnd);
    };

    const handleApplyEndDate = (targetCycle: Cycle, nextEnd: Date | null) => {
      if (onUpdateCycleEnd) {
        onUpdateCycleEnd(targetCycle.id, nextEnd);
        return;
      }
      if (nextEnd) {
        onPeriodEndToggle(nextEnd, targetCycle.id);
      }
    };

    const handleQuickDurationForActive = (targetCycle: Cycle, daysCount: number) => {
      const candidateEnd = addCalendarDays(targetCycle.startDate, daysCount - 1);
      if (diffCalendarDays(candidateEnd, today) > 0) {
        // Cannot end in the future — cap to today
        handleApplyEndDate(targetCycle, today);
      } else {
        handleApplyEndDate(targetCycle, candidateEnd);
      }
    };

    return (
      <Dialog open={isOpen} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-md w-[calc(100vw-1.5rem)] max-h-[88vh] overflow-y-auto rounded-2xl border-0 p-5 sm:p-6">
          <DialogHeader className="text-left">
            <DialogTitle className="font-headline text-lg sm:text-xl font-normal text-[#003561]">
              {t('logForDate')} {format(dayStart, 'd. MMM yyyy.', { locale })}
            </DialogTitle>
          </DialogHeader>

          <div className="py-2 space-y-5">
            {trackingMode === 'cycling' && (
              <div className="space-y-3">
                {cycleContainingDay ? (
                  <div className="rounded-2xl bg-[#FDF4D7]/80 p-4 space-y-3 border border-[#F2C94C]/50">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-[#003561]">
                          {cycleContainingDay.endDate
                            ? copy.loggedPeriodTitle
                            : copy.activePeriodTitle}
                        </p>
                        <p className="text-sm font-semibold text-[#003561] mt-0.5">
                          {copy.startedOn}: {format(cycleContainingDay.startDate, 'dd.MM.yyyy.')}
                          {' · '}
                          {cycleContainingDay.endDate
                            ? `${copy.endedOn}: ${format(cycleContainingDay.endDate, 'dd.MM.yyyy.')}`
                            : langKey === 'en'
                            ? `Day ${currentDuration} (${copy.ongoingBadge})`
                            : langKey === 'ru'
                            ? `${currentDuration}-й ${copy.dayPrefix} (${copy.ongoingBadge})`
                            : `${currentDuration}. ${copy.dayPrefix} (${copy.ongoingBadge})`}
                        </p>
                      </div>
                      {cycleOnDay && (
                        <button
                          type="button"
                          onClick={() => {
                            onPeriodLog(dayStart);
                          }}
                          title={copy.removeEntry}
                          aria-label={copy.removeEntry}
                          className="text-[#C86D6D] hover:text-[#a64b4b] p-1.5 rounded-lg hover:bg-white/60 transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>

                    {!isFutureDay && (
                      <>
                        {/* Primary 1-tap End Period CTA (Flo / Clue style) */}
                        <Button
                          type="button"
                          onClick={() => handleApplyEndDate(cycleContainingDay, dayStart)}
                          className="w-full h-10 rounded-xl bg-[#003561] hover:bg-[#004175] text-white font-semibold text-xs sm:text-sm"
                        >
                          <CheckCircle2 className="h-4 w-4 mr-2 text-[#F2C94C]" />
                          {isSameCalendarDay(dayStart, today)
                            ? copy.markEndedToday
                            : copy.markEndedOnThisDay}
                        </Button>

                        {/* Quick duration chips + exact end date picker */}
                        <div className="space-y-2 pt-1">
                          <p className="text-[11px] font-medium text-[#42474f]">
                            {copy.quickDurationLabel}
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {[3, 4, 5, 6, 7].map((d) => {
                              const targetEnd = addCalendarDays(cycleContainingDay.startDate, d - 1);
                              const disabledFuture = diffCalendarDays(targetEnd, today) > 0;
                              const isSelected =
                                cycleContainingDay.endDate &&
                                diffCalendarDays(
                                  cycleContainingDay.endDate,
                                  cycleContainingDay.startDate
                                ) +
                                  1 ===
                                  d;
                              return (
                                <button
                                  key={d}
                                  type="button"
                                  disabled={disabledFuture}
                                  onClick={() => handleQuickDurationForActive(cycleContainingDay, d)}
                                  className={cn(
                                    'px-3 py-1.5 rounded-full text-xs font-semibold transition-colors',
                                    isSelected
                                      ? 'bg-[#003561] text-white'
                                      : 'bg-white text-[#003561] hover:bg-[#003561]/10',
                                    disabledFuture && 'opacity-40 cursor-not-allowed'
                                  )}
                                >
                                  {d}
                                  {copy.daysShort}
                                </button>
                              );
                            })}

                            <Popover
                              open={isInlineEndPickerOpen}
                              onOpenChange={setIsInlineEndPickerOpen}
                            >
                              <PopoverTrigger asChild>
                                <button
                                  type="button"
                                  className="px-3 py-1.5 rounded-full text-xs font-semibold bg-white text-[#003561] hover:bg-[#003561]/10 inline-flex items-center gap-1"
                                >
                                  <CalendarIcon className="h-3.5 w-3.5" />
                                  {copy.pickExactEnd}
                                </button>
                              </PopoverTrigger>
                              <PopoverContent className="w-auto p-0" align="start">
                                <Calendar
                                  mode="single"
                                  selected={cycleContainingDay.endDate || undefined}
                                  onSelect={(picked) => {
                                    if (picked) {
                                      handleApplyEndDate(cycleContainingDay, fromPickerDate(picked));
                                    }
                                    setIsInlineEndPickerOpen(false);
                                  }}
                                  disabled={(date) => {
                                    const d = fromPickerDate(date);
                                    return (
                                      diffCalendarDays(d, cycleContainingDay.startDate) < 0 ||
                                      diffCalendarDays(d, today) > 0
                                    );
                                  }}
                                  initialFocus
                                  locale={locale}
                                  weekStartsOn={1}
                                />
                              </PopoverContent>
                            </Popover>
                          </div>

                          {cycleContainingDay.endDate && (
                            <button
                              type="button"
                              onClick={() => handleApplyEndDate(cycleContainingDay, null)}
                              className="text-[11px] font-medium text-[#007A82] hover:underline"
                            >
                              {copy.clearEnd}
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="rounded-2xl bg-[#EAF3F8]/75 p-4 space-y-3">
                    <Button
                      type="button"
                      onClick={handleStartNewPeriod}
                      disabled={isFutureDay}
                      className="w-full h-11 rounded-xl bg-[#C86D6D] hover:bg-[#b55c5c] text-white font-semibold"
                    >
                      <Droplet className="h-4 w-4 mr-2" />
                      {copy.startPeriodPrimary}
                    </Button>

                    {!isFutureDay && diffCalendarDays(today, dayStart) >= 2 && (
                      <div className="space-y-1.5">
                        <p className="text-[11px] text-[#42474f]">{copy.optionalEndHint}</p>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => setNewStartDuration(null)}
                            className={cn(
                              'px-2.5 py-1 rounded-full text-xs font-semibold transition-colors',
                              newStartDuration === null
                                ? 'bg-[#003561] text-white'
                                : 'bg-white text-[#003561]'
                            )}
                          >
                            {copy.stillOngoing}
                          </button>
                          {[3, 4, 5, 6, 7].map((d) => {
                            const disabledFuture =
                              diffCalendarDays(addCalendarDays(dayStart, d - 1), today) > 0;
                            return (
                              <button
                                key={d}
                                type="button"
                                disabled={disabledFuture}
                                onClick={() => setNewStartDuration(d)}
                                className={cn(
                                  'px-2.5 py-1 rounded-full text-xs font-semibold transition-colors',
                                  newStartDuration === d
                                    ? 'bg-[#003561] text-white'
                                    : 'bg-white text-[#003561]',
                                  disabledFuture && 'opacity-40 cursor-not-allowed'
                                )}
                              >
                                {d}
                                {copy.daysShort}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {isFutureDay && (
                      <p className="text-xs text-[#42474f] text-center">{copy.futureHint}</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {symptomConfig.length > 0 && (
              <div>
                <Label className="text-xs font-semibold uppercase tracking-wider text-[#003561]">
                  {t('logSymptoms')}
                </Label>
                <div className="grid grid-cols-2 gap-2 mt-2">
                  {symptomConfig.map(({ key, icon: Icon, label }) => (
                    <Button
                      key={key}
                      type="button"
                      variant="outline"
                      onClick={() => handleSymptomToggle(key)}
                      className={cn(
                        'h-14 flex-col gap-1 rounded-xl border-[#003561]/12 text-[#003561]',
                        currentEvent[key] && 'bg-[#FDF4D7] border-[#F2C94C] font-semibold'
                      )}
                    >
                      <Icon className="h-4 w-4" />
                      <span className="text-xs">{label}</span>
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 sm:justify-end">
            <DialogClose asChild>
              <Button variant="outline" className="rounded-xl">
                {t('cancel')}
              </Button>
            </DialogClose>
            <Button onClick={handleSave} className="rounded-xl">
              {t('save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md w-[calc(100vw-1.5rem)] rounded-2xl border-0 p-5 sm:p-6">
        <DialogHeader className="text-left">
          <DialogTitle className="font-headline text-xl font-normal text-[#003561]">
            {t('log_new_cycle_title') || 'Unos Novog Ciklusa'}
          </DialogTitle>
        </DialogHeader>
        <div className="py-3 space-y-4">
          <div className="space-y-2">
            <Label>{t('period_start_date_label') || copy.startDateLabel}</Label>
            <Popover open={isStartCalendarOpen} onOpenChange={setIsStartCalendarOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className={cn(
                    'w-full justify-start text-left font-normal rounded-xl',
                    !startDate && 'text-muted-foreground'
                  )}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {startDate ? (
                    format(startDate, 'PPP', { locale })
                  ) : (
                    <span>{t('appointments_date_placeholder')}</span>
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0">
                <Calendar
                  mode="single"
                  selected={startDate}
                  onSelect={(d) => {
                    if (d) {
                      const picked = fromPickerDate(d);
                      setStartDate(picked);
                      if (endDate && diffCalendarDays(endDate, picked) < 0) {
                        setEndDate(undefined);
                      }
                    }
                    setIsStartCalendarOpen(false);
                  }}
                  disabled={(date) => diffCalendarDays(fromPickerDate(date), today) > 0}
                  initialFocus
                  locale={locale}
                  weekStartsOn={1}
                />
              </PopoverContent>
            </Popover>
          </div>
          <div className="space-y-2">
            <Label>{copy.endDateLabel}</Label>
            <Popover open={isEndCalendarOpen} onOpenChange={setIsEndCalendarOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className={cn(
                    'w-full justify-start text-left font-normal rounded-xl',
                    !endDate && 'text-muted-foreground'
                  )}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {endDate ? (
                    format(endDate, 'PPP', { locale })
                  ) : (
                    <span>{t('appointments_date_placeholder')}</span>
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0">
                <Calendar
                  mode="single"
                  selected={endDate}
                  onSelect={(d) => {
                    setEndDate(d ? fromPickerDate(d) : undefined);
                    setIsEndCalendarOpen(false);
                  }}
                  disabled={(date) => {
                    const picked = fromPickerDate(date);
                    return (
                      !startDate ||
                      diffCalendarDays(picked, startDate) < 0 ||
                      diffCalendarDays(picked, today) > 0
                    );
                  }}
                  initialFocus
                  locale={locale}
                  weekStartsOn={1}
                />
              </PopoverContent>
            </Popover>
          </div>
        </div>
        <DialogFooter className="gap-2 sm:justify-end">
          <DialogClose asChild>
            <Button variant="outline" className="rounded-xl">
              {t('cancel')}
            </Button>
          </DialogClose>
          <Button onClick={handleSaveNewCycle} disabled={!startDate} className="rounded-xl">
            {t('save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
