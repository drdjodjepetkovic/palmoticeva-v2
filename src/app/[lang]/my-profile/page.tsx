"use client";

import { useState, useEffect, useMemo, useRef } from 'react';
import { useAuth } from '@/hooks/use-auth';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useContent } from '@/hooks/use-content';
import { MyProfileSidebarNav } from '@/components/layout/my-profile-sidebar-nav';
import { AppVersionFooter } from '@/components/app-version-footer';
import { Button } from '@/components/ui/button';
import { ArrowRight, Loader2, CheckCircle, ClipboardCheck, Download, Hospital, HelpCircle, Newspaper, ChevronRight, LogIn } from 'lucide-react';
import Link from 'next/link';
import { getAuth, updateEmail, sendEmailVerification } from 'firebase/auth';
import { isConfigured, db, signInWithGoogle } from '@/lib/firebase/client';
import { useEventBus } from '@/context/event-bus-context';
import { UserEventType } from '@/lib/events';
import { usePwaInstall } from '@/hooks/use-pwa-install';
import { useLanguage } from '@/context/language-context';
import type { LanguageCode } from '@/types/content';

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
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
    emailInvalid: string;
    notLoggedIn: string;
    reauthEmailMsg: string;
    emailSkippedMsg: string;
    savedEmailVerifyDesc: string;
    subtitle: string;
    dangerNote: string;
    errorTitle: string;
    verifyErrorFallback: string;
    moreTitle: string;
    prep: string;
    about: string;
    faq: string;
    articles: string;
    installBtn: string;
    guestTitle: string;
    guestDesc: string;
    guestBtn: string;
  }
> = {
  'se-lat': {
    nameRequired: 'Ime i prezime su obavezni.',
    emailInvalid: 'Unesite validnu email adresu.',
    notLoggedIn: 'Niste prijavljeni.',
    reauthEmailMsg: 'Ime i telefon su sačuvani. Zbog bezbednosti, prijavite se ponovo za promenu email adrese.',
    emailSkippedMsg: 'Ime i telefon su sačuvani. Email adresa naloga ostaje vezana za Google nalog.',
    savedEmailVerifyDesc: 'Podaci su ažurirani. Poslali smo verifikacioni mejl na novu adresu.',
    subtitle: 'Upravljajte osnovnim podacima svog naloga.',
    dangerNote: 'Ova akcija trajno briše sve unete menstrualne cikluse i simptome iz kalendara. Vaš korisnički nalog ostaje aktivan.',
    errorTitle: 'Greška',
    verifyErrorFallback: 'Došlo je do greške prilikom slanja zahteva.',
    moreTitle: 'Više o ordinaciji',
    prep: 'Priprema za pregled (ček-liste)',
    about: 'O ordinaciji i lekarima',
    faq: 'Često postavljana pitanja (FAQ)',
    articles: 'Edukativni članci',
    installBtn: 'Instaliraj Palm +',
    guestTitle: 'Prijavite se na svoj profil',
    guestDesc: 'Sačuvajte podatke za brže zakazivanje, pratite menstrualni kalendar i pristupite PDF nalazima.',
    guestBtn: 'Prijavi se Google nalogom',
  },
  se: {
    nameRequired: 'Име и презиме су обавезни.',
    emailInvalid: 'Унесите валидну емаил адресу.',
    notLoggedIn: 'Нисте пријављени.',
    reauthEmailMsg: 'Име и телефон су сачувани. Због безбедности, пријавите се поново за промену емаил адресе.',
    emailSkippedMsg: 'Име и телефон су сачувани. Емаил адреса остаје везана за Google налог.',
    savedEmailVerifyDesc: 'Подаци су ажурирани. Послали смо верификациони мејл на нову адресу.',
    subtitle: 'Управљајте основним подацима свог налога.',
    dangerNote: 'Ова акција трајно брише све унете менструалне циклусе и симптоме из календара. Ваш кориснички налог остаје активан.',
    errorTitle: 'Грешка',
    verifyErrorFallback: 'Дошло је до грешке приликом слања захтева.',
    moreTitle: 'Више о ординацији',
    prep: 'Припрема за преглед (чек-листе)',
    about: 'О ординацији и лекарима',
    faq: 'Често постављана питања (FAQ)',
    articles: 'Едукативни чланци',
    installBtn: 'Инсталирај Palm +',
    guestTitle: 'Пријавите се на свој профил',
    guestDesc: 'Сачувајте податке за брже заказивање, пратите менструални календар и приступите ПДФ налазима.',
    guestBtn: 'Пријави се Google налогом',
  },
  en: {
    nameRequired: 'Full name is required.',
    emailInvalid: 'Please enter a valid email address.',
    notLoggedIn: 'You are not signed in.',
    reauthEmailMsg: 'Name and phone were saved. For security, sign in again before changing your email.',
    emailSkippedMsg: 'Name and phone were saved. Your account email remains linked to Google.',
    savedEmailVerifyDesc: 'Profile updated. We sent a verification email to your new address.',
    subtitle: 'Manage your account details.',
    dangerNote: 'This permanently deletes all logged menstrual cycles and calendar symptoms. Your account remains active.',
    errorTitle: 'Error',
    verifyErrorFallback: 'Unable to send verification request.',
    moreTitle: 'More about the clinic',
    prep: 'Exam preparation checklists',
    about: 'About our clinic & doctors',
    faq: 'Frequently Asked Questions',
    articles: 'Health Articles',
    installBtn: 'Install Palm +',
    guestTitle: 'Sign in to your profile',
    guestDesc: 'Save your details for faster booking, track your cycle calendar, and access PDF results.',
    guestBtn: 'Sign in with Google',
  },
  ru: {
    nameRequired: 'Укажите имя и фамилию.',
    emailInvalid: 'Введите корректный email.',
    notLoggedIn: 'Вы не вошли в аккаунт.',
    reauthEmailMsg: 'Имя и телефон сохранены. Для смены email выполните повторный вход.',
    emailSkippedMsg: 'Имя и телефон сохранены. Email аккаунта остается привязанным к Google.',
    savedEmailVerifyDesc: 'Данные обновлены. На новый адрес отправлено письмо для подтверждения.',
    subtitle: 'Управляйте основными данными вашей учётной записи.',
    dangerNote: 'Это действие навсегда удалит все записи цикла и симптомы из календаря. Ваш аккаунт останется активным.',
    errorTitle: 'Ошибка',
    verifyErrorFallback: 'Не удалось отправить запрос на верификацию.',
    moreTitle: 'Подробнее о клинике',
    prep: 'Подготовка к приему (чек-листы)',
    about: 'О клинике и врачах',
    faq: 'Частые вопросы (FAQ)',
    articles: 'Статьи о здоровье',
    installBtn: 'Установить Palm +',
    guestTitle: 'Войдите в свой профиль',
    guestDesc: 'Сохраните данные для быстрой записи, ведите календарь цикла и просматривайте PDF-анализы.',
    guestBtn: 'Войти через Google',
  },
};

type ProfileFormData = {
  displayName: string;
  email: string;
  phone?: string;
};

function MoreClinicCard({
  language,
  copy,
  showInstall,
  onInstallClick,
}: {
  language: LanguageCode;
  copy: (typeof PROFILE_COPY)['se-lat'];
  showInstall: boolean;
  onInstallClick: () => void;
}) {
  return (
    <Card className="atelier-card border-0">
      <CardHeader className="pb-2">
        <CardTitle className="font-headline text-base font-bold text-[#003561] section-title">
          {copy.moreTitle}
        </CardTitle>
      </CardHeader>
      <CardContent className="divide-y divide-[#003561]/[0.07] pt-0">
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
        {showInstall && (
          <div className="pt-4">
            <Button type="button" variant="secondary" className="w-full" onClick={onInstallClick}>
              <Download className="h-4 w-4 mr-2" />
              {copy.installBtn}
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
        email: z.string().trim().email(copy.emailInvalid),
        phone: z.string().optional(),
      }),
    [copy.nameRequired, copy.emailInvalid]
  );

  const form = useForm<ProfileFormData>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: {
      displayName: '',
      email: '',
      phone: '',
    },
  });

  useEffect(() => {
    if (!userProfile) return;
    const isNewUser = hydratedUidRef.current !== userProfile.uid;
    if (isNewUser || !form.formState.isDirty) {
      form.reset({
        displayName: userProfile.displayName || '',
        email: userProfile.email || user?.email || '',
        phone: userProfile.phone || '',
      });
      hydratedUidRef.current = userProfile.uid;
    }
  }, [userProfile, user?.email, form]);

  async function onSubmit(data: ProfileFormData) {
    if (!user) {
      toast({
        variant: 'destructive',
        title: T('profile_toast_update_error_title') || copy.errorTitle,
        description: copy.notLoggedIn,
      });
      return;
    }

    const firebaseAuth = getAuth();
    const curEmail = (userProfile?.email || user.email || '').trim();
    const newEmail = data.email.trim();
    const trimmedName = data.displayName.trim();
    const trimmedPhone = (data.phone || '').trim();
    const emailChanged = Boolean(newEmail) && newEmail.toLowerCase() !== curEmail.toLowerCase();

    let emailWarning: string | null = null;
    let emailUpdated = false;

    if (emailChanged && firebaseAuth.currentUser) {
      try {
        await updateEmail(firebaseAuth.currentUser, newEmail);
        emailUpdated = true;
        try {
          await sendEmailVerification(firebaseAuth.currentUser);
        } catch {
          // optional verification email
        }
      } catch (err: any) {
        console.warn('Email update rejected by Auth:', err?.code);
        emailWarning =
          err?.code === 'auth/requires-recent-login'
            ? copy.reauthEmailMsg
            : copy.emailSkippedMsg;
      }
    }

    try {
      const userDocRef = doc(db, 'users', user.uid);
      const updates: Record<string, string | null> = {
        displayName: trimmedName,
        phone: trimmedPhone || null,
      };
      if (emailUpdated) {
        updates.email = newEmail;
      }
      await updateDoc(userDocRef, updates);

      form.reset({
        displayName: trimmedName,
        email: emailUpdated ? newEmail : curEmail,
        phone: trimmedPhone,
      });

      toast({
        title: T('profile_toast_update_success_title') || 'Sačuvano',
        description: emailWarning
          ? emailWarning
          : emailUpdated
          ? copy.savedEmailVerifyDesc
          : T('profile_toast_update_success_desc') || 'Podaci su ažurirani.',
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
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{T('profile_form_email_label') || 'Email Address'}</FormLabel>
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
  const { canInstall, isIOS, isStandalone } = usePwaInstall();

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

  const showInstall = !isStandalone && (canInstall || isIOS);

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
            </CardContent>
          </Card>
          <MoreClinicCard
            language={langKey}
            copy={copy}
            showInstall={showInstall}
            onInstallClick={() => emit(UserEventType.PwaInstallPrompt)}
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

            <MoreClinicCard
              language={langKey}
              copy={copy}
              showInstall={showInstall}
              onInstallClick={() => emit(UserEventType.PwaInstallPrompt)}
            />

            <Card className="bg-destructive/5">
              <CardHeader>
                <CardTitle className="text-destructive text-lg">
                  {T('data_management', 'Upravljanje podacima')}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                  {copy.dangerNote}
                </p>
                <AlertDialog open={isDeleteAlertOpen} onOpenChange={setIsDeleteAlertOpen}>
                  <AlertDialogTrigger asChild>
                    <Button className="w-full bg-destructive text-destructive-foreground hover:bg-destructive/90">
                      {T('deleteAllData', 'Obriši sve moje podatke')}
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>{T('deleteAllDataConfirmTitle', 'Are you sure?')}</AlertDialogTitle>
                      <AlertDialogDescription>{T('deleteAllDataConfirmDesc', 'This will permanently delete all your data.')}</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>{T('cancel', 'Cancel')}</AlertDialogCancel>
                      <AlertDialogAction onClick={handleDeleteAllData} disabled={isDeleting}>
                        {isDeleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        {T('continue', 'Continue')}
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </CardContent>
            </Card>

            <AppVersionFooter />
          </div>
        </div>
      </div>
    </div>
  );
}
