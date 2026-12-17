"use client";

import { useEffect, useState, useCallback } from 'react';
import { useAuth } from '@/hooks/use-auth';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { MyProfileSidebarNav } from '@/components/layout/my-profile-sidebar-nav';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  Loader2,
  Bell,
  FileText,
  CalendarClock,
  CalendarCheck2,
  Handshake,
  BellRing,
  Smartphone,
} from 'lucide-react';
import { format, type Locale } from 'date-fns';
import { useLanguage } from '@/context/language-context';
import { sr, ru, srLatn, enUS } from 'date-fns/locale';
import type { LanguageCode } from '@/types/content';
import type { Notification } from '@/types/user';
import { cn } from '@/lib/utils';
import Link from 'next/link';
import {
  db,
  isIosStandalonePwa,
  setupNotifications,
  syncExistingGrantedNotifications,
} from '@/lib/firebase/client';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  where,
  writeBatch,
} from 'firebase/firestore';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';

type NotificationWithId = Notification & { id: string };

const localeMap: Record<LanguageCode, Locale> = {
  en: enUS,
  se: sr,
  ru: ru,
  'se-lat': srLatn,
};

const LOCAL_FCM_TOKEN_KEY = 'palm_last_fcm_token';
const PUSH_TOKEN_UPDATED_EVENT = 'palm-push-token-updated';

function readLocalFcmToken(): string | null {
  try {
    const raw = localStorage.getItem(LOCAL_FCM_TOKEN_KEY);
    return raw && raw.trim().length > 0 ? raw.trim() : null;
  } catch {
    return null;
  }
}

function detectIsIosNonStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent.toLowerCase();
  const isIos =
    /iphone|ipad|ipod/.test(ua) ||
    (ua.includes('macintosh') && (window.navigator.maxTouchPoints || 0) > 1);
  return isIos && !isIosStandalonePwa();
}

const iconMap = {
  new_result: <FileText className="h-5 w-5 text-primary" />,
  cycle_late: <CalendarClock className="h-5 w-5 text-destructive" />,
  welcome: <Handshake className="h-5 w-5 text-green-600" />,
  appointment_reminder: <CalendarCheck2 className="h-5 w-5 text-[#007A82]" />,
};

const NOTIF_COPY: Record<
  LanguageCode,
  {
    heroTitle: string;
    heroSubtitle: string;
    cardTitle: string;
    enableTitle: string;
    enableDesc: string;
    enableThisDeviceTitle: string;
    enableThisDeviceDesc: string;
    enableBtn: string;
    activeTitle: string;
    activeDesc: string;
    registerDeviceBtn: string;
    blockedTitle: string;
    blockedDesc: string;
    unsupportedTitle: string;
    unsupportedDesc: string;
    emptyTitle: string;
    emptyDesc: string;
    errorTitle: string;
    loadErrorPrefix: string;
    enabledToastTitle: string;
    enabledToastDesc: string;
    deniedToastTitle: string;
    deniedToastDesc: string;
    unsupportedToastTitle: string;
    tokenErrorFallback: string;
    genericErrorDesc: string;
  }
> = {
  'se-lat': {
    heroTitle: 'Moja obaveštenja',
    heroSubtitle: 'Istorija svih Vaših obaveštenja u aplikaciji.',
    cardTitle: 'Sva obaveštenja',
    enableTitle: 'Uključite obaveštenja na ovom uređaju',
    enableDesc: 'Dozvolite nam da Vam šaljemo važne podsetnike o nalazima, kontrolama i ciklusu.',
    enableThisDeviceTitle: 'Obaveštenja nisu aktivna na ovom uređaju',
    enableThisDeviceDesc: 'Imate aktivna obaveštenja na drugom uređaju, ali ne i na ovom. Uključite ih da biste i ovde primali obaveštenja.',
    enableBtn: 'Uključi obaveštenja',
    activeTitle: 'Push obaveštenja su aktivna na ovom uređaju',
    activeDesc: 'Ovaj uređaj je uspešno registrovan za obaveštenja o novim nalazima i podsetnicima.',
    registerDeviceBtn: 'Osveži registraciju uređaja',
    blockedTitle: 'Obaveštenja su blokirana u pregledaču',
    blockedDesc: 'Ako želite podsetnike, dozvolite obaveštenja za ovaj sajt u podešavanjima pregledača.',
    unsupportedTitle: 'Dodajte Palm + na početni ekran',
    unsupportedDesc: 'Na iPhone uređajima prvo dodajte Palm + na početni ekran („Share ↑ → Add to Home Screen“), pa uključite obaveštenja iz instalirane aplikacije.',
    emptyTitle: 'Nema novih obaveštenja',
    emptyDesc: 'Sva Vaša obaveštenja će se pojaviti ovde.',
    errorTitle: 'Greška',
    loadErrorPrefix: 'Greška prilikom preuzimanja obaveštenja:',
    enabledToastTitle: 'Obaveštenja su uključena!',
    enabledToastDesc: 'Uspešno ste registrovali ovaj uređaj za push obaveštenja.',
    deniedToastTitle: 'Dozvola je odbijena',
    deniedToastDesc: 'Obaveštenja su blokirana u podešavanjima pregledača. Omogućite ih pored adrese sajta pa pokušajte ponovo.',
    unsupportedToastTitle: 'Nije podržano u ovom pregledaču',
    tokenErrorFallback: 'Nije uspelo preuzimanje push tokena. Pokušajte ponovo.',
    genericErrorDesc: 'Nije uspelo omogućavanje obaveštenja.',
  },
  se: {
    heroTitle: 'Моја обавештења',
    heroSubtitle: 'Историја свих Ваших обавештења у апликацији.',
    cardTitle: 'Сва обавештења',
    enableTitle: 'Укључите обавештења на овом уређају',
    enableDesc: 'Дозволите нам да Вам шаљемо важне подсетнике о налазима, контролама и циклусу.',
    enableThisDeviceTitle: 'Обавештења нису активна на овом уређају',
    enableThisDeviceDesc: 'Имате активна обавештења на другом уређају, али не и на овом. Укључите их да бисте и овде примали обавештења.',
    enableBtn: 'Укључи обавештења',
    activeTitle: 'Push обавештења су активна на овом уређају',
    activeDesc: 'Овај уређај је успешно регистрован за обавештења о новим налазима и подсетницима.',
    registerDeviceBtn: 'Освежи регистрацију уређаја',
    blockedTitle: 'Обавештења су блокирана у прегледачу',
    blockedDesc: 'Ако желите подсетнике, дозволите обавештења за овај сајт у подешавањима прегледача.',
    unsupportedTitle: 'Додајте Palm + на почетни екран',
    unsupportedDesc: 'На iPhone уређајима прво додајте Palm + на почетни екран („Share ↑ → Add to Home Screen“), па укључите обавештења из инсталиране апликације.',
    emptyTitle: 'Нема нових обавештења',
    emptyDesc: 'Сва Ваша обавештења ће се појавити овде.',
    errorTitle: 'Грешка',
    loadErrorPrefix: 'Грешка приликом преузимања обавештења:',
    enabledToastTitle: 'Обавештења су укључена!',
    enabledToastDesc: 'Успешно сте регистровали овај уређај за push обавештења.',
    deniedToastTitle: 'Дозвола је одбијена',
    deniedToastDesc: 'Обавештења су блокирана у подешавањима прегледача. Омогућите их поред адресе сајта па покушајте поново.',
    unsupportedToastTitle: 'Није подржано у овом прегледачу',
    tokenErrorFallback: 'Није успело преузимање push токена. Покушајте поново.',
    genericErrorDesc: 'Није успело омогућавање обавештења.',
  },
  en: {
    heroTitle: 'My Notifications',
    heroSubtitle: 'History of all your Palm + notifications.',
    cardTitle: 'All Notifications',
    enableTitle: 'Enable notifications on this device',
    enableDesc: 'Allow us to send important reminders about new PDF reports, checkups, and your cycle.',
    enableThisDeviceTitle: 'Notifications are not active on this device',
    enableThisDeviceDesc: 'Notifications are enabled on another device, but not on this one yet. Enable them here to receive alerts on this device too.',
    enableBtn: 'Enable notifications',
    activeTitle: 'Push notifications are active on this device',
    activeDesc: 'This device is registered for new results and clinic reminders.',
    registerDeviceBtn: 'Refresh device registration',
    blockedTitle: 'Notifications are blocked in your browser',
    blockedDesc: 'To receive reminders, allow notifications for this site in your browser settings.',
    unsupportedTitle: 'Add Palm + to your Home Screen',
    unsupportedDesc: 'On iPhone, tap Share ↑ → Add to Home Screen first, then enable notifications inside the installed Palm + app.',
    emptyTitle: 'No notifications yet',
    emptyDesc: 'All your notifications will appear here.',
    errorTitle: 'Error',
    loadErrorPrefix: 'Error loading notifications:',
    enabledToastTitle: 'Notifications enabled!',
    enabledToastDesc: 'This device is now registered for push notifications.',
    deniedToastTitle: 'Permission denied',
    deniedToastDesc: 'Notifications are blocked in your browser settings. Enable them in site permissions and try again.',
    unsupportedToastTitle: 'Not supported in this browser',
    tokenErrorFallback: 'Could not retrieve a push token. Please try again.',
    genericErrorDesc: 'Unable to enable notifications.',
  },
  ru: {
    heroTitle: 'Мои уведомления',
    heroSubtitle: 'История всех ваших уведомлений в приложении.',
    cardTitle: 'Все уведомления',
    enableTitle: 'Включите уведомления на этом устройстве',
    enableDesc: 'Разрешите нам отправлять важные напоминания о новых анализах, приёмах и цикле.',
    enableThisDeviceTitle: 'Уведомления не активны на этом устройстве',
    enableThisDeviceDesc: 'Уведомления включены на другом вашем устройстве, но не на этом. Включите их, чтобы получать оповещения и здесь.',
    enableBtn: 'Включить уведомления',
    activeTitle: 'Push-уведомления активны на этом устройстве',
    activeDesc: 'Это устройство зарегистрировано для уведомлений о новых анализах и напоминаниях.',
    registerDeviceBtn: 'Обновить регистрацию устройства',
    blockedTitle: 'Уведомления заблокированы в браузере',
    blockedDesc: 'Чтобы получать напоминания, разрешите уведомления для этого сайта в настройках браузера.',
    unsupportedTitle: 'Добавьте Palm + на экран «Домой»',
    unsupportedDesc: 'На iPhone сначала нажмите «Поделиться ↑ → На экран Домой», затем включите уведомления в установленном приложении.',
    emptyTitle: 'Уведомлений пока нет',
    emptyDesc: 'Все ваши уведомления появятся здесь.',
    errorTitle: 'Ошибка',
    loadErrorPrefix: 'Ошибка загрузки уведомлений:',
    enabledToastTitle: 'Уведомления включены!',
    enabledToastDesc: 'Это устройство успешно зарегистрировано для push-уведомлений.',
    deniedToastTitle: 'Доступ запрещен',
    deniedToastDesc: 'Уведомления заблокированы в настройках браузера. Разрешите их для сайта и попробуйте снова.',
    unsupportedToastTitle: 'Не поддерживается в этом браузере',
    tokenErrorFallback: 'Не удалось получить push-токен. Попробуйте еще раз.',
    genericErrorDesc: 'Не удалось включить уведомления.',
  },
};

function parseCreatedAtDate(value: unknown): Date {
  if (value && typeof value === 'object' && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate();
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return new Date();
}

function normalizeNotificationLink(rawLink: string, lang: LanguageCode): string {
  const trimmed = (rawLink || '/my-profile').trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const withSlash = (trimmed.startsWith('/') ? trimmed : `/${trimmed}`).replace(
    /^\/se(?=\/|$)/,
    '/se-lat'
  );
  if (/^\/(en|ru|se-lat)(\/|$)/.test(withSlash)) {
    return withSlash;
  }
  const activeLang = lang === 'se' ? 'se-lat' : lang;
  return `/${activeLang}${withSlash}`;
}

function NotificationsPageSkeleton() {
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <Skeleton className="h-6 w-48" />
        </CardHeader>
        <CardContent className="space-y-4">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </CardContent>
      </Card>
    </div>
  );
}

export default function MyNotificationsPage() {
  const { user, userProfile, loading } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const { language } = useLanguage();

  const langKey: LanguageCode = language in NOTIF_COPY ? language : 'se-lat';
  const copy = NOTIF_COPY[langKey];

  const [notifications, setNotifications] = useState<NotificationWithId[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notificationPermission, setNotificationPermission] = useState<string>('default');
  const [localDeviceToken, setLocalDeviceToken] = useState<string | null>(null);
  const [isIosNonStandalone, setIsIosNonStandalone] = useState(false);
  const [isEnablingPush, setIsEnablingPush] = useState(false);

  const syncDevicePushState = useCallback(() => {
    if (typeof window === 'undefined') return;
    setIsIosNonStandalone(detectIsIosNonStandalone());
    if ('Notification' in window) {
      setNotificationPermission(Notification.permission);
    } else {
      setNotificationPermission('unsupported');
    }
    setLocalDeviceToken(readLocalFcmToken());
  }, []);

  useEffect(() => {
    syncDevicePushState();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncDevicePushState();
      }
    };
    window.addEventListener(PUSH_TOKEN_UPDATED_EVENT, syncDevicePushState);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener(PUSH_TOKEN_UPDATED_EVENT, syncDevicePushState);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [syncDevicePushState]);

  useEffect(() => {
    if (loading) return;

    if (!user) {
      router.push(`/${langKey}/`);
      return;
    }

    let cancelled = false;

    const fetchNotifications = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const notificationsRef = collection(db, 'users', user.uid, 'notifications');
        const q = query(notificationsRef, orderBy('createdAt', 'desc'));
        const querySnapshot = await getDocs(q);

        if (cancelled) return;

        const loaded: NotificationWithId[] = querySnapshot.docs.map((docSnap) => {
          const raw = docSnap.data() as Record<string, unknown>;
          return {
            id: docSnap.id,
            userId: String(raw.userId || user.uid),
            type: (raw.type as Notification['type']) || 'welcome',
            text: String(raw.text || ''),
            link: String(raw.link || '/my-profile'),
            createdAt: parseCreatedAtDate(raw.createdAt).toISOString(),
            read: Boolean(raw.read),
          };
        });

        setNotifications(loaded);

        const unreadFromLoaded = querySnapshot.docs.filter((docSnap) => docSnap.data()?.read !== true);
        const userDocRef = doc(db, 'users', user.uid);
        const userDocSnap = await getDoc(userDocRef);
        const unreadCounter = userDocSnap.exists()
          ? Number(userDocSnap.data()?.unreadNotifications || 0)
          : 0;

        if ((unreadFromLoaded.length > 0 || unreadCounter !== 0) && !cancelled) {
          let docsToMark = unreadFromLoaded;
          if (docsToMark.length === 0 && unreadCounter > 0) {
            const unreadQuery = query(notificationsRef, where('read', '==', false));
            const unreadSnap = await getDocs(unreadQuery);
            docsToMark = unreadSnap.docs;
          }

          const CHUNK_SIZE = 400;
          for (let i = 0; i < docsToMark.length; i += CHUNK_SIZE) {
            const chunkBatch = writeBatch(db);
            docsToMark.slice(i, i + CHUNK_SIZE).forEach((docItem) => {
              chunkBatch.update(docItem.ref, { read: true });
            });
            await chunkBatch.commit();
          }

          if (unreadCounter !== 0) {
            const clearBatch = writeBatch(db);
            clearBatch.update(userDocRef, { unreadNotifications: 0 });
            await clearBatch.commit();
          }
        }
      } catch (err: unknown) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : '';
        console.error('Error fetching notifications:', err);
        setError(`${copy.loadErrorPrefix} ${msg}`.trim());
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    fetchNotifications();
    return () => {
      cancelled = true;
    };
  }, [user, loading, langKey, router, copy.loadErrorPrefix]);

  const handleEnableNotifications = async () => {
    if (!user) return;
    setIsEnablingPush(true);
    try {
      const result = await setupNotifications(user);
      if (typeof Notification !== 'undefined') {
        setNotificationPermission(Notification.permission);
      }
      if (result.success) {
        setLocalDeviceToken(result.token || readLocalFcmToken());
        window.dispatchEvent(new Event(PUSH_TOKEN_UPDATED_EVENT));
        toast({
          title: copy.enabledToastTitle,
          description: copy.enabledToastDesc,
          className: 'border-emerald-300 bg-emerald-50 text-emerald-950 shadow-lg',
        });
      } else if (result.reason === 'denied') {
        toast({
          variant: 'destructive',
          title: copy.deniedToastTitle,
          description: copy.deniedToastDesc,
        });
      } else if (result.reason === 'unsupported') {
        toast({
          variant: 'destructive',
          title: copy.unsupportedToastTitle,
          description: copy.unsupportedDesc,
        });
      } else {
        toast({
          variant: 'destructive',
          title: copy.errorTitle,
          description: result.error || copy.tokenErrorFallback,
        });
      }
    } catch {
      toast({
        variant: 'destructive',
        title: copy.errorTitle,
        description: copy.genericErrorDesc,
      });
    } finally {
      setIsEnablingPush(false);
    }
  };

  const hasLocalTokenRegistered = Boolean(
    localDeviceToken &&
      (userProfile?.fcmToken === localDeviceToken ||
        (Array.isArray(userProfile?.fcmTokens) && userProfile.fcmTokens.includes(localDeviceToken)))
  );

  // Auto-sync active FCM token when browser/OS permission is already 'granted'
  useEffect(() => {
    if (loading || !user || !userProfile || isIosNonStandalone) return;
    if (notificationPermission !== 'granted' || hasLocalTokenRegistered) return;
    let cancelled = false;
    void syncExistingGrantedNotifications(
      user,
      userProfile.fcmTokens,
      userProfile.fcmToken
    ).then((token) => {
      if (!cancelled && token) {
        setLocalDeviceToken(token);
        window.dispatchEvent(new Event(PUSH_TOKEN_UPDATED_EVENT));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    loading,
    user,
    userProfile,
    isIosNonStandalone,
    notificationPermission,
    hasLocalTokenRegistered,
  ]);

  const isActiveOnThisDevice =
    !isIosNonStandalone &&
    notificationPermission === 'granted' &&
    (hasLocalTokenRegistered || Boolean(localDeviceToken));
  const hasTokenOnAnotherDevice =
    !isActiveOnThisDevice &&
    (Boolean(userProfile?.fcmToken) ||
      (Array.isArray(userProfile?.fcmTokens) && userProfile.fcmTokens.length > 0));
  const isUnsupportedHere = isIosNonStandalone || notificationPermission === 'unsupported';
  const needsEnableOnThisDevice =
    !isUnsupportedHere &&
    notificationPermission !== 'denied' &&
    !isActiveOnThisDevice;

  if (loading) {
    return (
      <div className="container mx-auto px-4 py-8">
        <div className="flex flex-col space-y-8 lg:flex-row lg:space-x-12 lg:space-y-0">
          <aside className="lg:w-1/5">
            <MyProfileSidebarNav />
          </aside>
          <div className="flex-1 lg:max-w-4xl">
            <NotificationsPageSkeleton />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pb-24">
      <section className="atelier-hero py-6 md:py-8">
        <div className="container mx-auto px-4 relative z-10">
          <h1 className="text-[clamp(1.5rem,3vw,2.2rem)] font-headline font-normal text-white tracking-tight">
            {copy.heroTitle}
          </h1>
          <p className="text-white/80 text-xs sm:text-sm mt-1">
            {copy.heroSubtitle}
          </p>
        </div>
      </section>
      <div className="container mx-auto py-8 px-4">
        <div className="flex flex-col space-y-8 lg:flex-row lg:space-x-12 lg:space-y-0">
          <aside className="lg:w-1/5">
            <MyProfileSidebarNav />
          </aside>
          <div className="flex-1 lg:max-w-4xl">
            <Card>
              <CardHeader>
                <CardTitle>{copy.cardTitle}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {needsEnableOnThisDevice && (
                  <Alert className="mb-2 border-0 bg-[#f0f7fa]">
                    <BellRing className="h-4 w-4 text-[#00A3AD]" />
                    <AlertTitle>
                      {hasTokenOnAnotherDevice ? copy.enableThisDeviceTitle : copy.enableTitle}
                    </AlertTitle>
                    <AlertDescription className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mt-1">
                      <span>
                        {hasTokenOnAnotherDevice ? copy.enableThisDeviceDesc : copy.enableDesc}
                      </span>
                      <Button
                        onClick={handleEnableNotifications}
                        disabled={isEnablingPush}
                        size="sm"
                        className="w-full sm:w-auto shrink-0"
                      >
                        {isEnablingPush && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        {copy.enableBtn}
                      </Button>
                    </AlertDescription>
                  </Alert>
                )}

                {isActiveOnThisDevice && (
                  <Alert className="mb-2 border-0 bg-emerald-50 text-emerald-900">
                    <BellRing className="h-4 w-4 text-emerald-600" />
                    <AlertTitle>{copy.activeTitle}</AlertTitle>
                    <AlertDescription className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs text-emerald-800 mt-1">
                      <span>{copy.activeDesc}</span>
                      <Button
                        onClick={handleEnableNotifications}
                        disabled={isEnablingPush}
                        size="sm"
                        variant="outline"
                        className="w-full sm:w-auto shrink-0 border-emerald-600/30 text-emerald-900 hover:bg-emerald-100"
                      >
                        {isEnablingPush && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}
                        {copy.registerDeviceBtn}
                      </Button>
                    </AlertDescription>
                  </Alert>
                )}

                {!isUnsupportedHere && notificationPermission === 'denied' && (
                  <Alert className="mb-2 border-0 bg-amber-50 text-amber-950">
                    <Bell className="h-4 w-4 text-amber-600" />
                    <AlertTitle>{copy.blockedTitle}</AlertTitle>
                    <AlertDescription className="text-xs text-amber-900">
                      {copy.blockedDesc}
                    </AlertDescription>
                  </Alert>
                )}

                {isUnsupportedHere && (
                  <Alert className="mb-2 border-0 bg-[#EAF3F8] text-[#003561]">
                    <Smartphone className="h-4 w-4 text-[#007A82]" />
                    <AlertTitle>{copy.unsupportedTitle}</AlertTitle>
                    <AlertDescription className="text-xs text-[#42474f]">
                      {copy.unsupportedDesc}
                    </AlertDescription>
                  </Alert>
                )}

                {isLoading ? (
                  <div className="flex items-center justify-center p-8">
                    <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                  </div>
                ) : error ? (
                  <Alert variant="destructive">
                    <AlertTitle>{copy.errorTitle}</AlertTitle>
                    <AlertDescription>{error}</AlertDescription>
                  </Alert>
                ) : notifications.length === 0 ? (
                  <Alert className="border-0 bg-muted/40">
                    <Bell className="h-4 w-4 text-primary" />
                    <AlertTitle>{copy.emptyTitle}</AlertTitle>
                    <AlertDescription>{copy.emptyDesc}</AlertDescription>
                  </Alert>
                ) : (
                  <div className="space-y-3">
                    {notifications.map((n) => (
                      <Link
                        key={n.id}
                        href={normalizeNotificationLink(n.link, langKey)}
                        className="block"
                      >
                        <Card className={cn('hover:bg-muted/50 transition-colors', !n.read && 'bg-primary/5')}>
                          <CardContent className="p-4 flex items-start gap-4">
                            <div className="flex-shrink-0 mt-1">
                              {iconMap[n.type] || <Bell className="h-5 w-5 text-muted-foreground" />}
                            </div>
                            <div className="flex-grow">
                              <p className="text-sm font-medium">{n.text}</p>
                              <p className="text-xs text-muted-foreground">
                                {format(new Date(n.createdAt), 'dd. MMM yyyy, HH:mm', {
                                  locale: localeMap[langKey] || srLatn,
                                })}
                              </p>
                            </div>
                            {!n.read && (
                              <div className="h-2.5 w-2.5 rounded-full bg-primary flex-shrink-0 mt-2 animate-pulse" />
                            )}
                          </CardContent>
                        </Card>
                      </Link>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
