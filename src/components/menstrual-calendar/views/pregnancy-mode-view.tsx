"use client";

import { useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { format } from 'date-fns';
import { Baby, UserCircle, AlertTriangle } from 'lucide-react';
import type { LanguageCode } from '@/types/content';
import { enUS, sr, srLatn, ru, type Locale } from 'date-fns/locale';
import { addCalendarDays, diffCalendarDays, getTodayBelgrade, toCalendarDate } from '@/lib/cycle-utils';

const localeMap: Record<LanguageCode, Locale> = {
  en: enUS,
  'se-lat': srLatn,
  se: sr,
  ru: ru,
};

const PREG_COPY: Record<
  LanguageCode,
  {
    invalidTitle: string;
    invalidDesc: string;
    weekShort: string;
    dayShort: string;
    pastDue: (days: number) => string;
  }
> = {
  'se-lat': {
    invalidTitle: 'Nevažeći datum poslednje menstruacije',
    invalidDesc:
      'Izabrani datum poslednje menstruacije je u budućnosti. Molimo izaberite tačan datum u podešavanjima režima praćenja.',
    weekShort: 'ned.',
    dayShort: 'd',
    pastDue: (d) => `Preko termina (+${d} ${d % 10 === 1 && d % 100 !== 11 ? 'dan' : 'dana'})`,
  },
  se: {
    invalidTitle: 'Неважећи датум последње менструације',
    invalidDesc:
      'Изабрани датум последње менструације је у будућности. Молимо изаберите тачан датум у подешавањима режима праћења.',
    weekShort: 'нед.',
    dayShort: 'д',
    pastDue: (d) => `Преко термина (+${d} ${d % 10 === 1 && d % 100 !== 11 ? 'дан' : 'дана'})`,
  },
  en: {
    invalidTitle: 'Invalid last period date',
    invalidDesc:
      'The selected last menstrual period date is in the future. Please update it in Tracking Mode settings.',
    weekShort: 'w',
    dayShort: 'd',
    pastDue: (d) => `Past due date (+${d} ${d === 1 ? 'day' : 'days'})`,
  },
  ru: {
    invalidTitle: 'Недопустимая дата последней менструации',
    invalidDesc:
      'Выбранная дата последней менструации находится в будущем. Укажите корректную дату в настройках режима отслеживания.',
    weekShort: 'нед.',
    dayShort: 'дн.',
    pastDue: (d) => `После ПДР (+${d} дн.)`,
  },
};

interface PregnancyModeProps {
  lmp: Date;
  t: (key: string) => string;
  language: LanguageCode;
}

export function PregnancyModeView({ lmp, t, language }: PregnancyModeProps) {
  const today = useMemo(() => getTodayBelgrade(), []);
  const langKey: LanguageCode = language in PREG_COPY ? language : 'se-lat';
  const copy = PREG_COPY[langKey];
  const locale = localeMap[langKey] || srLatn;

  const normalizedLmp = toCalendarDate(lmp);
  const rawGestationalDays = diffCalendarDays(today, normalizedLmp);

  if (rawGestationalDays < 0) {
    return (
      <Card className="atelier-card border-0 rounded-2xl text-center p-6">
        <AlertTriangle className="mx-auto h-10 w-10 text-[#F2C94C] mb-3" />
        <CardTitle className="font-headline font-normal text-[#003561] text-lg mb-2">
          {copy.invalidTitle}
        </CardTitle>
        <CardDescription>{copy.invalidDesc}</CardDescription>
      </Card>
    );
  }

  const gestationalDays = rawGestationalDays;
  const gestationalWeeks = Math.floor(gestationalDays / 7);
  const gestationalDaysRemainder = gestationalDays % 7;
  const remainingDays = 280 - gestationalDays;
  const progressPercentage = Math.min(100, Math.max(0, (gestationalDays / 280) * 100));
  const dueDate = addCalendarDays(normalizedLmp, 280);

  let trimester: 1 | 2 | 3 = 1;
  if (gestationalWeeks > 27) {
    trimester = 3;
  } else if (gestationalWeeks > 13) {
    trimester = 2;
  }

  const babyInfoKey = `trimester_${trimester}_baby` as const;
  const momInfoKey = `trimester_${trimester}_mom` as const;
  const trimesterText = `${t('pregnancy_trimester')} ${trimester}`;

  return (
    <div className="space-y-5">
      <Card className="atelier-card border-0 rounded-2xl text-center overflow-hidden">
        <div className="p-6 bg-[#003561] text-white">
          <span className="inline-block rounded-full bg-[#F2C94C]/20 border border-[#F2C94C]/40 px-3 py-0.5 text-[11px] font-semibold text-[#F2C94C] mb-2">
            {trimesterText}
          </span>
          <CardTitle className="font-headline font-normal text-4xl sm:text-5xl text-white">
            {gestationalWeeks}
            <span className="text-xl sm:text-2xl font-normal text-[#F2C94C] ml-1">
              {copy.weekShort}
            </span>{' '}
            {gestationalDaysRemainder}
            <span className="text-xl sm:text-2xl font-normal text-white/80 ml-0.5">
              {copy.dayShort}
            </span>
          </CardTitle>
          <CardDescription className="text-white/80 mt-1.5">{t('gestational_week')}</CardDescription>
        </div>
        <CardContent className="p-5 sm:p-6 space-y-4">
          <div>
            <div className="flex flex-wrap justify-between items-center gap-2 text-sm mb-2">
              <span className="text-[#42474f]">{trimesterText}</span>
              <span className="font-semibold text-[#003561]">
                {t('estimated_due_date')}: {format(dueDate, 'd. MMM yyyy.', { locale })}
              </span>
            </div>
            <Progress value={progressPercentage} className="h-3" />
            <p className="text-xs text-[#42474f] text-right mt-1.5">
              {remainingDays >= 0
                ? `${remainingDays} ${t('days_left')}`
                : copy.pastDue(Math.abs(remainingDays))}
            </p>
          </div>
        </CardContent>
      </Card>

      <div className="grid md:grid-cols-2 gap-4 sm:gap-5">
        <Card className="atelier-card border-0 rounded-2xl">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 font-headline font-normal text-lg text-[#003561]">
              <Baby className="h-5 w-5 text-[#00A3AD]" /> {t('pregnancy_baby_title')}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-[#42474f] text-sm leading-relaxed">{t(babyInfoKey)}</CardContent>
        </Card>
        <Card className="atelier-card border-0 rounded-2xl">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 font-headline font-normal text-lg text-[#003561]">
              <UserCircle className="h-5 w-5 text-[#00A3AD]" /> {t('pregnancy_mom_title')}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-[#42474f] text-sm leading-relaxed">{t(momInfoKey)}</CardContent>
        </Card>
      </div>
    </div>
  );
}
