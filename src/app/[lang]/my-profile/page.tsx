"use client";

import { useState, useEffect, useMemo, useRef } from 'react';
import { useAuth } from '@/hooks/use-auth';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useContent } from '@/hooks/use-content';
import { MyProfileSidebarNav } from '@/components/layout/my-profile-sidebar-nav';
import { AppVersionFooter } from '@/components/app-version-footer';
import { Button } from '@/components/ui/button';
import {
  ArrowRight,
  Loader2,
  CheckCircle,
  ClipboardCheck,
  Download,
  Hospital,
  HelpCircle,
  Newspaper,
  ChevronRight,
  LogIn,
  ShieldCheck,
  HeartPulse,
  AlertTriangle,
  Droplets,
  Pill,
  Check,
  RotateCcw,
  Sparkles,
  ExternalLink,
} from 'lucide-react';
import Link from 'next/link';
import { isConfigured, db, signInWithGoogle, logAnalyticsEvent } from '@/lib/firebase/client';
import { EmailLinkSignIn } from '@/components/auth/email-link-signin';
import { LinkClinicEmailCard } from '@/components/auth/link-clinic-email-card';
import { AccountDeletionCard } from '@/components/profile/account-deletion-card';
import { useEventBus } from '@/context/event-bus-context';
import { UserEventType } from '@/lib/events';
import { usePwaInstall } from '@/hooks/use-pwa-install';
import { SmartAppInstallBanner } from '@/components/pwa/smart-app-install-banner';
import { useLanguage } from '@/context/language-context';
import type { LanguageCode } from '@/types/content';
import type { MedicalProfile } from '@/types/user';
import { format } from 'date-fns';

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { doc, updateDoc, writeBatch, collection, getDocs } from 'firebase/firestore';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { requestVerification } from '@/lib/actions/admin-actions';

const contentIds = [
  'profile_title',
  'profile_description',
  'profile_verify_cta_title',
  'profile_verify_cta_desc',
  'profile_verify_cta_button',
  'profile_form_name_label',
  'profile_form_email_label',
  'profile_form_phone_label',
  'profile_form_save_button',
  'profile_toast_update_success_title',
  'profile_toast_update_success_desc',
  'profile_toast_update_error_title',
  'profile_toast_update_error_desc',
  'data_management',
  'deleteAllData',
  'deleteAllDataConfirmTitle',
  'deleteAllDataConfirmDesc',
  'cancel',
  'continue',
  'dataDeletedTitle',
  'dataDeletedDesc',
  'dataDeletedError',
  'verification_request_sent_title',
  'verification_request_sent_desc',
  'verification_request_error_title',
  'verification_request_pending_title',
  'verification_request_pending_desc',
];

const PROFILE_COPY: Record<
  LanguageCode,
  {
    nameRequired: string;
    notLoggedIn: string;
    primaryEmailBadge: string;
    primaryEmailHint: string;
    subtitle: string;
    resetCalTitle: string;
    resetCalBtn: string;
    resetCalConfirmTitle: string;
    resetCalConfirmDesc: string;
    dangerNote: string;
    errorTitle: string;
    verifyErrorFallback: string;
    moreTitle: string;
    prep: string;
    about: string;
    faq: string;
    articles: string;
    privacy: string;
    guide: string;
    installBtn: string;
    playStoreBtn: string;
    iosGuideBtn: string;
    guestTitle: string;
    guestDesc: string;
    guestBtn: string;
  }
> = {
  'se-lat': {
    nameRequired: 'Ime i prezime su obavezni.',
    notLoggedIn: 'Niste prijavljeni.',
    primaryEmailBadge: 'Verifikovan',
    primaryEmailHint: 'Primarni email za prijavu je zaštićen i ne može se menjati. Ako u ordinaciji koristite drugi email, povežite ga ispod.',
    subtitle: 'Upravljajte osnovnim podacima svog naloga.',
    resetCalTitle: 'Resetovanje menstrualnog kalendara',
    resetCalBtn: 'Resetuj kalendar',
    resetCalConfirmTitle: 'Resetovati samo menstrualni kalendar?',
    resetCalConfirmDesc: 'Ovim se brišu svi uneti ciklusi i dnevni simptomi iz kalendara. Vaš Palm + nalog i svi PDF nalazi u sekciji Moji nalazi ostaju potpuno sačuvani.',
    dangerNote: 'Ova opcija briše isključivo unete menstrualne cikluse i simptome iz kalendara. Vaš Palm + nalog i PDF nalazi ostaju sačuvani.',
    errorTitle: 'Greška',
    verifyErrorFallback: 'Došlo je do greške prilikom slanja zahteva.',
    moreTitle: 'Više o ordinaciji i aplikaciji',
    prep: 'Priprema za pregled (ček-liste)',
    about: 'O ordinaciji i lekarima',
    faq: 'Često postavljana pitanja (FAQ)',
    articles: 'Edukativni članci',
    privacy: 'Politika privatnosti',
    guide: 'Vizuelni vodič kroz Palm +',
    installBtn: 'Instaliraj Palm +',
    playStoreBtn: 'Preuzmi sa Google Play-a',
    iosGuideBtn: 'Dodaj Palm + na iPhone (vodič)',
    guestTitle: 'Prijavite se na svoj profil',
    guestDesc: 'Sačuvajte podatke za brže zakazivanje, pratite menstrualni kalendar i pristupite PDF nalazima.',
    guestBtn: 'Prijavi se Google nalogom',
  },
  se: {
    nameRequired: 'Име и презиме су обавезни.',
    notLoggedIn: 'Нисте пријављени.',
    primaryEmailBadge: 'Верификован',
    primaryEmailHint: 'Примарни емаил за пријаву је заштићен и не може се мењати. Ако у ординацији користите други емаил, повежите га испод.',
    subtitle: 'Управљајте основним подацима свог налога.',
    resetCalTitle: 'Ресетовање менструалног календара',
    resetCalBtn: 'Ресетуј календар',
    resetCalConfirmTitle: 'Ресетовати само менструални календар?',
    resetCalConfirmDesc: 'Овим се бришу сви унети циклуси и симптоми из календара. Ваш Palm + налог и ПДФ налази остају сачувани.',
    dangerNote: 'Ова опција брише искључиво унете менструалне циклусе и симптоме из календара. Ваш Palm + налог и ПДФ налази остају сачувани.',
    errorTitle: 'Грешка',
    verifyErrorFallback: 'Дошло је до грешке приликом слања захтева.',
    moreTitle: 'Више о ординацији и апликацији',
    prep: 'Припрема за преглед (чек-листе)',
    about: 'О ординацији и лекарима',
    faq: 'Често постављана питања (FAQ)',
    articles: 'Едукативни чланци',
    privacy: 'Политика приватности',
    guide: 'Визуелни водич кроз Palm +',
    installBtn: 'Инсталирај Palm +',
    playStoreBtn: 'Преузми са Google Play-а',
    iosGuideBtn: 'Додај Palm + на iPhone (водич)',
    guestTitle: 'Пријавите се на свој профил',
    guestDesc: 'Сачувајте податке за брже заказивање, пратите менструални календар и приступите ПДФ налазима.',
    guestBtn: 'Пријави се Google налогом',
  },
  en: {
    nameRequired: 'Full name is required.',
    notLoggedIn: 'You are not signed in.',
    primaryEmailBadge: 'Verified',
    primaryEmailHint: 'Your primary sign-in email is protected and read-only. If you use a different email at the clinic, link it below.',
    subtitle: 'Manage your account details.',
    resetCalTitle: 'Reset Menstrual Calendar',
    resetCalBtn: 'Reset calendar',
    resetCalConfirmTitle: 'Reset your menstrual calendar only?',
    resetCalConfirmDesc: 'This deletes logged menstrual cycles and daily symptoms from your calendar. Your Palm + account and PDF medical reports remain intact.',
    dangerNote: 'This resets only your logged menstrual cycles and calendar symptoms. Your Palm + account and PDF reports remain preserved.',
    errorTitle: 'Error',
    verifyErrorFallback: 'Unable to send verification request.',
    moreTitle: 'More about the clinic & app',
    prep: 'Exam preparation checklists',
    about: 'About our clinic & doctors',
    faq: 'Frequently Asked Questions',
    articles: 'Health Articles',
    privacy: 'Privacy Policy',
    guide: 'Palm + Visual Guide',
    installBtn: 'Install Palm +',
    playStoreBtn: 'Get it on Google Play',
    iosGuideBtn: 'Add Palm + to iPhone (guide)',
    guestTitle: 'Sign in to your profile',
    guestDesc: 'Save your details for faster booking, track your cycle calendar, and access PDF results.',
    guestBtn: 'Sign in with Google',
  },
  ru: {
    nameRequired: 'Укажите имя и фамилию.',
    notLoggedIn: 'Вы не вошли в аккаунт.',
    primaryEmailBadge: 'Подтвержден',
    primaryEmailHint: 'Основной email для входа защищен и доступен только для чтения. Если в клинике указан другой адрес, привяжите его ниже.',
    subtitle: 'Управляйте основными данными вашей учётной записи.',
    resetCalTitle: 'Сброс календаря цикла',
    resetCalBtn: 'Сбросить календарь',
    resetCalConfirmTitle: 'Сбросить только календарь цикла?',
    resetCalConfirmDesc: 'Все записи цикла и симптомы будут удалены из календаря. Ваш аккаунт Palm + и PDF-анализы сохранятся.',
    dangerNote: 'Это действие удаляет только записи цикла и симптомы из календаря. Ваш аккаунт Palm + и PDF-анализы остаются сохранными.',
    errorTitle: 'Ошибка',
    verifyErrorFallback: 'Не удалось отправить запрос на верификацию.',
    moreTitle: 'О клинике и приложении',
    prep: 'Подготовка к приему (чек-листы)',
    about: 'О клинике и врачах',
    faq: 'Частые вопросы (FAQ)',
    articles: 'Статьи о здоровье',
    privacy: 'Политика конфиденциальности',
    guide: 'Визуальный гид по Palm +',
    installBtn: 'Установить Palm +',
    playStoreBtn: 'Скачать из Google Play',
    iosGuideBtn: 'Добавить Palm + на iPhone',
    guestTitle: 'Войдите в свой профиль',
    guestDesc: 'Сохраните данные для быстрой записи, ведите календарь цикла и просматривайте PDF-анализы.',
    guestBtn: 'Войти через Google',
  },
};

type ProfileFormData = {
  displayName: string;
  phone?: string;
};

const BLOOD_TYPE_OPTIONS = ['', '0+', '0-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'] as const;

const ALLERGY_PRESETS: Array<{
  value: string;
  labels: Record<LanguageCode, string>;
}> = [
  {
    value: 'Penicilin',
    labels: {
      'se-lat': 'Penicilin',
      se: 'Пеницилин',
      en: 'Penicillin',
      ru: 'Пенициллин',
    },
  },
  {
    value: 'Cefalosporini',
    labels: {
      'se-lat': 'Cefalosporini',
      se: 'Цефалоспорини',
      en: 'Cephalosporins',
      ru: 'Цефалоспорины',
    },
  },
  {
    value: 'Doksiciklin',
    labels: {
      'se-lat': 'Doksiciklin',
      se: 'Доксициклин',
      en: 'Doxycycline',
      ru: 'Доксициклин',
    },
  },
  {
    value: 'Makrolidi / Azitromicin',
    labels: {
      'se-lat': 'Makrolidi / Azitromicin',
      se: 'Макролиди / Азитромицин',
      en: 'Macrolides / Azithromycin',
      ru: 'Макролиды / Азитромицин',
    },
  },
  {
    value: 'Sulfonamidi',
    labels: {
      'se-lat': 'Sulfonamidi',
      se: 'Сулфонамиди',
      en: 'Sulfonamides',
      ru: 'Сульфаниламиды',
    },
  },
  {
    value: 'Aspirin / Brufen',
    labels: {
      'se-lat': 'Aspirin / Brufen',
      se: 'Аспирин / Бруфен',
      en: 'Aspirin / Ibuprofen',
      ru: 'Аспирин / Ибупрофен',
    },
  },
  {
    value: 'Lateks',
    labels: {
      'se-lat': 'Lateks',
      se: 'Латекс',
      en: 'Latex',
      ru: 'Латекс',
    },
  },
  {
    value: 'Jod / kontrast',
    labels: {
      'se-lat': 'Jod / kontrast',
      se: 'Јод / контраст',
      en: 'Iodine / Contrast',
      ru: 'Йод / контраст',
    },
  },
];

const MEDICAL_CARD_COPY: Record<
  LanguageCode,
  {
    title: string;
    subtitle: string;
    bloodTypeLabel: string;
    bloodTypeUnknown: string;
    allergiesLabel: string;
    allergiesHint: string;
    allergyNotesLabel: string;
    allergyNotesPlaceholder: string;
    chronicTherapyLabel: string;
    chronicTherapyPlaceholder: string;
    saveBtn: string;
    savingBtn: string;
    savedTitle: string;
    savedDesc: string;
    errorTitle: string;
    errorDesc: string;
    updatedLabel: string;
    allergiesCountBadge: (count: number) => string;
  }
> = {
  'se-lat': {
    title: 'Zdravstveni karton u džepu',
    subtitle:
      'Diskretno zabeležite krvnu grupu, alergije i stalnu terapiju — ovi podaci pomažu lekaru ordinacije Palmotićeva pri propisivanju bezbedne terapije.',
    bloodTypeLabel: 'Krvna grupa',
    bloodTypeUnknown: 'Nepoznato',
    allergiesLabel: 'Alergije na lekove i materije',
    allergiesHint: 'Izaberite sve poznate alergije jednim dodirom:',
    allergyNotesLabel: 'Dodatna napomena o alergijama (opciono)',
    allergyNotesPlaceholder: 'npr. alergija na lokalni anestetik, druge lekove ili hranu...',
    chronicTherapyLabel: 'Hronična terapija / važne napomene',
    chronicTherapyPlaceholder:
      'npr. Euthyrox 50 mcg ujutru, insulinska rezistencija, trombofilija, prethodne operacije...',
    saveBtn: 'Sačuvaj zdravstvene podatke',
    savingBtn: 'Čuvam...',
    savedTitle: 'Zdravstveni podaci su sačuvani',
    savedDesc: 'Vaš zdravstveni karton u džepu je ažuriran.',
    errorTitle: 'Greška pri čuvanju',
    errorDesc: 'Nismo uspeli da sačuvamo zdravstvene podatke. Pokušajte ponovo.',
    updatedLabel: 'Ažurirano',
    allergiesCountBadge: (n) => (n === 1 ? '1 alergija' : `${n} alergije`),
  },
  se: {
    title: 'Здравствени картон у џепу',
    subtitle:
      'Дискретно забележите крвну групу, алергије и сталну терапију — ови подаци помажу лекару ординације Палмотићева при прописивању безбедне терапије.',
    bloodTypeLabel: 'Крвна група',
    bloodTypeUnknown: 'Непознато',
    allergiesLabel: 'Алергије на лекове и материје',
    allergiesHint: 'Изаберите све познате алергије једним додиром:',
    allergyNotesLabel: 'Додатна напомена о алергијама (опционо)',
    allergyNotesPlaceholder: 'нпр. алергија на локални анестетик, друге лекове или храну...',
    chronicTherapyLabel: 'Хронична терапија / важне напомене',
    chronicTherapyPlaceholder:
      'нпр. Euthyrox 50 mcg ујутру, инсулинска резистенција, тромбофилија, претходне операције...',
    saveBtn: 'Сачувај здравствене податке',
    savingBtn: 'Чувам...',
    savedTitle: 'Здравствени подаци су сачувани',
    savedDesc: 'Ваш здравствени картон у џепу је ажуриран.',
    errorTitle: 'Грешка при чувању',
    errorDesc: 'Нисмо успели да сачувамо здравствене податке. Покушајте поново.',
    updatedLabel: 'Ажурирано',
    allergiesCountBadge: (n) => (n === 1 ? '1 алергија' : `${n} алергије`),
  },
  en: {
    title: 'Pocket Medical Summary',
    subtitle:
      'Discreetly record your blood type, allergies, and ongoing medications — these details help your Palmotićeva physician prescribe safe therapy.',
    bloodTypeLabel: 'Blood type',
    bloodTypeUnknown: 'Unknown',
    allergiesLabel: 'Medication & material allergies',
    allergiesHint: 'Tap to select any known allergies:',
    allergyNotesLabel: 'Additional allergy notes (optional)',
    allergyNotesPlaceholder: 'e.g. local anesthetics, other medications, or specific reactions...',
    chronicTherapyLabel: 'Ongoing therapy / important notes',
    chronicTherapyPlaceholder:
      'e.g. Levothyroxine 50 mcg daily, insulin resistance, thrombophilia, past surgeries...',
    saveBtn: 'Save medical summary',
    savingBtn: 'Saving...',
    savedTitle: 'Medical summary saved',
    savedDesc: 'Your pocket medical details have been updated.',
    errorTitle: 'Save failed',
    errorDesc: 'Could not save your medical details. Please try again.',
    updatedLabel: 'Updated',
    allergiesCountBadge: (n) => (n === 1 ? '1 allergy' : `${n} allergies`),
  },
  ru: {
    title: 'Медицинская карта в кармане',
    subtitle:
      'Укажите группу крови, аллергии и постоянную терапию — эти данные помогают врачу клиники «Палмотичева» назначать безопасное лечение.',
    bloodTypeLabel: 'Группа крови',
    bloodTypeUnknown: 'Неизвестно',
    allergiesLabel: 'Аллергии на препараты и материалы',
    allergiesHint: 'Отметьте известные аллергии одним нажатием:',
    allergyNotesLabel: 'Дополнительные заметки об аллергиях (необязательно)',
    allergyNotesPlaceholder: 'например, местные анестетики, другие лекарства или реакции...',
    chronicTherapyLabel: 'Постоянная терапия / важные заметки',
    chronicTherapyPlaceholder:
      'например, L-тироксин 50 мкг утром, инсулинорезистентность, тромбофилия, операции...',
    saveBtn: 'Сохранить медицинские данные',
    savingBtn: 'Сохранение...',
    savedTitle: 'Медицинские данные сохранены',
    savedDesc: 'Ваша медицинская карта обновлена.',
    errorTitle: 'Ошибка сохранения',
    errorDesc: 'Не удалось сохранить медицинские данные. Попробуйте снова.',
    updatedLabel: 'Обновлено',
    allergiesCountBadge: (n) => (n === 1 ? '1 аллергия' : `Аллергий: ${n}`),
  },
};

function MedicalProfileCard() {
  const { user, userProfile, loading } = useAuth();
  const { language } = useLanguage();
  const { toast } = useToast();

  const langKey: LanguageCode = language in MEDICAL_CARD_COPY ? language : 'se-lat';
  const copy = MEDICAL_CARD_COPY[langKey];

  const [bloodType, setBloodType] = useState<string>('');
  const [allergies, setAllergies] = useState<string[]>([]);
  const [allergyNotes, setAllergyNotes] = useState<string>('');
  const [chronicTherapy, setChronicTherapy] = useState<string>('');
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const hydratedUidRef = useRef<string | null>(null);

  useEffect(() => {
    if (!userProfile) return;
    const isNewUser = hydratedUidRef.current !== userProfile.uid;
    if (isNewUser || !isDirty) {
      const mp = userProfile.medicalProfile;
      const rawBlood = typeof mp?.bloodType === 'string' ? mp.bloodType.trim() : '';
      const normalizedBlood =
        rawBlood && rawBlood.toLowerCase() !== 'nepoznato' && rawBlood.toLowerCase() !== 'unknown'
          ? rawBlood
          : '';
      const loadedAllergies = Array.isArray(mp?.allergies)
        ? Array.from(
            new Set(
              mp.allergies
                .filter((a): a is string => typeof a === 'string')
                .map((a) => a.trim())
                .filter(Boolean)
            )
          ).slice(0, 25)
        : [];
      setBloodType(normalizedBlood);
      setAllergies(loadedAllergies);
      setAllergyNotes(typeof mp?.allergyNotes === 'string' ? mp.allergyNotes : '');
      setChronicTherapy(typeof mp?.chronicTherapy === 'string' ? mp.chronicTherapy : '');
      setIsDirty(false);
      hydratedUidRef.current = userProfile.uid;
    }
  }, [userProfile, isDirty]);

  if (loading) {
    return (
      <Card className="atelier-card border border-[#003561]/12 rounded-2xl">
        <CardContent className="pt-6 space-y-4">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-20 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (!user) return null;

  const presetValues = new Set(ALLERGY_PRESETS.map((p) => p.value));
  const customSavedAllergies = allergies.filter((a) => !presetValues.has(a));

  const toggleAllergy = (canonicalValue: string) => {
    setIsDirty(true);
    setAllergies((prev) =>
      prev.includes(canonicalValue)
        ? prev.filter((item) => item !== canonicalValue)
        : [...prev, canonicalValue].slice(0, 25)
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || isSaving) return;

    setIsSaving(true);
    try {
      const cleanBloodType = bloodType.trim().slice(0, 16);
      const cleanAllergies = Array.from(
        new Set(
          allergies
            .map((a) => a.trim().slice(0, 100))
            .filter(Boolean)
        )
      ).slice(0, 25);
      const cleanAllergyNotes = allergyNotes.trim().slice(0, 400);
      const cleanChronicTherapy = chronicTherapy.trim().slice(0, 600);

      // Exact allowlisted keys per firestore.rules `isValidMedicalProfile`
      const payload: MedicalProfile = {
        bloodType: cleanBloodType || '',
        allergies: cleanAllergies,
        allergyNotes: cleanAllergyNotes || '',
        chronicTherapy: cleanChronicTherapy || '',
        updatedAt: new Date().toISOString(),
      };

      await updateDoc(doc(db, 'users', user.uid), {
        medicalProfile: payload,
      });

      setAllergyNotes(cleanAllergyNotes);
      setChronicTherapy(cleanChronicTherapy);
      setAllergies(cleanAllergies);
      setIsDirty(false);

      toast({
        title: copy.savedTitle,
        description: copy.savedDesc,
      });
    } catch (err) {
      console.error('Error saving medicalProfile:', err);
      toast({
        variant: 'destructive',
        title: copy.errorTitle,
        description: copy.errorDesc,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const updatedDate =
    userProfile?.medicalProfile?.updatedAt
      ? new Date(userProfile.medicalProfile.updatedAt)
      : null;
  const updatedText =
    updatedDate && !Number.isNaN(updatedDate.getTime())
      ? format(updatedDate, 'dd.MM.yyyy.')
      : null;

  return (
    <Card className="atelier-card border border-[#003561]/12 rounded-2xl overflow-hidden bg-white">
      <CardHeader className="pb-3 border-b border-[#003561]/[0.07] bg-gradient-to-r from-[#F6FAFD] to-white">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <CardTitle className="font-headline text-base sm:text-lg font-normal text-[#003561] flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-[#003561] text-[#F2C94C] flex items-center justify-center shrink-0">
              <HeartPulse className="h-5 w-5" />
            </div>
            <span>{copy.title}</span>
          </CardTitle>
          <div className="flex flex-wrap items-center gap-1.5">
            {bloodType && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#EAF3F8] border border-[#003561]/15 px-2.5 py-0.5 text-[11px] font-bold text-[#003561]">
                <Droplets className="h-3 w-3 text-[#007A82]" />
                {bloodType}
              </span>
            )}
            {allergies.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[11px] font-bold text-rose-800">
                <AlertTriangle className="h-3 w-3 text-rose-600" />
                {copy.allergiesCountBadge(allergies.length)}
              </span>
            )}
          </div>
        </div>
        <p className="text-xs sm:text-sm text-[#42474f] leading-relaxed pt-1">
          {copy.subtitle}
        </p>
      </CardHeader>

      <CardContent className="pt-5">
        <form onSubmit={handleSave} className="space-y-5">
          {/* 1. Blood Type */}
          <div className="space-y-2">
            <label className="text-xs sm:text-sm font-semibold text-[#003561] flex items-center gap-1.5">
              <Droplets className="h-4 w-4 text-[#00A3AD]" />
              {copy.bloodTypeLabel}
            </label>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={copy.bloodTypeLabel}>
              {BLOOD_TYPE_OPTIONS.map((option) => {
                const isSelected = bloodType === option;
                const label = option === '' ? copy.bloodTypeUnknown : option;
                return (
                  <button
                    key={option || 'unknown'}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => {
                      setBloodType(option);
                      setIsDirty(true);
                    }}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold border transition-all touch-manipulation ${
                      isSelected
                        ? 'bg-[#003561] text-white border-[#003561] shadow-xs'
                        : 'bg-white text-[#003561] border-[#003561]/15 hover:bg-[#EAF3F8]/70'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Drug Allergies */}
          <div className="space-y-2.5">
            <div>
              <label className="text-xs sm:text-sm font-semibold text-[#003561] flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-rose-600" />
                {copy.allergiesLabel}
              </label>
              <p className="text-xs text-muted-foreground mt-0.5">{copy.allergiesHint}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {ALLERGY_PRESETS.map((preset) => {
                const isSelected = allergies.includes(preset.value);
                return (
                  <button
                    key={preset.value}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => toggleAllergy(preset.value)}
                    className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-full text-xs sm:text-sm font-medium border transition-all touch-manipulation ${
                      isSelected
                        ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                        : 'bg-[#F8FAFC] text-[#003561] border-[#003561]/15 hover:border-rose-300 hover:bg-rose-50/60'
                    }`}
                  >
                    {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
                    <span>{preset.labels[langKey]}</span>
                  </button>
                );
              })}
              {customSavedAllergies.map((custom) => (
                <button
                  key={custom}
                  type="button"
                  aria-pressed={true}
                  onClick={() => toggleAllergy(custom)}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-full text-xs sm:text-sm font-medium border bg-rose-600 text-white border-rose-600 shadow-xs touch-manipulation"
                >
                  <Check className="h-3.5 w-3.5 shrink-0" />
                  <span>{custom}</span>
                </button>
              ))}
            </div>

            <div className="pt-1 space-y-1.5">
              <label
                htmlFor="medical-allergy-notes"
                className="text-xs font-medium text-[#42474f] block"
              >
                {copy.allergyNotesLabel}
              </label>
              <Input
                id="medical-allergy-notes"
                type="text"
                maxLength={400}
                value={allergyNotes}
                onChange={(e) => {
                  setAllergyNotes(e.target.value);
                  setIsDirty(true);
                }}
                placeholder={copy.allergyNotesPlaceholder}
                className="text-base sm:text-sm"
              />
            </div>
          </div>

          {/* 3. Chronic Therapy & Notes */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="medical-chronic-therapy"
                className="text-xs sm:text-sm font-semibold text-[#003561] flex items-center gap-1.5"
              >
                <Pill className="h-4 w-4 text-[#00A3AD]" />
                {copy.chronicTherapyLabel}
              </label>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {chronicTherapy.length}/600
              </span>
            </div>
            <Textarea
              id="medical-chronic-therapy"
              rows={3}
              maxLength={600}
              value={chronicTherapy}
              onChange={(e) => {
                setChronicTherapy(e.target.value);
                setIsDirty(true);
              }}
              placeholder={copy.chronicTherapyPlaceholder}
              className="resize-y text-base sm:text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <Button
              type="submit"
              disabled={isSaving}
              className="rounded-xl font-semibold min-h-[42px]"
            >
              {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {isSaving ? copy.savingBtn : copy.saveBtn}
            </Button>
            {updatedText && (
              <span className="text-[11px] text-muted-foreground">
                {copy.updatedLabel}: {updatedText}
              </span>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function MoreClinicCard({
  language,
  copy,
  installMode,
  playStoreUrl,
  onInstallClick,
  onOpenGuide,
}: {
  language: LanguageCode;
  copy: (typeof PROFILE_COPY)['se-lat'];
  installMode: 'none' | 'play_store' | 'ios_guide' | 'pwa';
  playStoreUrl: string;
  onInstallClick: () => void;
  onOpenGuide: () => void;
}) {
  return (
    <Card className="atelier-card border-0">
      <CardHeader className="pb-2">
        <CardTitle className="font-headline text-base font-bold text-[#003561] section-title">
          {copy.moreTitle}
        </CardTitle>
      </CardHeader>
      <CardContent className="divide-y divide-[#003561]/[0.07] pt-0">
        <button
          type="button"
          onClick={onOpenGuide}
          className="w-full py-3.5 flex items-center justify-between text-left text-sm font-medium text-[#003561] hover:text-[#007A82]"
        >
          <span className="flex items-center gap-3">
            <Sparkles className="h-4 w-4 text-[#00A3AD]" />
            {copy.guide}
          </span>
          <ChevronRight className="h-4 w-4 opacity-50" />
        </button>
        <Link href={`/${language}/priprema`} className="py-3.5 flex items-center justify-between text-sm font-medium text-[#003561] hover:text-[#007A82] no-underline">
          <span className="flex items-center gap-3"><ClipboardCheck className="h-4 w-4 text-[#00A3AD]" />{copy.prep}</span>
          <ChevronRight className="h-4 w-4 opacity-50" />
        </Link>
        <Link href={`/${language}/about`} className="py-3.5 flex items-center justify-between text-sm font-medium text-[#003561] hover:text-[#007A82] no-underline">
          <span className="flex items-center gap-3"><Hospital className="h-4 w-4 text-[#00A3AD]" />{copy.about}</span>
          <ChevronRight className="h-4 w-4 opacity-50" />
        </Link>
        <Link href={`/${language}/faq`} className="py-3.5 flex items-center justify-between text-sm font-medium text-[#003561] hover:text-[#007A82] no-underline">
          <span className="flex items-center gap-3"><HelpCircle className="h-4 w-4 text-[#00A3AD]" />{copy.faq}</span>
          <ChevronRight className="h-4 w-4 opacity-50" />
        </Link>
        <Link href={`/${language}/articles`} className="py-3.5 flex items-center justify-between text-sm font-medium text-[#003561] hover:text-[#007A82] no-underline">
          <span className="flex items-center gap-3"><Newspaper className="h-4 w-4 text-[#00A3AD]" />{copy.articles}</span>
          <ChevronRight className="h-4 w-4 opacity-50" />
        </Link>
        <Link href={`/${language}/privacy`} className="py-3.5 flex items-center justify-between text-sm font-medium text-[#003561] hover:text-[#007A82] no-underline">
          <span className="flex items-center gap-3"><ShieldCheck className="h-4 w-4 text-[#00A3AD]" />{copy.privacy}</span>
          <ChevronRight className="h-4 w-4 opacity-50" />
        </Link>
        {installMode === 'play_store' && (
          <div className="pt-4">
            <Button asChild variant="secondary" className="w-full font-semibold">
              <a
                href={playStoreUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() =>
                  logAnalyticsEvent('google_play_download_clicked', { source: 'my_profile' })
                }
                className="no-underline"
              >
                <ExternalLink className="h-4 w-4 mr-2" />
                {copy.playStoreBtn}
              </a>
            </Button>
          </div>
        )}
        {(installMode === 'ios_guide' || installMode === 'pwa') && (
          <div className="pt-4">
            <Button type="button" variant="secondary" className="w-full font-semibold" onClick={onInstallClick}>
              <Download className="h-4 w-4 mr-2" />
              {installMode === 'ios_guide' ? copy.iosGuideBtn : copy.installBtn}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ProfileForm() {
  const { user, userProfile, loading } = useAuth();
  const { language } = useLanguage();
  const { toast } = useToast();
  const { content, loading: contentLoading } = useContent(contentIds);

  const langKey: LanguageCode = language in PROFILE_COPY ? language : 'se-lat';
  const copy = PROFILE_COPY[langKey];
  const T = (id: string) => content[id] || '';
  const hydratedUidRef = useRef<string | null>(null);

  const profileFormSchema = useMemo(
    () =>
      z.object({
        displayName: z.string().trim().min(2, copy.nameRequired),
        phone: z.string().optional(),
      }),
    [copy.nameRequired]
  );

  const form = useForm<ProfileFormData>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: {
      displayName: '',
      phone: '',
    },
  });

  useEffect(() => {
    if (!userProfile) return;
    const isNewUser = hydratedUidRef.current !== userProfile.uid;
    if (isNewUser || !form.formState.isDirty) {
      form.reset({
        displayName: userProfile.displayName || '',
        phone: userProfile.phone || '',
      });
      hydratedUidRef.current = userProfile.uid;
    }
  }, [userProfile, form]);

  async function onSubmit(data: ProfileFormData) {
    if (!user) {
      toast({
        variant: 'destructive',
        title: T('profile_toast_update_error_title') || copy.errorTitle,
        description: copy.notLoggedIn,
      });
      return;
    }

    const trimmedName = data.displayName.trim();
    const trimmedPhone = (data.phone || '').trim();

    try {
      const userDocRef = doc(db, 'users', user.uid);
      await updateDoc(userDocRef, {
        displayName: trimmedName,
        phone: trimmedPhone || null,
      });

      form.reset({
        displayName: trimmedName,
        phone: trimmedPhone,
      });

      toast({
        title: T('profile_toast_update_success_title') || 'Sačuvano',
        description: T('profile_toast_update_success_desc') || 'Podaci su ažurirani.',
      });
    } catch (error) {
      console.error('Error updating profile:', error);
      toast({
        variant: 'destructive',
        title: T('profile_toast_update_error_title') || copy.errorTitle,
        description: T('profile_toast_update_error_desc') || copy.verifyErrorFallback,
      });
    }
  }

  if (loading || contentLoading) {
    return (
      <Card>
        <CardContent className="pt-6 space-y-6">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-1/3" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardContent className="pt-6">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
            <FormField
              control={form.control}
              name="displayName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{T('profile_form_name_label') || 'Full Name'}</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium leading-none">
                  {T('profile_form_email_label') || 'Email Address'}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                  <ShieldCheck className="h-3 w-3 text-emerald-600" />
                  {copy.primaryEmailBadge}
                </span>
              </div>
              <Input
                type="email"
                value={user?.email || userProfile?.email || ''}
                readOnly
                disabled
                className="bg-muted/60 text-[#003561] opacity-90 cursor-not-allowed"
              />
              <p className="text-xs text-muted-foreground leading-relaxed">
                {copy.primaryEmailHint}
              </p>
            </div>
            <FormField
              control={form.control}
              name="phone"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{T('profile_form_phone_label') || 'Phone Number'}</FormLabel>
                  <FormControl>
                    <Input type="tel" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {T('profile_form_save_button') || 'Save Changes'}
            </Button>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
}

function ProfilePageSkeleton() {
  return (
    <div className="flex-1 space-y-8 p-8 pt-6 md:p-0">
      <div className="flex items-center justify-between space-y-2">
        <Skeleton className="h-8 w-1/4" />
      </div>
      <div className="space-y-4">
        <Card><CardContent className="pt-6"><Skeleton className="h-24 w-full" /></CardContent></Card>
        <Card>
          <CardHeader><Skeleton className="h-6 w-1/3" /></CardHeader>
          <CardContent>
            <Skeleton className="h-5 w-full mb-4" />
            <Skeleton className="h-10 w-48" />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function MyProfilePage() {
  const { user, userProfile, role, loading } = useAuth();
  const { content } = useContent(contentIds);
  const { language } = useLanguage();
  const { toast } = useToast();
  const { emit } = useEventBus();
  const { canInstall, isIOS, isAndroid, isStandalone, isInstalled, playStoreUrl } = usePwaInstall();

  const langKey: LanguageCode = language in PROFILE_COPY ? language : 'se-lat';
  const copy = PROFILE_COPY[langKey];
  const T = (id: string, fallback?: string) => content[id] || fallback || id;
  const [isDeleteAlertOpen, setIsDeleteAlertOpen] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleGuestSignIn = async () => {
    try {
      await signInWithGoogle();
    } catch (error: any) {
      if (error.code !== 'auth/popup-closed-by-user' && error.code !== 'auth/cancelled-popup-request') {
        console.error('Error signing in:', error);
      }
    }
  };

  const installMode: 'none' | 'play_store' | 'ios_guide' | 'pwa' =
    isStandalone || isInstalled
      ? 'none'
      : isAndroid
      ? 'none'
      : isIOS
      ? 'none'
      : canInstall && Boolean(user)
      ? 'pwa'
      : 'none';

  const handleRequestVerification = async () => {
    if (!user) return;
    setIsVerifying(true);
    try {
      const idToken = await user.getIdToken();
      const result = await requestVerification(idToken);
      setIsVerifying(false);

      if (result.success) {
        toast({
          title: T('verification_request_sent_title', 'Zahtev poslat'),
          description: T('verification_request_sent_desc'),
        });
      } else {
        toast({
          variant: 'destructive',
          title: T('verification_request_error_title', copy.errorTitle),
          description: result.error || copy.verifyErrorFallback,
        });
      }
    } catch (err: any) {
      setIsVerifying(false);
      toast({
        variant: 'destructive',
        title: T('verification_request_error_title', copy.errorTitle),
        description: err?.message || copy.verifyErrorFallback,
      });
    }
  };

  const handleDeleteAllData = async () => {
    if (!user || isDeleting) return;
    setIsDeleting(true);
    try {
      const eventsRef = collection(db, 'users', user.uid, 'dailyEvents');
      const eventsSnapshot = await getDocs(eventsRef);

      const eventDocs = eventsSnapshot.docs;
      const CHUNK_SIZE = 400;
      for (let i = 0; i < eventDocs.length; i += CHUNK_SIZE) {
        const chunkBatch = writeBatch(db);
        eventDocs.slice(i, i + CHUNK_SIZE).forEach((d) => chunkBatch.delete(d.ref));
        await chunkBatch.commit();
      }

      const finalBatch = writeBatch(db);
      finalBatch.delete(doc(db, 'users', user.uid, 'cycleData', 'main'));
      finalBatch.update(doc(db, 'users', user.uid), {
        hasCompletedOnboarding: false,
        trackingMode: 'cycling',
        lastPeriodDate: null,
        lastLateNotifCycleKey: null,
      });
      await finalBatch.commit();

      setIsDeleteAlertOpen(false);
      toast({ title: T('dataDeletedTitle'), description: T('dataDeletedDesc') });
    } catch (error) {
      console.error('Error deleting all data:', error);
      toast({ variant: 'destructive', title: copy.errorTitle, description: T('dataDeletedError') });
    } finally {
      setIsDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="container mx-auto px-4 py-8">
        <div className="flex flex-col space-y-8 lg:flex-row lg:space-x-12 lg:space-y-0">
          <aside className="lg:w-1/5"><MyProfileSidebarNav /></aside>
          <ProfilePageSkeleton />
        </div>
      </div>
    );
  }

  if (role === 'unauthenticated') {
    return (
      <div className="pb-24">
        <section className="atelier-hero py-6 md:py-8">
          <div className="container mx-auto px-4 max-w-2xl relative z-10">
            <h1 className="text-[clamp(1.5rem,3vw,2.2rem)] font-headline font-normal text-white tracking-tight">
              {T('profile_title', 'Moj profil')}
            </h1>
          </div>
        </section>
        <div className="container mx-auto px-4 max-w-2xl py-6 space-y-5">
          <Card className="atelier-card border-0 bg-[#FDF4D7]">
            <CardContent className="p-6 space-y-3">
              <h2 className="font-headline text-lg font-bold text-[#003561]">{copy.guestTitle}</h2>
              <p className="text-sm text-[#42474f] leading-relaxed">{copy.guestDesc}</p>
              <Button onClick={handleGuestSignIn} disabled={!isConfigured()} className="w-full">
                <LogIn className="h-4 w-4 mr-2" />
                {copy.guestBtn}
              </Button>
              <EmailLinkSignIn returnTo={`/${langKey}/my-profile`} />
            </CardContent>
          </Card>
          <SmartAppInstallBanner mode="persistent" />
          <MoreClinicCard
            language={langKey}
            copy={copy}
            installMode={installMode}
            playStoreUrl={playStoreUrl}
            onInstallClick={() => emit(UserEventType.PwaInstallPrompt)}
            onOpenGuide={() => emit(UserEventType.WalkthroughStart)}
          />
          <AppVersionFooter />
        </div>
      </div>
    );
  }

  return (
    <div className="pb-24">
      <section className="atelier-hero py-6 md:py-8">
        <div className="container mx-auto px-4 relative z-10">
          <h1 className="text-[clamp(1.5rem,3vw,2.2rem)] font-headline font-normal text-white tracking-tight">
            {T('profile_title', 'Moj Profil')}
          </h1>
          <p className="text-white/80 text-xs sm:text-sm mt-1">
            {copy.subtitle}
          </p>
        </div>
      </section>
      <div className="container mx-auto py-8 px-4">
        <div className="flex flex-col space-y-8 lg:flex-row lg:space-x-12 lg:space-y-0">
          <aside className="lg:w-1/5"><MyProfileSidebarNav /></aside>
          <div className="flex-1 lg:max-w-2xl space-y-6">
            <ProfileForm />
            <MedicalProfileCard />
            <LinkClinicEmailCard />
            {role === 'authenticated' && (
              <Card>
                <CardHeader>
                  <CardTitle>
                    {userProfile?.verificationRequested
                      ? T('verification_request_pending_title')
                      : T('profile_verify_cta_title')}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-muted-foreground mb-4">
                    {userProfile?.verificationRequested
                      ? T('verification_request_pending_desc')
                      : T('profile_verify_cta_desc')}
                  </p>
                  {userProfile?.verificationRequested ? (
                    <Button disabled className="bg-muted text-muted-foreground">
                      <CheckCircle className="mr-2 h-4 w-4" />
                      {T('verification_request_sent_title')}
                    </Button>
                  ) : (
                    <Button onClick={handleRequestVerification} disabled={isVerifying}>
                      {isVerifying && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      {T('profile_verify_cta_button')}
                      <ArrowRight className="ml-2 h-4 w-4" />
                    </Button>
                  )}
                </CardContent>
              </Card>
            )}

            <SmartAppInstallBanner mode="persistent" />

            <MoreClinicCard
              language={langKey}
              copy={copy}
              installMode={installMode}
              playStoreUrl={playStoreUrl}
              onInstallClick={() => emit(UserEventType.PwaInstallPrompt)}
              onOpenGuide={() => emit(UserEventType.WalkthroughStart)}
            />

            <Card className="border border-amber-200/80 bg-amber-50/40 rounded-2xl">
              <CardHeader className="pb-2">
                <CardTitle className="font-headline text-base sm:text-lg font-bold text-[#003561] flex items-center gap-2">
                  <RotateCcw className="h-4 w-4 text-amber-700 shrink-0" />
                  <span>{copy.resetCalTitle}</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-xs sm:text-sm text-[#42474f] leading-relaxed">
                  {copy.dangerNote}
                </p>
                <AlertDialog open={isDeleteAlertOpen} onOpenChange={setIsDeleteAlertOpen}>
                  <AlertDialogTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full rounded-xl border-amber-300 bg-white text-[#003561] hover:bg-amber-50 font-semibold min-h-[42px]"
                    >
                      <RotateCcw className="h-4 w-4 mr-2 text-amber-700" />
                      {copy.resetCalBtn}
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent className="rounded-2xl">
                    <AlertDialogHeader>
                      <AlertDialogTitle>{copy.resetCalConfirmTitle}</AlertDialogTitle>
                      <AlertDialogDescription>{copy.resetCalConfirmDesc}</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel autoFocus>{T('cancel', 'Otkaži')}</AlertDialogCancel>
                      <AlertDialogAction onClick={handleDeleteAllData} disabled={isDeleting}>
                        {isDeleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        {copy.resetCalBtn}
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </CardContent>
            </Card>

            <AccountDeletionCard />

            <AppVersionFooter />
          </div>
        </div>
      </div>
    </div>
  );
}
