"use client";

import { usePwaInstall } from "@/hooks/use-pwa-install";
import { Download, ExternalLink } from "lucide-react";
import { useEventBus } from "@/context/event-bus-context";
import { UserEventType } from "@/lib/events";
import { useEffect, useState, useRef, useCallback } from "react";
import { useLanguage } from "@/context/language-context";
import { useAuth } from "@/context/auth-context";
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

const DISMISS_KEY = "pwa_install_dismissed_at";
const MIN_GRACE_MS = 60 * 1000; // Never pop up during the first 60s of a visit

const COPY: Record<
  string,
  {
    title: string;
    desc: string;
    installBtn: string;
    playTitle: string;
    playDesc: string;
    playBtn: string;
    laterBtn: string;
    closeBtn: string;
    iosTitle: string;
    iosDesc: string;
    iosStep1: string;
    iosStep2: string;
    iosInAppHint: string;
  }
> = {
  "se-lat": {
    title: "Dodajte Palm + na početni ekran",
    desc: "Brži pristup kalendaru, nalazima i zakazivanju jednim dodirom — bez zauzimanja memorije telefona.",
    installBtn: "Instaliraj Palm +",
    playTitle: "Preuzmite Palm + aplikaciju sa Google Play-a",
    playDesc:
      "Kao prijavljena korisnica možete preuzeti zvaničnu Android aplikaciju „Palm +: Ordinacija Palmotićeva“ za puni ekran i push obaveštenja o nalazima i ciklusu.",
    playBtn: "Preuzmi sa Google Play-a",
    laterBtn: "Možda kasnije",
    closeBtn: "Zatvori",
    iosTitle: "Instalirajte Palm + na iPhone",
    iosDesc: "Dodajte aplikaciju na početni ekran u dva brza koraka:",
    iosStep1: "Dodirnite ikonicu za deljenje (Share) na dnu Safari pregledača",
    iosStep2: "Izaberite opciju „Add to Home Screen“ (Dodaj na početni ekran)",
    iosInAppHint:
      "Napomena: ako ste otvorili link iz Vibera, Instagrama ili WhatsAppa, prvo dodirnite „Otvori u Safariju“ (Open in Safari), pa zatim Share → Add to Home Screen.",
  },
  se: {
    title: "Додајте Palm + на почетни екран",
    desc: "Бржи приступ календару, налазима и заказивању једним додиром — без заузимања меморије телефона.",
    installBtn: "Инсталирај Palm +",
    playTitle: "Преузмите Palm + апликацију са Google Play-а",
    playDesc:
      "Као пријављена корисница можете преузети званичну Android апликацију „Palm +: Ординација Палмотићева“ за рад преко целог екрана и обавештења о налазима.",
    playBtn: "Преузми са Google Play-а",
    laterBtn: "Можда касније",
    closeBtn: "Затвори",
    iosTitle: "Инсталирајте Palm + на iPhone",
    iosDesc: "Додајте апликацију на почетни екран у два брза корака:",
    iosStep1: "Додирните иконицу за дељење (Share) на дну Safari прегледача",
    iosStep2: "Изаберите опцију „Add to Home Screen“ (Додај на почетни екран)",
    iosInAppHint:
      "Напомена: ако сте отворили линк из Вибера, Инстаграма или WhatsApp-а, прво изаберите „Open in Safari“, па затим Share → Add to Home Screen.",
  },
  en: {
    title: "Add Palm + to your Home Screen",
    desc: "One-tap access to your cycle calendar, results, and fast booking — lightweight and ad-free.",
    installBtn: "Install Palm +",
    playTitle: "Get Palm + on Google Play",
    playDesc:
      "Download the official 'Palm +: Ordinacija Palmotićeva' Android app for a full-screen experience and instant result & cycle notifications.",
    playBtn: "Get it on Google Play",
    laterBtn: "Maybe later",
    closeBtn: "Close",
    iosTitle: "Install Palm + on iPhone",
    iosDesc: "Add the app to your home screen in two quick steps:",
    iosStep1: "Tap the Share icon at the bottom of Safari",
    iosStep2: 'Scroll down and tap "Add to Home Screen"',
    iosInAppHint:
      'Note: if you opened this link inside Viber, Instagram, or WhatsApp, tap "Open in Safari" first, then Share → Add to Home Screen.',
  },
  ru: {
    title: "Добавьте Palm + на главный экран",
    desc: "Быстрый доступ к календарю цикла, анализам и записи в одно касание.",
    installBtn: "Установить Palm +",
    playTitle: "Скачайте Palm + в Google Play",
    playDesc:
      "Установите официальное Android-приложение «Palm +: Ordinacija Palmotićeva» для полноэкранного режима и уведомлений об анализах и цикле.",
    playBtn: "Скачать из Google Play",
    laterBtn: "Позже",
    closeBtn: "Закрыть",
    iosTitle: "Установите Palm + на iPhone",
    iosDesc: "Добавьте приложение на главный экран за два шага:",
    iosStep1: "Нажмите значок «Поделиться» (Share) внизу Safari",
    iosStep2: "Выберите «На экран „Домой“» (Add to Home Screen)",
    iosInAppHint:
      "Примечание: если ссылка открыта внутри Viber, Instagram или WhatsApp, сначала выберите «Открыть в Safari», а затем Поделиться → На экран «Домой».",
  },
};

export function PwaInstallToast() {
  const {
    install,
    canInstall,
    isIOS,
    isAndroid,
    isIosInAppBrowser,
    isStandalone,
    isInstalled,
    isGooglePlayLive,
    playStoreUrl,
  } = usePwaInstall();
  const { user } = useAuth();
  const { on } = useEventBus();
  const { language } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);

  const openedAtRef = useRef<number>(Date.now());
  const aiQuestionsCount = useRef(0);
  const cyclesLoggedCount = useRef(0);
  const promptedThisSessionRef = useRef(false);

  const c = COPY[language] || COPY["se-lat"];
  const isLoggedIn = Boolean(user);

  const shouldShowAutomatically = useCallback(() => {
    if (isStandalone || isInstalled || !isLoggedIn) return false;
    if (!canInstall && !isIOS && !(isAndroid && isGooglePlayLive)) return false;
    if (promptedThisSessionRef.current) return false;
    if (Date.now() - openedAtRef.current < MIN_GRACE_MS) return false;

    // One-time-only rule: once dismissed, NEVER auto-pop again (no 14-day recurring popup!)
    try {
      if (localStorage.getItem(DISMISS_KEY)) {
        return false;
      }
    } catch {
      // ignore storage errors
    }
    return true;
  }, [canInstall, isAndroid, isGooglePlayLive, isIOS, isInstalled, isLoggedIn, isStandalone]);

  const triggerAutoPrompt = useCallback(() => {
    if (shouldShowAutomatically()) {
      promptedThisSessionRef.current = true;
      setIsOpen(true);
    }
  }, [shouldShowAutomatically]);

  useEffect(() => {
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

    // Explicit manual trigger (e.g. from iOS guide or Profile button)
    const unsubManual = on(UserEventType.PwaInstallPrompt, () => {
      if (
        !isStandalone &&
        !isInstalled &&
        (canInstall || isIOS || (isAndroid && isGooglePlayLive && isLoggedIn))
      ) {
        setIsOpen(true);
      }
    });

    return () => {
      unsubAi();
      unsubCycle();
      unsubBooking();
      unsubManual();
    };
  }, [on, canInstall, isAndroid, isGooglePlayLive, isIOS, isInstalled, isLoggedIn, isStandalone, triggerAutoPrompt]);

  const handleClose = () => {
    setIsOpen(false);
    try {
      localStorage.setItem(DISMISS_KEY, "forever");
    } catch {
      // ignore
    }
  };

  const handleInstall = async () => {
    setIsOpen(false);
    const outcome = await install();
    if (outcome === "accepted") {
      logAnalyticsEvent("pwa_install_accepted", { platform: "desktop" });
    } else {
      try {
        localStorage.setItem(DISMISS_KEY, Date.now().toString());
      } catch {
        // ignore
      }
    }
  };

  const handleOpenPlayStore = () => {
    setIsOpen(false);
    logAnalyticsEvent("google_play_download_clicked", { source: "install_dialog" });
    window.open(playStoreUrl, "_blank", "noopener,noreferrer");
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      handleClose();
    } else {
      setIsOpen(true);
    }
  };

  if (!isOpen || isStandalone || isInstalled) return null;

  if (isIOS) {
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

  if (isAndroid && isGooglePlayLive && isLoggedIn) {
    return (
      <AlertDialog open={isOpen} onOpenChange={handleOpenChange}>
        <AlertDialogContent className="w-[calc(100vw-2rem)] max-w-md rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2.5 font-headline text-[#003561]">
              <img src="/images/mascot-idle.webp" alt="Palm +" className="h-8 w-8 rounded-full" />
              <span>{c.playTitle}</span>
            </AlertDialogTitle>
            <AlertDialogDescription className="text-sm text-[#42474f]">
              {c.playDesc}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={handleClose}>{c.laterBtn}</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleOpenPlayStore}
              className="bg-[#003561] text-white hover:bg-[#004980]"
            >
              <ExternalLink className="h-4 w-4 mr-1.5" />
              {c.playBtn}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  }

  if (canInstall && isLoggedIn) {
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
            <AlertDialogAction
              onClick={handleInstall}
              className="bg-[#003561] text-white hover:bg-[#004980]"
            >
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
