"use client";

import React, { useEffect, useState } from "react";
import { Share, Smartphone, X } from "lucide-react";
import { usePwaInstall } from "@/hooks/use-pwa-install";
import { useAuth } from "@/context/auth-context";
import { useLanguage } from "@/context/language-context";
import { useEventBus } from "@/context/event-bus-context";
import { UserEventType } from "@/lib/events";
import { logAnalyticsEvent } from "@/lib/firebase/client";
import type { LanguageCode } from "@/types/content";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

const BANNER_DISMISS_KEY = "palm_smart_app_banner_dismissed_at";
const BANNER_DISMISS_EVENT = "palm-smart-banner-dismissed";

type BannerCopy = {
  androidTag: string;
  androidTitle: string;
  androidDesc: string;
  androidBtn: string;
  androidPwaTag: string;
  androidPwaBtn: string;
  iosTag: string;
  iosTitle: string;
  iosDesc: string;
  iosBtn: string;
  dismissAria: string;
};

const COPY: Record<LanguageCode, BannerCopy> = {
  "se-lat": {
    androidTag: "Google Play · Android aplikacija",
    androidTitle: "Preuzmite Palm +: Ordinacija Palmotićeva",
    androidDesc:
      "Za puni ekran bez adresne trake i brza push obaveštenja kada stigne PDF nalaz ili podsetnik za ciklus, preuzmite zvaničnu Android aplikaciju.",
    androidBtn: "Preuzmi sa Google Play-a",
    androidPwaTag: "Android aplikacija · Početni ekran",
    androidPwaBtn: "Dodaj Palm + na početni ekran",
    iosTag: "iPhone aplikacija · Početni ekran",
    iosTitle: "Dodajte Palm + na početni ekran iPhone-a",
    iosDesc:
      "Otvorite kalendar i PDF nalaze jednim dodirom u punom ekranu i primajte obaveštenja ordinacije.",
    iosBtn: "Prikaži iOS vodič (2 koraka)",
    dismissAria: "Sakrij baner",
  },
  se: {
    androidTag: "Google Play · Android апликација",
    androidTitle: "Преузмите Palm +: Ординација Палмотићева",
    androidDesc:
      "За рад преко целог екрана и брза push обавештења када стигне ПДФ налаз или подсетник за циклус, преузмите званичну Android апликацију.",
    androidBtn: "Преузми са Google Play-а",
    androidPwaTag: "Android апликација · Почетни екран",
    androidPwaBtn: "Додај Palm + на почетни екран",
    iosTag: "iPhone апликација · Почетни екран",
    iosTitle: "Додајте Palm + на почетни екран iPhone-а",
    iosDesc:
      "Отворите календар и ПДФ налазе једним додиром у пуном екрану и примајте обавештења ординације.",
    iosBtn: "Прикажи iOS водич (2 корака)",
    dismissAria: "Сакриј банер",
  },
  en: {
    androidTag: "Google Play · Official Android App",
    androidTitle: "Download Palm +: Ordinacija Palmotićeva",
    androidDesc:
      "Enjoy a full-screen native experience and instant push alerts for new PDF results and cycle reminders on Android.",
    androidBtn: "Get it on Google Play",
    androidPwaTag: "Android App · Home Screen",
    androidPwaBtn: "Add Palm + to Home Screen",
    iosTag: "iPhone Web App · Home Screen",
    iosTitle: "Add Palm + to your iPhone Home Screen",
    iosDesc:
      "Launch your cycle calendar and PDF results in full screen with one tap.",
    iosBtn: "View iOS guide (2 steps)",
    dismissAria: "Dismiss banner",
  },
  ru: {
    androidTag: "Google Play · Приложение для Android",
    androidTitle: "Скачайте Palm +: Ordinacija Palmotićeva",
    androidDesc:
      "Полноэкранный режим без адресной строки и мгновенные push-уведомления о новых PDF-анализах и цикле.",
    androidBtn: "Скачать из Google Play",
    androidPwaTag: "Android · Главный экран",
    androidPwaBtn: "Добавить Palm + на главный экран",
    iosTag: "Для iPhone · Главный экран",
    iosTitle: "Добавьте Palm + на экран «Домой» iPhone",
    iosDesc:
      "Открывайте календарь цикла и PDF-анализы в одно касание в полноэкранном режиме.",
    iosBtn: "Открыть инструкцию для iOS",
    dismissAria: "Скрыть баннер",
  },
};

function GooglePlayTriangleIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0 mr-2"
    >
      <path d="M3.5 2.3L14.2 12L3.5 21.7C3.2 21.3 3 20.8 3 20.2V3.8C3 3.2 3.2 2.7 3.5 2.3Z" fill="#00D2FF" />
      <path d="M17.8 8.7L14.2 12L3.5 2.3C4.1 1.9 4.9 1.9 5.7 2.3L17.8 8.7Z" fill="#00F076" />
      <path d="M17.8 15.3L5.7 21.7C4.9 22.1 4.1 22.1 3.5 21.7L14.2 12L17.8 15.3Z" fill="#FF3A44" />
      <path d="M21 12C21 12.7 20.6 13.4 19.8 13.9L17.8 15.3L14.2 12L17.8 8.7L19.8 10.1C20.6 10.6 21 11.3 21 12Z" fill="#FFC900" />
    </svg>
  );
}

/**
 * Smart install funnel banner for logged-in browser users ONLY:
 * - Hidden completely when running inside Standalone PWA or Android TWA (`isStandalone === true`).
 * - Hidden completely for unauthenticated guests (`!user`).
 * - On Android browser: offers official Google Play download ("Preuzmi sa Google Play-a").
 * - On iOS browser: offers the existing 2-step iOS Home Screen PWA guide.
 */
export interface SmartAppInstallBannerProps {
  /**
   * - `'once'` (default): One-time dismissible card for logged-in browser users; clicking X hides it forever (never repeats after 14 days).
   * - `'persistent'`: Quiet permanent card without X (used below Navigation/Open card on Home and inside Moj profil), disappearing automatically once the app is installed.
   * - `'home_footer'`: Permanent card below Navigation/Open card on Home — stays hidden only while the top `'once'` card is currently visible above it so the Home screen never shows two install cards at once.
   */
  mode?: "once" | "persistent" | "home_footer";
}

export function SmartAppInstallBanner({ mode = "once" }: SmartAppInstallBannerProps = {}) {
  const { user } = useAuth();
  const {
    canInstall,
    install,
    isAndroid,
    isIOS,
    isStandalone,
    isInstalled,
    isGooglePlayLive,
    playStoreUrl,
  } = usePwaInstall();
  const { language } = useLanguage();
  const { emit } = useEventBus();

  const [mounted, setMounted] = useState(false);
  const [onceDismissed, setOnceDismissed] = useState(false);

  useEffect(() => {
    const readDismissed = () => {
      try {
        // Any stored value (legacy timestamp or 'forever') permanently dismisses the one-time banner
        setOnceDismissed(Boolean(localStorage.getItem(BANNER_DISMISS_KEY)));
      } catch {
        setOnceDismissed(false);
      }
    };
    setMounted(true);
    readDismissed();
    window.addEventListener(BANNER_DISMISS_EVENT, readDismissed);
    return () => window.removeEventListener(BANNER_DISMISS_EVENT, readDismissed);
  }, []);

  if (!mounted || isStandalone || isInstalled) {
    return null;
  }

  if (!isAndroid && !isIOS) {
    return null;
  }

  if (mode === "once") {
    if (!user || onceDismissed) return null;
  } else if (mode === "home_footer") {
    // Avoid rendering two cards simultaneously on Home when logged-in user hasn't dismissed the top one-time card yet
    if (user && !onceDismissed) return null;
  }

  const langKey: LanguageCode = language in COPY ? (language as LanguageCode) : "se-lat";
  const copy = COPY[langKey];
  const showDismissButton = mode === "once";

  const handleDismiss = () => {
    setOnceDismissed(true);
    try {
      localStorage.setItem(BANNER_DISMISS_KEY, "forever");
      window.dispatchEvent(new Event(BANNER_DISMISS_EVENT));
    } catch {
      // ignore
    }
  };

  if (isAndroid && !isGooglePlayLive && !canInstall) {
    return null;
  }

  if (isAndroid) {
    return (
      <Card className="atelier-card border-0 bg-[#003561] text-white overflow-hidden relative">
        {showDismissButton && (
          <button
            type="button"
            onClick={handleDismiss}
            aria-label={copy.dismissAria}
            className="absolute top-3 right-3 h-7 w-7 rounded-full bg-white/10 hover:bg-white/20 text-white/80 hover:text-white flex items-center justify-center transition-colors"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
        <CardContent className="p-4 sm:p-5 space-y-3">
          <div className={showDismissButton ? "flex items-start gap-3 pr-7" : "flex items-start gap-3"}>
            <div className="h-11 w-11 rounded-2xl bg-white/10 border border-[#F2C94C]/50 flex items-center justify-center shrink-0">
              <Smartphone className="h-5 w-5 text-[#F2C94C]" />
            </div>
            <div className="min-w-0">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#F2C94C]">
                {isGooglePlayLive ? copy.androidTag : copy.androidPwaTag}
              </span>
              <h2 className="font-headline text-sm sm:text-base font-bold text-white leading-snug mt-0.5">
                {copy.androidTitle}
              </h2>
              <p className="text-xs text-white/80 mt-1 leading-relaxed">{copy.androidDesc}</p>
            </div>
          </div>

          {isGooglePlayLive ? (
            <Button
              asChild
              variant="secondary"
              className="w-full h-10 rounded-xl font-bold bg-[#F2C94C] text-[#003561] hover:bg-[#e5bc3f]"
            >
              <a
                href={playStoreUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() =>
                  logAnalyticsEvent("google_play_download_clicked", { source: mode })
                }
                className="no-underline inline-flex items-center justify-center"
              >
                <GooglePlayTriangleIcon />
                <span>{copy.androidBtn}</span>
              </a>
            </Button>
          ) : (
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                void install().then((outcome) => {
                  if (outcome === "accepted") {
                    logAnalyticsEvent("pwa_install_accepted", { platform: "android_fallback", source: mode });
                  }
                });
              }}
              className="w-full h-10 rounded-xl font-bold bg-[#F2C94C] text-[#003561] hover:bg-[#e5bc3f]"
            >
              <span>{copy.androidPwaBtn}</span>
            </Button>
          )}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="atelier-card border border-[#003561]/12 bg-white overflow-hidden relative">
      {showDismissButton && (
        <button
          type="button"
          onClick={handleDismiss}
          aria-label={copy.dismissAria}
          className="absolute top-3 right-3 h-7 w-7 rounded-full bg-[#EAF3F8] hover:bg-[#dceaf3] text-[#003561] flex items-center justify-center transition-colors"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
      <CardContent className="p-4 sm:p-5 space-y-3">
        <div className={showDismissButton ? "flex items-start gap-3 pr-7" : "flex items-start gap-3"}>
          <div className="h-10 w-10 rounded-xl bg-[#FDF4D7] text-[#003561] flex items-center justify-center shrink-0">
            <Share className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#007A82]">
              {copy.iosTag}
            </span>
            <h2 className="font-headline text-sm sm:text-base font-bold text-[#003561] leading-snug mt-0.5">
              {copy.iosTitle}
            </h2>
            <p className="text-xs text-[#4a5b6d] mt-1 leading-relaxed">{copy.iosDesc}</p>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={() => emit(UserEventType.PwaInstallPrompt)}
          className="w-full h-9 rounded-xl text-xs font-semibold border-[#003561]/20 text-[#003561]"
        >
          {copy.iosBtn}
        </Button>
      </CardContent>
    </Card>
  );
}
