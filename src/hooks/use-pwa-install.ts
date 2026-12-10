
"use client";

import { useState, useEffect, useCallback } from "react";
import { useEventBus } from "@/context/event-bus-context";
import { UserEventType } from "@/lib/events";

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: Array<string>;
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

const PWA_STATE_EVENT = "palm-pwa-install-change";
let deferredPrompt: BeforeInstallPromptEvent | null = null;
let isReady = false;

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
    broadcastPwaState();
  });
}

// Global check for other components
export const isPwaInstallReady = () => isReady;

export const usePwaInstall = () => {
  const { emit } = useEventBus();
  const [canInstall, setCanInstall] = useState(isReady);
  const [isIOS, setIsIOS] = useState(false);
  const [isIosInAppBrowser, setIsIosInAppBrowser] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);

  useEffect(() => {
    const syncState = () => {
      setCanInstall(isReady);
      const standaloneNow =
        window.matchMedia("(display-mode: standalone)").matches ||
        Boolean((window.navigator as any).standalone);
      setIsStandalone(standaloneNow);
    };

    syncState();
    window.addEventListener(PWA_STATE_EVENT, syncState);

    const userAgent = window.navigator.userAgent.toLowerCase();
    const isIosDevice =
      /iphone|ipad|ipod/.test(userAgent) ||
      (userAgent.includes("macintosh") && (window.navigator.maxTouchPoints || 0) > 1);
    setIsIOS(isIosDevice);

    // Detect Viber / Instagram / Facebook / Line / WhatsApp embedded webviews on iOS
    const inApp = isIosDevice && /fban|fbav|instagram|viber|whatsapp|line\/|twitter|tiktok/.test(userAgent);
    setIsIosInAppBrowser(inApp);

    return () => {
      window.removeEventListener(PWA_STATE_EVENT, syncState);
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

  return { canInstall, install, isIOS, isIosInAppBrowser, isStandalone };
};
