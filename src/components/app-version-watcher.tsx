"use client";

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { RefreshCw, X } from 'lucide-react';
import { APP_BUILD_ID } from '@/lib/generated-version';
import { useLanguage } from '@/context/language-context';

const RELOADED_BUILD_KEY = 'palm_reloaded_for_build';
const CHUNK_RELOAD_TS_KEY = 'palm_chunk_reload_ts';
const CHECK_THROTTLE_MS = 20_000; // At most once per 20s for passive route checks
const INITIAL_MOUNT_CHECK_DELAY_MS = 1_800; // Check right after launch so installed TWA/PWA updates immediately
const RESUME_FORCE_THRESHOLD_MS = 5_000; // Force check when returning to app after >= 5s in background
const POLL_INTERVAL_MS = 15 * 60_000; // Every 15 min while visible

const COPY: Record<string, { message: string; button: string; close: string }> = {
  'se-lat': {
    message: 'Dostupna je nova verzija Palm +',
    button: 'Osveži',
    close: 'Zatvori',
  },
  se: {
    message: 'Доступна је нова верзија Palm +',
    button: 'Освежи',
    close: 'Затвори',
  },
  en: {
    message: 'A new version of Palm + is ready',
    button: 'Refresh',
    close: 'Close',
  },
  ru: {
    message: 'Доступна новая версия Palm +',
    button: 'Обновить',
    close: 'Закрыть',
  },
};

function isUserActivelyEditingOrInDialog(): boolean {
  if (typeof document === 'undefined') return false;

  // Do not interrupt while a modal/dialog is open
  if (document.querySelector('dialog[open], [role="dialog"], [role="alertdialog"]')) {
    return true;
  }

  // Do not interrupt while typing inside an input/textarea/select
  const active = document.activeElement as HTMLElement | null;
  if (active) {
    const tag = active.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || active.isContentEditable) {
      return true;
    }
  }

  // Do not wipe unsaved textarea text (e.g. booking message or notes)
  const textareas = document.querySelectorAll('textarea');
  for (const ta of Array.from(textareas)) {
    if (ta.value && ta.value.trim().length > 0) {
      return true;
    }
  }

  return false;
}

async function performCleanReload(targetBuildId?: string) {
  try {
    if (targetBuildId) {
      sessionStorage.setItem(RELOADED_BUILD_KEY, targetBuildId);
    }
  } catch {
    // ignore storage errors
  }

  // Trigger SW update check in background before reloading so stale SWs clear cleanly
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.update().catch(() => {})));
    }
  } catch {
    // ignore SW errors
  }

  window.location.reload();
}

/**
 * Automatically ensures returning PWA & browser users receive the latest LIVE deploy:
 * - On app resume (`visibilitychange` / iOS Safari `pageshow` bfcache) or route navigation,
 *   silently reloads if a new `buildId` is live and the patient is not actively typing/in a modal.
 * - If actively typing/in a modal, shows a non-intrusive "Nova verzija · Osveži" banner
 *   so no entered form data is ever lost.
 * - Recovers automatically from Next.js ChunkLoadError immediately after a deploy.
 */
export function AppVersionWatcher() {
  const pathname = usePathname();
  const { language } = useLanguage();
  const [pendingBuildId, setPendingBuildId] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);

  const lastCheckedRef = useRef<number>(0);
  const hiddenAtRef = useRef<number>(0);
  const inFlightRef = useRef<boolean>(false);
  const pendingBuildRef = useRef<string | null>(null);

  const checkForUpdate = useCallback(async (force: boolean = false) => {
    if (typeof window === 'undefined' || !navigator.onLine) return;
    if (inFlightRef.current) return;

    const now = Date.now();
    if (!force && now - lastCheckedRef.current < CHECK_THROTTLE_MS) return;

    inFlightRef.current = true;
    lastCheckedRef.current = now;

    try {
      const res = await fetch(`/api/version?t=${now}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (!res.ok) return;
      const data = (await res.json()) as { buildId?: string };
      const serverBuildId = typeof data?.buildId === 'string' ? data.buildId.trim() : '';

      if (!serverBuildId || serverBuildId === APP_BUILD_ID) {
        return;
      }

      // Loop guard: never auto-reload twice for the same buildId in one session
      let alreadyReloadedForThisBuild = false;
      try {
        alreadyReloadedForThisBuild =
          sessionStorage.getItem(RELOADED_BUILD_KEY) === serverBuildId;
      } catch {
        // ignore
      }

      if (alreadyReloadedForThisBuild) {
        return;
      }

      pendingBuildRef.current = serverBuildId;

      if (!isUserActivelyEditingOrInDialog()) {
        await performCleanReload(serverBuildId);
      } else {
        setPendingBuildId(serverBuildId);
        setDismissed(false);
      }
    } catch {
      // Offline or transient network error — silently ignore
    } finally {
      inFlightRef.current = false;
    }
  }, []);

  // Register self-cleaning /sw.js once on mount and run an immediate post-mount version check
  // so installed Android TWA / iOS Home Screen apps pull fresh deployments within ~2s of opening.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .then((reg) => reg.update().catch(() => {}))
        .catch(() => {});
    }
    const initialTimer = window.setTimeout(() => {
      void checkForUpdate(true);
    }, INITIAL_MOUNT_CHECK_DELAY_MS);
    return () => window.clearTimeout(initialTimer);
  }, [checkForUpdate]);

  // Check on resume from background, iOS bfcache restore, and gentle 15-min interval
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now();
      } else if (document.visibilityState === 'visible') {
        const wasHiddenLongEnough =
          hiddenAtRef.current === 0 ||
          Date.now() - hiddenAtRef.current >= RESUME_FORCE_THRESHOLD_MS;
        void checkForUpdate(wasHiddenLongEnough);
      }
    };

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        void checkForUpdate(true);
      }
    };

    const handleOnline = () => {
      void checkForUpdate(false);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('online', handleOnline);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void checkForUpdate(false);
      }
    }, POLL_INTERVAL_MS);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('online', handleOnline);
      window.clearInterval(intervalId);
    };
  }, [checkForUpdate]);

  // Also check / apply deferred update when switching between pages cleanly
  useEffect(() => {
    if (!pathname) return;
    if (pendingBuildRef.current && !isUserActivelyEditingOrInDialog()) {
      void performCleanReload(pendingBuildRef.current);
      return;
    }
    void checkForUpdate(false);
  }, [pathname, checkForUpdate]);

  // Auto-recover cleanly if a lazy JS chunk 404s right after a fresh LIVE deploy
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const maybeRecoverChunkError = (msg: string) => {
      if (
        !msg ||
        (!msg.includes('ChunkLoadError') &&
          !msg.includes('Loading chunk') &&
          !msg.includes('Failed to fetch dynamically imported module'))
      ) {
        return;
      }
      if (!navigator.onLine) return;
      try {
        const lastTs = Number(sessionStorage.getItem(CHUNK_RELOAD_TS_KEY) || '0');
        if (Date.now() - lastTs < 60_000) return;
        sessionStorage.setItem(CHUNK_RELOAD_TS_KEY, String(Date.now()));
      } catch {
        // ignore
      }
      window.location.reload();
    };

    const onError = (event: ErrorEvent) => {
      maybeRecoverChunkError(event.message || event.error?.message || '');
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      const msg = typeof reason === 'string' ? reason : reason?.message || '';
      maybeRecoverChunkError(msg);
    };

    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

  if (!pendingBuildId || dismissed) {
    return null;
  }

  const copy = COPY[language] || COPY['se-lat'];

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed left-1/2 -translate-x-1/2 z-[60] bottom-[calc(4.9rem+env(safe-area-inset-bottom))] md:bottom-5 w-[calc(100%-2rem)] max-w-sm print:hidden animate-in fade-in slide-in-from-bottom-2 duration-200"
    >
      <div className="flex items-center justify-between gap-2.5 rounded-2xl bg-[#003561] text-white px-3.5 py-2.5 shadow-xl border border-white/15">
        <div className="flex items-center gap-2 min-w-0">
          <RefreshCw className="h-4 w-4 text-[#F2C94C] shrink-0" />
          <span className="text-xs sm:text-sm font-medium truncate">{copy.message}</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void performCleanReload(pendingBuildId)}
            className="rounded-xl bg-[#F2C94C] text-[#003561] hover:bg-[#e5bc3f] px-3 py-1.5 text-xs font-bold transition-colors touch-manipulation"
          >
            {copy.button}
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label={copy.close}
            className="rounded-lg p-1 text-white/70 hover:text-white transition-colors touch-manipulation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
