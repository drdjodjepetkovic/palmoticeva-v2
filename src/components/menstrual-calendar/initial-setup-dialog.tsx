// src/components/menstrual-calendar/initial-setup-dialog.tsx
"use client";

import { useState, useEffect, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { Slider } from '@/components/ui/slider';
import { Checkbox } from '@/components/ui/checkbox';
import { CalendarIcon, Loader2 } from 'lucide-react';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import type { LanguageCode } from '@/types/content';
import type { TrackingMode } from '@/types/user';
import { enUS, sr, srLatn, ru, type Locale } from 'date-fns/locale';
import { diffCalendarDays, fromPickerDate, getTodayBelgrade } from '@/lib/cycle-utils';

const localeMap: Record<LanguageCode, Locale> = {
  en: enUS,
  'se-lat': srLatn,
  se: sr,
  ru: ru,
};

interface InitialSetupDialogProps {
  isOpen: boolean;
  onSubmit: (cycle: number, period: number, lastPeriodStartDate: Date, isIrregular: boolean) => Promise<void> | void;
  onSelectSpecialMode?: (mode: 'pregnancy' | 'menopause', lastPeriodStartDate: Date) => Promise<void> | void;
  t: (key: string) => string;
  language: LanguageCode;
}

export function InitialSetupDialog({
  isOpen,
  onSubmit,
  onSelectSpecialMode,
  t,
  language,
}: InitialSetupDialogProps) {
  const today = useMemo(() => getTodayBelgrade(), []);
  const [selectedMode, setSelectedMode] = useState<TrackingMode>('cycling');
  const [cycle, setCycle] = useState(28);
  const [period, setPeriod] = useState(5);
  const [lastPeriodDate, setLastPeriodDate] = useState<Date | undefined>();
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [isIrregular, setIsIrregular] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const locale = localeMap[language] || srLatn;

  useEffect(() => {
    if (cycle < 21 || cycle > 35) {
      setIsIrregular(true);
    }
  }, [cycle]);

  const handleCycleChange = (value: number[]) => {
    const cycleNum = value[0];
    setCycle(cycleNum);
    if (cycleNum < 21 || cycleNum > 35) {
      setIsIrregular(true);
    } else {
      setIsIrregular(false);
    }
  };

  const handleSubmit = async () => {
    if (!lastPeriodDate || isSubmitting) return;
    setIsSubmitting(true);
    try {
      if ((selectedMode === 'pregnancy' || selectedMode === 'menopause') && onSelectSpecialMode) {
        await onSelectSpecialMode(selectedMode, lastPeriodDate);
      } else {
        await onSubmit(isIrregular ? 28 : cycle, period, lastPeriodDate, isIrregular);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen}>
      <DialogContent
        className="w-[calc(100vw-1.5rem)] max-w-md max-h-[90vh] overflow-y-auto rounded-2xl [&>button]:hidden"
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="font-headline font-normal text-[#003561]">
            {t('initialSetupTitle')}
          </DialogTitle>
          <DialogDescription>{t('initialSetupDesc')}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-5 py-3">
          {onSelectSpecialMode && (
            <div className="grid gap-2">
              <Label>{t('trackingMode')}</Label>
              <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#EAF3F8] p-1">
                {(
                  [
                    { id: 'cycling', label: t('modeCycle') },
                    { id: 'pregnancy', label: t('modePregnancy') },
                    { id: 'menopause', label: t('modeMenopause') },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedMode(item.id)}
                    className={cn(
                      'rounded-lg px-2 py-2 text-xs font-semibold transition-colors text-center leading-tight',
                      selectedMode === item.id
                        ? 'bg-[#003561] text-white shadow-sm'
                        : 'text-[#003561] hover:bg-white/60'
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {selectedMode === 'cycling' && (
            <>
              <div className="grid gap-2">
                <Label htmlFor="cycle-length">{t('cycleLengthLabel')}</Label>
                <div className="flex items-center gap-4">
                  <Slider
                    id="cycle-length"
                    min={15}
                    max={50}
                    step={1}
                    value={[cycle]}
                    onValueChange={handleCycleChange}
                    disabled={isIrregular}
                    className={cn(isIrregular && "opacity-50")}
                  />
                  <div className="w-12 text-center font-bold text-lg text-primary">{cycle}</div>
                </div>
              </div>

              <div className="grid gap-2">
                <Label htmlFor="period-length">{t('periodLengthLabel')}</Label>
                <div className="flex items-center gap-4">
                  <Slider
                    id="period-length"
                    min={1}
                    max={15}
                    step={1}
                    value={[period]}
                    onValueChange={(value) => setPeriod(value[0])}
                  />
                  <div className="w-12 text-center font-bold text-lg text-primary">{period}</div>
                </div>
              </div>
            </>
          )}

          <div className="grid gap-2">
            <Label htmlFor="last-period-date">
              {selectedMode === 'cycling'
                ? t('first_day_of_last_period_label')
                : t('lastPeriodDate')}
            </Label>
            <div className="flex items-center gap-3">
              <Popover open={isCalendarOpen} onOpenChange={setIsCalendarOpen}>
                <PopoverTrigger asChild>
                  <Button
                    id="last-period-date"
                    variant="outline"
                    size="icon"
                    className="h-12 w-12 flex-shrink-0 rounded-xl"
                  >
                    <CalendarIcon className="h-5 w-5" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0">
                  <Calendar
                    mode="single"
                    selected={lastPeriodDate}
                    onSelect={(d) => {
                      if (d) setLastPeriodDate(fromPickerDate(d));
                      setIsCalendarOpen(false);
                    }}
                    disabled={(date) => diffCalendarDays(fromPickerDate(date), today) > 0}
                    initialFocus
                    locale={locale}
                    weekStartsOn={1}
                  />
                </PopoverContent>
              </Popover>
              <button
                type="button"
                onClick={() => setIsCalendarOpen(true)}
                className="flex-grow h-12 flex items-center justify-center rounded-xl border text-base sm:text-lg font-semibold text-[#003561] bg-[#F2F6FA]/60 hover:bg-[#EAF3F8] transition-colors"
              >
                {lastPeriodDate ? format(lastPeriodDate, "d. MMM yyyy.", { locale }) : "..."}
              </button>
            </div>
          </div>

          {selectedMode === 'cycling' && (
            <>
              <div className="flex items-center space-x-2 justify-center pt-1">
                <Checkbox
                  id="irregular"
                  checked={isIrregular}
                  onCheckedChange={(checked) => setIsIrregular(checked as boolean)}
                />
                <label
                  htmlFor="irregular"
                  className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                >
                  {t('irregular_cycles_label')}
                </label>
              </div>
              {isIrregular && (
                <p className="text-xs text-center text-muted-foreground -mt-2">
                  {t('irregular_cycles_info')}
                </p>
              )}
            </>
          )}
        </div>
        <DialogFooter>
          <Button
            onClick={handleSubmit}
            disabled={!lastPeriodDate || isSubmitting}
            className="w-full h-11 rounded-xl"
          >
            {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {t('saveAndContinue')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
