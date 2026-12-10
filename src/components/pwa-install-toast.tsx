"use client";

import { usePwaInstall } from "@/hooks/use-pwa-install";
import { Download } from "lucide-react";
import { useEventBus } from "@/context/event-bus-context";
import { UserEventType } from "@/lib/events";
import { useEffect, useState, useRef, useCallback } from "react";
import { useLanguage } from "@/context/language-context";
import { logAnalyticsEvent } from "@/lib/firebase/client";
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

const DISMISS_KEY = 'pwa_install_dismissed_at';
const DISMISS_DURATION = 14 * 24 * 60 * 60 * 1000; // 14 days — never pushy
const MIN_GRACE_MS = 60 * 1000; // Never pop up during the first 60s of a visit

const COPY: Record<
  string,
  {
    title: string;
    desc: string;
    installBtn: string;
    laterBtn: string;
    closeBtn: string;
    iosTitle: string;
    iosDesc: string;
    iosStep1: string;
    iosStep2: string;
    iosInAppHint: string;
  }
> = {
  'se-lat': {
    title: 'Dodajte Palm + na početni ekran',
    desc: 'Brži pristup kalendaru, nalazima i zakazivanju jednim dodirom — bez zauzimanja memorije telefona.',
    installBtn: 'Instaliraj Palm +',
    laterBtn: 'Možda kasnije',
    closeBtn: 'Zatvori',
    iosTitle: 'Instalirajte Palm + na iPhone',
    iosDesc: 'Dodajte aplikaciju na početni ekran u dva brza koraka:',
    iosStep1: 'Dodirnite ikonicu za deljenje (Share) na dnu Safari pregledača',
    iosStep2: 'Izaberite opciju „Add to Home Screen“ (Dodaj na početni ekran)',
    iosInAppHint: 'Napomena: ako ste otvorili link iz Vibera, Instagrama ili WhatsAppa, prvo dodirnite „Otvori u Safariju“ (Open in Safari), pa zatim Share → Add to Home Screen.',
  },
  se: {
    title: 'Додајте Palm + на почетни екран',
    desc: 'Бржи приступ календару, налазима и заказивању једним додиром — без заузимања меморије телефона.',
    installBtn: 'Инсталирај Palm +',
    laterBtn: 'Можда касније',
    closeBtn: 'Затвори',
    iosTitle: 'Инсталирајте Palm + на iPhone',
    iosDesc: 'Додајте апликацију на почетни екран у два брза корака:',
    iosStep1: 'Додирните иконицу за дељење (Share) на дну Safari прегледача',
    iosStep2: 'Изаберите опцију „Add to Home Screen“ (Додај на почетни екран)',
    iosInAppHint: 'Напомена: ако сте отворили линк из Вибера, Инстаграма или WhatsApp-а, прво изаберите „Open in Safari“, па затим Share → Add to Home Screen.',
  },
  en: {
    title: 'Add Palm + to your Home Screen',
    desc: 'One-tap access to your cycle calendar, results, and fast booking — lightweight and ad-free.',
    installBtn: 'Install Palm +',
    laterBtn: 'Maybe later',
    closeBtn: 'Close',
    iosTitle: 'Install Palm + on iPhone',
    iosDesc: 'Add the app to your home screen in two quick steps:',
    iosStep1: 'Tap the Share icon at the bottom of Safari',
    iosStep2: 'Scroll down and tap "Add to Home Screen"',
    iosInAppHint: 'Note: if you opened this link inside Viber, Instagram, or WhatsApp, tap "Open in Safari" first, then Share → Add to Home Screen.',
  },
  ru: {
    title: 'Добавьте Palm + на главный экран',
    desc: 'Быстрый доступ к календарю цикла, анализам и записи в одно касание.',
    installBtn: 'Установить Palm +',
    laterBtn: 'Позже',
    closeBtn: 'Закрыть',
    iosTitle: 'Установите Palm + на iPhone',
    iosDesc: 'Добавьте приложение на главный экран за два шага:',
    iosStep1: 'Нажмите значок «Поделиться» (Share) внизу Safari',
    iosStep2: 'Выберите «На экран „Домой“» (Add to Home Screen)',
    iosInAppHint: 'Примечание: если ссылка открыта внутри Viber, Instagram или WhatsApp, сначала выберите «Открыть в Safari», а затем Поделиться → На экран «Домой».',
  },
};

export function PwaInstallToast() {
  const { install, canInstall, isIOS, isIosInAppBrowser, isStandalone } = usePwaInstall();
  const { on } = useEventBus();
  const { language } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);

  const openedAtRef = useRef<number>(Date.now());
  const aiQuestionsCount = useRef(0);
  const cyclesLoggedCount = useRef(0);
  const promptedThisSessionRef = useRef(false);

  const c = COPY[language] || COPY['se-lat'];

  const shouldShowAutomatically = useCallback(() => {
    if (isStandalone) return false;
    if (!canInstall && !isIOS) return false;
    if (promptedThisSessionRef.current) return false;
    if (Date.now() - openedAtRef.current < MIN_GRACE_MS) return false;

    try {
      const dismissedAt = localStorage.getItem(DISMISS_KEY);
      if (dismissedAt && Date.now() - parseInt(dismissedAt, 10) < DISMISS_DURATION) {
        return false;
      }
    } catch {
      // ignore storage errors
    }
    return true;
  }, [canInstall, isIOS, isStandalone]);

  const triggerAutoPrompt = useCallback(() => {
    if (shouldShowAutomatically()) {
      promptedThisSessionRef.current = true;
      setIsOpen(true);
    }
  }, [shouldShowAutomatically]);

  useEffect(() => {
    // Gentle engagement triggers ONLY (removed immediate 2s post-login popup)
    const unsubAi = on(UserEventType.AiQuestionAsked, () => {
      aiQuestionsCount.current += 1;
      if (aiQuestionsCount.current === 3) {
        triggerAutoPrompt();
      }
    });

    const unsubCycle = on(UserEventType.CycleLogged, () => {
      cyclesLoggedCount.current += 1;
      if (cyclesLoggedCount.current >= 2) {
        triggerAutoPrompt();
      }
    });

    const unsubBooking = on(UserEventType.AppointmentInquirySent, () => {
      triggerAutoPrompt();
    });

    // Explicit manual trigger (e.g. from "Instaliraj Palm +" button in Profile)
    const unsubManual = on(UserEventType.PwaInstallPrompt, () => {
      if (!isStandalone && (canInstall || isIOS)) {
        setIsOpen(true);
      }
    });

    return () => {
      unsubAi();
      unsubCycle();
      unsubBooking();
      unsubManual();
    };
  }, [on, canInstall, isIOS, isStandalone, triggerAutoPrompt]);

  const handleClose = () => {
    setIsOpen(false);
    try {
      localStorage.setItem(DISMISS_KEY, Date.now().toString());
    } catch {
      // ignore
    }
  };

  const handleInstall = async () => {
    setIsOpen(false);
    const outcome = await install();
    if (outcome === 'accepted') {
      logAnalyticsEvent('pwa_install_accepted', { platform: 'android_or_desktop' });
    } else {
      try {
        localStorage.setItem(DISMISS_KEY, Date.now().toString());
      } catch {
        // ignore
      }
    }
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      handleClose();
    } else {
      setIsOpen(true);
    }
  };

  if (!isOpen) return null;

  if (isIOS && !isStandalone) {
    return (
      <AlertDialog open={isOpen} onOpenChange={handleOpenChange}>
        <AlertDialogContent className="w-[calc(100vw-2rem)] max-w-md rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2.5 font-headline text-[#003561]">
              <img src="/images/mascot-idle.webp" alt="Palm +" className="h-8 w-8 rounded-full" />
              <span>{c.iosTitle}</span>
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2.5 pt-1 text-sm text-[#42474f]">
                <p>{c.iosDesc}</p>
                <ol className="list-decimal list-inside space-y-1.5 text-sm text-[#191c1f]">
                  <li>{c.iosStep1}</li>
                  <li>{c.iosStep2}</li>
                </ol>
                {isIosInAppBrowser && (
                  <p className="rounded-xl bg-[#FDF4D7] px-3 py-2 text-xs text-[#003561] leading-relaxed">
                    {c.iosInAppHint}
                  </p>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={handleClose}>{c.closeBtn}</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  }

  if (canInstall) {
    return (
      <AlertDialog open={isOpen} onOpenChange={handleOpenChange}>
        <AlertDialogContent className="w-[calc(100vw-2rem)] max-w-md rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2.5 font-headline text-[#003561]">
              <img src="/images/mascot-idle.webp" alt="Palm +" className="h-8 w-8 rounded-full" />
              <span>{c.title}</span>
            </AlertDialogTitle>
            <AlertDialogDescription className="text-sm text-[#42474f]">
              {c.desc}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={handleClose}>{c.laterBtn}</AlertDialogCancel>
            <AlertDialogAction onClick={handleInstall} className="bg-[#003561] text-white hover:bg-[#004980]">
              <Download className="h-4 w-4 mr-1.5" />
              {c.installBtn}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  }

  return null;
}
