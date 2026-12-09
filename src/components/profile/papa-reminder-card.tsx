"use client";

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { addMonths, differenceInMonths, format } from 'date-fns';
import { enUS, sr, srLatn, ru, type Locale } from 'date-fns/locale';
import { doc, Timestamp, updateDoc } from 'firebase/firestore';
import { CalendarCheck2, CalendarPlus, ShieldCheck, Pencil } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { useAuth } from '@/hooks/use-auth';
import { useLanguage } from '@/context/language-context';
import { db, logAnalyticsEvent } from '@/lib/firebase/client';
import { diffCalendarDays, fromPickerDate, getTodayBelgrade } from '@/lib/cycle-utils';
import type { LanguageCode } from '@/types/content';

const localeMap: Record<LanguageCode, Locale> = {
  en: enUS,
  'se-lat': srLatn,
  se: sr,
  ru: ru,
};

const PAPA_COPY: Record<
  LanguageCode,
  {
    eyebrow: string;
    emptyTitle: string;
    emptyDesc: string;
    setDateBtn: string;
    changeDate: string;
    lastPapa: string;
    dueTitle: string;
    dueDesc: string;
    okTitle: (monthsLeft: number) => string;
    okDesc: (nextDate: string) => string;
    bookBtn: string;
    addCalendarBtn: string;
    icsSummary: string;
  }
> = {
  'se-lat': {
    eyebrow: 'Godišnji PAPA podsetnik',
    emptyTitle: 'Evidentirajte poslednji PAPA test',
    emptyDesc:
      'Automatski se popunjava kada stigne PAPA nalaz u „Moje nalaze“, a datum možete uneti i ručno.',
    setDateBtn: 'Unesi datum PAPA testa',
    changeDate: 'Izmeni datum',
    lastPapa: 'Poslednji PAPA',
    dueTitle: 'Vreme je za godišnju PAPA kontrolu',
    dueDesc: 'Preporučuje se redovan ginekološki i PAPA pregled jednom godišnje.',
    okTitle: (m) => (m <= 1 ? 'Kontrola za oko mesec dana' : `Sledeća kontrola za ${m} mes.`),
    okDesc: (d) => `Preporučeni termin kontrole: ${d}`,
    bookBtn: 'Zakaži PAPA pregled',
    addCalendarBtn: 'Podsetnik (.ics)',
    icsSummary: 'Godišnja PAPA kontrola — Palmotićeva',
  },
  se: {
    eyebrow: 'Годишњи ПАПА подсетник',
    emptyTitle: 'Евидентирајте последњи ПАПА тест',
    emptyDesc:
      'Аутоматски се попуњава када стигне ПАПА налаз у „Моје налазе“, а датум можете унети и ручно.',
    setDateBtn: 'Унеси датум ПАПА теста',
    changeDate: 'Измени датум',
    lastPapa: 'Последњи ПАПА',
    dueTitle: 'Време је за годишњу ПАПА контролу',
    dueDesc: 'Препоручује се редован гинеколошки и ПАПА преглед једном годишње.',
    okTitle: (m) => (m <= 1 ? 'Контрола за око месец дана' : `Следећа контрола за ${m} мес.`),
    okDesc: (d) => `Препоручени термин контроле: ${d}`,
    bookBtn: 'Закажи ПАПА преглед',
    addCalendarBtn: 'Подсетник (.ics)',
    icsSummary: 'Годишња ПАПА контрола — Палмотићева',
  },
  en: {
    eyebrow: 'Annual PAP Reminder',
    emptyTitle: 'Track your annual PAP checkup',
    emptyDesc:
      'Auto-fills when your PAP report is uploaded to My Results, or you can set the date manually.',
    setDateBtn: 'Set last PAP date',
    changeDate: 'Edit date',
    lastPapa: 'Last PAP',
    dueTitle: 'Time for your annual PAP exam',
    dueDesc: 'A routine annual gynecological exam and PAP smear is recommended.',
    okTitle: (m) => (m <= 1 ? 'Due in about 1 month' : `Next checkup in ${m} months`),
    okDesc: (d) => `Suggested next checkup: ${d}`,
    bookBtn: 'Book PAP exam',
    addCalendarBtn: 'Calendar (.ics)',
    icsSummary: 'Annual PAP Checkup — Palmotićeva Clinic',
  },
  ru: {
    eyebrow: 'Ежегодное напоминание ПАП-теста',
    emptyTitle: 'Отметьте дату последнего ПАП-теста',
    emptyDesc:
      'Заполняется автоматически при загрузке ПАП-анализа, либо можно указать дату вручную.',
    setDateBtn: 'Указать дату ПАП-теста',
    changeDate: 'Изменить дату',
    lastPapa: 'Последний ПАП',
    dueTitle: 'Пора на ежегодный ПАП-тест',
    dueDesc: 'Рекомендуется проходить профилактический осмотр и ПАП-тест раз в год.',
    okTitle: (m) => (m <= 1 ? 'Контроль примерно через месяц' : `Следующий контроль через ${m} мес.`),
    okDesc: (d) => `Рекомендуемая дата: ${d}`,
    bookBtn: 'Записаться на ПАП-тест',
    addCalendarBtn: 'В календарь (.ics)',
    icsSummary: 'Ежегодный ПАП-тест — клиника «Палмотичева»',
  },
};

function resolveDate(raw: any): Date | null {
  if (!raw) return null;
  if (raw instanceof Date && !isNaN(raw.getTime())) return raw;
  if (typeof raw?.toDate === 'function') {
    const d = raw.toDate();
    return isNaN(d.getTime()) ? null : d;
  }
  const parsed = new Date(raw);
  return isNaN(parsed.getTime()) ? null : parsed;
}

export function PapaReminderCard() {
  const { user, userProfile } = useAuth();
  const { language } = useLanguage();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [localDate, setLocalDate] = useState<Date | null>(null);
  const [saving, setSaving] = useState(false);

  const langKey: LanguageCode = language in PAPA_COPY ? language : 'se-lat';
  const copy = PAPA_COPY[langKey];
  const locale = localeMap[langKey];
  const today = useMemo(() => getTodayBelgrade(), []);

  const lastPapaDate = localDate || resolveDate(userProfile?.lastPapaDate);

  const handleSelectDate = async (picked: Date | undefined) => {
    if (!picked || !user) return;
    const normalized = fromPickerDate(picked);
    setLocalDate(normalized);
    setPickerOpen(false);
    setSaving(true);
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        lastPapaDate: Timestamp.fromDate(normalized),
      });
      logAnalyticsEvent('papa_date_updated', { source: 'manual', language: langKey });
    } catch (err) {
      console.error('Failed to update lastPapaDate:', err);
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadIcs = (targetDate: Date) => {
    const startCompact = format(targetDate, 'yyyyMMdd');
    const nextDay = new Date(targetDate.getTime() + 86_400_000);
    const endCompact = format(nextDay, 'yyyyMMdd');
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Palmotićeva//Palm +//EN',
      'BEGIN:VEVENT',
      `UID:papa-${startCompact}@palmoticeva.com`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${startCompact}`,
      `DTEND;VALUE=DATE:${endCompact}`,
      `SUMMARY:${copy.icsSummary}`,
      'LOCATION:Palmotićeva 33, Beograd',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'palmoticeva_papa_podsetnik.ics';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    logAnalyticsEvent('papa_reminder_ics_exported', { language: langKey });
  };

  if (!lastPapaDate) {
    return (
      <Card className="atelier-card border-0 bg-white rounded-2xl">
        <CardContent className="p-4 sm:p-5 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-[#EAF3F8] text-[#007A82] flex items-center justify-center shrink-0">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#007A82]">
                {copy.eyebrow}
              </span>
              <h3 className="font-headline text-sm sm:text-base font-bold text-[#003561] mt-0.5">
                {copy.emptyTitle}
              </h3>
              <p className="text-xs text-[#4a5b6d] mt-0.5 leading-relaxed">{copy.emptyDesc}</p>
              <div className="mt-3">
                <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
                  <PopoverTrigger asChild>
                    <Button size="sm" variant="outline" className="h-9 rounded-xl text-xs">
                      <CalendarCheck2 className="h-3.5 w-3.5 mr-1.5 text-[#007A82]" />
                      {copy.setDateBtn}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      mode="single"
                      selected={undefined}
                      onSelect={handleSelectDate}
                      disabled={(d) => diffCalendarDays(fromPickerDate(d), today) > 0}
                      locale={locale}
                      weekStartsOn={1}
                      initialFocus
                    />
                  </PopoverContent>
                </Popover>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  const nextDueDate = addMonths(lastPapaDate, 12);
  const monthsElapsed = Math.max(0, differenceInMonths(today, lastPapaDate));
  const monthsRemaining = Math.max(0, 12 - monthsElapsed);
  const isDueSoon = monthsElapsed >= 10;

  return (
    <Card
      className={`atelier-card border-0 rounded-2xl ${
        isDueSoon ? 'bg-[#FDF4D7] ring-1 ring-[#F2C94C]/60' : 'bg-white'
      }`}
    >
      <CardContent className="p-4 sm:p-5 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
                isDueSoon ? 'bg-[#F2C94C] text-[#003561]' : 'bg-[#00A3AD]/15 text-[#007A82]'
              }`}
            >
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#007A82]">
                {copy.eyebrow} · {copy.lastPapa}: {format(lastPapaDate, 'dd.MM.yyyy.')}
              </span>
              <h3 className="font-headline text-sm sm:text-base font-bold text-[#003561] mt-0.5">
                {isDueSoon ? copy.dueTitle : copy.okTitle(monthsRemaining)}
              </h3>
              <p className="text-xs text-[#4a5b6d] mt-0.5 leading-relaxed">
                {isDueSoon
                  ? copy.dueDesc
                  : copy.okDesc(format(nextDueDate, 'd. MMM yyyy.', { locale }))}
              </p>
            </div>
          </div>

          <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                disabled={saving}
                aria-label={copy.changeDate}
                className="text-[#4a5b6d] hover:text-[#003561] p-1.5 rounded-lg hover:bg-black/5 shrink-0"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="end">
              <Calendar
                mode="single"
                selected={lastPapaDate}
                onSelect={handleSelectDate}
                disabled={(d) => diffCalendarDays(fromPickerDate(d), today) > 0}
                locale={locale}
                weekStartsOn={1}
                initialFocus
              />
            </PopoverContent>
          </Popover>
        </div>

        <div className="flex flex-wrap gap-2">
          {isDueSoon ? (
            <Button asChild size="sm" className="h-9 rounded-xl text-xs">
              <Link
                href={`/${language}/appointments?usluga=${encodeURIComponent('Brisevi / PAPA')}`}
                className="no-underline"
              >
                <CalendarPlus className="h-3.5 w-3.5 mr-1.5" />
                {copy.bookBtn}
              </Link>
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => handleDownloadIcs(nextDueDate)}
              className="h-9 rounded-xl text-xs"
            >
              <CalendarCheck2 className="h-3.5 w-3.5 mr-1.5 text-[#007A82]" />
              {copy.addCalendarBtn}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
