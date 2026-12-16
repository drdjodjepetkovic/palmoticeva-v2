"use client";

import { useState, useEffect, useCallback } from "react";
import { useEventBus } from "@/context/event-bus-context";
import { UserEventType } from "@/lib/events";
import { isStandaloneApp } from "@/lib/firebase/client";
import { DEFAULT_GOOGLE_PLAY_URL, isGooglePlayStoreLive } from "@/lib/pwa/share-config";

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: Array<string>;
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

export const GOOGLE_PLAY_STORE_URL =
  process.env.NEXT_PUBLIC_GOOGLE_PLAY_URL?.trim() || DEFAULT_GOOGLE_PLAY_URL;

export const IS_GOOGLE_PLAY_LIVE = isGooglePlayStoreLive();

const APP_INSTALLED_STORAGE_KEY = "palm_app_installed_on_device";
const RELATED_PACKAGE_IDS = new Set([
  "com.palmoticeva.portal",
  "com.palmoticeva.portal.preview",
]);

type NavigatorWithRelatedApps = Navigator & {
  getInstalledRelatedApps?: () => Promise<Array<{ id?: string; platform?: string; url?: string }>>;
};

const PWA_STATE_EVENT = "palm-pwa-install-change";
let deferredPrompt: BeforeInstallPromptEvent | null = null;
let isReady = false;

function readStoredInstalledFlag(): boolean {
  try {
    return localStorage.getItem(APP_INSTALLED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeStoredInstalledFlag(installed: boolean) {
  try {
    if (installed) {
      localStorage.setItem(APP_INSTALLED_STORAGE_KEY, "1");
    } else {
      localStorage.removeItem(APP_INSTALLED_STORAGE_KEY);
    }
  } catch {
    // ignore storage restrictions
  }
}

function broadcastPwaState() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(PWA_STATE_EVENT));
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    isReady = true;
    broadcastPwaState();
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    isReady = false;
    writeStoredInstalledFlag(true);
    broadcastPwaState();
  });
}

// Global check for other components
export const isPwaInstallReady = () => isReady;

export const usePwaInstall = () => {
  const { emit } = useEventBus();
  const [canInstall, setCanInstall] = useState(isReady);
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isIosInAppBrowser, setIsIosInAppBrowser] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isInstalledOnDevice, setIsInstalledOnDevice] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const userAgent = window.navigator.userAgent.toLowerCase();
    const isIosDevice =
      /iphone|ipad|ipod/.test(userAgent) ||
      (userAgent.includes("macintosh") && (window.navigator.maxTouchPoints || 0) > 1);
    const isAndroidDevice = /android/.test(userAgent) && !isIosDevice;

    setIsIOS(isIosDevice);
    setIsAndroid(isAndroidDevice);

    // Detect Viber / Instagram / Facebook / Line / WhatsApp embedded webviews on iOS
    const inApp =
      isIosDevice && /fban|fbav|instagram|viber|whatsapp|line\/|twitter|tiktok/.test(userAgent);
    setIsIosInAppBrowser(inApp);

    const checkRelatedAndroidApp = async (standaloneNow: boolean) => {
      if (standaloneNow) {
        writeStoredInstalledFlag(true);
        if (!cancelled) setIsInstalledOnDevice(true);
        return;
      }

      const nav = window.navigator as NavigatorWithRelatedApps;
      if (isAndroidDevice && typeof nav.getInstalledRelatedApps === "function") {
        try {
          const apps = await nav.getInstalledRelatedApps();
          const found = Array.isArray(apps) && apps.some((a) => a?.id && RELATED_PACKAGE_IDS.has(a.id));
          writeStoredInstalledFlag(found);
          if (!cancelled) setIsInstalledOnDevice(found);
          return;
        } catch {
          // Fall back to stored flag below
        }
      }

      if (!cancelled) {
        setIsInstalledOnDevice(readStoredInstalledFlag());
      }
    };

    const syncState = () => {
      const standaloneNow = isStandaloneApp();
      setIsStandalone(standaloneNow);
      void checkRelatedAndroidApp(standaloneNow);
      // When Google Play listing is live, direct Android users to Google Play;
      // before Play Store approval, allow standard browser PWA install fallback (never a 404 link).
      setCanInstall(!standaloneNow && (!isAndroidDevice || !IS_GOOGLE_PLAY_LIVE) && isReady);
    };

    syncState();
    window.addEventListener(PWA_STATE_EVENT, syncState);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        syncState();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      cancelled = true;
      window.removeEventListener(PWA_STATE_EVENT, syncState);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  const install = useCallback(async (): Promise<"accepted" | "dismissed" | "unavailable"> => {
    if (!deferredPrompt) {
      return "unavailable";
    }
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;

      if (outcome === "accepted") {
        writeStoredInstalledFlag(true);
        setIsInstalledOnDevice(true);
        emit(UserEventType.BadgeUnlocked, { badgeKey: "installer" });
      }

      deferredPrompt = null;
      isReady = false;
      setCanInstall(false);
      broadcastPwaState();
      return outcome;
    } catch {
      deferredPrompt = null;
      isReady = false;
      setCanInstall(false);
      broadcastPwaState();
      return "dismissed";
    }
  }, [emit]);

  const isInstalled = isStandalone || isInstalledOnDevice;

  return {
    canInstall: canInstall && !isInstalled,
    install,
    isIOS,
    isAndroid,
    isIosInAppBrowser,
    isStandalone,
    isInstalled,
    isGooglePlayLive: IS_GOOGLE_PLAY_LIVE,
    playStoreUrl: GOOGLE_PLAY_STORE_URL,
  };
};
