"use client";

import { useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { differenceInMonths, differenceInYears } from 'date-fns';
import { AlertTriangle, BarChart, Info } from 'lucide-react';
import { diffCalendarDays, getTodayBelgrade, toCalendarDate } from '@/lib/cycle-utils';
import type { LanguageCode } from '@/types/content';

interface MenopauseModeProps {
  lmp: Date;
  t: (key: string) => string;
  language?: LanguageCode;
}

const MENO_COPY: Record<
  LanguageCode,
  {
    invalidTitle: string;
    invalidDesc: string;
    title: string;
    subtitle: string;
    infoTitle: string;
    infoP1: string;
    infoP2: string;
    formatElapsed: (years: number, months: number) => string;
  }
> = {
  'se-lat': {
    invalidTitle: 'Nevažeći datum poslednje menstruacije',
    invalidDesc:
      'Izabrani datum poslednje menstruacije je u budućnosti. Molimo izaberite tačan datum u podešavanjima režima praćenja.',
    title: 'Menopauza',
    subtitle: 'Ovaj režim je prilagođen za praćenje simptoma u perimenopauzi i menopauzi.',
    infoTitle: 'Važno je znati',
    infoP1:
      'Redovno praćenje simptoma poput valunga, nesanice i promena raspoloženja može pomoći Vašem lekaru da Vam pruži najbolju moguću negu.',
    infoP2:
      'Ne zaboravite na redovne preventivne preglede i konsultacije o terapiji ukoliko je potrebna.',
    formatElapsed: (years, months) => {
      const yWord =
        years % 10 >= 2 && years % 10 <= 4 && (years % 100 < 12 || years % 100 > 14)
          ? 'godine'
          : years % 10 === 1 && years % 100 !== 11
          ? 'godina'
          : 'godina';
      const mMod10 = months % 10;
      const mMod100 = months % 100;
      const mWord =
        mMod10 === 1 && mMod100 !== 11
          ? 'mesec'
          : mMod10 >= 2 && mMod10 <= 4 && (mMod100 < 12 || mMod100 > 14)
          ? 'meseca'
          : 'meseci';
      return `${years} ${yWord} i ${months} ${mWord} od poslednje menstruacije`;
    },
  },
  se: {
    invalidTitle: 'Неважећи датум последње менструације',
    invalidDesc:
      'Изабрани датум последње менструације је у будућности. Молимо изаберите тачан датум у подешавањима режима праћења.',
    title: 'Менопауза',
    subtitle: 'Овај режим је прилагођен за праћење симптома у перименопаузи и менопаузи.',
    infoTitle: 'Важно је знати',
    infoP1:
      'Редовно праћење симптома попут валунга, несанице и промена расположења може помоћи Вашем лекару да Вам пружи најбољу могућу негу.',
    infoP2:
      'Не заборавите на редовне превентивне прегледе и консултације о терапији уколико је потребна.',
    formatElapsed: (years, months) => {
      const yWord =
        years % 10 >= 2 && years % 10 <= 4 && (years % 100 < 12 || years % 100 > 14)
          ? 'године'
          : 'година';
      const mMod10 = months % 10;
      const mMod100 = months % 100;
      const mWord =
        mMod10 === 1 && mMod100 !== 11
          ? 'месец'
          : mMod10 >= 2 && mMod10 <= 4 && (mMod100 < 12 || mMod100 > 14)
          ? 'месеца'
          : 'месеци';
      return `${years} ${yWord} и ${months} ${mWord} од последње менструације`;
    },
  },
  en: {
    invalidTitle: 'Invalid last period date',
    invalidDesc:
      'The selected last period date is in the future. Please choose a valid date in Tracking Mode settings.',
    title: 'Menopause Mode',
    subtitle: 'This mode is tailored for tracking symptoms during perimenopause and menopause.',
    infoTitle: 'Good to know',
    infoP1:
      'Regularly tracking symptoms such as hot flashes, insomnia, and mood shifts helps your gynecologist tailor the best care for you.',
    infoP2:
      'Remember to keep up with routine annual gynecological exams and discuss symptom management options when needed.',
    formatElapsed: (years, months) =>
      `${years} ${years === 1 ? 'year' : 'years'} and ${months} ${
        months === 1 ? 'month' : 'months'
      } since last period`,
  },
  ru: {
    invalidTitle: 'Недопустимая дата последней менструации',
    invalidDesc:
      'Выбранная дата последней менструации находится в будущем. Укажите корректную дату в настройках режима.',
    title: 'Менопауза',
    subtitle: 'Этот режим предназначен для отслеживания симптомов в перименопаузе и менопаузе.',
    infoTitle: 'Важно знать',
    infoP1:
      'Регулярный учет симптомов (приливы, бессонница, перепады настроения) поможет врачу подобрать оптимальное наблюдение.',
    infoP2:
      'Не забывайте о регулярных профилактических осмотрах и консультациях со специалистом при необходимости.',
    formatElapsed: (years, months) => {
      const y10 = years % 10;
      const y100 = years % 100;
      const yWord =
        y10 === 1 && y100 !== 11
          ? 'год'
          : y10 >= 2 && y10 <= 4 && (y100 < 12 || y100 > 14)
          ? 'года'
          : 'лет';
      const m10 = months % 10;
      const m100 = months % 100;
      const mWord =
        m10 === 1 && m100 !== 11
          ? 'месяц'
          : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)
          ? 'месяца'
          : 'месяцев';
      return `${years} ${yWord} и ${months} ${mWord} с последней менструации`;
    },
  },
};

export function MenopauseModeView({ lmp, language = 'se-lat' }: MenopauseModeProps) {
  const today = useMemo(() => getTodayBelgrade(), []);
  const langKey: LanguageCode = language in MENO_COPY ? language : 'se-lat';
  const copy = MENO_COPY[langKey];
  const normalizedLmp = toCalendarDate(lmp);

  if (diffCalendarDays(today, normalizedLmp) < 0) {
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

  const years = Math.max(0, differenceInYears(today, normalizedLmp));
  const months = Math.max(0, differenceInMonths(today, normalizedLmp) % 12);
  const timeSinceText = copy.formatElapsed(years, months);

  return (
    <div className="space-y-5">
      <Card className="atelier-card border-0 rounded-2xl text-center overflow-hidden">
        <div className="p-6 bg-[#003561] text-white">
          <CardTitle className="flex items-center justify-center gap-2 font-headline font-normal text-2xl text-white">
            <BarChart className="h-6 w-6 text-[#F2C94C]" /> {copy.title}
          </CardTitle>
        </div>
        <CardContent className="p-6 space-y-3">
          <p className="text-lg sm:text-xl font-bold text-[#003561]">{timeSinceText}</p>
          <p className="text-sm text-[#42474f]">{copy.subtitle}</p>
        </CardContent>
      </Card>
      <Card className="atelier-card border-0 rounded-2xl bg-[#EAF3F8]/70">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 font-headline font-normal text-lg text-[#003561]">
            <Info className="h-5 w-5 text-[#00A3AD]" /> {copy.infoTitle}
          </CardTitle>
        </CardHeader>
        <CardContent className="text-[#42474f] text-sm space-y-2 leading-relaxed">
          <p>{copy.infoP1}</p>
          <p>{copy.infoP2}</p>
        </CardContent>
      </Card>
    </div>
  );
}
