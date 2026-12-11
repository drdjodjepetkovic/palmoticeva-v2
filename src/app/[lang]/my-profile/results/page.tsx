"use client";

import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/hooks/use-auth';
import { useLanguage } from '@/context/language-context';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useContent } from '@/hooks/use-content';
import { MyProfileSidebarNav } from '@/components/layout/my-profile-sidebar-nav';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  FileText,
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
} from 'lucide-react';
import { db, isConfigured, logAnalyticsEvent, signInWithGoogle, storage } from '@/lib/firebase/client';
import { getDownloadURL, getMetadata, listAll, ref } from 'firebase/storage';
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

const CLINIC_WHATSAPP_VERIFY = '381693226040';

const contentIds = [
  'results_title',
  'results_description',
  'results_no_results_title',
  'results_no_results_desc',
  'profile_nav_results',
];

export type ResultCategory = 'all' | 'papa' | 'ultrazvuk' | 'brisevi' | 'hp' | 'ostalo';

type UserFile = {
  name: string;
  url: string;
  size: number;
  updatedAt: string;
  category: Exclude<ResultCategory, 'all'>;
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
    shareCopied: string;
    downloadAria: string;
    shareAria: string;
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
    shareCopied: 'Link nalaza je kopiran.',
    downloadAria: 'Preuzmi PDF nalaz',
    shareAria: 'Podeli nalaz',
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
    shareCopied: 'Линк налаза је копиран.',
    downloadAria: 'Преузми ПДФ налаз',
    shareAria: 'Подели налаз',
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
    shareCopied: 'Report link copied.',
    downloadAria: 'Download PDF report',
    shareAria: 'Share report',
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
    shareCopied: 'Ссылка скопирована.',
    downloadAria: 'Скачать PDF-анализ',
    shareAria: 'Поделиться анализом',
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
  },
};

function DoctorNoteCard({
  note,
  langKey,
}: {
  note: ResultNote;
  langKey: LanguageCode;
}) {
  const copy = NOTE_COPY[langKey] || NOTE_COPY['se-lat'];
  const approvedDate = note.approvedAt ? new Date(note.approvedAt) : null;
  const approvedLabel =
    approvedDate && !Number.isNaN(approvedDate.getTime())
      ? format(approvedDate, 'dd.MM.yyyy.')
      : '';
  const followUpDateObj = note.followUpDate ? new Date(note.followUpDate) : null;
  const followUpLabel =
    followUpDateObj && !Number.isNaN(followUpDateObj.getTime())
      ? format(followUpDateObj, 'dd.MM.yyyy. HH:mm')
      : note.followUpDate || '';

  const rawAuthor = (note.doctorName || '').trim();
  const authorLabel =
    !rawAuthor || rawAuthor === 'Ginekološka ordinacija Palmotićeva'
      ? copy.approvedBy
      : rawAuthor;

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

      {Array.isArray(note.fileNames) && note.fileNames.length > 1 && (
        <p className="text-[11px] text-[#42474f] leading-snug break-all">
          <span className="font-semibold text-[#003561]">{copy.appliesToLabel}:</span>{' '}
          {note.fileNames.join(', ')}
        </p>
      )}

      {note.approvedSummary && (
        <p className="text-xs sm:text-sm text-[#1F2937] leading-relaxed whitespace-pre-line">
          {note.approvedSummary}
        </p>
      )}

      {note.medications && note.medications.length > 0 && (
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
  const [error, setError] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<ResultCategory>('all');
  const [localSeen, setLocalSeen] = useState<string[]>([]);
  const [isRequestingVerify, setIsRequestingVerify] = useState(false);
  const [localVerifySent, setLocalVerifySent] = useState(false);

  const langKey: LanguageCode = language in CATEGORY_LABELS ? language : 'se-lat';
  const catLabels = CATEGORY_LABELS[langKey];
  const lockCopy = LOCK_COPY[langKey];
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
    if (loading) return;
    if (!user || !isVerified) {
      setIsLoadingFiles(false);
      return;
    }

    let cancelled = false;
    setIsLoadingFiles(true);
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
    if (!user || seenSet.has(fileName)) return;
    setLocalSeen((prev) => [...prev, fileName]);
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        seenResults: arrayUnion(fileName),
      });
    } catch (err) {
      console.error('Failed to mark file seen:', err);
    }
  };

  const handleShareFile = async (file: UserFile) => {
    markFileSeen(file.name);
    if (navigator.share) {
      try {
        await navigator.share({ title: file.name, url: file.url });
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(file.url);
      toast({ title: lockCopy.shareCopied });
    } catch {
      // ignore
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

  // P0 #3 UI: Render each DoctorNoteCard only ONCE (under the first matching PDF of a multi-PDF package)
  // and NEVER silently hide notes whose PDF was deleted or renamed.
  const { notesByFirstFile, unattachedNotes } = useMemo(() => {
    const allFileNameSet = new Set(files.map((f) => f.name));
    const visibleFileNames = filteredFiles.map((f) => f.name);
    const byFirstFile = new Map<string, ResultNote[]>();
    const unattached: ResultNote[] = [];

    for (const note of resultNotes) {
      const noteFiles = Array.isArray(note.fileNames) ? note.fileNames : [];
      const firstVisibleFile = visibleFileNames.find((name) => noteFiles.includes(name));
      if (firstVisibleFile) {
        const list = byFirstFile.get(firstVisibleFile) || [];
        list.push(note);
        byFirstFile.set(firstVisibleFile, list);
      } else {
        const matchesAnyExistingFile = noteFiles.some((fn) => allFileNameSet.has(fn));
        if (!matchesAnyExistingFile && activeCategory === 'all') {
          unattached.push(note);
        }
      }
    }

    return { notesByFirstFile: byFirstFile, unattachedNotes: unattached };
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
            {T('results_title', 'Moji Nalazi')}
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
                      {T('profile_nav_results', 'Moji Rezultati')}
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
                    ) : filteredFiles.length === 0 && unattachedNotes.length === 0 ? (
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
                      <div className="space-y-3">
                        {filteredFiles.map((file) => {
                          const isNew = !seenSet.has(file.name);
                          const attachedNotes = notesByFirstFile.get(file.name) || [];
                          return (
                            <div
                              key={file.name}
                              className="rounded-xl border border-[#003561]/10 bg-[#F2F6FA]/60 p-3.5 sm:p-4"
                            >
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
                                    asChild
                                    size="icon"
                                    variant="outline"
                                    className="rounded-xl h-9 w-9"
                                    onClick={() => markFileSeen(file.name)}
                                  >
                                    <a
                                      href={file.url}
                                      download={file.name}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      aria-label={lockCopy.downloadAria}
                                    >
                                      <Download className="h-4 w-4" />
                                    </a>
                                  </Button>
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="outline"
                                    className="rounded-xl h-9 w-9"
                                    onClick={() => handleShareFile(file)}
                                    aria-label={lockCopy.shareAria}
                                  >
                                    <Share2 className="h-4 w-4" />
                                  </Button>
                                </div>
                              </div>

                              {attachedNotes.map((note) => (
                                <DoctorNoteCard key={note.id} note={note} langKey={langKey} />
                              ))}
                            </div>
                          );
                        })}

                        {unattachedNotes.length > 0 && (
                          <div className="pt-2 space-y-2.5">
                            {filteredFiles.length > 0 && (
                              <p className="text-xs font-bold uppercase tracking-wide text-[#003561]/75">
                                {(NOTE_COPY[langKey] || NOTE_COPY['se-lat']).standaloneNotesHeading}
                              </p>
                            )}
                            {unattachedNotes.map((note) => (
                              <DoctorNoteCard key={note.id} note={note} langKey={langKey} />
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
