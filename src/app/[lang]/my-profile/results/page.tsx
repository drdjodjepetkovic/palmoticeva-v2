"use client";

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/hooks/use-auth';
import { useLanguage } from '@/context/language-context';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useContent } from '@/hooks/use-content';
import { MyProfileSidebarNav } from '@/components/layout/my-profile-sidebar-nav';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  FileText,
  Files,
  Loader2,
  Download,
  Share2,
  Lock,
  CheckCircle2,
  MessageCircle,
  ArrowRight,
  ExternalLink,
  LogIn,
  Stethoscope,
  Pill,
  CalendarClock,
  CalendarPlus,
} from 'lucide-react';
import { db, isConfigured, logAnalyticsEvent, signInWithGoogle, storage } from '@/lib/firebase/client';
import { getBlob, getDownloadURL, getMetadata, listAll, ref } from 'firebase/storage';
import { arrayUnion, collection, doc, getDocs, orderBy, query, updateDoc } from 'firebase/firestore';
import type { ResultNote } from '@/types/user';
import { Button } from '@/components/ui/button';
import { format } from 'date-fns';
import { requestVerification } from '@/lib/actions/admin-actions';
import { useToast } from '@/hooks/use-toast';
import { PapaReminderCard } from '@/components/profile/papa-reminder-card';
import { EmailLinkSignIn } from '@/components/auth/email-link-signin';
import { LinkClinicEmailCard } from '@/components/auth/link-clinic-email-card';
import type { LanguageCode } from '@/types/content';
import { toBelgradeDateKey } from '@/lib/cycle-utils';
import {
  downloadFollowUpIcs,
  extractBelgradeDateKeyFromIso,
  getNextTherapyStartDateKey,
} from '@/lib/results/ics-export';

const CLINIC_WHATSAPP_VERIFY = '381693226040';

const contentIds = [
  'results_description',
  'results_no_results_title',
  'results_no_results_desc',
];

const RESULTS_PAGE_TITLE: Record<LanguageCode, string> = {
  'se-lat': 'Moji nalazi',
  se: 'Моји налази',
  en: 'My Results',
  ru: 'Мои результаты',
};

export type ResultCategory = 'all' | 'papa' | 'ultrazvuk' | 'brisevi' | 'hp' | 'ostalo';

type UserFile = {
  name: string;
  fullPath: string;
  url: string;
  size: number;
  updatedAt: string;
  category: Exclude<ResultCategory, 'all'>;
};

type VisitPackage = {
  id: string;
  sortTime: number;
  dateKey: string;
  dateLabel: string;
  files: UserFile[];
  notes: ResultNote[];
};

const CATEGORY_LABELS: Record<LanguageCode, Record<ResultCategory, string>> = {
  'se-lat': {
    all: 'Svi nalazi',
    papa: 'PAPA',
    ultrazvuk: 'Ultrazvuk',
    brisevi: 'Brisevi / PCR',
    hp: 'HP nalaz',
    ostalo: 'Ostalo',
  },
  se: {
    all: 'Сви налази',
    papa: 'ПАПА',
    ultrazvuk: 'Ултразвук',
    brisevi: 'Брисеви / PCR',
    hp: 'ХП налаз',
    ostalo: 'Остало',
  },
  en: {
    all: 'All reports',
    papa: 'PAP test',
    ultrazvuk: 'Ultrasound',
    brisevi: 'Swabs / PCR',
    hp: 'Biopsy (HP)',
    ostalo: 'Other',
  },
  ru: {
    all: 'Все анализы',
    papa: 'ПАП-тест',
    ultrazvuk: 'УЗИ',
    brisevi: 'Мазки / ПЦР',
    hp: 'Гистология',
    ostalo: 'Другое',
  },
};

const LOCK_COPY: Record<
  LanguageCode,
  {
    title: string;
    desc: string;
    btnRequest: string;
    pendingTitle: string;
    pendingDesc: string;
    waBtn: string;
    waDisclaimer: string;
    newBadge: string;
    openBtn: string;
    shareDownloadedTitle: string;
    shareDownloadedDesc: string;
    downloadAria: string;
    shareAria: string;
    visitPackageTitle: string;
    visitPackageCount: (count: number) => string;
    signInBtn: string;
    errorTitle: string;
    fetchErrorPrefix: string;
    verifyErrorFallback: string;
    waVerifyText: (name: string, phone: string, email: string) => string;
  }
> = {
  'se-lat': {
    title: 'Nalazi su zaštićeni i dostupni verifikovanim pacijentkinjama',
    desc: 'Pošaljite zahtev za verifikaciju profila kako bismo bezbedno povezali Vaš nalog sa kartotekom ordinacije Palmotićeva.',
    btnRequest: 'Zatraži verifikaciju profila',
    pendingTitle: 'Zahtev za verifikaciju je u obradi',
    pendingDesc: 'Naš tim će proveriti Vaše podatke i ubrzo otključati pristup Vašim PDF nalazima.',
    waBtn: 'Brza potvrda broja putem WhatsApp-a',
    waDisclaimer: 'WhatsApp služi isključivo za brzu proveru identiteta pacijentkinje — ne za zakazivanje.',
    newBadge: 'NOVO',
    openBtn: 'Otvori',
    shareDownloadedTitle: 'PDF nalaz je preuzet',
    shareDownloadedDesc: 'Radi zaštite privatnosti, fajl je preuzet na Vaš uređaj — možete ga bezbedno poslati kao PDF prilog.',
    downloadAria: 'Preuzmi PDF nalaz',
    shareAria: 'Podeli nalaz',
    visitPackageTitle: 'Paket posete',
    visitPackageCount: (n) => (n === 1 ? '1 PDF nalaz' : `${n} PDF nalaza`),
    signInBtn: 'Prijavi se Google nalogom',
    errorTitle: 'Greška',
    fetchErrorPrefix: 'Greška prilikom preuzimanja fajlova:',
    verifyErrorFallback: 'Greška prilikom slanja zahteva.',
    waVerifyText: (name, phone, email) =>
      `Poštovani, molim za verifikaciju mog Palm + profila za pristup nalazima.\nIme: ${name}\nTelefon: ${phone || '—'}\nEmail: ${email}`,
  },
  se: {
    title: 'Налази су заштићени и доступни верификованим пацијенткињама',
    desc: 'Пошаљите захтев за верификацију профила како бисмо повезали Ваш налог са картотеком ординације.',
    btnRequest: 'Затражи верификацију профила',
    pendingTitle: 'Захтев за верификацију је у обради',
    pendingDesc: 'Наш тим ће проверити Ваше податке и убрзо откључати приступ ПДФ налазима.',
    waBtn: 'Брза потврда броја путем WhatsApp-а',
    waDisclaimer: 'WhatsApp служи искључиво за проверу идентитета — не за заказивање.',
    newBadge: 'НОВО',
    openBtn: 'Отвори',
    shareDownloadedTitle: 'ПДФ налаз је преузет',
    shareDownloadedDesc: 'Ради заштите приватности, фајл је преузет на Ваш уређај — можете га безбедно послати као ПДФ прилог.',
    downloadAria: 'Преузми ПДФ налаз',
    shareAria: 'Подели налаз',
    visitPackageTitle: 'Пакет посете',
    visitPackageCount: (n) => (n === 1 ? '1 ПДФ налаз' : `${n} ПДФ налаза`),
    signInBtn: 'Пријави се Google налогом',
    errorTitle: 'Грешка',
    fetchErrorPrefix: 'Грешка приликом преузимања фајлова:',
    verifyErrorFallback: 'Грешка приликом слања захтева.',
    waVerifyText: (name, phone, email) =>
      `Поштовани, молим за верификацију мог Palm + профила за приступ налазима.\nИме: ${name}\nТелефон: ${phone || '—'}\nЕмаил: ${email}`,
  },
  en: {
    title: 'PDF results are protected for verified patients',
    desc: 'Request profile verification so our clinic can securely connect your medical PDF reports.',
    btnRequest: 'Request profile verification',
    pendingTitle: 'Verification request pending',
    pendingDesc: 'Our clinic team will verify your details and unlock your PDF results shortly.',
    waBtn: 'Quick phone verification via WhatsApp',
    waDisclaimer: 'WhatsApp is strictly for patient verification — not for booking appointments.',
    newBadge: 'NEW',
    openBtn: 'Open',
    shareDownloadedTitle: 'PDF report downloaded',
    shareDownloadedDesc: 'For your privacy, the PDF file was saved to your device so you can safely share it as an attachment.',
    downloadAria: 'Download PDF report',
    shareAria: 'Share report',
    visitPackageTitle: 'Visit package',
    visitPackageCount: (n) => (n === 1 ? '1 PDF report' : `${n} PDF reports`),
    signInBtn: 'Sign in with Google',
    errorTitle: 'Error',
    fetchErrorPrefix: 'Error loading files:',
    verifyErrorFallback: 'Could not submit verification request.',
    waVerifyText: (name, phone, email) =>
      `Hello, please verify my Palm + profile for access to medical reports.\nName: ${name}\nPhone: ${phone || '—'}\nEmail: ${email}`,
  },
  ru: {
    title: 'Анализы доступны верифицированным пациенткам',
    desc: 'Отправьте запрос на верификацию, чтобы клиника подключила ваши PDF-результаты.',
    btnRequest: 'Запросить верификацию',
    pendingTitle: 'Запрос на верификацию в обработке',
    pendingDesc: 'Наша команда скоро подтвердит ваш профиль и откроет доступ к анализам.',
    waBtn: 'Быстрое подтверждение номера в WhatsApp',
    waDisclaimer: 'WhatsApp используется только для верификации — не для записи на прием.',
    newBadge: 'НОВОЕ',
    openBtn: 'Открыть',
    shareDownloadedTitle: 'PDF-файл сохранен',
    shareDownloadedDesc: 'Для защиты конфиденциальности файл сохранен на устройство — Вы можете безопасно отправить его как вложение.',
    downloadAria: 'Скачать PDF-анализ',
    shareAria: 'Поделиться анализом',
    visitPackageTitle: 'Пакет визита',
    visitPackageCount: (n) => (n === 1 ? '1 PDF-анализ' : `PDF-файлов: ${n}`),
    signInBtn: 'Войти через Google',
    errorTitle: 'Ошибка',
    fetchErrorPrefix: 'Ошибка загрузки файлов:',
    verifyErrorFallback: 'Не удалось отправить запрос.',
    waVerifyText: (name, phone, email) =>
      `Здравствуйте, прошу подтвердить мой профиль Palm + для доступа к анализам.\nИмя: ${name}\nТелефон: ${phone || '—'}\nEmail: ${email}`,
  },
};

function detectCategory(fileName: string, metaCategory?: string): Exclude<ResultCategory, 'all'> {
  if (
    metaCategory === 'papa' ||
    metaCategory === 'ultrazvuk' ||
    metaCategory === 'brisevi' ||
    metaCategory === 'hp' ||
    metaCategory === 'ostalo'
  ) {
    return metaCategory;
  }
  const lower = fileName.toLowerCase();
  // Check brisevi & HP before PAPA so files like "cervikalni_bris.pdf" never misclassify as PAPA
  if (/bris|pcr|mikro|hlamid|chlam|mikoplaz|myco|ureaplaz|hpv|bakter|kandid|sekret/.test(lower)) {
    return 'brisevi';
  }
  if (/\bhp\b|hp[\s_.-]|patohis|biops|histolog/.test(lower)) return 'hp';
  if (/papa|pap[\s_.-]|citolog/.test(lower)) return 'papa';
  if (/ultrazvuk|uz[\s_.-]|4d|3d|folikul|sonograf/.test(lower)) return 'ultrazvuk';
  return 'ostalo';
}

function formatBytes(bytes: number, decimals = 1) {
  if (!+bytes) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(decimals))} ${sizes[i]}`;
}

function ResultsPageSkeleton() {
  return (
    <div className="space-y-6">
      <Card className="atelier-card border-0">
        <CardHeader>
          <Skeleton className="h-6 w-48" />
        </CardHeader>
        <CardContent className="space-y-4">
          <Skeleton className="h-16 w-full rounded-xl" />
          <Skeleton className="h-16 w-full rounded-xl" />
        </CardContent>
      </Card>
    </div>
  );
}

const NOTE_COPY: Record<
  LanguageCode,
  {
    heading: string;
    therapyLabel: string;
    recsLabel: string;
    doctorNoteLabel: string;
    followUpLabel: string;
    approvedBy: string;
    appliesToLabel: string;
    standaloneNotesHeading: string;
    addToCalendarBtn: string;
    bookFollowUpBtn: string;
    followUpServiceQuery: string;
    icsFollowUpTitle: string;
    icsTherapyTitle: string;
    icsFollowUpDesc: string;
    icsTherapyDesc: string;
    icsToastTitle: string;
    icsToastDesc: string;
  }
> = {
  'se-lat': {
    heading: 'Mišljenje i preporuka lekara',
    therapyLabel: 'Propisana terapija',
    recsLabel: 'Opšte preporuke',
    doctorNoteLabel: 'Dodatna napomena lekara',
    followUpLabel: 'Zakazana kontrola',
    approvedBy: 'Ginekološka ordinacija Palmotićeva',
    appliesToLabel: 'Odnosi se na nalaze',
    standaloneNotesHeading: 'Preporuke i terapije lekara',
    addToCalendarBtn: 'Dodaj u kalendar telefona (.ics)',
    bookFollowUpBtn: 'Zakaži kontrolu',
    followUpServiceQuery: 'Kontrolni pregled',
    icsFollowUpTitle: 'Kontrolni pregled — Ordinacija Palmotićeva',
    icsTherapyTitle: 'Podsetnik za terapiju — Ordinacija Palmotićeva',
    icsFollowUpDesc:
      'Kontrolni pregled u ginekološkoj ordinaciji Palmotićeva (Palmotićeva 33, Beograd · +381 11 322 60 40). Detalji nalaza i preporuka dostupni su u Palm +.',
    icsTherapyDesc:
      'Podsetnik za početak propisane terapije (Ordinacija Palmotićeva). Tačno uputstvo i doziranje dostupni su u Palm +.',
    icsToastTitle: 'Podsetnik (.ics) je spreman',
    icsToastDesc: 'Otvorite preuzeti fajl da dodate podsetnik u kalendar telefona.',
  },
  se: {
    heading: 'Мишљење и препорука лекара',
    therapyLabel: 'Прописана терапија',
    recsLabel: 'Опште препоруке',
    doctorNoteLabel: 'Додатна напомена лекара',
    followUpLabel: 'Заказана контрола',
    approvedBy: 'Гинеколошка ординација Палмотићева',
    appliesToLabel: 'Односи се на налазе',
    standaloneNotesHeading: 'Препоруке и терапије лекара',
    addToCalendarBtn: 'Додај у календар телефона (.ics)',
    bookFollowUpBtn: 'Закажи контролу',
    followUpServiceQuery: 'Kontrolni pregled',
    icsFollowUpTitle: 'Контролни преглед — Ординација Палмотићева',
    icsTherapyTitle: 'Подсетник за терапију — Ординација Палмотићева',
    icsFollowUpDesc:
      'Контролни преглед у гинеколошкој ординацији Палмотићева (Палмотићева 33, Београд · +381 11 322 60 40). Детаљи налаза и препорука доступни су у Palm +.',
    icsTherapyDesc:
      'Подсетник за почетак прописане терапије (Ординација Палмотићева). Тачно упутство и дозирање доступни су у Palm +.',
    icsToastTitle: 'Подсетник (.ics) је спреман',
    icsToastDesc: 'Отворите преузети фајл да додате подсетник у календар телефона.',
  },
  en: {
    heading: 'Physician Opinion & Recommendations',
    therapyLabel: 'Prescribed Therapy',
    recsLabel: 'General Recommendations',
    doctorNoteLabel: 'Additional Note',
    followUpLabel: 'Scheduled Follow-Up',
    approvedBy: 'Palmotićeva Gynecology Clinic',
    appliesToLabel: 'Applies to reports',
    standaloneNotesHeading: 'Physician Notes & Therapies',
    addToCalendarBtn: 'Add to phone calendar (.ics)',
    bookFollowUpBtn: 'Book follow-up',
    followUpServiceQuery: 'Follow-up visit',
    icsFollowUpTitle: 'Follow-Up Visit — Palmotićeva Clinic',
    icsTherapyTitle: 'Therapy Reminder — Palmotićeva Clinic',
    icsFollowUpDesc:
      'Follow-up appointment at Palmotićeva Gynecology Clinic (Palmotićeva 33, Belgrade · +381 11 322 60 40). Your reports and instructions are saved in Palm +.',
    icsTherapyDesc:
      'Reminder to start your prescribed therapy (Palmotićeva Clinic). Full instructions are saved in Palm +.',
    icsToastTitle: 'Calendar reminder (.ics) ready',
    icsToastDesc: 'Open the downloaded file to save it to your phone calendar.',
  },
  ru: {
    heading: 'Заключение и рекомендации врача',
    therapyLabel: 'Назначенная терапия',
    recsLabel: 'Общие рекомендации',
    doctorNoteLabel: 'Дополнительная заметка врача',
    followUpLabel: 'Контрольный прием',
    approvedBy: 'Гинекологическая клиника «Палмотичева»',
    appliesToLabel: 'Относится к анализам',
    standaloneNotesHeading: 'Заключения и назначения врача',
    addToCalendarBtn: 'Добавить в календарь (.ics)',
    bookFollowUpBtn: 'Записаться на контроль',
    followUpServiceQuery: 'Контрольный прием',
    icsFollowUpTitle: 'Контрольный прием — клиника «Палмотичева»',
    icsTherapyTitle: 'Напоминание о терапии — клиника «Палмотичева»',
    icsFollowUpDesc:
      'Контрольный прием в гинекологической клинике «Палмотичева» (Палмотичева 33, Белград · +381 11 322 60 40). Подробности анализов и рекомендации сохранены в Palm +.',
    icsTherapyDesc:
      'Напоминание о начале назначенной терапии (клиника «Палмотичева»). Подробная схема приема сохранена в Palm +.',
    icsToastTitle: 'Напоминание (.ics) готово',
    icsToastDesc: 'Откройте скачанный файл, чтобы добавить его в календарь телефона.',
  },
};

function formatFollowUpDisplay(rawFollowUp: string | null | undefined): string {
  const trimmed = (rawFollowUp || '').trim();
  if (!trimmed) return '';

  // Pure YYYY-MM-DD (avoid UTC midnight timezone shift)
  const dateOnly = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnly) {
    return `${dateOnly[3]}.${dateOnly[2]}.${dateOnly[1]}.`;
  }

  // Naive YYYY-MM-DDTHH:mm
  const naiveDt = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})/);
  if (naiveDt && !/[zZ]|[+-]\d{2}:?\d{2}$/.test(trimmed)) {
    const timePart = naiveDt[4] === '00' && naiveDt[5] === '00' ? '' : ` ${naiveDt[4]}:${naiveDt[5]}`;
    return `${naiveDt[3]}.${naiveDt[2]}.${naiveDt[1]}.${timePart}`;
  }

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    const isUtcMidnight = /T00:00(:00(\.0+)?)?Z$/i.test(trimmed);
    if (isUtcMidnight) {
      return `${String(parsed.getUTCDate()).padStart(2, '0')}.${String(parsed.getUTCMonth() + 1).padStart(2, '0')}.${parsed.getUTCFullYear()}.`;
    }
    return format(parsed, 'dd.MM.yyyy. HH:mm');
  }

  return trimmed;
}

function DoctorNoteCard({
  note,
  langKey,
  visiblePackageFiles,
  onIcsDownloaded,
}: {
  note: ResultNote;
  langKey: LanguageCode;
  visiblePackageFiles?: string[];
  onIcsDownloaded?: (title: string, desc: string) => void;
}) {
  const copy = NOTE_COPY[langKey] || NOTE_COPY['se-lat'];
  const approvedDate = note.approvedAt ? new Date(note.approvedAt) : null;
  const approvedLabel =
    approvedDate && !Number.isNaN(approvedDate.getTime())
      ? format(approvedDate, 'dd.MM.yyyy.')
      : '';
  const followUpLabel = formatFollowUpDisplay(note.followUpDate);
  const followUpDateKey = extractBelgradeDateKeyFromIso(note.followUpDate);
  const hasTherapy = Array.isArray(note.medications) && note.medications.length > 0;
  const hasFollowUp = Boolean((note.followUpDate || '').trim());
  const showActionButtons = hasFollowUp || hasTherapy;

  const rawAuthor = (note.doctorName || '').trim();
  const authorLabel =
    !rawAuthor || rawAuthor === 'Ginekološka ordinacija Palmotićeva'
      ? copy.approvedBy
      : rawAuthor;

  // Hide redundant "Applies to reports" line when all listed files are already rendered in the same Visit Package card
  const noteFileList = Array.isArray(note.fileNames) ? note.fileNames : [];
  const visibleSet = new Set(visiblePackageFiles || []);
  const allFilesAlreadyGroupedAbove =
    noteFileList.length > 1 &&
    visibleSet.size >= 2 &&
    noteFileList.every((fn) => visibleSet.has(fn));
  const showAppliesTo = noteFileList.length > 1 && !allFilesAlreadyGroupedAbove;

  const handleDownloadIcs = () => {
    const targetDateIso = hasFollowUp
      ? (note.followUpDate || '').trim()
      : getNextTherapyStartDateKey();
    const title = hasFollowUp ? copy.icsFollowUpTitle : copy.icsTherapyTitle;
    const description = hasFollowUp ? copy.icsFollowUpDesc : copy.icsTherapyDesc;

    const ok = downloadFollowUpIcs({
      title,
      dateIso: targetDateIso,
      description,
      location: 'Ginekološka ordinacija Palmotićeva, Palmotićeva 33, Beograd',
    });
    if (ok) {
      logAnalyticsEvent('result_note_ics_exported', {
        type: hasFollowUp ? 'follow_up' : 'therapy',
        language: langKey,
      });
      onIcsDownloaded?.(copy.icsToastTitle, copy.icsToastDesc);
    }
  };

  const encodedFollowUpService = encodeURIComponent(copy.followUpServiceQuery);
  const bookFollowUpHref = hasFollowUp
    ? `/${langKey}/appointments?usluga=${encodedFollowUpService}&datum=${encodeURIComponent(
        followUpDateKey || (note.followUpDate || '').trim()
      )}${followUpDateKey ? `&date=${encodeURIComponent(followUpDateKey)}` : ''}`
    : `/${langKey}/appointments?usluga=${encodedFollowUpService}`;

  return (
    <div className="mt-3 rounded-xl border border-[#003561]/15 bg-white p-4 space-y-3 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#003561]/10">
        <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#003561]">
          <Stethoscope className="h-4 w-4 text-[#00A3AD] shrink-0" />
          <span>{copy.heading}</span>
        </div>
        <span className="text-[11px] text-[#42474f]">
          {authorLabel}
          {approvedLabel ? ` · ${approvedLabel}` : ''}
        </span>
      </div>

      {showAppliesTo && (
        <p className="text-[11px] text-[#42474f] leading-snug break-all">
          <span className="font-semibold text-[#003561]">{copy.appliesToLabel}:</span>{' '}
          {noteFileList.join(', ')}
        </p>
      )}

      {note.approvedSummary && (
        <p className="text-xs sm:text-sm text-[#1F2937] leading-relaxed whitespace-pre-line">
          {note.approvedSummary}
        </p>
      )}

      {hasTherapy && (
        <div className="rounded-xl bg-[#FDF4D7]/65 border border-[#F2C94C]/60 p-3 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#003561] uppercase tracking-wide">
            <Pill className="h-3.5 w-3.5 text-[#003561]" />
            <span>{copy.therapyLabel}</span>
          </div>
          <ul className="space-y-1">
            {note.medications.map((med, idx) => (
              <li key={idx} className="text-xs sm:text-sm text-[#003561] leading-snug">
                <strong className="font-semibold">• {med.name}</strong>
                {med.dosage ? <span className="text-[#334155]"> — {med.dosage}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      )}

      {note.recommendations && note.recommendations.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-wide text-[#003561]/75">
            {copy.recsLabel}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {note.recommendations.map((rec, idx) => (
              <span
                key={idx}
                className="inline-flex items-center rounded-full bg-[#EAF3F8] text-[#003561] px-2.5 py-1 text-xs font-medium"
              >
                {rec}
              </span>
            ))}
          </div>
        </div>
      )}

      {note.doctorNote && (
        <div className="rounded-lg bg-[#F2F6FA] px-3 py-2 text-xs sm:text-sm text-[#334155] whitespace-pre-line">
          <span className="block text-[11px] font-semibold text-[#003561] mb-0.5">
            {copy.doctorNoteLabel}:
          </span>
          {note.doctorNote}
        </div>
      )}

      {followUpLabel && (
        <div className="flex items-center gap-2 rounded-lg bg-[#EAF3F8]/80 px-3 py-2 text-xs font-semibold text-[#003561]">
          <CalendarClock className="h-4 w-4 text-[#00A3AD] shrink-0" />
          <span>
            {copy.followUpLabel}: {followUpLabel}
          </span>
        </div>
      )}

      {showActionButtons && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleDownloadIcs}
            className="rounded-xl h-9 text-xs border-[#003561]/20 text-[#003561] hover:bg-[#EAF3F8] touch-manipulation"
          >
            <CalendarPlus className="h-3.5 w-3.5 mr-1.5 text-[#00A3AD]" />
            {copy.addToCalendarBtn}
          </Button>
          <Button
            asChild
            size="sm"
            className="rounded-xl h-9 text-xs font-semibold bg-[#003561] text-white hover:bg-[#00284a] touch-manipulation"
          >
            <Link href={bookFollowUpHref} className="no-underline">
              {copy.bookFollowUpBtn}
              <ArrowRight className="h-3.5 w-3.5 ml-1.5 text-[#F2C94C]" />
            </Link>
          </Button>
        </div>
      )}
    </div>
  );
}

export default function MyResultsPage() {
  const { user, userProfile, role, loading } = useAuth();
  const { language } = useLanguage();
  const { toast } = useToast();
  const { content, loading: contentLoading } = useContent(contentIds);

  const [files, setFiles] = useState<UserFile[]>([]);
  const [resultNotes, setResultNotes] = useState<ResultNote[]>([]);
  const [isLoadingFiles, setIsLoadingFiles] = useState(true);
  const [hasLoadedFiles, setHasLoadedFiles] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<ResultCategory>('all');
  const [localSeen, setLocalSeen] = useState<string[]>([]);
  const [downloadingFileName, setDownloadingFileName] = useState<string | null>(null);
  const [sharingFileName, setSharingFileName] = useState<string | null>(null);
  const [isRequestingVerify, setIsRequestingVerify] = useState(false);
  const [localVerifySent, setLocalVerifySent] = useState(false);
  const pendingSeenRef = useRef<Set<string>>(new Set());
  const lastSyncKeyRef = useRef<string | null>(null);

  const langKey: LanguageCode = language in CATEGORY_LABELS ? language : 'se-lat';
  const catLabels = CATEGORY_LABELS[langKey];
  const lockCopy = LOCK_COPY[langKey];
  const pageTitle = RESULTS_PAGE_TITLE[langKey];
  const T = (id: string, fallback?: string) => content[id] || fallback || id;

  const isVerified = role === 'verified' || role === 'admin';
  const lastResultRefreshKey =
    typeof userProfile?.lastResultUploadedAt === 'string'
      ? userProfile.lastResultUploadedAt
      : userProfile?.lastResultUploadedAt && typeof userProfile.lastResultUploadedAt.toMillis === 'function'
      ? String(userProfile.lastResultUploadedAt.toMillis())
      : '';
  const seenSet = useMemo(
    () => new Set([...(userProfile?.seenResults || []), ...localSeen]),
    [userProfile?.seenResults, localSeen]
  );

  useEffect(() => {
    pendingSeenRef.current.clear();
    lastSyncKeyRef.current = null;
    setLocalSeen([]);
    setHasLoadedFiles(false);
  }, [user?.uid]);

  useEffect(() => {
    if (loading) return;
    if (!user || !isVerified) {
      setIsLoadingFiles(false);
      return;
    }

    let cancelled = false;
    setIsLoadingFiles(true);
    setHasLoadedFiles(false);
    setError(null);
    const userFolderRef = ref(storage, `files/${user.uid}`);
    const notesQuery = query(
      collection(db, 'users', user.uid, 'resultNotes'),
      orderBy('approvedAt', 'desc')
    );

    const loadNotesPromise = getDocs(notesQuery)
      .then((snap) =>
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ResultNote, 'id'>),
        }))
      )
      .catch((notesErr) => {
        console.warn('Result notes fetch skipped:', notesErr?.code || notesErr);
        return [] as ResultNote[];
      });

    Promise.all([
      listAll(userFolderRef)
        .then(async (res) => {
          if (res.items.length === 0) return [] as UserFile[];
          const loaded = await Promise.all(
            res.items.map(async (itemRef) => {
              const [url, metadata] = await Promise.all([
                getDownloadURL(itemRef),
                getMetadata(itemRef),
              ]);
              return {
                name: itemRef.name,
                fullPath: itemRef.fullPath,
                url,
                size: metadata.size,
                updatedAt: metadata.updated,
                category: detectCategory(itemRef.name, metadata.customMetadata?.category),
              };
            })
          );
          loaded.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
          return loaded;
        })
        .catch((err: { code?: string; message?: string }) => {
          if (err?.code === 'storage/object-not-found') {
            return [] as UserFile[];
          }
          throw err;
        }),
      loadNotesPromise,
    ])
      .then(([loadedFiles, loadedNotes]) => {
        if (cancelled) return;
        setFiles(loadedFiles);
        setResultNotes(loadedNotes);
        setHasLoadedFiles(true);
      })
      .catch((err: { code?: string; message?: string }) => {
        if (cancelled) return;
        console.error('Error fetching user files:', err);
        setError(`${lockCopy.fetchErrorPrefix} ${err?.message || ''}`.trim());
      })
      .finally(() => {
        if (!cancelled) setIsLoadingFiles(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isVerified, loading, user, lockCopy.fetchErrorPrefix, lastResultRefreshKey]);

  // Silently synchronize users/{uid}.unreadResultsCount with actual unseen PDFs in Storage
  useEffect(() => {
    if (loading || !user || !isVerified || !hasLoadedFiles || isLoadingFiles || error) return;
    const actualUnseen = Math.min(1000, files.filter((f) => !seenSet.has(f.name)).length);
    const storedUnseen =
      typeof userProfile?.unreadResultsCount === 'number'
        ? userProfile.unreadResultsCount
        : 0;
    if (actualUnseen === storedUnseen) {
      lastSyncKeyRef.current = null;
      return;
    }
    const syncKey = `${user.uid}:${actualUnseen}:${storedUnseen}`;
    if (lastSyncKeyRef.current === syncKey) return;
    lastSyncKeyRef.current = syncKey;

    updateDoc(doc(db, 'users', user.uid), {
      unreadResultsCount: actualUnseen,
    }).catch((syncErr) => {
      console.warn('Silent unreadResultsCount sync skipped:', syncErr?.code || syncErr);
    });
  }, [
    loading,
    user,
    isVerified,
    hasLoadedFiles,
    isLoadingFiles,
    error,
    files,
    seenSet,
    userProfile?.unreadResultsCount,
  ]);

  const handleGuestSignIn = async () => {
    try {
      await signInWithGoogle();
    } catch (err: any) {
      if (err?.code !== 'auth/popup-closed-by-user' && err?.code !== 'auth/cancelled-popup-request') {
        console.error('Sign in failed:', err);
      }
    }
  };

  const markFileSeen = async (fileName: string) => {
    if (!user || seenSet.has(fileName) || pendingSeenRef.current.has(fileName)) return;
    pendingSeenRef.current.add(fileName);

    const nextSeen = new Set([...seenSet, ...pendingSeenRef.current]);
    const nextUnseen = Math.min(1000, Math.max(0, files.filter((f) => !nextSeen.has(f.name)).length));
    const storedUnseen =
      typeof userProfile?.unreadResultsCount === 'number'
        ? userProfile.unreadResultsCount
        : 0;
    lastSyncKeyRef.current = `${user.uid}:${nextUnseen}:${storedUnseen}`;

    setLocalSeen((prev) => (prev.includes(fileName) ? prev : [...prev, fileName]));
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        seenResults: arrayUnion(fileName),
        unreadResultsCount: nextUnseen,
      });
    } catch (err) {
      console.warn('Failed to update unreadResultsCount alongside seenResults, falling back:', err);
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          seenResults: arrayUnion(fileName),
        });
      } catch (fallbackErr) {
        console.error('Failed to mark file seen:', fallbackErr);
      }
    }
  };

  const triggerBlobDownload = (blob: Blob, fileName: string) => {
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = fileName;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
  };

  const fetchAuthenticatedPdfBlob = async (file: UserFile): Promise<Blob> => {
    try {
      const storageRef = ref(storage, file.fullPath);
      const rawBlob = await getBlob(storageRef);
      return rawBlob.type === 'application/pdf'
        ? rawBlob
        : new Blob([rawBlob], { type: 'application/pdf' });
    } catch {
      const res = await fetch(file.url);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const rawBlob = await res.blob();
      return rawBlob.type === 'application/pdf'
        ? rawBlob
        : new Blob([rawBlob], { type: 'application/pdf' });
    }
  };

  const handleDownloadFile = async (file: UserFile) => {
    if (downloadingFileName) return;
    markFileSeen(file.name);
    setDownloadingFileName(file.name);
    try {
      const pdfBlob = await fetchAuthenticatedPdfBlob(file);
      triggerBlobDownload(pdfBlob, file.name);
      logAnalyticsEvent('result_pdf_downloaded', { language: langKey });
    } catch (err) {
      console.error('Authenticated PDF blob download failed, falling back to direct open:', err);
      window.open(file.url, '_blank', 'noopener,noreferrer');
    } finally {
      setDownloadingFileName(null);
    }
  };

  /**
   * Privacy-safe PDF sharing: NEVER shares or copies the permanent Firebase Storage
   * `?alt=media&token=` URL. On phones supporting `navigator.canShare({ files })`,
   * shares the actual PDF File object natively; on desktop/unsupported browsers,
   * downloads the PDF file directly to the device.
   */
  const handleShareFile = async (file: UserFile) => {
    if (sharingFileName) return;
    markFileSeen(file.name);
    setSharingFileName(file.name);

    try {
      const pdfBlob = await fetchAuthenticatedPdfBlob(file);
      const pdfFile = new File([pdfBlob], file.name, { type: 'application/pdf' });

      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [pdfFile] })
      ) {
        try {
          await navigator.share({ files: [pdfFile], title: file.name });
          logAnalyticsEvent('result_pdf_shared_file', { language: langKey });
          return;
        } catch (shareErr: any) {
          if (shareErr?.name === 'AbortError') return;
          // Fall through to safe local PDF download if native share fails
        }
      }

      triggerBlobDownload(pdfBlob, file.name);
      logAnalyticsEvent('result_pdf_share_downloaded', { language: langKey });
      toast({
        title: lockCopy.shareDownloadedTitle,
        description: lockCopy.shareDownloadedDesc,
      });
    } catch (err) {
      console.error('Safe PDF share fallback to direct download:', err);
      // Last-resort clean direct download without ever copying/sharing the Firebase token URL
      const a = document.createElement('a');
      a.href = file.url;
      a.download = file.name;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast({
        title: lockCopy.shareDownloadedTitle,
        description: lockCopy.shareDownloadedDesc,
      });
    } finally {
      setSharingFileName(null);
    }
  };

  const handleRequestVerification = async () => {
    if (!user) return;
    setIsRequestingVerify(true);
    try {
      const idToken = await user.getIdToken();
      const res = await requestVerification(idToken);
      setIsRequestingVerify(false);
      if (res.success) {
        setLocalVerifySent(true);
        logAnalyticsEvent('verification_requested', { source: 'results_page' });
        toast({ title: lockCopy.pendingTitle });
      } else {
        toast({ variant: 'destructive', title: lockCopy.errorTitle, description: res.error || lockCopy.verifyErrorFallback });
      }
    } catch (err: any) {
      setIsRequestingVerify(false);
      toast({ variant: 'destructive', title: lockCopy.errorTitle, description: err?.message || lockCopy.verifyErrorFallback });
    }
  };

  const handleWhatsAppVerify = () => {
    const name = userProfile?.displayName || user?.displayName || '';
    const phone = userProfile?.phone || '';
    const email = userProfile?.email || user?.email || '';
    const msg = lockCopy.waVerifyText(name, phone, email);
    logAnalyticsEvent('verification_whatsapp_opened', { source: 'results_page' });
    window.open(
      `https://wa.me/${CLINIC_WHATSAPP_VERIFY}?text=${encodeURIComponent(msg)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  const filteredFiles = useMemo(() => {
    if (activeCategory === 'all') return files;
    return files.filter((f) => f.category === activeCategory);
  }, [files, activeCategory]);

  const availableCategories = useMemo(() => {
    const present = new Set(files.map((f) => f.category));
    const ordered: ResultCategory[] = ['all', 'papa', 'ultrazvuk', 'brisevi', 'hp', 'ostalo'];
    return ordered.filter((c) => c === 'all' || present.has(c));
  }, [files]);

  // "Paket posete" grouping:
  // 1) Group PDFs covered by a multi-PDF ResultNote into one cohesive Visit Package card
  //    with all PDFs listed together and a single clean DoctorNoteCard below.
  // 2) Group remaining visible PDFs uploaded on the same Europe/Belgrade calendar day together.
  // 3) Never silently hide unattached notes whose PDF was deleted or renamed.
  const { visitPackages, unattachedNotes } = useMemo(() => {
    const allFileNameSet = new Set(files.map((f) => f.name));
    const visibleFileMap = new Map(filteredFiles.map((f) => [f.name, f]));
    const visibleOrderIndex = new Map(filteredFiles.map((f, idx) => [f.name, idx]));

    const packages: VisitPackage[] = [];
    const fileToPackage = new Map<string, VisitPackage>();
    const unattached: ResultNote[] = [];

    const toDateInfo = (isoOrDate: string) => {
      const d = new Date(isoOrDate);
      if (Number.isNaN(d.getTime())) {
        return { sortTime: 0, dateKey: '', dateLabel: '' };
      }
      const dateKey = toBelgradeDateKey(d);
      const [y, m, day] = dateKey.split('-');
      return {
        sortTime: d.getTime(),
        dateKey,
        dateLabel: y && m && day ? `${day}.${m}.${y}.` : format(d, 'dd.MM.yyyy.'),
      };
    };

    // Pass 1: Note-backed clinical visit packages
    for (const note of resultNotes) {
      const noteFiles = Array.isArray(note.fileNames) ? note.fileNames : [];
      const matchedVisible = noteFiles
        .map((fn) => visibleFileMap.get(fn))
        .filter((f): f is UserFile => Boolean(f));

      if (matchedVisible.length === 0) {
        const matchesAnyExistingFile = noteFiles.some((fn) => allFileNameSet.has(fn));
        if (!matchesAnyExistingFile && activeCategory === 'all') {
          unattached.push(note);
        }
        continue;
      }

      // Merge across any existing packages sharing a file so no PDF ever duplicates
      const overlappingPkgs = Array.from(
        new Set(
          matchedVisible
            .map((f) => fileToPackage.get(f.name))
            .filter((p): p is VisitPackage => Boolean(p))
        )
      );

      if (overlappingPkgs.length > 0) {
        const targetPkg = overlappingPkgs[0];
        for (const extraPkg of overlappingPkgs.slice(1)) {
          for (const ef of extraPkg.files) {
            if (!targetPkg.files.some((pf) => pf.name === ef.name)) {
              targetPkg.files.push(ef);
            }
            fileToPackage.set(ef.name, targetPkg);
          }
          for (const en of extraPkg.notes) {
            if (!targetPkg.notes.some((pn) => pn.id === en.id)) {
              targetPkg.notes.push(en);
            }
          }
          const extraIdx = packages.indexOf(extraPkg);
          if (extraIdx !== -1) packages.splice(extraIdx, 1);
        }
        if (!targetPkg.notes.some((n) => n.id === note.id)) {
          targetPkg.notes.push(note);
        }
        for (const f of matchedVisible) {
          if (!targetPkg.files.some((pf) => pf.name === f.name)) {
            targetPkg.files.push(f);
          }
          fileToPackage.set(f.name, targetPkg);
        }
      } else {
        const newestFile = matchedVisible
          .slice()
          .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())[0];
        const dateInfo = toDateInfo(newestFile.updatedAt || note.approvedAt);
        const pkg: VisitPackage = {
          id: `note-pkg-${note.id}`,
          sortTime: dateInfo.sortTime,
          dateKey: dateInfo.dateKey,
          dateLabel: dateInfo.dateLabel,
          files: [...matchedVisible],
          notes: [note],
        };
        packages.push(pkg);
        for (const f of matchedVisible) {
          fileToPackage.set(f.name, pkg);
        }
      }
    }

    // Pass 2: Group remaining unassigned visible PDFs by same Europe/Belgrade calendar day
    const dayPackages = new Map<string, VisitPackage>();
    for (const file of filteredFiles) {
      if (fileToPackage.has(file.name)) continue;
      const dateInfo = toDateInfo(file.updatedAt);
      const dayKey = dateInfo.dateKey || `file:${file.name}`;
      const existingDayPkg = dayPackages.get(dayKey);
      if (existingDayPkg) {
        existingDayPkg.files.push(file);
        existingDayPkg.sortTime = Math.max(existingDayPkg.sortTime, dateInfo.sortTime);
      } else {
        const pkg: VisitPackage = {
          id: `day-pkg-${dayKey}`,
          sortTime: dateInfo.sortTime,
          dateKey: dateInfo.dateKey,
          dateLabel: dateInfo.dateLabel,
          files: [file],
          notes: [],
        };
        dayPackages.set(dayKey, pkg);
        packages.push(pkg);
      }
    }

    // Finalize internal ordering and sort packages newest-first
    for (const pkg of packages) {
      pkg.files.sort(
        (a, b) =>
          (visibleOrderIndex.get(a.name) ?? 0) - (visibleOrderIndex.get(b.name) ?? 0)
      );
      pkg.notes.sort(
        (a, b) =>
          new Date(b.approvedAt || 0).getTime() - new Date(a.approvedAt || 0).getTime()
      );
      const maxFileTime = pkg.files.reduce(
        (max, f) => Math.max(max, new Date(f.updatedAt).getTime() || 0),
        0
      );
      if (maxFileTime > 0) {
        pkg.sortTime = maxFileTime;
        const info = toDateInfo(new Date(maxFileTime).toISOString());
        pkg.dateKey = info.dateKey;
        pkg.dateLabel = info.dateLabel;
      }
    }

    packages.sort((a, b) => b.sortTime - a.sortTime);

    return { visitPackages: packages, unattachedNotes: unattached };
  }, [files, filteredFiles, resultNotes, activeCategory]);

  if (loading || contentLoading) {
    return (
      <div className="container mx-auto px-4 py-8">
        <ResultsPageSkeleton />
      </div>
    );
  }

  const verificationPending = Boolean(userProfile?.verificationRequested || localVerifySent);

  return (
    <div className="pb-24">
      <section className="atelier-hero py-6 md:py-8">
        <div className="container mx-auto px-4 relative z-10 max-w-5xl">
          <h1 className="text-[clamp(1.5rem,3vw,2.2rem)] font-headline font-normal text-white tracking-tight">
            {pageTitle}
          </h1>
          <p className="text-white/80 text-xs sm:text-sm mt-1">
            {T('results_description', 'Ovde možete pronaći sve Vaše nalaze u PDF formatu.')}
          </p>
        </div>
      </section>

      <div className="container mx-auto px-4 py-6 sm:py-8 max-w-5xl">
        <div className="flex flex-col space-y-6 lg:flex-row lg:space-x-10 lg:space-y-0">
          <aside className="lg:w-1/4">
            <MyProfileSidebarNav />
          </aside>

          <div className="flex-1 space-y-5">
            {!isVerified ? (
              <>
                <Card className="atelier-card border-0 rounded-2xl overflow-hidden">
                  <CardContent className="p-6 space-y-4">
                    <div className="flex items-start gap-3.5">
                      <div className="h-11 w-11 rounded-xl bg-[#FDF4D7] text-[#003561] flex items-center justify-center shrink-0">
                        {verificationPending ? (
                          <CheckCircle2 className="h-5 w-5 text-[#00A3AD]" />
                        ) : (
                          <Lock className="h-5 w-5" />
                        )}
                      </div>
                      <div>
                        <h2 className="font-headline text-lg font-normal text-[#003561]">
                          {verificationPending ? lockCopy.pendingTitle : lockCopy.title}
                        </h2>
                        <p className="text-xs sm:text-sm text-[#42474f] mt-1 leading-relaxed">
                          {verificationPending ? lockCopy.pendingDesc : lockCopy.desc}
                        </p>
                      </div>
                    </div>

                    {!user && (
                      <div className="space-y-3">
                        <Button
                          onClick={handleGuestSignIn}
                          disabled={!isConfigured()}
                          className="w-full h-11 rounded-xl font-semibold"
                        >
                          <LogIn className="h-4 w-4 mr-2" />
                          {lockCopy.signInBtn}
                        </Button>
                        <EmailLinkSignIn returnTo={`/${langKey}/my-profile/results`} />
                      </div>
                    )}

                    {user && !verificationPending && (
                      <Button
                        onClick={handleRequestVerification}
                        disabled={isRequestingVerify}
                        variant="secondary"
                        className="w-full h-11 rounded-xl font-semibold"
                      >
                        {isRequestingVerify && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                        {lockCopy.btnRequest}
                        <ArrowRight className="h-4 w-4 ml-1.5" />
                      </Button>
                    )}

                    {user && (
                      <div className="pt-1 space-y-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={handleWhatsAppVerify}
                          className="w-full h-10 rounded-xl text-xs border-[#003561]/20 text-[#003561]"
                        >
                          <MessageCircle className="h-4 w-4 mr-2 text-[#00A3AD]" />
                          {lockCopy.waBtn}
                        </Button>
                        <p className="text-[11px] text-[#42474f] text-center">
                          {lockCopy.waDisclaimer}
                        </p>
                      </div>
                    )}
                  </CardContent>
                </Card>

                {user && <LinkClinicEmailCard />}
              </>
            ) : (
              <>
                <PapaReminderCard />

                <Card className="atelier-card border-0 rounded-2xl">
                  <CardHeader className="pb-3">
                    <CardTitle className="font-headline font-normal text-[#003561] text-lg">
                      {pageTitle}
                    </CardTitle>
                    {availableCategories.length > 2 && (
                      <div className="flex flex-wrap gap-1.5 pt-2">
                        {availableCategories.map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setActiveCategory(cat)}
                            className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                              activeCategory === cat
                                ? 'bg-[#003561] text-white'
                                : 'bg-[#EAF3F8] text-[#003561] hover:bg-[#003561]/10'
                            }`}
                          >
                            {catLabels[cat]}
                          </button>
                        ))}
                      </div>
                    )}
                  </CardHeader>

                  <CardContent>
                    {isLoadingFiles ? (
                      <div className="flex items-center justify-center p-8">
                        <Loader2 className="h-8 w-8 animate-spin text-[#003561]/50" />
                      </div>
                    ) : error ? (
                      <Alert variant="destructive">
                        <AlertTitle>{lockCopy.errorTitle}</AlertTitle>
                        <AlertDescription>{error}</AlertDescription>
                      </Alert>
                    ) : visitPackages.length === 0 && unattachedNotes.length === 0 ? (
                      <Alert className="border-0 bg-[#EAF3F8]/70 rounded-xl">
                        <FileText className="h-4 w-4 text-[#003561]" />
                        <AlertTitle className="text-[#003561]">
                          {T('results_no_results_title') === 'Još Uvek Nema Nalaza'
                            ? 'Još uvek nema nalaza'
                            : T('results_no_results_title', 'Još uvek nema nalaza')}
                        </AlertTitle>
                        <AlertDescription className="text-[#42474f]">
                          {T('results_no_results_desc', 'Vaši nalazi će se pojaviti ovde čim budu gotovi.')}
                        </AlertDescription>
                      </Alert>
                    ) : (
                      <div className="space-y-4">
                        {visitPackages.map((pkg) => {
                          const isMultiFile = pkg.files.length >= 2;
                          const hasAnyNew = pkg.files.some((f) => !seenSet.has(f.name));
                          const visiblePackageFileNames = pkg.files.map((f) => f.name);

                          const renderFileRow = (file: UserFile) => {
                            const isNew = !seenSet.has(file.name);
                            const isDownloadingThis = downloadingFileName === file.name;
                            const isSharingThis = sharingFileName === file.name;
                            return (
                              <div
                                key={file.name}
                                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3 first:pt-1 last:pb-1"
                              >
                                <div className="flex items-start gap-3 min-w-0">
                                  <div className="h-10 w-10 rounded-xl bg-[#FDF4D7] text-[#003561] flex items-center justify-center shrink-0">
                                    <FileText className="h-5 w-5" />
                                  </div>
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                                      <span className="rounded-full bg-[#003561]/10 text-[#003561] px-2 py-0.5 text-[10px] font-semibold">
                                        {catLabels[file.category]}
                                      </span>
                                      {isNew && (
                                        <span className="rounded-full bg-[#00A3AD] text-white px-2 py-0.5 text-[10px] font-bold">
                                          {lockCopy.newBadge}
                                        </span>
                                      )}
                                    </div>
                                    <p className="font-semibold text-sm text-[#003561] break-all leading-snug">
                                      {file.name}
                                    </p>
                                    <p className="text-xs text-[#42474f] mt-0.5">
                                      {format(new Date(file.updatedAt), 'dd.MM.yyyy.')} ·{' '}
                                      {formatBytes(file.size)}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <Button
                                    asChild
                                    size="sm"
                                    className="rounded-xl h-9 text-xs"
                                    onClick={() => markFileSeen(file.name)}
                                  >
                                    <a
                                      href={file.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="no-underline"
                                    >
                                      <ExternalLink className="h-3.5 w-3.5 mr-1.5" />
                                      {lockCopy.openBtn}
                                    </a>
                                  </Button>
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="outline"
                                    disabled={downloadingFileName !== null}
                                    className="rounded-xl h-9 w-9"
                                    onClick={() => handleDownloadFile(file)}
                                    aria-label={lockCopy.downloadAria}
                                  >
                                    {isDownloadingThis ? (
                                      <Loader2 className="h-4 w-4 animate-spin" />
                                    ) : (
                                      <Download className="h-4 w-4" />
                                    )}
                                  </Button>
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="outline"
                                    disabled={sharingFileName !== null}
                                    className="rounded-xl h-9 w-9"
                                    onClick={() => handleShareFile(file)}
                                    aria-label={lockCopy.shareAria}
                                  >
                                    {isSharingThis ? (
                                      <Loader2 className="h-4 w-4 animate-spin" />
                                    ) : (
                                      <Share2 className="h-4 w-4" />
                                    )}
                                  </Button>
                                </div>
                              </div>
                            );
                          };

                          if (isMultiFile) {
                            return (
                              <div
                                key={pkg.id}
                                className="rounded-2xl border border-[#003561]/15 bg-[#F6FAFD]/80 overflow-hidden shadow-xs"
                              >
                                <div className="bg-gradient-to-r from-[#003561] to-[#004A85] border-b-2 border-[#F2C94C] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-white">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <Files className="h-4 w-4 text-[#F2C94C] shrink-0" />
                                    <span className="font-headline text-sm font-semibold tracking-tight">
                                      {lockCopy.visitPackageTitle}
                                      {pkg.dateLabel ? ` · ${pkg.dateLabel}` : ''}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    {hasAnyNew && (
                                      <span className="rounded-full bg-[#00A3AD] text-white px-2 py-0.5 text-[10px] font-bold">
                                        {lockCopy.newBadge}
                                      </span>
                                    )}
                                    <span className="rounded-full bg-white/15 border border-white/20 text-[#F2C94C] px-2.5 py-0.5 text-[11px] font-semibold">
                                      {lockCopy.visitPackageCount(pkg.files.length)}
                                    </span>
                                  </div>
                                </div>

                                <div className="p-3.5 sm:p-4">
                                  <div className="divide-y divide-[#003561]/10">
                                    {pkg.files.map(renderFileRow)}
                                  </div>

                                  {pkg.notes.map((note) => (
                                    <DoctorNoteCard
                                      key={note.id}
                                      note={note}
                                      langKey={langKey}
                                      visiblePackageFiles={visiblePackageFileNames}
                                      onIcsDownloaded={(title, description) =>
                                        toast({ title, description })
                                      }
                                    />
                                  ))}
                                </div>
                              </div>
                            );
                          }

                          const singleFile = pkg.files[0];
                          return (
                            <div
                              key={pkg.id}
                              className="rounded-xl border border-[#003561]/10 bg-[#F2F6FA]/60 p-3.5 sm:p-4"
                            >
                              {renderFileRow(singleFile)}

                              {pkg.notes.map((note) => (
                                <DoctorNoteCard
                                  key={note.id}
                                  note={note}
                                  langKey={langKey}
                                  visiblePackageFiles={visiblePackageFileNames}
                                  onIcsDownloaded={(title, description) =>
                                    toast({ title, description })
                                  }
                                />
                              ))}
                            </div>
                          );
                        })}

                        {unattachedNotes.length > 0 && (
                          <div className="pt-2 space-y-2.5">
                            {visitPackages.length > 0 && (
                              <p className="text-xs font-bold uppercase tracking-wide text-[#003561]/75">
                                {(NOTE_COPY[langKey] || NOTE_COPY['se-lat']).standaloneNotesHeading}
                              </p>
                            )}
                            {unattachedNotes.map((note) => (
                              <DoctorNoteCard
                                key={note.id}
                                note={note}
                                langKey={langKey}
                                onIcsDownloaded={(title, description) =>
                                  toast({ title, description })
                                }
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
