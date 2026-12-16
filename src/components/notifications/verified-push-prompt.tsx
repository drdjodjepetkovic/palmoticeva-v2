"use client";

import { useEffect, useState, useCallback, useRef } from 'react';
import { usePathname } from 'next/navigation';
import {
  BellRing,
  X,
  Loader2,
  Share,
  PlusSquare,
  Settings2,
  Smartphone,
} from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';
import { useLanguage } from '@/context/language-context';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import {
  setupNotifications,
  syncExistingGrantedNotifications,
  isIosStandalonePwa,
  logAnalyticsEvent,
} from '@/lib/firebase/client';
import type { LanguageCode } from '@/types/content';
import type { UserProfile } from '@/types/user';

const LOCAL_FCM_TOKEN_KEY = 'palm_last_fcm_token';
const PUSH_TOKEN_UPDATED_EVENT = 'palm-push-token-updated';
const LATER_DISMISS_MS = 3 * 24 * 60 * 60 * 1000; // 3 days
const DENIED_DISMISS_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
const INITIAL_DELAY_MS = 1200;
const MODAL_RETRY_MS = 1800;

type PromptMode = 'none' | 'enable' | 'denied' | 'ios-browser';

type PromptCopy = {
  eyebrow: string;
  title: string;
  desc: string;
  enableBtn: string;
  enablingBtn: string;
  laterBtn: string;
  enabledToastTitle: string;
  enabledToastDesc: string;
  deniedTitle: string;
  deniedDesc: string;
  deniedDismissBtn: string;
  iosTitle: string;
  iosDesc: string;
  iosStep1: string;
  iosStep2: string;
  iosInAppHint: string;
  iosLaterBtn: string;
  closeAria: string;
  errorTitle: string;
  errorFallback: string;
};

const PROMPT_COPY: Record<LanguageCode, PromptCopy> = {
  'se-lat': {
    eyebrow: 'Vaši nalazi i podsetnici',
    title: 'Uključite obaveštenja za nove nalaze',
    desc: 'Javićemo Vam čim stignu novi PDF nalazi, beleška lekara ili podsetnik za kontrolni pregled.',
    enableBtn: 'Uključi obaveštenja sada',
    enablingBtn: 'Uključivanje...',
    laterBtn: 'Kasnije',
    enabledToastTitle: 'Obaveštenja su uključena!',
    enabledToastDesc: 'Javićemo Vam čim stignu novi nalazi ili podsetnik za kontrolu.',
    deniedTitle: 'Obaveštenja su blokirana u pregledaču',
    deniedDesc:
      'Da biste dobijali obaveštenja čim stignu novi nalazi, dodirnite ikonicu podešavanja pored adrese sajta → Obaveštenja → Dozvoli, pa osvežite stranicu.',
    deniedDismissBtn: 'Razumem, zatvori',
    iosTitle: 'Obaveštenja na iPhone uređaju',
    iosDesc:
      'Na iPhone-u obaveštenja za nove nalaze rade kad dodate Palm + na početni ekran (Share ↑ → Add to Home Screen).',
    iosStep1: 'Dodirnite Share ↑ na dnu Safari pregledača',
    iosStep2: 'Izaberite „Add to Home Screen“ i otvorite Palm + sa početnog ekrana',
    iosInAppHint:
      'Ako ste otvorili Palm + iz Vibera, WhatsAppa ili Instagrama, prvo izaberite „Open in Safari“.',
    iosLaterBtn: 'Kasnije',
    closeAria: 'Zatvori obaveštenje',
    errorTitle: 'Obaveštenja nisu uključena',
    errorFallback: 'Nije uspelo registrovanje ovog uređaja. Pokušajte ponovo.',
  },
  se: {
    eyebrow: 'Ваши налази и подсетници',
    title: 'Укључите обавештења за нове налазе',
    desc: 'Јавићемо Вам чим стигну нови PDF налази, белешка лекара или подсетник за контролни преглед.',
    enableBtn: 'Укључи обавештења сада',
    enablingBtn: 'Укључивање...',
    laterBtn: 'Касније',
    enabledToastTitle: 'Обавештења су укључена!',
    enabledToastDesc: 'Јавићемо Вам чим стигну нови налази или подсетник за контролу.',
    deniedTitle: 'Обавештења су блокирана у прегледачу',
    deniedDesc:
      'Да бисте добијали обавештења чим стигну нови налази, додирните иконицу подешавања поред адресе сајта → Обавештења → Дозволи, па освежите страницу.',
    deniedDismissBtn: 'Разумем, затвори',
    iosTitle: 'Обавештења на iPhone уређају',
    iosDesc:
      'На iPhone-у обавештења за нове налазе раде кад додате Palm + на почетни екран (Share ↑ → Add to Home Screen).',
    iosStep1: 'Додирните Share ↑ на дну Safari прегледача',
    iosStep2: 'Изаберите „Add to Home Screen“ и отворите Palm + са почетног екрана',
    iosInAppHint:
      'Ако сте отворили Palm + из Вибера, WhatsApp-а или Инстаграма, прво изаберите „Open in Safari“.',
    iosLaterBtn: 'Касније',
    closeAria: 'Затвори обавештење',
    errorTitle: 'Обавештења нису укључена',
    errorFallback: 'Није успело регистровање овог уређаја. Покушајте поново.',
  },
  en: {
    eyebrow: 'Your results & reminders',
    title: 'Enable notifications for new results',
    desc: 'We will alert you as soon as new PDF reports, doctor notes, or checkup reminders arrive.',
    enableBtn: 'Enable notifications now',
    enablingBtn: 'Enabling...',
    laterBtn: 'Later',
    enabledToastTitle: 'Notifications enabled!',
    enabledToastDesc: 'We will notify you as soon as new results or a checkup reminder arrive.',
    deniedTitle: 'Notifications are blocked in your browser',
    deniedDesc:
      'To get notified when new results arrive, tap the site settings icon next to the address bar → Notifications → Allow, then refresh the page.',
    deniedDismissBtn: 'Got it, close',
    iosTitle: 'Notifications on iPhone',
    iosDesc:
      'On iPhone, alerts for new results work once you add Palm + to your Home Screen (Share ↑ → Add to Home Screen).',
    iosStep1: 'Tap Share ↑ at the bottom of Safari',
    iosStep2: 'Select “Add to Home Screen” and open Palm + from your Home Screen',
    iosInAppHint:
      'If you opened Palm + inside Viber, WhatsApp, or Instagram, tap “Open in Safari” first.',
    iosLaterBtn: 'Later',
    closeAria: 'Dismiss prompt',
    errorTitle: 'Could not enable notifications',
    errorFallback: 'Could not register this device. Please try again.',
  },
  ru: {
    eyebrow: 'Ваши анализы и напоминания',
    title: 'Включите уведомления о новых анализах',
    desc: 'Мы сообщим вам, как только появятся новые PDF-результаты, заметка врача или напоминание о контрольном осмотре.',
    enableBtn: 'Включить уведомления сейчас',
    enablingBtn: 'Подключение...',
    laterBtn: 'Позже',
    enabledToastTitle: 'Уведомления включены!',
    enabledToastDesc: 'Мы сообщим вам, как только появятся новые анализы или напоминание о контрольном осмотре.',
    deniedTitle: 'Уведомления заблокированы в браузере',
    deniedDesc:
      'Чтобы получать оповещения о новых анализах, нажмите значок настроек рядом с адресной строкой → Уведомления → Разрешить и обновите страницу.',
    deniedDismissBtn: 'Понятно, закрыть',
    iosTitle: 'Уведомления на iPhone',
    iosDesc:
      'На iPhone уведомления о новых анализах работают после добавления Palm + на экран «Домой» (Share ↑ → Add to Home Screen).',
    iosStep1: 'Нажмите «Поделиться» (Share ↑) внизу Safari',
    iosStep2: 'Выберите «На экран „Домой“» (Add to Home Screen) и откройте Palm + с главного экрана',
    iosInAppHint:
      'Если вы открыли Palm + из Viber, WhatsApp или Instagram, сначала нажмите «Открыть в Safari».',
    iosLaterBtn: 'Позже',
    closeAria: 'Закрыть окно',
    errorTitle: 'Не удалось включить уведомления',
    errorFallback: 'Не удалось зарегистрировать это устройство. Попробуйте еще раз.',
  },
};

function detectIsIosDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent.toLowerCase();
  return (
    /iphone|ipad|ipod/.test(ua) ||
    (ua.includes('macintosh') && (window.navigator.maxTouchPoints || 0) > 1)
  );
}

function detectIsIosInAppBrowser(): boolean {
  if (typeof window === 'undefined') return false;
  if (!detectIsIosDevice()) return false;
  const ua = window.navigator.userAgent.toLowerCase();
  return /fban|fbav|instagram|viber|whatsapp|line\/|twitter|tiktok/.test(ua);
}

function readLocalFcmToken(): string | null {
  try {
    const raw = localStorage.getItem(LOCAL_FCM_TOKEN_KEY);
    return raw && raw.trim().length > 0 ? raw.trim() : null;
  } catch {
    return null;
  }
}

function isDismissedPermanentlyOrWithin(storageKey: string, durationMs?: number): boolean {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return false;
    if (raw === 'forever' || raw === '1') return true;
    if (typeof durationMs !== 'number') return true;
    const ts = parseInt(raw, 10);
    return Number.isFinite(ts) && Date.now() - ts < durationMs;
  } catch {
    return false;
  }
}

function isPushActiveOnThisDevice(profile: UserProfile | null): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;
  const localToken = readLocalFcmToken();
  if (!localToken) return false;
  if (!profile) return false;
  if (profile.fcmToken === localToken) return true;
  if (Array.isArray(profile.fcmTokens) && profile.fcmTokens.includes(localToken)) return true;
  return false;
}

function hasOpenModalDialog(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(document.querySelector('dialog[open], [role="dialog"], [role="alertdialog"]'));
}

export function VerifiedPushPrompt() {
  const { user, userProfile, role, loading, showWalkthrough } = useAuth();
  const { language } = useLanguage();
  const { toast } = useToast();
  const pathname = usePathname();

  const [mode, setMode] = useState<PromptMode>('none');
  const [isVisible, setIsVisible] = useState(false);
  const [isEnabling, setIsEnabling] = useState(false);
  const [justEnabled, setJustEnabled] = useState(false);
  const [isIosInApp, setIsIosInApp] = useState(false);
  const [syncTick, setSyncTick] = useState(0);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const langKey: LanguageCode = language in PROMPT_COPY ? language : 'se-lat';
  const copy = PROMPT_COPY[langKey];

  const isEligibleRole = role === 'verified' || role === 'admin';
  const isOnNotificationsPage = Boolean(pathname && /\/my-profile\/notifications\/?$/.test(pathname));

  const laterStorageKey = user?.uid ? `palm_verified_push_later_${user.uid}` : '';
  const deniedStorageKey = user?.uid ? `palm_verified_push_denied_${user.uid}` : '';

  const silentSyncAttemptedRef = useRef<string | null>(null);

  const evaluatePromptMode = useCallback((): PromptMode => {
    if (typeof window === 'undefined') return 'none';
    if (loading || !user || !userProfile || !isEligibleRole) return 'none';
    if (justEnabled || showWalkthrough || isOnNotificationsPage) return 'none';

    const isIos = detectIsIosDevice();
    if (isIos && !isIosStandalonePwa()) {
      if (isDismissedPermanentlyOrWithin(laterStorageKey)) return 'none';
      return 'ios-browser';
    }

    if (!('Notification' in window) || !('serviceWorker' in navigator)) {
      return 'none';
    }

    // BUG FIX: When OS/browser permission is ALREADY 'granted', NEVER nag the user with
    // "Uključite obaveštenja za nove nalaze" — silently ensure the FCM token is synced instead!
    if (Notification.permission === 'granted') {
      return 'none';
    }

    if (Notification.permission === 'denied') {
      if (isDismissedPermanentlyOrWithin(deniedStorageKey, DENIED_DISMISS_MS)) return 'none';
      return 'denied';
    }

    if (isPushActiveOnThisDevice(userProfile)) {
      return 'none';
    }

    if (isDismissedPermanentlyOrWithin(laterStorageKey)) {
      return 'none';
    }

    return 'enable';
  }, [
    loading,
    user,
    userProfile,
    isEligibleRole,
    justEnabled,
    showWalkthrough,
    isOnNotificationsPage,
    laterStorageKey,
    deniedStorageKey,
  ]);

  // Silent background FCM token sync whenever permission is already 'granted'
  useEffect(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (loading || !user || !userProfile || !isEligibleRole) return;
    if (Notification.permission !== 'granted') return;
    if (isPushActiveOnThisDevice(userProfile)) return;
    if (silentSyncAttemptedRef.current === user.uid) return;

    silentSyncAttemptedRef.current = user.uid;
    void syncExistingGrantedNotifications(
      user,
      userProfile.fcmTokens,
      userProfile.fcmToken
    ).then((token) => {
      if (token) {
        window.dispatchEvent(new Event(PUSH_TOKEN_UPDATED_EVENT));
      }
    });
  }, [loading, user, userProfile, isEligibleRole, syncTick]);

  useEffect(() => {
    setJustEnabled(false);
  }, [user?.uid]);

  useEffect(() => {
    setIsIosInApp(detectIsIosInAppBrowser());

    const handlePushUpdate = () => setSyncTick((n) => n + 1);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        setSyncTick((n) => n + 1);
      }
    };

    window.addEventListener(PUSH_TOKEN_UPDATED_EVENT, handlePushUpdate);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener(PUSH_TOKEN_UPDATED_EVENT, handlePushUpdate);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  useEffect(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    const nextMode = evaluatePromptMode();
    if (nextMode === 'none') {
      setMode('none');
      setIsVisible(false);
      return;
    }

    setMode(nextMode);

    let cancelled = false;
    const scheduleShow = (delayMs: number) => {
      timerRef.current = setTimeout(() => {
        if (cancelled) return;
        if (hasOpenModalDialog()) {
          scheduleShow(MODAL_RETRY_MS);
          return;
        }
        setIsVisible(true);
      }, delayMs);
    };

    if (!isVisible) {
      scheduleShow(INITIAL_DELAY_MS);
    }

    return () => {
      cancelled = true;
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [evaluatePromptMode, syncTick, isVisible]);

  const handleDismissLater = () => {
    setIsVisible(false);
    setMode('none');
    try {
      if (laterStorageKey) {
        localStorage.setItem(laterStorageKey, 'forever');
      }
    } catch {
      // ignore storage errors
    }
    logAnalyticsEvent('verified_push_prompt_dismissed', { mode, language: langKey });
  };

  const handleDismissDenied = () => {
    setIsVisible(false);
    setMode('none');
    try {
      if (deniedStorageKey) {
        localStorage.setItem(deniedStorageKey, Date.now().toString());
      }
    } catch {
      // ignore storage errors
    }
    logAnalyticsEvent('verified_push_prompt_denied_dismissed', { language: langKey });
  };

  const handleEnableNow = async () => {
    if (!user || isEnabling) return;
    setIsEnabling(true);
    try {
      const result = await setupNotifications(user);
      if (result.success) {
        setJustEnabled(true);
        setIsVisible(false);
        setMode('none');
        try {
          if (laterStorageKey) localStorage.removeItem(laterStorageKey);
          if (deniedStorageKey) localStorage.removeItem(deniedStorageKey);
        } catch {
          // ignore storage errors
        }
        window.dispatchEvent(new Event(PUSH_TOKEN_UPDATED_EVENT));
        logAnalyticsEvent('verified_push_prompt_enabled', { language: langKey });
        toast({
          title: copy.enabledToastTitle,
          description: copy.enabledToastDesc,
          className: 'border-emerald-300 bg-emerald-50 text-emerald-950 shadow-lg',
        });
      } else if (result.reason === 'denied') {
        setMode('denied');
        toast({
          variant: 'destructive',
          title: copy.deniedTitle,
          description: copy.deniedDesc,
        });
      } else if (result.reason === 'unsupported') {
        if (detectIsIosDevice() && !isIosStandalonePwa()) {
          setMode('ios-browser');
        } else {
          setIsVisible(false);
          setMode('none');
        }
      } else {
        toast({
          variant: 'destructive',
          title: copy.errorTitle,
          description: result.error || copy.errorFallback,
        });
      }
    } catch {
      toast({
        variant: 'destructive',
        title: copy.errorTitle,
        description: copy.errorFallback,
      });
    } finally {
      setIsEnabling(false);
    }
  };

  if (!isVisible || mode === 'none') {
    return null;
  }

  return (
    <aside
      role="region"
      aria-live="polite"
      aria-label={mode === 'ios-browser' ? copy.iosTitle : mode === 'denied' ? copy.deniedTitle : copy.title}
      className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:inset-x-auto md:left-6 md:bottom-6 md:w-[410px] z-[45] print:hidden animate-in fade-in slide-in-from-bottom-4 duration-300"
    >
      <div className="relative overflow-hidden rounded-2xl border border-[#003561]/15 bg-white shadow-[0_16px_42px_rgba(0,35,68,0.22)]">
        <div className="h-1 w-full bg-gradient-to-r from-[#003561] via-[#00A3AD] to-[#F2C94C]" />

        <button
          type="button"
          onClick={mode === 'denied' ? handleDismissDenied : handleDismissLater}
          aria-label={copy.closeAria}
          className="absolute right-3 top-3.5 flex h-8 w-8 items-center justify-center rounded-full text-[#4a5b6d] transition-colors hover:bg-[#EAF3F8] hover:text-[#003561] touch-manipulation"
        >
          <X className="h-4 w-4" />
        </button>

        {mode === 'enable' && (
          <div className="p-4 sm:p-5 pr-10">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#003561] text-[#F2C94C] shadow-sm">
                <BellRing className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#007A82]">
                  {copy.eyebrow}
                </span>
                <h3 className="mt-0.5 font-headline text-[15px] font-bold leading-snug text-[#003561]">
                  {copy.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#4a5b6d]">
                  {copy.desc}
                </p>
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
              <Button
                type="button"
                onClick={handleEnableNow}
                disabled={isEnabling}
                className="h-10 flex-1 rounded-xl bg-[#003561] text-xs font-semibold text-white shadow-sm hover:bg-[#004980] touch-manipulation"
              >
                {isEnabling ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {copy.enablingBtn}
                  </>
                ) : (
                  <>
                    <BellRing className="mr-2 h-4 w-4 text-[#F2C94C]" />
                    {copy.enableBtn}
                  </>
                )}
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={handleDismissLater}
                disabled={isEnabling}
                className="h-10 rounded-xl text-xs font-medium text-[#4a5b6d] hover:bg-[#EAF3F8] hover:text-[#003561] sm:px-4 touch-manipulation"
              >
                {copy.laterBtn}
              </Button>
            </div>
          </div>
        )}

        {mode === 'ios-browser' && (
          <div className="p-4 sm:p-5 pr-10">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EAF3F8] text-[#003561]">
                <Smartphone className="h-5 w-5 text-[#007A82]" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#007A82]">
                  Palm + · iPhone
                </span>
                <h3 className="mt-0.5 font-headline text-[15px] font-bold leading-snug text-[#003561]">
                  {copy.iosTitle}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#4a5b6d]">
                  {copy.iosDesc}
                </p>
              </div>
            </div>

            <ol className="mt-3 space-y-2 rounded-xl bg-[#F2F6FA] p-3 text-xs text-[#1a2b3c]">
              <li className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#003561] text-[10px] font-bold text-white">
                  1
                </span>
                <span className="flex items-center gap-1.5 leading-snug">
                  <Share className="h-3.5 w-3.5 shrink-0 text-[#007A82]" />
                  <span>{copy.iosStep1}</span>
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#003561] text-[10px] font-bold text-white">
                  2
                </span>
                <span className="flex items-center gap-1.5 leading-snug">
                  <PlusSquare className="h-3.5 w-3.5 shrink-0 text-[#007A82]" />
                  <span>{copy.iosStep2}</span>
                </span>
              </li>
            </ol>

            {isIosInApp && (
              <p className="mt-2.5 rounded-xl bg-[#FDF4D7] px-3 py-2 text-[11.5px] leading-relaxed text-[#003561]">
                {copy.iosInAppHint}
              </p>
            )}

            <div className="mt-3 flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleDismissLater}
                className="h-9 rounded-xl border-[#003561]/20 text-xs font-medium text-[#003561] hover:bg-[#EAF3F8] touch-manipulation"
              >
                {copy.iosLaterBtn}
              </Button>
            </div>
          </div>
        )}

        {mode === 'denied' && (
          <div className="p-4 sm:p-5 pr-10">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FDF4D7] text-[#003561]">
                <Settings2 className="h-5 w-5 text-[#003561]" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#007A82]">
                  {copy.eyebrow}
                </span>
                <h3 className="mt-0.5 font-headline text-[15px] font-bold leading-snug text-[#003561]">
                  {copy.deniedTitle}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#4a5b6d]">
                  {copy.deniedDesc}
                </p>
              </div>
            </div>

            <div className="mt-3.5 flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleDismissDenied}
                className="h-9 rounded-xl border-[#003561]/20 text-xs font-medium text-[#003561] hover:bg-[#EAF3F8] touch-manipulation"
              >
                {copy.deniedDismissBtn}
              </Button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
