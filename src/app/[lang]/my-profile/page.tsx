"use client";

import { useState, useEffect } from 'react';
import { useAuth } from '@/hooks/use-auth';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useContent } from '@/hooks/use-content';
import { MyProfileSidebarNav } from '@/components/layout/my-profile-sidebar-nav';
import { Button } from '@/components/ui/button';
import { ArrowRight, Loader2, CheckCircle, ClipboardCheck, Download, Hospital, HelpCircle, Newspaper, ChevronRight, LogIn } from 'lucide-react';
import Link from 'next/link';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider, isConfigured } from '@/lib/firebase/client';
import { useEventBus } from '@/context/event-bus-context';
import { UserEventType } from '@/lib/events';
import { usePwaInstall } from '@/hooks/use-pwa-install';
import { useLanguage } from '@/context/language-context';

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { doc, updateDoc, writeBatch, collection, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { useRouter } from 'next/navigation';
import { requestVerification } from '@/lib/actions/admin-actions';

// ⬇️ DODATO: Firebase Auth za update email-a i verifikaciju
import { getAuth, updateEmail, sendEmailVerification } from 'firebase/auth';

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
  'verification_request_pending_desc'
];

const ProfileFormSchema = z.object({
  displayName: z.string().min(2, "Ime i prezime su obavezni."),
  email: z.string().email(),
  phone: z.string().optional(),
});
type ProfileFormData = z.infer<typeof ProfileFormSchema>;

function ProfileForm() {
  const { user, userProfile, loading } = useAuth();
  const { toast } = useToast();
  const { content, loading: contentLoading } = useContent(contentIds);

  const T = (id: string) => content[id] || "";

  const form = useForm<ProfileFormData>({
    resolver: zodResolver(ProfileFormSchema),
    defaultValues: {
      displayName: "",
      email: "",
      phone: "",
    },
  });

  useEffect(() => {
    if (userProfile) {
      form.reset({
        displayName: userProfile.displayName || "",
        email: userProfile.email || user?.email || "",
        phone: userProfile.phone || "",
      });
    }
  }, [userProfile, user, form]);

  async function onSubmit(data: ProfileFormData) {
    if (!user) {
      toast({ variant: "destructive", title: T('profile_toast_update_error_title'), description: "You are not logged in." });
      return;
    }

    const auth = getAuth();
    const curEmail = user.email?.trim() || "";
    const newEmail = data.email.trim();
    const emailChanged = newEmail && newEmail !== curEmail;

    try {
      // 1) Ako je email promenjen — prvo Firebase Auth
      if (emailChanged && auth.currentUser) {
        await updateEmail(auth.currentUser, newEmail);
        // (opciono ali preporučeno) pošalji verifikacioni email
        try { await sendEmailVerification(auth.currentUser); } catch {}

        // upiši i u profil dokument (ako ga vodiš)
        const userDocRef = doc(db, 'users', user.uid);
        await updateDoc(userDocRef, {
          email: newEmail,
          displayName: data.displayName,
          phone: data.phone || null,
        });
      } else {
        // 2) Ako email nije menjan — samo profil polja
        const userDocRef = doc(db, 'users', user.uid);
        await updateDoc(userDocRef, {
          displayName: data.displayName,
          phone: data.phone || null,
        });
      }

      toast({
        title: T('profile_toast_update_success_title') || 'Sačuvano',
        description: emailChanged
          ? (T('profile_toast_update_success_desc') || 'Podaci su ažurirani. Poslali smo verifikacioni mejl na novu adresu.')
          : (T('profile_toast_update_success_desc') || 'Podaci su ažurirani.'),
      });

      // osveži UI da povuče nove podatke
      window.location.reload();
    } catch (error: any) {
      // specifična poruka za reauth scenarij
      if (error?.code === 'auth/requires-recent-login') {
        toast({
          variant: "destructive",
          title: T('profile_toast_update_error_title') || 'Greška',
          description: "Zbog bezbednosti, prijavi se ponovo pa pokušaj promenu email-a.",
        });
      } else {
        console.error("Error updating profile:", error);
        toast({
          variant: "destructive",
          title: T('profile_toast_update_error_title') || 'Greška',
          description: T('profile_toast_update_error_desc') || 'Ažuriranje nije uspelo.',
        });
      }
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
                  <FormControl><Input {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {/* ⬇️ Email je SADA OTKLJUČAN (može da se menja) */}
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{T('profile_form_email_label') || 'Email Address'}</FormLabel>
                  <FormControl><Input {...field} /></FormControl>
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
                  <FormControl><Input {...field} /></FormControl>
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
  const router = useRouter();
  const { content } = useContent(contentIds);
  const { language } = useLanguage();
  const { toast } = useToast();
  const { emit } = useEventBus();
  const { canInstall, isIOS, isStandalone } = usePwaInstall();

  const T = (id: string, fallback?: string) => content[id] || fallback || id;
  const [isDeleteAlertOpen, setIsDeleteAlertOpen] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);

  const handleGuestSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error: any) {
      if (error.code !== 'auth/popup-closed-by-user' && error.code !== 'auth/cancelled-popup-request') {
        console.error("Error signing in:", error);
      }
    }
  };

  const moreClinicCopy: Record<string, { title: string; prep: string; about: string; faq: string; articles: string; installTitle: string; installBtn: string; guestTitle: string; guestDesc: string; guestBtn: string }> = {
    'se-lat': {
      title: 'Više o ordinaciji',
      prep: 'Priprema za pregled (ček-liste)',
      about: 'O ordinaciji i lekarima',
      faq: 'Često postavljana pitanja (FAQ)',
      articles: 'Edukativni članci',
      installTitle: 'Instaliraj Palm + na telefon',
      installBtn: 'Instaliraj Palm +',
      guestTitle: 'Prijavite se na svoj profil',
      guestDesc: 'Sačuvajte podatke za brže zakazivanje, pratite menstrualni kalendar i pristupite PDF nalazima.',
      guestBtn: 'Prijavi se Google nalogom',
    },
    se: {
      title: 'Више о ординацији',
      prep: 'Припрема за преглед (чек-листе)',
      about: 'О ординацији и лекарима',
      faq: 'Често постављана питања (FAQ)',
      articles: 'Едукативни чланци',
      installTitle: 'Инсталирај Palm + на телефон',
      installBtn: 'Инсталирај Palm +',
      guestTitle: 'Пријавите се на свој профил',
      guestDesc: 'Сачувајте податке за брже заказивање, пратите менструални календар и приступите ПДФ налазима.',
      guestBtn: 'Пријави се Google налогом',
    },
    en: {
      title: 'More about the clinic',
      prep: 'Exam preparation checklists',
      about: 'About our clinic & doctors',
      faq: 'Frequently Asked Questions',
      articles: 'Health Articles',
      installTitle: 'Install Palm + on your phone',
      installBtn: 'Install Palm +',
      guestTitle: 'Sign in to your profile',
      guestDesc: 'Save your details for faster booking, track your cycle calendar, and access PDF results.',
      guestBtn: 'Sign in with Google',
    },
    ru: {
      title: 'Подробнее о клинике',
      prep: 'Подготовка к приему (чек-листы)',
      about: 'О клинике и врачах',
      faq: 'Частые вопросы (FAQ)',
      articles: 'Статьи о здоровье',
      installTitle: 'Установить Palm + на телефон',
      installBtn: 'Установить Palm +',
      guestTitle: 'Войдите в свой профиль',
      guestDesc: 'Сохраните данные для быстрой записи, ведите календарь цикла и просматривайте PDF-анализы.',
      guestBtn: 'Войти через Google',
    },
  };
  const moreCopy = moreClinicCopy[language] || moreClinicCopy['se-lat'];

  const MoreClinicCard = () => (
    <Card className="atelier-card border-0">
      <CardHeader className="pb-2">
        <CardTitle className="font-headline text-base font-bold text-[#003561] section-title">
          {moreCopy.title}
        </CardTitle>
      </CardHeader>
      <CardContent className="divide-y divide-[#003561]/[0.07] pt-0">
        <Link href={`/${language}/priprema`} className="py-3.5 flex items-center justify-between text-sm font-medium text-[#003561] hover:text-[#007A82] no-underline">
          <span className="flex items-center gap-3"><ClipboardCheck className="h-4 w-4 text-[#00A3AD]" />{moreCopy.prep}</span>
          <ChevronRight className="h-4 w-4 opacity-50" />
        </Link>
        <Link href={`/${language}/about`} className="py-3.5 flex items-center justify-between text-sm font-medium text-[#003561] hover:text-[#007A82] no-underline">
          <span className="flex items-center gap-3"><Hospital className="h-4 w-4 text-[#00A3AD]" />{moreCopy.about}</span>
          <ChevronRight className="h-4 w-4 opacity-50" />
        </Link>
        <Link href={`/${language}/faq`} className="py-3.5 flex items-center justify-between text-sm font-medium text-[#003561] hover:text-[#007A82] no-underline">
          <span className="flex items-center gap-3"><HelpCircle className="h-4 w-4 text-[#00A3AD]" />{moreCopy.faq}</span>
          <ChevronRight className="h-4 w-4 opacity-50" />
        </Link>
        <Link href={`/${language}/articles`} className="py-3.5 flex items-center justify-between text-sm font-medium text-[#003561] hover:text-[#007A82] no-underline">
          <span className="flex items-center gap-3"><Newspaper className="h-4 w-4 text-[#00A3AD]" />{moreCopy.articles}</span>
          <ChevronRight className="h-4 w-4 opacity-50" />
        </Link>
        {!isStandalone && (canInstall || isIOS) && (
          <div className="pt-4">
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              onClick={() => emit(UserEventType.PwaInstallPrompt)}
            >
              <Download className="h-4 w-4 mr-2" />
              {moreCopy.installBtn}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );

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
          description: T('verification_request_sent_desc', 'Vaš zahtev za verifikaciju je uspešno poslat. Dobićete obaveštenje kada bude odobren.'),
        });
        window.location.reload();
      } else {
        toast({
          variant: 'destructive',
          title: T('verification_request_error_title', 'Greška'),
          description: result.error || 'Došlo je do greške prilikom slanja zahteva.',
        });
      }
    } catch (err: any) {
      setIsVerifying(false);
      toast({
        variant: 'destructive',
        title: T('verification_request_error_title', 'Greška'),
        description: err?.message || 'Došlo je do greške prilikom slanja zahteva.',
      });
    }
  };

  const handleDeleteAllData = async () => {
    if (!user) return;
    try {
      const eventsRef = collection(db, 'users', user.uid, 'dailyEvents');
      const eventsSnapshot = await getDocs(eventsRef);

      // Delete events in chunks of 400 to stay safely below Firestore's 500-op batch limit
      const eventDocs = eventsSnapshot.docs;
      const CHUNK_SIZE = 400;
      for (let i = 0; i < eventDocs.length; i += CHUNK_SIZE) {
        const chunkBatch = writeBatch(db);
        eventDocs.slice(i, i + CHUNK_SIZE).forEach((d) => chunkBatch.delete(d.ref));
        await chunkBatch.commit();
      }

      const finalBatch = writeBatch(db);
      finalBatch.delete(doc(db, 'users', user.uid, 'cycleData', 'main'));
      finalBatch.update(doc(db, 'users', user.uid), { hasCompletedOnboarding: false });
      await finalBatch.commit();

      setIsDeleteAlertOpen(false);
      toast({ title: T('dataDeletedTitle'), description: T('dataDeletedDesc') });
      window.location.reload();
    } catch (error) {
      console.error("Error deleting all data:", error);
      toast({ variant: 'destructive', title: 'Error', description: T('dataDeletedError') });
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
              {T('profile_title') || 'Moj profil'}
            </h1>
          </div>
        </section>
        <div className="container mx-auto px-4 max-w-2xl py-6 space-y-5">
          <Card className="atelier-card border-0 bg-[#FDF4D7]">
            <CardContent className="p-6 space-y-3">
              <h2 className="font-headline text-lg font-bold text-[#003561]">{moreCopy.guestTitle}</h2>
              <p className="text-sm text-[#42474f] leading-relaxed">{moreCopy.guestDesc}</p>
              <Button onClick={handleGuestSignIn} disabled={!isConfigured()} className="w-full">
                <LogIn className="h-4 w-4 mr-2" />
                {moreCopy.guestBtn}
              </Button>
            </CardContent>
          </Card>
          <MoreClinicCard />
        </div>
      </div>
    );
  }

  const profileSubtitleMap: Record<string, string> = {
    'se-lat': 'Upravljajte osnovnim podacima svog naloga.',
    se: 'Управљајте основним подацима свог налога.',
    en: 'Manage your account details.',
    ru: 'Управляйте основными данными вашей учётной записи.',
  };

  return (
    <div className="pb-24">
      <section className="atelier-hero py-6 md:py-8">
        <div className="container mx-auto px-4 relative z-10">
          <h1 className="text-[clamp(1.5rem,3vw,2.2rem)] font-headline font-normal text-white tracking-tight">
            {T('profile_title') || 'Moj Profil'}
          </h1>
          <p className="text-white/80 text-xs sm:text-sm mt-1">
            {profileSubtitleMap[language] || profileSubtitleMap['se-lat']}
          </p>
        </div>
      </section>
      <div className="container mx-auto py-8 px-4">
      <div className="flex flex-col space-y-8 lg:flex-row lg:space-x-12 lg:space-y-0">
        <aside className="lg:w-1/5"><MyProfileSidebarNav /></aside>
        <div className="flex-1 lg:max-w-2xl space-y-6">
          <ProfileForm />
          {/* Verifikacija naloga */}
          {role === 'authenticated' && (
            <Card>
              <CardHeader>
                <CardTitle>
                  {userProfile?.verificationRequested
                    ? T('verification_request_pending_title', 'Zahtev je na čekanju')
                    : T('profile_verify_cta_title')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-muted-foreground mb-4">
                  {userProfile?.verificationRequested
                    ? T('verification_request_pending_desc', 'Poslali ste zahtev za verifikaciju. Naš tim će ga obraditi u najkraćem roku.')
                    : T('profile_verify_cta_desc')}
                </p>
                {userProfile?.verificationRequested ? (
                  <Button disabled className="bg-muted text-muted-foreground">
                    <CheckCircle className="mr-2 h-4 w-4" />
                    {T('verification_request_sent_title', 'Zahtev poslat')}
                  </Button>
                ) : (
                  <Button onClick={handleRequestVerification} disabled={isVerifying}>
                    {isVerifying && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    {T('profile_verify_cta_button')}
                    <ArrowRight className="ml-2 h-4 w-4"/>
                  </Button>
                )}
              </CardContent>
            </Card>
          )}

          {/* Option A: Više o ordinaciji (O nama, FAQ, Članci + Instaliraj Palm +) */}
          <MoreClinicCard />

          {/* Upravljanje podacima */}
          <Card className="bg-destructive/5">
            <CardHeader>
              <CardTitle className="text-destructive text-lg">
                {T('data_management') || 'Upravljanje podacima'}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                Ova akcija trajno briše sve unete menstrualne cikluse i simptome iz kalendara. Vaš korisnički nalog ostaje aktivan.
              </p>
              <AlertDialog open={isDeleteAlertOpen} onOpenChange={setIsDeleteAlertOpen}>
                <AlertDialogTrigger asChild>
                  <Button className="w-full bg-destructive text-destructive-foreground hover:bg-destructive/90">
                    {T('deleteAllData') || 'Obriši sve moje podatke'}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{T('deleteAllDataConfirmTitle') || 'Are you sure?'}</AlertDialogTitle>
                    <AlertDialogDescription>{T('deleteAllDataConfirmDesc') || 'This will permanently delete all your data.'}</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>{T('cancel') || 'Cancel'}</AlertDialogCancel>
                    <AlertDialogAction onClick={handleDeleteAllData}>{T('continue') || 'Continue'}</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </CardContent>
          </Card>
        </div>
      </div>
      </div>
    </div>
  );
}
