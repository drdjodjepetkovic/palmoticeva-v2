
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { CalendarIcon, Loader2, Lock } from "lucide-react";
import { format, getDay, isValid, parseISO } from "date-fns";
import { useContent } from "@/hooks/use-content";
import { useToast } from "@/hooks/use-toast";
import { Skeleton } from "@/components/ui/skeleton";
import { useLanguage } from "@/context/language-context";
import { sr, ru, srLatn, enUS } from 'date-fns/locale';
import type { LanguageCode } from '@/types/content';
import type { Locale } from 'date-fns';
import { useState, useEffect, useMemo, useRef, Suspense } from "react";
import { useAuth } from "@/hooks/use-auth";
import { auth, db, googleProvider, isConfigured, logAnalyticsEvent } from '@/lib/firebase/client';
import { signInWithPopup, updateEmail } from 'firebase/auth';
import { doc, updateDoc } from 'firebase/firestore';
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useEventBus } from "@/context/event-bus-context";
import { UserEventType } from "@/lib/events";
import { useSearchParams } from "next/navigation";
import { diffCalendarDays, fromPickerDate, getTodayBelgrade } from "@/lib/cycle-utils";

const contentIds = [
  "appointments_title",
  "appointments_inquiry_title",
  "appointments_tab_booking",
  "appointments_tab_contact",
  "appointments_fullname_label",
  "appointments_email_label",
  "appointments_phone_label",
  "appointments_date_label",
  "appointments_date_placeholder",
  "appointments_time_label",
  "appointments_time_morning",
  "appointments_time_midday",
  "appointments_time_afternoon",
  "appointments_message_label",
  "appointments_message_placeholder",
  "appointments_contact_message_placeholder",
  "appointments_submit_button",
  "appointments_contact_submit_button",
  "appointments_secure_text",
  "appointments_toast_success_title",
  "appointments_toast_success_desc",
  "appointments_toast_error_title",
  "appointments_toast_error_desc",
  "appointments_dialog_save_info_title",
  "appointments_dialog_save_info_desc",
  "appointments_dialog_save_info_confirm",
  "appointments_dialog_save_info_cancel",
  "appointments_dialog_update_profile_title",
  "appointments_dialog_update_profile_desc",
  "appointments_dialog_update_profile_confirm",
  "appointments_dialog_update_profile_cancel",
  "toast_profile_updated_title",
  "toast_profile_updated_desc",
  "toast_profile_update_error_title",
  "toast_profile_update_error_desc",
  "verification_request_sent_title",
  "verification_request_sent_desc",
  "verification_request_error_title",
];

const localeMap: Record<LanguageCode, Locale> = {
  en: enUS,
  se: sr,
  ru: ru,
  "se-lat": srLatn,
};

const QUICK_SERVICES: Record<LanguageCode, { heading: string; items: string[] }> = {
  'se-lat': {
    heading: 'Brz izbor usluge (opciono)',
    items: [
      'Kompletan pregled',
      'Ultrazvučni pregled',
      'Praćenje trudnoće',
      'Brisevi / PAPA',
      'Konsultacija',
      'Kontrolni pregled',
    ],
  },
  se: {
    heading: 'Брз избор услуге (опционо)',
    items: [
      'Комплетан преглед',
      'Ултразвучни преглед',
      'Праћење трудноће',
      'Брисеви / ПАПА',
      'Консултација',
      'Контролни преглед',
    ],
  },
  en: {
    heading: 'Quick service select (optional)',
    items: [
      'Complete exam',
      'Ultrasound exam',
      'Pregnancy care',
      'Swabs / PAP test',
      'Consultation',
      'Follow-up visit',
    ],
  },
  ru: {
    heading: 'Быстрый выбор услуги (необязательно)',
    items: [
      'Полный осмотр',
      'УЗИ обследование',
      'Ведение беременности',
      'Мазки / ПАП-тест',
      'Консультация',
      'Контрольный прием',
    ],
  },
};

const BOOKING_COPY: Record<
  LanguageCode,
  {
    nameRequired: string;
    emailInvalid: string;
    phoneRequired: string;
    dateRequired: string;
    timeRequired: string;
    contactMessageRequired: string;
    saturdayNote: string;
    reauthEmailNote: string;
    emailUpdateSkippedNote: string;
    askStatusTitle: string;
    askStatusDesc: string;
    firstTimeBtn: string;
    existingPatientBtn: string;
    saveNewTitle: string;
    saveNewDesc: string;
    noThanksBtn: string;
    yesSaveBtn: string;
    loginExistingTitle: string;
    loginExistingDesc: string;
    cancelBtn: string;
    loginVerifyBtn: string;
    servicePrefix: string;
  }
> = {
  'se-lat': {
    nameRequired: 'Ime i prezime su obavezni.',
    emailInvalid: 'Unesite validnu email adresu.',
    phoneRequired: 'Broj telefona je obavezan.',
    dateRequired: 'Datum je obavezan.',
    timeRequired: 'Morate izabrati vreme.',
    contactMessageRequired: 'Molimo napišite Vaše pitanje ili poruku.',
    saturdayNote: 'Subotom ordinacija radi od 08:00 do 15:00 — popodnevni termin nije dostupan.',
    reauthEmailNote: 'Ime i telefon su sačuvani, ali promena email adrese zahteva ponovnu prijavu.',
    emailUpdateSkippedNote: 'Ime i telefon su sačuvani. Email adresa naloga ostaje vezana za Google nalog.',
    askStatusTitle: 'Da li ste prvi put kod nas?',
    askStatusDesc: 'Izaberite jednu od opcija da nastavite.',
    firstTimeBtn: 'Prvi put sam ovde',
    existingPatientBtn: 'Već sam Vaš pacijent',
    saveNewTitle: 'Drago nam je!',
    saveNewDesc: 'Da li želite da kreiramo nalog i sačuvamo Vaše podatke za ubuduće?',
    noThanksBtn: 'Ne, hvala',
    yesSaveBtn: 'Da, sačuvaj podatke',
    loginExistingTitle: 'Prijavite se',
    loginExistingDesc: 'Prijavite se na svoj nalog da biste postali verifikovani pacijent i ostvarili pun pristup aplikaciji.',
    cancelBtn: 'Odustani',
    loginVerifyBtn: 'Prijavi se i verifikuj',
    servicePrefix: 'Zainteresovana sam za uslugu',
  },
  se: {
    nameRequired: 'Име и презиме су обавезни.',
    emailInvalid: 'Унесите валидну емаил адресу.',
    phoneRequired: 'Број телефона је обавезан.',
    dateRequired: 'Датум је обавезан.',
    timeRequired: 'Морате изабрати време.',
    contactMessageRequired: 'Молимо напишите Ваше питање или поруку.',
    saturdayNote: 'Суботом ординација ради од 08:00 до 15:00 — поподневни термин није доступан.',
    reauthEmailNote: 'Име и телефон су сачувани, али промена емаил адресе захтева поновну пријаву.',
    emailUpdateSkippedNote: 'Име и телефон су сачувани. Емаил адреса остаје везана за Google налог.',
    askStatusTitle: 'Да ли сте први пут код нас?',
    askStatusDesc: 'Изаберите једну од опција да наставите.',
    firstTimeBtn: 'Први пут сам овде',
    existingPatientBtn: 'Већ сам Ваш пацијент',
    saveNewTitle: 'Драго нам је!',
    saveNewDesc: 'Да ли желите да креирамо налог и сачувамо Ваше податке за убудуће?',
    noThanksBtn: 'Не, хвала',
    yesSaveBtn: 'Да, сачувај податке',
    loginExistingTitle: 'Пријавите се',
    loginExistingDesc: 'Пријавите се на свој налог да бисте постали верификовани пацијент и остварили пун приступ апликацији.',
    cancelBtn: 'Одустани',
    loginVerifyBtn: 'Пријави се и верификуј',
    servicePrefix: 'Заинтересована сам за услугу',
  },
  en: {
    nameRequired: 'Full name is required.',
    emailInvalid: 'Please enter a valid email address.',
    phoneRequired: 'Phone number is required.',
    dateRequired: 'Please choose a date.',
    timeRequired: 'Please select a preferred time slot.',
    contactMessageRequired: 'Please write your question or message.',
    saturdayNote: 'On Saturdays the clinic is open 08:00–15:00 — the afternoon slot is unavailable.',
    reauthEmailNote: 'Your name and phone were saved, but changing your email requires signing in again.',
    emailUpdateSkippedNote: 'Your name and phone were saved. Your account email remains linked to Google.',
    askStatusTitle: 'Is this your first visit with us?',
    askStatusDesc: 'Choose an option to continue.',
    firstTimeBtn: 'First time here',
    existingPatientBtn: 'Already a patient',
    saveNewTitle: 'Welcome!',
    saveNewDesc: 'Would you like to create an account and save your details for faster future bookings?',
    noThanksBtn: 'No, thanks',
    yesSaveBtn: 'Yes, save my details',
    loginExistingTitle: 'Sign in',
    loginExistingDesc: 'Sign in to become a verified patient and unlock full access to your PDF results and reminders.',
    cancelBtn: 'Cancel',
    loginVerifyBtn: 'Sign in & verify',
    servicePrefix: 'I would like to book',
  },
  ru: {
    nameRequired: 'Укажите имя и фамилию.',
    emailInvalid: 'Введите корректный email.',
    phoneRequired: 'Укажите номер телефона.',
    dateRequired: 'Выберите дату.',
    timeRequired: 'Выберите удобное время.',
    contactMessageRequired: 'Пожалуйста, напишите ваш вопрос или сообщение.',
    saturdayNote: 'По субботам клиника работает с 08:00 до 15:00 — вечернее время недоступно.',
    reauthEmailNote: 'Имя и телефон сохранены, но для смены email требуется повторный вход.',
    emailUpdateSkippedNote: 'Имя и телефон сохранены. Email остается привязанным к аккаунту Google.',
    askStatusTitle: 'Вы у нас впервые?',
    askStatusDesc: 'Выберите подходящий вариант.',
    firstTimeBtn: 'Я здесь впервые',
    existingPatientBtn: 'Я уже ваша пациентка',
    saveNewTitle: 'Рады знакомству!',
    saveNewDesc: 'Хотите создать аккаунт и сохранить данные для быстрой записи в будущем?',
    noThanksBtn: 'Нет, спасибо',
    yesSaveBtn: 'Да, сохранить данные',
    loginExistingTitle: 'Войти в аккаунт',
    loginExistingDesc: 'Войдите, чтобы подтвердить статус пациентки и получить полный доступ к анализам.',
    cancelBtn: 'Отмена',
    loginVerifyBtn: 'Войти и подтвердить',
    servicePrefix: 'Меня интересует услуга',
  },
};

type FormMode = 'appointment' | 'contact';
type PatientStatus = 'new' | 'existing';
type PostSubmitState = 'idle' | 'ask_status' | 'ask_save_new' | 'ask_login_existing' | 'ask_update_existing';

type FormData = {
  fullName: string;
  email: string;
  phone: string;
  date: Date;
  time: 'morning' | 'midday' | 'afternoon';
  message?: string;
};

function AppointmentsPageContent() {
  const { content } = useContent(contentIds);
  const { toast } = useToast();
  const { language } = useLanguage();
  const { user, userProfile } = useAuth();
  const { emit } = useEventBus();
  const searchParams = useSearchParams();

  const langKey: LanguageCode = language in BOOKING_COPY ? language : 'se-lat';
  const copy = BOOKING_COPY[langKey];
  const quickServices = QUICK_SERVICES[langKey];
  const today = useMemo(() => getTodayBelgrade(), []);

  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [postSubmitState, setPostSubmitState] = useState<PostSubmitState>('idle');
  const [latestFormData, setLatestFormData] = useState<Partial<FormData> | null>(null);
  const [formMode, setFormMode] = useState<FormMode>('appointment');
  const [selectedChips, setSelectedChips] = useState<string[]>([]);

  const hydratedProfileUidRef = useRef<string | null>(null);
  const appliedQueryRef = useRef<string>('');

  const formSchema = useMemo(
    () =>
      z.object({
        fullName: z.string().trim().min(2, copy.nameRequired),
        email: z.string().trim().email(copy.emailInvalid),
        phone: z.string().trim().min(6, copy.phoneRequired),
        date: z.date({ required_error: copy.dateRequired }),
        time: z.enum(['morning', 'midday', 'afternoon'], { required_error: copy.timeRequired }),
        message: z.string().optional(),
      }),
    [copy.nameRequired, copy.emailInvalid, copy.phoneRequired, copy.dateRequired, copy.timeRequired]
  );

  const T = (id: string, fallback?: string) => content[id] || fallback || id;
  const TS = (id: string) => (content[id] ? content[id] : <Skeleton className="h-5 w-32" />);

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      fullName: '',
      email: '',
      phone: '',
      message: '',
    },
  });

  const watchedDate = form.watch('date');
  const isSaturdaySelected = Boolean(watchedDate && getDay(watchedDate) === 6);

  // Clear afternoon slot automatically if user picks a Saturday
  useEffect(() => {
    if (isSaturdaySelected && form.getValues('time') === 'afternoon') {
      form.setValue('time', undefined as unknown as 'morning');
    }
  }, [isSaturdaySelected, form]);

  // Reset chip selection cleanly when switching language
  useEffect(() => {
    setSelectedChips([]);
  }, [langKey]);

  // Hydrate user profile fields WITHOUT wiping user's typed values or tab state
  useEffect(() => {
    if (!userProfile) return;
    const isNewUser = hydratedProfileUidRef.current !== userProfile.uid;
    const dirty = form.formState.dirtyFields;
    if (isNewUser || !dirty.fullName) {
      form.setValue('fullName', userProfile.displayName || '', { shouldDirty: false });
    }
    if (isNewUser || !dirty.email) {
      form.setValue('email', userProfile.email || user?.email || '', { shouldDirty: false });
    }
    if (isNewUser || !dirty.phone) {
      form.setValue('phone', userProfile.phone || '', { shouldDirty: false });
    }
    hydratedProfileUidRef.current = userProfile.uid;
  }, [userProfile, user?.email, form]);

  // Apply URL query parameters once per unique query string
  const queryString = searchParams.toString();
  useEffect(() => {
    if (!queryString || appliedQueryRef.current === `${queryString}:${langKey}`) return;
    appliedQueryRef.current = `${queryString}:${langKey}`;

    const queryDate = searchParams.get('date');
    const queryTimeSlot = searchParams.get('timeSlot') as 'morning' | 'midday' | 'afternoon' | null;
    const queryMessage = searchParams.get('message');
    const queryUsluga = searchParams.get('usluga');

    let validQueryDate: Date | undefined;
    if (queryDate) {
      try {
        const parsed = parseISO(queryDate);
        if (isValid(parsed)) {
          const pickedCal = fromPickerDate(parsed);
          const isPast = diffCalendarDays(pickedCal, today) < 0;
          const isSunday = getDay(parsed) === 0;
          if (!isPast && !isSunday) {
            validQueryDate = parsed;
            form.setValue('date', parsed, { shouldDirty: false });
          }
        }
      } catch (e) {
        console.error('Invalid date from query param', e);
      }
    }

    if (queryTimeSlot && (queryTimeSlot === 'morning' || queryTimeSlot === 'midday' || queryTimeSlot === 'afternoon')) {
      const satConflict = validQueryDate && getDay(validQueryDate) === 6 && queryTimeSlot === 'afternoon';
      if (!satConflict) {
        form.setValue('time', queryTimeSlot, { shouldDirty: false });
      }
    }

    if (queryMessage) {
      form.setValue('message', queryMessage, { shouldDirty: false });
    } else if (queryUsluga) {
      form.setValue('message', `${copy.servicePrefix}: ${queryUsluga}`, { shouldDirty: false });
    }
  }, [queryString, searchParams, form, langKey, copy.servicePrefix, today]);

  const handleToggleServiceChip = (serviceLabel: string) => {
    const isSelected = selectedChips.includes(serviceLabel);
    const nextChips = isSelected
      ? selectedChips.filter((s) => s !== serviceLabel)
      : [...selectedChips, serviceLabel];
    setSelectedChips(nextChips);

    if (!isSelected) {
      logAnalyticsEvent('appointment_service_chip_selected', { service: serviceLabel, language: langKey });
    }

    const currentMsg = (form.getValues('message') || '').trim();
    const allChipLabels = quickServices.items;
    const parts = currentMsg
      .split(',')
      .map((p) => p.trim())
      .filter((p) => p && !allChipLabels.includes(p));
    const combined = [...nextChips, ...parts].join(', ');
    form.setValue('message', combined, { shouldDirty: true });
  };

  const handleTabChange = (value: string) => {
    const newMode = value as FormMode;
    setFormMode(newMode);
    if (newMode === 'contact') {
      form.setValue('date', new Date(), { shouldDirty: false });
      form.setValue('time', 'morning', { shouldDirty: false });
      form.clearErrors(['date', 'time', 'message']);
    } else {
      form.resetField('date');
      form.resetField('time');
      form.clearErrors(['date', 'time', 'message']);
    }
  };

  const resetAfterSubmit = (overrideProfile?: { fullName?: string; email?: string; phone?: string }) => {
    form.reset({
      fullName: overrideProfile?.fullName ?? userProfile?.displayName ?? '',
      email: overrideProfile?.email ?? userProfile?.email ?? user?.email ?? '',
      phone: overrideProfile?.phone ?? userProfile?.phone ?? '',
      message: '',
      date: formMode === 'contact' ? new Date() : undefined,
      time: formMode === 'contact' ? 'morning' : undefined,
    });
    setSelectedChips([]);
  };

  const handleSignIn = async (isExistingPatient: boolean = false) => {
    setPostSubmitState('idle');
    if (latestFormData) {
      localStorage.setItem(
        'pending_user_data',
        JSON.stringify({
          displayName: latestFormData.fullName,
          phone: latestFormData.phone,
        })
      );
    }

    if (isExistingPatient) {
      localStorage.setItem('pending_verification_request', 'true');
    }

    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error: any) {
      if (error.code !== 'auth/popup-closed-by-user' && error.code !== 'auth/cancelled-popup-request') {
        console.error('Error signing in with Google: ', error);
      }
    }
  };

  const handleUpdateProfile = async () => {
    if (!user || !latestFormData) {
      setPostSubmitState('idle');
      return;
    }

    const trimmedName = latestFormData.fullName?.trim();
    const trimmedPhone = latestFormData.phone?.trim();
    const trimmedEmail = latestFormData.email?.trim();
    const currentEmail = (userProfile?.email || user.email || '').trim();

    const firestoreUpdates: { displayName?: string; email?: string; phone?: string } = {};
    if (trimmedName && trimmedName !== (userProfile?.displayName || '').trim()) {
      firestoreUpdates.displayName = trimmedName;
    }
    if (trimmedPhone && trimmedPhone !== (userProfile?.phone || '').trim()) {
      firestoreUpdates.phone = trimmedPhone;
    }

    const emailChanged =
      Boolean(trimmedEmail) && trimmedEmail!.toLowerCase() !== currentEmail.toLowerCase();

    let emailWarning: string | null = null;
    if (emailChanged && trimmedEmail) {
      try {
        await updateEmail(user, trimmedEmail);
        firestoreUpdates.email = trimmedEmail;
      } catch (err: any) {
        console.warn('Email update skipped/rejected by Auth:', err?.code);
        emailWarning =
          err?.code === 'auth/requires-recent-login'
            ? copy.reauthEmailNote
            : copy.emailUpdateSkippedNote;
      }
    }

    if (Object.keys(firestoreUpdates).length > 0) {
      try {
        const userDocRef = doc(db, 'users', user.uid);
        await updateDoc(userDocRef, firestoreUpdates);
        toast({
          title: T('toast_profile_updated_title'),
          description: emailWarning || T('toast_profile_updated_desc'),
        });
      } catch (error) {
        console.error('Error updating profile:', error);
        toast({
          variant: 'destructive',
          title: T('toast_profile_update_error_title'),
          description: T('toast_profile_update_error_desc'),
        });
      }
    } else if (emailWarning) {
      toast({
        variant: 'destructive',
        title: T('toast_profile_update_error_title'),
        description: emailWarning,
      });
    }

    resetAfterSubmit({
      fullName: firestoreUpdates.displayName ?? userProfile?.displayName ?? '',
      email: firestoreUpdates.email ?? userProfile?.email ?? user.email ?? '',
      phone: firestoreUpdates.phone ?? userProfile?.phone ?? '',
    });
    setPostSubmitState('idle');
  };

  async function onSubmit(data: FormData) {
    if (formMode === 'contact' && !(data.message || '').trim()) {
      form.setError('message', { type: 'manual', message: copy.contactMessageRequired });
      return;
    }
    if (formMode === 'appointment' && getDay(data.date) === 6 && data.time === 'afternoon') {
      form.setError('time', { type: 'manual', message: copy.saturdayNote });
      return;
    }

    const dataToSend = {
      ...data,
      fullName: data.fullName.trim(),
      email: data.email.trim(),
      phone: data.phone.trim(),
      message: (data.message || '').trim(),
    };

    try {
      const emailBody = {
        type: formMode,
        name: dataToSend.fullName,
        email: dataToSend.email,
        phone: dataToSend.phone,
        preferredDate: format(dataToSend.date, 'yyyy-MM-dd'),
        preferredTimeSlot: dataToSend.time,
        message: dataToSend.message,
      };

      const response = await fetch('/api/send-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(emailBody),
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      setLatestFormData(dataToSend);

      emit(UserEventType.ToastShow, {
        title: T('appointments_toast_success_title'),
        description: T('appointments_toast_success_desc'),
      });

      logAnalyticsEvent(formMode === 'appointment' ? 'appointment_inquiry_sent' : 'contact_form_sent', {
        user_type: user ? 'authenticated' : 'guest',
      });

      if (formMode === 'appointment' && user) {
        emit(UserEventType.BadgeUnlocked, { badgeKey: 'punctual' });
        const hasSentAppointment = sessionStorage.getItem('appointment_sent') === 'true';
        if (!hasSentAppointment) {
          emit(UserEventType.AppointmentInquirySent);
          sessionStorage.setItem('appointment_sent', 'true');
        } else {
          emit(UserEventType.MascotReact, { mood: 'wink', durationMs: 4000 });
        }
      } else {
        emit(UserEventType.MascotReact, { mood: 'wink', durationMs: 4000 });
      }
      setSelectedChips([]);

      if (!user) {
        resetAfterSubmit({ fullName: '', email: '', phone: '' });
        setPostSubmitState('ask_status');
      } else {
        const hasChanged =
          dataToSend.fullName !== (userProfile?.displayName || '').trim() ||
          dataToSend.email.toLowerCase() !== (userProfile?.email || user.email || '').trim().toLowerCase() ||
          dataToSend.phone !== (userProfile?.phone || '').trim();
        if (hasChanged) {
          setPostSubmitState('ask_update_existing');
        } else {
          resetAfterSubmit();
        }
      }
    } catch (error) {
      console.error('Error submitting form:', error);
      emit(UserEventType.ToastShow, {
        title: T('appointments_toast_error_title'),
        description: T('appointments_toast_error_desc'),
        variant: 'destructive',
      });
    }
  }

  const handleStatusSelect = (status: PatientStatus) => {
    if (status === 'new') {
      setPostSubmitState('ask_save_new');
    } else {
      setPostSubmitState('ask_login_existing');
    }
  };

  const handleClosePostSubmit = () => {
    if (postSubmitState === 'ask_update_existing') {
      resetAfterSubmit();
    }
    setPostSubmitState('idle');
  };

  return (
    <>
      <section className="atelier-hero py-6 md:py-8">
        <div className="container mx-auto px-4 md:px-6 max-w-4xl text-center relative z-10">
          <h1 className="text-[clamp(1.6rem,3.5vw,2.4rem)] font-headline font-normal text-white tracking-tight leading-[1.15]">
            {formMode === 'appointment'
              ? T('appointments_title', 'Zakazivanje termina')
              : T('appointments_inquiry_title', 'Kontakt i Pitanja')}
          </h1>
        </div>
      </section>
      <div className="container mx-auto py-8 pb-24 px-4 md:px-6 flex justify-center">
        <Card className="w-full max-w-lg atelier-card">
          <CardHeader className="sr-only">
            <CardTitle>
              {formMode === 'appointment'
                ? T('appointments_title')
                : T('appointments_inquiry_title', 'Kontakt i Pitanja')}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-6">
            <Tabs value={formMode} onValueChange={handleTabChange} className="w-full mb-6">
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="appointment">{T('appointments_tab_booking', 'Zakazivanje')}</TabsTrigger>
                <TabsTrigger value="contact">{T('appointments_tab_contact', 'Kontakt')}</TabsTrigger>
              </TabsList>
            </Tabs>

            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                <FormField
                  control={form.control}
                  name="fullName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{TS('appointments_fullname_label')}</FormLabel>
                      <FormControl>
                        <Input {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{TS('appointments_email_label')}</FormLabel>
                      <FormControl>
                        <Input type="email" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="phone"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{TS('appointments_phone_label')}</FormLabel>
                      <FormControl>
                        <Input type="tel" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                {formMode === 'appointment' && (
                  <>
                    <FormField
                      control={form.control}
                      name="date"
                      render={({ field }) => (
                        <FormItem className="flex flex-col">
                          <FormLabel>{TS('appointments_date_label')}</FormLabel>
                          <Popover open={isCalendarOpen} onOpenChange={setIsCalendarOpen}>
                            <PopoverTrigger asChild>
                              <FormControl>
                                <Button
                                  variant="outline"
                                  className={cn(
                                    'w-full pl-3 text-left font-normal',
                                    !field.value && 'text-muted-foreground'
                                  )}
                                >
                                  {field.value ? (
                                    format(field.value as Date, 'PPP', { locale: localeMap[langKey] })
                                  ) : (
                                    <span>{T('appointments_date_placeholder')}</span>
                                  )}
                                  <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                                </Button>
                              </FormControl>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0" align="start">
                              <Calendar
                                mode="single"
                                selected={field.value as Date}
                                onSelect={(date) => {
                                  field.onChange(date);
                                  setIsCalendarOpen(false);
                                }}
                                disabled={(date) =>
                                  diffCalendarDays(fromPickerDate(date), today) < 0 ||
                                  getDay(date) === 0
                                }
                                locale={localeMap[langKey]}
                                weekStartsOn={1}
                                initialFocus
                              />
                            </PopoverContent>
                          </Popover>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="time"
                      render={({ field }) => (
                        <FormItem className="space-y-3">
                          <FormLabel>{TS('appointments_time_label')}</FormLabel>
                          <FormControl>
                            <RadioGroup
                              onValueChange={field.onChange}
                              value={(field.value as string) || ''}
                              className="grid grid-cols-1 md:grid-cols-3 gap-4"
                            >
                              <FormItem>
                                <RadioGroupItem value="morning" id="morning" className="peer sr-only" />
                                <FormLabel
                                  htmlFor="morning"
                                  className="flex justify-center items-center rounded-md border-2 border-muted bg-popover p-4 hover:bg-accent hover:text-accent-foreground peer-data-[state=checked]:border-primary [&:has([data-state=checked])]:border-primary cursor-pointer"
                                >
                                  {TS('appointments_time_morning')}
                                </FormLabel>
                              </FormItem>
                              <FormItem>
                                <RadioGroupItem value="midday" id="midday" className="peer sr-only" />
                                <FormLabel
                                  htmlFor="midday"
                                  className="flex justify-center items-center rounded-md border-2 border-muted bg-popover p-4 hover:bg-accent hover:text-accent-foreground peer-data-[state=checked]:border-primary [&:has([data-state=checked])]:border-primary cursor-pointer"
                                >
                                  {TS('appointments_time_midday')}
                                </FormLabel>
                              </FormItem>
                              <FormItem>
                                <RadioGroupItem
                                  value="afternoon"
                                  id="afternoon"
                                  disabled={isSaturdaySelected}
                                  className="peer sr-only"
                                />
                                <FormLabel
                                  htmlFor="afternoon"
                                  className={cn(
                                    'flex justify-center items-center rounded-md border-2 border-muted bg-popover p-4 transition-colors',
                                    isSaturdaySelected
                                      ? 'opacity-40 cursor-not-allowed bg-muted/50'
                                      : 'hover:bg-accent hover:text-accent-foreground peer-data-[state=checked]:border-primary [&:has([data-state=checked])]:border-primary cursor-pointer'
                                  )}
                                >
                                  {TS('appointments_time_afternoon')}
                                </FormLabel>
                              </FormItem>
                            </RadioGroup>
                          </FormControl>
                          {isSaturdaySelected && (
                            <p className="text-xs text-[#42474f]">{copy.saturdayNote}</p>
                          )}
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </>
                )}

                {formMode === 'appointment' && (
                  <div className="space-y-2.5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#003561]">
                      {quickServices.heading}
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {quickServices.items.map((service) => {
                        const active = selectedChips.includes(service);
                        return (
                          <button
                            key={service}
                            type="button"
                            onClick={() => handleToggleServiceChip(service)}
                            className={cn(
                              'px-3 py-2.5 rounded-xl text-xs font-semibold text-center leading-tight transition-all border',
                              active
                                ? 'bg-[#FDF4D7] border-[#F2C94C] text-[#003561] shadow-sm'
                                : 'bg-[#F2F6FA] border-[#003561]/10 text-[#003561] hover:bg-[#EAF3F8]'
                            )}
                          >
                            {service}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <FormField
                  control={form.control}
                  name="message"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        {formMode === 'appointment'
                          ? T('appointments_message_label')
                          : T('appointments_inquiry_title', 'Kontakt i Pitanja')}
                      </FormLabel>
                      <FormControl>
                        <Textarea
                          placeholder={
                            formMode === 'appointment'
                              ? T('appointments_message_placeholder')
                              : T(
                                  'appointments_contact_message_placeholder',
                                  'Ukoliko imate bilo kakvih pitanja, nedoumica, ili su Vam potrebne dodatne informacije, napišite u ovom polju.'
                                )
                          }
                          className="resize-none"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <Button
                  type="submit"
                  className="w-full text-lg py-6 shadow-atelier hover:shadow-md transition-all duration-200 active:scale-[0.98]"
                  disabled={form.formState.isSubmitting}
                >
                  {form.formState.isSubmitting && <Loader2 className="mr-2 h-5 w-5 animate-spin" />}
                  {formMode === 'contact'
                    ? T('appointments_contact_submit_button', T('appointments_submit_button'))
                    : T('appointments_submit_button')}
                </Button>
              </form>
            </Form>
            <div className="mt-4 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
              <Lock size={14} />
              <span>{TS('appointments_secure_text')}</span>
            </div>
          </CardContent>
        </Card>
      </div>
      <AlertDialog
        open={postSubmitState !== 'idle'}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) handleClosePostSubmit();
        }}
      >
        <AlertDialogContent>
          {postSubmitState === 'ask_status' && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>{copy.askStatusTitle}</AlertDialogTitle>
                <AlertDialogDescription>{copy.askStatusDesc}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="sm:justify-center gap-2">
                <Button onClick={() => handleStatusSelect('new')}>{copy.firstTimeBtn}</Button>
                <Button onClick={() => handleStatusSelect('existing')} variant="outline">
                  {copy.existingPatientBtn}
                </Button>
              </AlertDialogFooter>
            </>
          )}
          {postSubmitState === 'ask_save_new' && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>{copy.saveNewTitle}</AlertDialogTitle>
                <AlertDialogDescription>{copy.saveNewDesc}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel onClick={handleClosePostSubmit}>{copy.noThanksBtn}</AlertDialogCancel>
                <AlertDialogAction onClick={() => handleSignIn(false)} disabled={!isConfigured()}>
                  {copy.yesSaveBtn}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
          {postSubmitState === 'ask_login_existing' && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>{copy.loginExistingTitle}</AlertDialogTitle>
                <AlertDialogDescription>{copy.loginExistingDesc}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel onClick={handleClosePostSubmit}>{copy.cancelBtn}</AlertDialogCancel>
                <AlertDialogAction onClick={() => handleSignIn(true)} disabled={!isConfigured()}>
                  {copy.loginVerifyBtn}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
          {postSubmitState === 'ask_update_existing' && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>{T('appointments_dialog_update_profile_title')}</AlertDialogTitle>
                <AlertDialogDescription>{T('appointments_dialog_update_profile_desc')}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel onClick={handleClosePostSubmit}>
                  {T('appointments_dialog_update_profile_cancel')}
                </AlertDialogCancel>
                <AlertDialogAction onClick={handleUpdateProfile}>
                  {T('appointments_dialog_update_profile_confirm')}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export default function AppointmentsPage() {
  return (
    <Suspense
      fallback={
        <div className="container mx-auto py-12 px-4 max-w-lg">
          <Skeleton className="h-[460px] w-full rounded-2xl" />
        </div>
      }
    >
      <AppointmentsPageContent />
    </Suspense>
  );
}

    