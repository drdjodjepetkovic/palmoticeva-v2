"use client";

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { enUS, sr, srLatn, ru, type Locale } from 'date-fns/locale';
import {
  Stethoscope,
  Printer,
  Copy,
  Check,
  MessageCircle,
  FileDown,
  Share2,
  Loader2,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/use-auth';
import { useToast } from '@/hooks/use-toast';
import { useEventBus } from '@/context/event-bus-context';
import { UserEventType } from '@/lib/events';
import { isIosStandalonePwa, logAnalyticsEvent } from '@/lib/firebase/client';
import { useModalBackHandler } from '@/hooks/use-modal-back-handler';
import type { Cycle, DailyEvent } from '@/types/user';
import type { LanguageCode } from '@/types/content';
import {
  diffCalendarDays,
  getCycleDisplayMeta,
  getTodayBelgrade,
  safeToDate,
  toBelgradeDateKey,
  toCalendarDate,
} from '@/lib/cycle-utils';
import {
  canSharePdfFile,
  downloadPdfBlob,
  generateCyclePdfReport,
} from '@/lib/calendar/cycle-pdf-report';

const CLINIC_WHATSAPP_NUMBER = '381693226040';

const localeMap: Record<LanguageCode, Locale> = {
  en: enUS,
  'se-lat': srLatn,
  se: sr,
  ru: ru,
};

const SYMPTOM_LABELS: Record<LanguageCode, Record<string, string>> = {
  'se-lat': {
    pain: 'Bolovi',
    spotting: 'Tačkasto krvarenje',
    intercourse: 'Odnos',
    mood: 'Promene raspoloženja',
    hotFlashes: 'Valunzi',
    insomnia: 'Nesanica',
    routineCheckup: 'Redovan pregled',
    problemCheckup: 'Pregled zbog tegoba',
  },
  se: {
    pain: 'Болови',
    spotting: 'Тачкасто крварење',
    intercourse: 'Однос',
    mood: 'Промене расположења',
    hotFlashes: 'Валунзи',
    insomnia: 'Несаница',
    routineCheckup: 'Редован преглед',
    problemCheckup: 'Преглед због тегоба',
  },
  en: {
    pain: 'Pain',
    spotting: 'Spotting',
    intercourse: 'Intercourse',
    mood: 'Mood shifts',
    hotFlashes: 'Hot flashes',
    insomnia: 'Insomnia',
    routineCheckup: 'Routine checkup',
    problemCheckup: 'Symptom visit',
  },
  ru: {
    pain: 'Боли',
    spotting: 'Мажущие выделения',
    intercourse: 'Контакт',
    mood: 'Смена настроения',
    hotFlashes: 'Приливы',
    insomnia: 'Бессонница',
    routineCheckup: 'Плановый осмотр',
    problemCheckup: 'Внеплановый осмотр',
  },
};

const REPORT_COPY: Record<
  LanguageCode,
  {
    triggerTitle: string;
    triggerSubtitle: string;
    dialogTitle: string;
    dialogDesc: string;
    patient: string;
    dateLabel: string;
    lastPeriod: string;
    lastPapa: string;
    avgCycle: string;
    avgPeriod: string;
    lastCyclesHeading: string;
    symptomsHeading: string;
    noSymptoms: string;
    downloadPdf: string;
    sharePdf: string;
    generatingPdf: string;
    pdfDownloadedTitle: string;
    pdfDownloadedDesc: string;
    pdfShareFallbackTitle: string;
    pdfShareFallbackDesc: string;
    pdfErrorTitle: string;
    pdfErrorDesc: string;
    sendWhatsApp: string;
    whatsAppDisclaimer: string;
    printPdf: string;
    copyText: string;
    copied: string;
    copyFailedTitle: string;
    copyFailedDesc: string;
    daysUnit: string;
    ongoing: string;
    trackingGap: string;
    shortGapNote: string;
    estimatedNote: string;
    sentWinkTip: string;
  }
> = {
  'se-lat': {
    triggerTitle: 'Pošalji kalendar svom ginekologu',
    triggerSubtitle: 'Pregled poslednjih 6 ciklusa i simptoma za ordinaciju',
    dialogTitle: 'Izveštaj ciklusa za ginekologa',
    dialogDesc: 'Sažet klinički pregled koji možete poslati ordinaciji Palmotićeva ili sačuvati kao PDF.',
    patient: 'Pacijentkinja',
    dateLabel: 'Datum izveštaja',
    lastPeriod: 'Poslednja menstruacija',
    lastPapa: 'Poslednji PAPA test',
    avgCycle: 'Prosečan ciklus',
    avgPeriod: 'Trajanje krvarenja',
    lastCyclesHeading: 'Poslednjih 6 ciklusa',
    symptomsHeading: 'Zabeleženi simptomi (poslednjih 90 dana)',
    noSymptoms: 'Nema posebno zabeleženih simptoma.',
    downloadPdf: 'Preuzmi PDF izveštaj (6 ciklusa)',
    sharePdf: 'Podeli PDF (WhatsApp / Viber)',
    generatingPdf: 'Pripremam PDF izveštaj...',
    pdfDownloadedTitle: 'PDF izveštaj je preuzet',
    pdfDownloadedDesc: 'Izveštaj je sačuvan na vaš uređaj i spreman za ginekologa.',
    pdfShareFallbackTitle: 'PDF izveštaj je preuzet',
    pdfShareFallbackDesc: 'Ovaj pregledač ne podržava direktno deljenje fajla — preuzeti PDF možete priložiti u WhatsApp ili Viber poruci.',
    pdfErrorTitle: 'Greška pri kreiranju PDF-a',
    pdfErrorDesc: 'Pokušajte ponovo ili koristite opciju Štampaj / kopiraj tekst.',
    sendWhatsApp: 'Pošalji tekstualni izveštaj na WhatsApp',
    whatsAppDisclaimer:
      'WhatsApp broj (+381 69 322 60 40) služi isključivo za slanje izveštaja kalendara doktoru — ne služi za zakazivanje termina.',
    printPdf: 'Štampaj / PDF',
    copyText: 'Kopiraj tekst',
    copied: 'Kopirano!',
    copyFailedTitle: 'Kopiranje nije uspelo',
    copyFailedDesc: 'Izaberite i kopirajte izveštaj ručno ili koristite dugme Štampaj / PDF.',
    daysUnit: 'dana',
    ongoing: 'u toku',
    trackingGap: 'pauza u unosu',
    shortGapNote: 'kratak razmak',
    estimatedNote: 'Datumi sa oznakom ~ su procena na osnovu prosečnog trajanja jer kraj nije ručno unet.',
    sentWinkTip: 'Izveštaj je spreman za doktora!',
  },
  se: {
    triggerTitle: 'Пошаљи календар свом гинекологу',
    triggerSubtitle: 'Преглед последњих 6 циклуса и симптома за ординацију',
    dialogTitle: 'Извештај циклуса за гинеколога',
    dialogDesc: 'Сажет клинички преглед који можете послати ординацији Палмотићева или сачувати као ПДФ.',
    patient: 'Пацијенткиња',
    dateLabel: 'Датум извештаја',
    lastPeriod: 'Последња менструација',
    lastPapa: 'Последњи ПАПА тест',
    avgCycle: 'Просечан циклус',
    avgPeriod: 'Трајање крварења',
    lastCyclesHeading: 'Последњих 6 циклуса',
    symptomsHeading: 'Забележени симптоми (последњих 90 дана)',
    noSymptoms: 'Нема посебно забележених симптома.',
    downloadPdf: 'Преузми PDF извештај (6 циклуса)',
    sharePdf: 'Подели PDF (WhatsApp / Viber)',
    generatingPdf: 'Припремам PDF извештај...',
    pdfDownloadedTitle: 'PDF извештај је преузет',
    pdfDownloadedDesc: 'Извештај је сачуван на ваш уређај и спреман за гинеколога.',
    pdfShareFallbackTitle: 'PDF извештај је преузет',
    pdfShareFallbackDesc: 'Овај прегледач не подржава директно дељење фајла — преузети PDF можете приложити у WhatsApp или Viber поруци.',
    pdfErrorTitle: 'Грешка при креирању PDF-а',
    pdfErrorDesc: 'Покушајте поново или користите опцију Штампај / копирај текст.',
    sendWhatsApp: 'Пошаљи текстуални извештај на WhatsApp',
    whatsAppDisclaimer:
      'WhatsApp број (+381 69 322 60 40) служи искључиво за слање извештаја календара доктору — не служи за заказивање термина.',
    printPdf: 'Штампај / ПДФ',
    copyText: 'Копирај текст',
    copied: 'Копирано!',
    copyFailedTitle: 'Копирање није успело',
    copyFailedDesc: 'Изаберите и копирајте извештај ручно или користите дугме Штампај / ПДФ.',
    daysUnit: 'дана',
    ongoing: 'у току',
    trackingGap: 'пауза у уносу',
    shortGapNote: 'кратак размак',
    estimatedNote: 'Датуми са ознаком ~ су процена на основу просечног трајања јер крај није ручно унет.',
    sentWinkTip: 'Извештај је спреман за доктора!',
  },
  en: {
    triggerTitle: 'Send calendar to your gynecologist',
    triggerSubtitle: 'Last 6 cycles & symptoms clinical summary',
    dialogTitle: 'Cycle Summary for Gynecologist',
    dialogDesc: 'Concise overview you can send to Palmotićeva clinic or save as PDF.',
    patient: 'Patient',
    dateLabel: 'Report date',
    lastPeriod: 'Last period (LMP)',
    lastPapa: 'Last PAP test',
    avgCycle: 'Average cycle',
    avgPeriod: 'Bleeding duration',
    lastCyclesHeading: 'Last 6 cycles',
    symptomsHeading: 'Logged symptoms (last 90 days)',
    noSymptoms: 'No specific symptoms logged.',
    downloadPdf: 'Download PDF report (6 cycles)',
    sharePdf: 'Share PDF (WhatsApp / Viber)',
    generatingPdf: 'Generating PDF report...',
    pdfDownloadedTitle: 'PDF report downloaded',
    pdfDownloadedDesc: 'Your clinical summary is saved and ready for your doctor.',
    pdfShareFallbackTitle: 'PDF report downloaded',
    pdfShareFallbackDesc: 'Direct file sharing is unavailable here — attach the downloaded PDF in WhatsApp or Viber.',
    pdfErrorTitle: 'Could not generate PDF',
    pdfErrorDesc: 'Please try again or use Print / Copy summary.',
    sendWhatsApp: 'Send text summary via WhatsApp',
    whatsAppDisclaimer:
      'Clinic WhatsApp (+381 69 322 60 40) is strictly for sharing cycle reports with your doctor — not for booking appointments.',
    printPdf: 'Print / PDF',
    copyText: 'Copy summary',
    copied: 'Copied!',
    copyFailedTitle: 'Could not copy automatically',
    copyFailedDesc: 'Please use Print / PDF or share via WhatsApp.',
    daysUnit: 'days',
    ongoing: 'ongoing',
    trackingGap: 'tracking gap',
    shortGapNote: 'short gap',
    estimatedNote: 'Dates marked with ~ are estimated from your average duration where no end date was logged.',
    sentWinkTip: 'Report ready for your doctor!',
  },
  ru: {
    triggerTitle: 'Отправить календарь гинекологу',
    triggerSubtitle: 'Сводка последних 6 циклов и симптомов',
    dialogTitle: 'Отчет о цикле для гинеколога',
    dialogDesc: 'Краткая клиническая сводка для клиники «Палмотичева» или сохранения в PDF.',
    patient: 'Пациентка',
    dateLabel: 'Дата отчета',
    lastPeriod: 'Последняя менструация',
    lastPapa: 'Последний ПАП-тест',
    avgCycle: 'Средний цикл',
    avgPeriod: 'Длительность',
    lastCyclesHeading: 'Последние 6 циклов',
    symptomsHeading: 'Симптомы (последние 90 дней)',
    noSymptoms: 'Особые симптомы не отмечены.',
    downloadPdf: 'Скачать PDF-отчет (6 циклов)',
    sharePdf: 'Поделиться PDF (WhatsApp / Viber)',
    generatingPdf: 'Создаю PDF-отчет...',
    pdfDownloadedTitle: 'PDF-отчет сохранен',
    pdfDownloadedDesc: 'Сводка сохранена на устройство и готова для врача.',
    pdfShareFallbackTitle: 'PDF-отчет сохранен',
    pdfShareFallbackDesc: 'Прямая отправка файла не поддерживается — прикрепите скачанный PDF в WhatsApp или Viber.',
    pdfErrorTitle: 'Не удалось создать PDF',
    pdfErrorDesc: 'Попробуйте снова или используйте Печать / Копировать текст.',
    sendWhatsApp: 'Отправить текстовый отчет в WhatsApp',
    whatsAppDisclaimer:
      'WhatsApp (+381 69 322 60 40) используется только для отчета врачу — не для записи на прием.',
    printPdf: 'Печать / PDF',
    copyText: 'Копировать текст',
    copied: 'Скопировано!',
    copyFailedTitle: 'Не удалось скопировать',
    copyFailedDesc: 'Воспользуйтесь кнопкой Печать / PDF или отправкой в WhatsApp.',
    daysUnit: 'дн.',
    ongoing: 'идет',
    trackingGap: 'пауза в записях',
    shortGapNote: 'короткий интервал',
    estimatedNote: 'Даты со знаком ~ рассчитаны по средней длительности, если окончание не отмечено вручную.',
    sentWinkTip: 'Отчет готов для врача!',
  },
};

export function GynecologistReportDialog({
  cycles,
  dailyEvents,
  avgCycleLength,
  avgPeriodLength,
  isIrregular = false,
  language,
}: {
  cycles: Cycle[];
  dailyEvents: Record<string, DailyEvent>;
  avgCycleLength: number;
  avgPeriodLength: number;
  isIrregular?: boolean;
  language: LanguageCode;
}) {
  const { user, userProfile } = useAuth();
  const { toast } = useToast();
  const { emit } = useEventBus();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pdfAction, setPdfAction] = useState<'download' | 'share' | null>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const langKey: LanguageCode = language in REPORT_COPY ? language : 'se-lat';
  const copy = REPORT_COPY[langKey];
  const locale = localeMap[langKey];
  const [today, setToday] = useState<Date>(() => getTodayBelgrade());

  useEffect(() => {
    const refreshToday = () => {
      const next = getTodayBelgrade();
      setToday((prev) => (toBelgradeDateKey(prev) === toBelgradeDateKey(next) ? prev : next));
    };

    if (open) {
      refreshToday();
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshToday();
      }
    };

    window.addEventListener('focus', refreshToday);
    window.addEventListener('pageshow', refreshToday);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshToday();
      }
    }, 60_000);

    return () => {
      window.removeEventListener('focus', refreshToday);
      window.removeEventListener('pageshow', refreshToday);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.clearInterval(intervalId);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      document.body.classList.add('printing-clinical-report');
    } else {
      document.body.classList.remove('printing-clinical-report');
    }
    return () => {
      document.body.classList.remove('printing-clinical-report');
    };
  }, [open]);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    };
  }, []);

  const patientName = userProfile?.displayName || user?.displayName || '—';

  const lastPapaDate = useMemo(() => {
    const parsed = safeToDate(userProfile?.lastPapaDate);
    return parsed ? toCalendarDate(parsed) : null;
  }, [userProfile?.lastPapaDate]);

  const summary = useMemo(() => {
    const regularAsc = cycles
      .filter((c) => c.type === 'regular')
      .slice()
      .sort((a, b) => diffCalendarDays(a.startDate, b.startDate));

    const rows = regularAsc
      .map((cycle, idx) => {
        const next = regularAsc[idx + 1];
        const meta = getCycleDisplayMeta(cycle, next, avgPeriodLength, today);
        const endFormatted = meta.isActuallyOngoing
          ? copy.ongoing
          : meta.effectiveEndDate
          ? `${meta.isEstimatedEnd ? '~' : ''}${format(meta.effectiveEndDate, 'dd.MM.yyyy.')}`
          : copy.ongoing;

        let intervalLabel = '';
        if (meta.intervalStatus === 'tracking_gap') {
          intervalLabel = copy.trackingGap;
        } else if (meta.intervalStatus === 'short_gap' && meta.intervalDays !== null) {
          intervalLabel = `${meta.intervalDays} ${copy.daysUnit} (${copy.shortGapNote})`;
        } else if (meta.intervalDays !== null) {
          intervalLabel = `${meta.intervalDays} ${copy.daysUnit}`;
        }

        const bleedLabel = meta.isActuallyOngoing
          ? langKey === 'en'
            ? `Day ${meta.bleedingDays}`
            : langKey === 'ru'
            ? `${meta.bleedingDays}-й день`
            : langKey === 'se'
            ? `${meta.bleedingDays}. дан`
            : `${meta.bleedingDays}. dan`
          : `${meta.isEstimatedEnd ? '~' : ''}${meta.bleedingDays}${
              langKey === 'ru' ? ' д.' : langKey === 'se' ? 'д' : 'd'
            }`;

        return {
          id: cycle.id,
          startFormatted: format(cycle.startDate, 'dd.MM.yyyy.'),
          endFormatted,
          bleedLabel,
          intervalLabel,
          isEstimatedEnd: meta.isEstimatedEnd,
          isWarning: meta.intervalStatus === 'short_gap',
        };
      })
      .reverse()
      .slice(0, 6);

    const hasAnyEstimated = rows.some((r) => r.isEstimatedEnd);
    const lastPeriodDateStr = rows[0]?.startFormatted || '—';

    // Aggregate symptoms logged in last 90 days (excluding future dates)
    const symptomCounts: Record<string, number> = {};
    const labels = SYMPTOM_LABELS[langKey];
    Object.values(dailyEvents || {}).forEach((ev) => {
      if (!ev?.date) return;
      const evDate = new Date(`${ev.date}T12:00:00Z`);
      if (isNaN(evDate.getTime())) return;
      const ageDays = diffCalendarDays(today, evDate);
      if (ageDays < 0 || ageDays > 90) return;
      Object.entries(ev).forEach(([key, val]) => {
        if (val === true && key !== 'id' && key !== 'date' && labels[key]) {
          symptomCounts[labels[key]] = (symptomCounts[labels[key]] || 0) + 1;
        }
      });
    });

    const symptomSummary = Object.entries(symptomCounts).map(
      ([label, count]) => `${label} (${count}×)`
    );

    return { rows, lastPeriodDateStr, symptomSummary, hasAnyEstimated };
  }, [cycles, dailyEvents, avgPeriodLength, langKey, today, copy]);

  const plainTextReport = useMemo(() => {
    const lines = [
      `PALMOTIĆEVA + | ${copy.dialogTitle}`,
      `${copy.patient}: ${patientName}`,
      `${copy.dateLabel}: ${format(today, 'dd.MM.yyyy.')}`,
      `---`,
      `${copy.lastPeriod}: ${summary.lastPeriodDateStr}`,
      `${copy.avgCycle}: ${avgCycleLength} ${copy.daysUnit}`,
      `${copy.avgPeriod}: ${avgPeriodLength} ${copy.daysUnit}`,
      ``,
      `${copy.lastCyclesHeading}:`,
      ...summary.rows.map(
        (r) =>
          `• ${r.startFormatted} – ${r.endFormatted} (${r.bleedLabel})${
            r.intervalLabel ? ` | ${r.intervalLabel}` : ''
          }`
      ),
      ``,
      `${copy.symptomsHeading}: ${
        summary.symptomSummary.length > 0 ? summary.symptomSummary.join(', ') : copy.noSymptoms
      }`,
      ...(summary.hasAnyEstimated ? ['', copy.estimatedNote] : []),
    ];
    return lines.join('\n');
  }, [copy, patientName, today, summary, avgCycleLength, avgPeriodLength]);

  const buildPdfPayload = () => {
    const currentToday = getTodayBelgrade();
    setToday((prev) =>
      toBelgradeDateKey(prev) === toBelgradeDateKey(currentToday) ? prev : currentToday
    );
    return generateCyclePdfReport({
      patientName,
      cycles,
      dailyEvents,
      avgCycleLength,
      avgPeriodLength,
      isIrregular,
      lastPapaDate,
      language: langKey,
      today: currentToday,
    });
  };

  const handleDownloadPdf = async () => {
    if (pdfAction) return;
    setPdfAction('download');
    try {
      const { blob, fileName } = await buildPdfPayload();
      downloadPdfBlob(blob, fileName);
      logAnalyticsEvent('gynecologist_report_shared', {
        method: 'pdf_download',
        language: langKey,
      });
      emit(UserEventType.MascotReact, { mood: 'wink', tip: copy.sentWinkTip, durationMs: 4000 });
      toast({
        title: copy.pdfDownloadedTitle,
        description: copy.pdfDownloadedDesc,
      });
    } catch (err) {
      console.error('Failed to generate cycle PDF:', err);
      toast({
        variant: 'destructive',
        title: copy.pdfErrorTitle,
        description: copy.pdfErrorDesc,
      });
    } finally {
      setPdfAction(null);
    }
  };

  const handleSharePdf = async () => {
    if (pdfAction) return;
    setPdfAction('share');
    try {
      const { blob, file, fileName } = await buildPdfPayload();
      if (canSharePdfFile(file)) {
        try {
          await navigator.share({
            files: [file],
            title: `Palmotićeva + | ${copy.dialogTitle}`,
            text: `${copy.dialogTitle} — ${patientName}`,
          });
          logAnalyticsEvent('gynecologist_report_shared', {
            method: 'pdf_share',
            language: langKey,
          });
          emit(UserEventType.MascotReact, {
            mood: 'wink',
            tip: copy.sentWinkTip,
            durationMs: 4000,
          });
          return;
        } catch (shareErr: any) {
          if (shareErr?.name === 'AbortError') {
            return;
          }
          // Fall back to clean download if native share failed unexpectedly
        }
      }

      downloadPdfBlob(blob, fileName);
      logAnalyticsEvent('gynecologist_report_shared', {
        method: 'pdf_share_fallback_download',
        language: langKey,
      });
      emit(UserEventType.MascotReact, { mood: 'wink', tip: copy.sentWinkTip, durationMs: 4000 });
      toast({
        title: copy.pdfShareFallbackTitle,
        description: copy.pdfShareFallbackDesc,
      });
    } catch (err) {
      console.error('Failed to share cycle PDF:', err);
      toast({
        variant: 'destructive',
        title: copy.pdfErrorTitle,
        description: copy.pdfErrorDesc,
      });
    } finally {
      setPdfAction(null);
    }
  };

  const handleSendWhatsApp = () => {
    logAnalyticsEvent('gynecologist_report_shared', { method: 'whatsapp', language: langKey });
    emit(UserEventType.MascotReact, { mood: 'wink', tip: copy.sentWinkTip, durationMs: 4000 });
    const url = `https://wa.me/${CLINIC_WHATSAPP_NUMBER}?text=${encodeURIComponent(plainTextReport)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleCopy = async () => {
    let success = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(plainTextReport);
        success = true;
      }
    } catch {
      success = false;
    }

    if (!success) {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = plainTextReport;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        success = document.execCommand('copy');
        document.body.removeChild(textarea);
      } catch {
        success = false;
      }
    }

    if (success) {
      setCopied(true);
      logAnalyticsEvent('gynecologist_report_shared', { method: 'copy', language: langKey });
      emit(UserEventType.MascotReact, { mood: 'wink', tip: copy.sentWinkTip, durationMs: 3500 });
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => setCopied(false), 2500);
    } else {
      toast({
        variant: 'destructive',
        title: copy.copyFailedTitle,
        description: copy.copyFailedDesc,
      });
    }
  };

  const handlePrint = async () => {
    logAnalyticsEvent('gynecologist_report_shared', { method: 'print', language: langKey });
    // In iOS Standalone PWA, window.print() is frequently unavailable or freezes;
    // prefer native iOS Share sheet when running in standalone mode on iOS.
    if (isIosStandalonePwa() && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Palmotićeva + | ${copy.dialogTitle}`,
          text: plainTextReport,
        });
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }
    document.body.classList.add('printing-clinical-report');
    window.print();
  };

  useModalBackHandler(open, () => setOpen(false), 'gynecologist-report');

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="w-full atelier-card border-0 rounded-2xl p-4 sm:p-5 bg-[#003561] text-white text-left flex items-center justify-between gap-3.5 hover:bg-[#004175] transition-colors shadow-[0_12px_28px_rgba(0,53,97,0.22)]"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="h-11 w-11 rounded-xl bg-[#F2C94C] text-[#003561] flex items-center justify-center shrink-0">
              <Stethoscope className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="font-headline text-base sm:text-lg font-normal text-white leading-snug">
                {copy.triggerTitle}
              </p>
              <p className="text-xs text-white/75 mt-0.5 line-clamp-1">{copy.triggerSubtitle}</p>
            </div>
          </div>
          <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-[#F2C94C] shrink-0">
            PDF / WA
          </span>
        </button>
      </DialogTrigger>

      <DialogContent className="printable-clinical-report max-w-lg w-[calc(100vw-1.5rem)] max-h-[85dvh] overflow-y-auto rounded-2xl border-0 p-5 sm:p-6">
        <DialogHeader className="text-left">
          <DialogTitle className="font-headline text-xl font-normal text-[#003561]">
            {copy.dialogTitle}
          </DialogTitle>
          <DialogDescription className="text-xs sm:text-sm text-[#42474f]">
            {copy.dialogDesc}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="rounded-xl bg-[#EAF3F8]/80 p-3.5 grid grid-cols-2 gap-3 text-xs sm:text-sm">
            <div>
              <p className="text-[11px] text-[#42474f]">{copy.patient}</p>
              <p className="font-semibold text-[#003561] truncate">{patientName}</p>
            </div>
            <div>
              <p className="text-[11px] text-[#42474f]">{copy.dateLabel}</p>
              <p className="font-semibold text-[#003561]">
                {format(today, 'd. MMM yyyy.', { locale })}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#42474f]">{copy.lastPeriod}</p>
              <p className="font-semibold text-[#003561]">{summary.lastPeriodDateStr}</p>
            </div>
            <div>
              <p className="text-[11px] text-[#42474f]">
                {copy.avgCycle} / {copy.avgPeriod}
              </p>
              <p className="font-semibold text-[#003561]">
                {avgCycleLength} {copy.daysUnit} · {avgPeriodLength} {copy.daysUnit}
              </p>
            </div>
            {lastPapaDate && (
              <div className="col-span-2 pt-1.5 border-t border-[#003561]/10 flex items-center justify-between gap-2">
                <p className="text-[11px] text-[#42474f]">{copy.lastPapa}</p>
                <p className="font-semibold text-[#007A82]">
                  {format(lastPapaDate, 'dd.MM.yyyy.')}
                </p>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#003561]">
              {copy.lastCyclesHeading}
            </h4>
            <div className="rounded-xl border border-[#003561]/10 divide-y divide-[#003561]/8 text-xs sm:text-sm">
              {summary.rows.map((r) => (
                <div key={r.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <span className="font-medium text-[#003561]">
                    {r.startFormatted} – {r.endFormatted}
                  </span>
                  <span
                    className={
                      r.isWarning
                        ? 'text-xs text-[#C86D6D] font-medium whitespace-nowrap'
                        : 'text-xs text-[#42474f] whitespace-nowrap'
                    }
                  >
                    {r.bleedLabel}
                    {r.intervalLabel ? ` · ${r.intervalLabel}` : ''}
                  </span>
                </div>
              ))}
            </div>
            {summary.hasAnyEstimated && (
              <p className="text-[11px] text-[#42474f] leading-snug">{copy.estimatedNote}</p>
            )}
          </div>

          <div className="rounded-xl bg-[#FDF4D7]/70 p-3.5 text-xs sm:text-sm">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#003561] mb-1">
              {copy.symptomsHeading}
            </p>
            <p className="text-[#42474f]">
              {summary.symptomSummary.length > 0
                ? summary.symptomSummary.join(', ')
                : copy.noSymptoms}
            </p>
          </div>

          <div className="space-y-2.5 pt-1 print:hidden">
            <Button
              type="button"
              disabled={pdfAction !== null}
              onClick={handleDownloadPdf}
              className="w-full h-11 rounded-xl bg-[#003561] hover:bg-[#004175] text-white font-semibold shadow-sm"
            >
              {pdfAction === 'download' ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin text-[#F2C94C]" />
              ) : (
                <FileDown className="h-4 w-4 mr-2 text-[#F2C94C]" />
              )}
              {pdfAction === 'download' ? copy.generatingPdf : copy.downloadPdf}
            </Button>

            <Button
              type="button"
              disabled={pdfAction !== null}
              onClick={handleSharePdf}
              className="w-full h-11 rounded-xl bg-[#F2C94C] hover:bg-[#e5bc3d] text-[#003561] font-semibold shadow-sm"
            >
              {pdfAction === 'share' ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin text-[#003561]" />
              ) : (
                <Share2 className="h-4 w-4 mr-2 text-[#003561]" />
              )}
              {pdfAction === 'share' ? copy.generatingPdf : copy.sharePdf}
            </Button>

            <div className="pt-1.5 border-t border-[#003561]/10 space-y-2">
              <Button
                type="button"
                variant="outline"
                onClick={handleSendWhatsApp}
                className="w-full h-10 rounded-xl border-[#003561]/25 text-[#003561] hover:bg-[#EAF3F8] font-semibold"
              >
                <MessageCircle className="h-4 w-4 mr-2 text-[#007A82]" />
                {copy.sendWhatsApp}
              </Button>
              <p className="text-[11px] text-[#42474f] text-center leading-snug px-2">
                {copy.whatsAppDisclaimer}
              </p>

              <div className="grid grid-cols-2 gap-2.5 pt-0.5">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handlePrint}
                  className="h-10 rounded-xl border-[#003561]/20 text-[#003561]"
                >
                  <Printer className="h-4 w-4 mr-1.5" />
                  {copy.printPdf}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleCopy}
                  className="h-10 rounded-xl border-[#003561]/20 text-[#003561]"
                >
                  {copied ? (
                    <>
                      <Check className="h-4 w-4 mr-1.5 text-[#00A3AD]" />
                      {copy.copied}
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4 mr-1.5" />
                      {copy.copyText}
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
