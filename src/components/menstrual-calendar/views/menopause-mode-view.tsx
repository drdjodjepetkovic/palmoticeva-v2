"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { differenceInMonths, differenceInYears } from 'date-fns';
import { AlertTriangle, BarChart, Info } from 'lucide-react';
import { diffCalendarDays, getTodayBelgrade, toCalendarDate } from '@/lib/cycle-utils';

interface MenopauseModeProps {
  lmp: Date;
  t: (key: string) => string;
}

function formatYearsMonthsSerbian(years: number, months: number): string {
  const yMod10 = years % 10;
  const yMod100 = years % 100;
  const yWord =
    yMod10 >= 2 && yMod10 <= 4 && (yMod100 < 12 || yMod100 > 14) ? 'godine' : 'godina';

  const mMod10 = months % 10;
  const mMod100 = months % 100;
  let mWord = 'meseci';
  if (mMod10 === 1 && mMod100 !== 11) mWord = 'mesec';
  else if (mMod10 >= 2 && mMod10 <= 4 && (mMod100 < 12 || mMod100 > 14)) mWord = 'meseca';

  return `${years} ${yWord} i ${months} ${mWord} od poslednje menstruacije`;
}

export function MenopauseModeView({ lmp }: MenopauseModeProps) {
  const today = getTodayBelgrade();
  const normalizedLmp = toCalendarDate(lmp);

  if (diffCalendarDays(today, normalizedLmp) < 0) {
    return (
      <Card className="shadow-lg text-center p-6">
        <AlertTriangle className="mx-auto h-10 w-10 text-amber-500 mb-3" />
        <CardTitle className="text-lg mb-2">Nevažeći datum poslednje menstruacije</CardTitle>
        <CardDescription>
          Izabrani datum poslednje menstruacije je u budućnosti. Molimo izaberite tačan datum u podešavanjima režima praćenja.
        </CardDescription>
      </Card>
    );
  }

  const years = Math.max(0, differenceInYears(today, normalizedLmp));
  const months = Math.max(0, differenceInMonths(today, normalizedLmp) % 12);
  const timeSinceText = formatYearsMonthsSerbian(years, months);

  return (
    <div className="space-y-6">
      <Card className="shadow-lg text-center">
        <CardHeader>
          <CardTitle className="flex items-center justify-center gap-2">
            <BarChart className="h-6 w-6 text-primary" /> Menopauza
          </CardTitle>
        </CardHeader>
        <CardContent className="p-6 space-y-4">
          <p className="text-xl sm:text-2xl font-bold">{timeSinceText}</p>
          <p className="text-sm text-muted-foreground">
            Ovaj mod je prilagođen za praćenje simptoma u perimenopauzi i menopauzi.
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Info className="h-5 w-5" /> Važno je znati
          </CardTitle>
        </CardHeader>
        <CardContent className="text-muted-foreground text-sm space-y-2">
          <p>
            Redovno praćenje simptoma poput valunga, nesanice i promena raspoloženja može pomoći
            vašem lekaru da vam pruži najbolju moguću negu.
          </p>
          <p>
            Ne zaboravite na redovne preventivne preglede i konsultacije o hormonskoj terapiji
            ukoliko je potrebna.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
