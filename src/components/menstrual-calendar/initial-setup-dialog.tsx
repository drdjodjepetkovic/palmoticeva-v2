// src/components/menstrual-calendar/initial-setup-dialog.tsx
"use client";

import { useState, useEffect, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { InlineDatePicker } from '@/components/ui/inline-date-picker';
import { Slider } from '@/components/ui/slider';
import { Checkbox } from '@/components/ui/checkbox';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { LanguageCode } from '@/types/content';
import type { TrackingMode } from '@/types/user';
import { diffCalendarDays, fromPickerDate, getTodayBelgrade } from '@/lib/cycle-utils';
import { useModalBackHandler } from '@/hooks/use-modal-back-handler';

const SETUP_EXTRA_COPY: Record<
  LanguageCode,
  { laterBtn: string; datePlaceholder: string }
> = {
  'se-lat': { laterBtn: 'Podesi kasnije', datePlaceholder: 'Izaberite datum' },
  se: { laterBtn: 'Подеси касније', datePlaceholder: 'Изаберите датум' },
  en: { laterBtn: 'Set up later', datePlaceholder: 'Select date' },
  ru: { laterBtn: 'Настроить позже', datePlaceholder: 'Выберите дату' },
};

interface InitialSetupDialogProps {
  isOpen: boolean;
  onSubmit: (cycle: number, period: number, lastPeriodStartDate: Date, isIrregular: boolean) => Promise<void> | void;
  onSelectSpecialMode?: (mode: 'pregnancy' | 'menopause', lastPeriodStartDate: Date) => Promise<void> | void;
  onDismiss?: () => void;
  t: (key: string) => string;
  language: LanguageCode;
}

export function InitialSetupDialog({
  isOpen,
  onSubmit,
  onSelectSpecialMode,
  onDismiss,
  t,
  language,
}: InitialSetupDialogProps) {
  const today = useMemo(() => getTodayBelgrade(), []);
  const [selectedMode, setSelectedMode] = useState<TrackingMode>('cycling');
  const [cycle, setCycle] = useState(28);
  const [period, setPeriod] = useState(5);
  const [lastPeriodDate, setLastPeriodDate] = useState<Date | undefined>();
  const [isIrregular, setIsIrregular] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const langKey: LanguageCode = language in SETUP_EXTRA_COPY ? language : 'se-lat';
  const extraCopy = SETUP_EXTRA_COPY[langKey];

  const handleDismiss = () => {
    if (isSubmitting) return;
    if (onDismiss) {
      onDismiss();
    }
  };

  useModalBackHandler(isOpen && Boolean(onDismiss), handleDismiss, 'initial-setup');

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
    <Dialog
      open={isOpen}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) handleDismiss();
      }}
    >
      <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md max-h-[85dvh] overflow-y-auto rounded-2xl border-0 p-5 sm:p-6">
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
            <InlineDatePicker
              id="last-period-date"
              value={lastPeriodDate}
              onChange={(d) => setLastPeriodDate(d)}
              language={langKey}
              placeholder={extraCopy.datePlaceholder}
              disabledDate={(date) => diffCalendarDays(fromPickerDate(date), today) > 0}
              showQuickChips
            />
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
        <DialogFooter className="flex-col gap-2 sm:flex-col">
          <Button
            onClick={handleSubmit}
            disabled={!lastPeriodDate || isSubmitting}
            className="w-full h-12 rounded-xl"
          >
            {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {t('saveAndContinue')}
          </Button>
          {onDismiss && (
            <Button
              type="button"
              variant="ghost"
              onClick={handleDismiss}
              disabled={isSubmitting}
              className="w-full h-10 rounded-xl text-sm text-[#42474f] hover:text-[#003561]"
            >
              {extraCopy.laterBtn}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
