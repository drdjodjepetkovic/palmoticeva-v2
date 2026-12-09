"use client";

import { useState, useEffect, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { Heart, Droplet, Frown, Smile, Sun, Moon, UserCheck, ShieldAlert, CalendarIcon } from 'lucide-react';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import type { Cycle, DailyEvent, TrackingMode } from '@/types/user';
import type { LanguageCode } from '@/types/content';
import { enUS, sr, srLatn, ru, type Locale } from 'date-fns/locale';
import {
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

interface LogEntryDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  day: Date | null;
  suggestedDate?: Date | null;
  cycles: Cycle[];
  event?: DailyEvent;
  onSaveEvent: (event: DailyEvent) => void;
  onPeriodLog: (startDate: Date, endDate?: Date | null) => void;
  onPeriodEndToggle: (endDate: Date, cycleId: string) => void;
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
  event,
  onSaveEvent,
  onPeriodLog,
  onPeriodEndToggle,
  t,
  language,
  trackingMode,
}: LogEntryDialogProps) {
  const [currentEvent, setCurrentEvent] = useState<Omit<DailyEvent, 'date' | 'id'>>({});
  const [startDate, setStartDate] = useState<Date | undefined>();
  const [endDate, setEndDate] = useState<Date | undefined>();
  const [isStartCalendarOpen, setIsStartCalendarOpen] = useState(false);
  const [isEndCalendarOpen, setIsEndCalendarOpen] = useState(false);

  const locale = localeMap[language] || srLatn;
  const today = getTodayBelgrade();

  useEffect(() => {
    if (event) {
      const { date, ...rest } = event;
      setCurrentEvent(rest);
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
  }, [event, isOpen, day, suggestedDate]);

  const handleSave = () => {
    if (!day) return;
    const dateKey = toBelgradeDateKey(day);
    onSaveEvent({ id: event?.id || dateKey, date: dateKey, ...currentEvent });
    onOpenChange(false);
  };

  const handleSaveNewCycle = () => {
    if (!startDate) return;
    onPeriodLog(startDate, endDate ?? null);
    onOpenChange(false);
  };

  const handleSymptomToggle = (symptom: keyof Omit<DailyEvent, 'date' | 'id'>) => {
    setCurrentEvent((prev) => ({ ...prev, [symptom]: !prev[symptom] }));
  };

  const generalSymptoms: { key: keyof Omit<DailyEvent, 'date' | 'id'>; icon: React.ElementType; label: string }[] = [
    { key: 'routineCheckup', icon: UserCheck, label: t('symptomRoutineCheckup') },
    { key: 'problemCheckup', icon: ShieldAlert, label: t('symptomProblemCheckup') },
  ];

  const cycleSymptoms: { key: keyof Omit<DailyEvent, 'date' | 'id'>; icon: React.ElementType; label: string }[] = [
    { key: 'intercourse', icon: Heart, label: t('symptomIntercourse') },
    { key: 'pain', icon: Frown, label: t('symptomPain') },
    { key: 'spotting', icon: Droplet, label: t('symptomSpotting') },
    { key: 'mood', icon: Smile, label: t('symptomMood') },
  ];

  const menopauseSymptoms: { key: keyof Omit<DailyEvent, 'date' | 'id'>; icon: React.ElementType; label: string }[] = [
    { key: 'hotFlashes', icon: Sun, label: t('symptomHotFlashes') },
    { key: 'insomnia', icon: Moon, label: t('symptomInsomnia') },
    { key: 'mood', icon: Smile, label: t('symptomMood') },
    { key: 'spotting', icon: Droplet, label: t('symptomSpotting') },
  ];

  const symptomConfig = useMemo(() => {
    let modeSymptoms: { key: keyof Omit<DailyEvent, 'date' | 'id'>; icon: React.ElementType; label: string }[] = [];
    if (trackingMode === 'cycling') modeSymptoms = cycleSymptoms;
    else if (trackingMode === 'menopause') modeSymptoms = menopauseSymptoms;
    return [...generalSymptoms, ...modeSymptoms];
  }, [trackingMode, t]);

  if (day) {
    const dayStart = toCalendarDate(day);
    const isFutureDay = diffCalendarDays(dayStart, today) > 0;

    // Sort newest first so we only ever attach an end date to the immediately preceding cycle
    // and never reach back into an unrelated 90-day-old cycle.
    const sortedRegularCycles = cycles
      .filter((c) => c.type === 'regular')
      .slice()
      .sort((a, b) => diffCalendarDays(b.startDate, a.startDate));

    const cycleOnDay = sortedRegularCycles.find((c) => isSameCalendarDay(dayStart, c.startDate));
    const latestPrecedingCycle = sortedRegularCycles.find(
      (c) => diffCalendarDays(dayStart, c.startDate) > 0
    );

    const cycleContainingDay =
      latestPrecedingCycle &&
      ((latestPrecedingCycle.endDate &&
        diffCalendarDays(latestPrecedingCycle.endDate, dayStart) >= 0) ||
        diffCalendarDays(dayStart, latestPrecedingCycle.startDate) <= 14)
        ? latestPrecedingCycle
        : undefined;

    const handlePeriodButtonClick = () => {
      onPeriodLog(dayStart);
      onOpenChange(false);
    };

    const handlePeriodEndClick = () => {
      if (!cycleContainingDay) return;
      onPeriodEndToggle(dayStart, cycleContainingDay.id);
      onOpenChange(false);
    };

    return (
      <Dialog open={isOpen} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t('logForDate')} {format(dayStart, 'PPP', { locale })}
            </DialogTitle>
          </DialogHeader>
          <div className="py-4 space-y-6">
            {trackingMode === 'cycling' && (
              <div className="space-y-3">
                <Button
                  onClick={handlePeriodButtonClick}
                  disabled={isFutureDay && !cycleOnDay}
                  variant={cycleOnDay ? 'destructive' : 'default'}
                  className="w-full"
                >
                  {cycleOnDay ? t('removePeriodLog') : t('logPeriodStart')}
                </Button>
                {cycleContainingDay && !cycleOnDay && !isFutureDay && (
                  <Button onClick={handlePeriodEndClick} variant="outline" className="w-full">
                    {t(
                      cycleContainingDay.endDate &&
                        isSameCalendarDay(cycleContainingDay.endDate, dayStart)
                        ? 'changePeriodEnd'
                        : 'logPeriodEnd'
                    )}
                  </Button>
                )}
                {isFutureDay && !cycleOnDay && (
                  <p className="text-xs text-muted-foreground text-center">
                    Početak menstruacije može se zabeležiti zaključno sa današnjim danom.
                  </p>
                )}
              </div>
            )}

            {symptomConfig.length > 0 && (
              <div>
                <Label>{t('logSymptoms')}</Label>
                <div className="grid grid-cols-2 gap-2 mt-2">
                  {symptomConfig.map(({ key, icon: Icon, label }) => (
                    <Button
                      key={key}
                      type="button"
                      variant="outline"
                      onClick={() => handleSymptomToggle(key)}
                      className={cn(
                        'h-16 flex-col gap-1',
                        currentEvent[key] && 'bg-primary/20 border-primary'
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
          <DialogFooter className="sm:justify-end">
            <DialogClose asChild>
              <Button variant="outline">{t('cancel')}</Button>
            </DialogClose>
            <Button onClick={handleSave}>{t('save')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('log_new_cycle_title') || 'Unos Novog Ciklusa'}</DialogTitle>
        </DialogHeader>
        <div className="py-4 space-y-4">
          <div className="space-y-2">
            <Label>{t('period_start_date_label') || 'Početak menstruacije'}</Label>
            <Popover open={isStartCalendarOpen} onOpenChange={setIsStartCalendarOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className={cn(
                    'w-full justify-start text-left font-normal',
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
                    if (d) setStartDate(fromPickerDate(d));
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
            <Label>Kraj menstruacije (opciono)</Label>
            <Popover open={isEndCalendarOpen} onOpenChange={setIsEndCalendarOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className={cn(
                    'w-full justify-start text-left font-normal',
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
        <DialogFooter className="sm:justify-end">
          <DialogClose asChild>
            <Button variant="outline">{t('cancel')}</Button>
          </DialogClose>
          <Button onClick={handleSaveNewCycle} disabled={!startDate}>
            {t('save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
