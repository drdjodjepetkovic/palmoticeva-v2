"use client";

import { useEffect, useRef } from 'react';
import { useAuth } from '@/context/auth-context';
import { useLanguage } from '@/context/language-context';
import { useRouter, usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { logAnalyticsEvent } from '@/lib/firebase/client';
import { ACTIVE_LANGUAGES, buildLanguageSwitchUrl, normalizeActiveLanguage } from '@/lib/i18n/normalize-lang';

export function AppStateSynchronizer() {
  const { userProfile, loading } = useAuth();
  const { language } = useLanguage();
  const router = useRouter();
  const pathname = usePathname();
  const lastTrackedPathRef = useRef<string | null>(null);

  // Track Next.js SPA route transitions in GA4 (prevents missed pageviews on client nav)
  useEffect(() => {
    if (!pathname || lastTrackedPathRef.current === pathname) return;
    lastTrackedPathRef.current = pathname;
    const timer = setTimeout(() => {
      logAnalyticsEvent('page_view', {
        page_path: pathname,
        page_location: typeof window !== 'undefined' ? window.location.href : pathname,
        language,
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [pathname, language]);

  useEffect(() => {
    // Enforce unified Clinical Atelier (London) theme across the entire portal
    if (!document.body.className.includes('theme-london')) {
      document.body.className = cn(document.body.className.replace(/theme-\w+/g, ''), 'theme-london');
    }
    try {
      localStorage.setItem('app-theme', 'theme-london');
    } catch {
      // ignore storage restrictions
    }
  }, []);

  useEffect(() => {
    if (loading) return;

    // Redirect user to their preferred language ONCE after login (normalizing legacy 'se' -> 'se-lat')
    const hasRedirected = sessionStorage.getItem('lang_redirected');
    const rawPreferred = userProfile?.preferredLanguage;
    const preferredLang = rawPreferred ? normalizeActiveLanguage(rawPreferred) : undefined;
    const isValidPreferred = Boolean(
      preferredLang && (ACTIVE_LANGUAGES as readonly string[]).includes(preferredLang)
    );

    if (userProfile && isValidPreferred && preferredLang && preferredLang !== language && !hasRedirected) {
      const currentSearch = typeof window !== 'undefined' ? window.location.search : '';
      const nextUrl = buildLanguageSwitchUrl(pathname, currentSearch, preferredLang);
      const currentFull = `${pathname}${currentSearch}`;
      if (currentFull !== nextUrl) {
        sessionStorage.setItem('lang_redirected', 'true');
        try {
          document.cookie = `palm_lang=${preferredLang}; Path=/; Max-Age=31536000; SameSite=Lax`;
        } catch {
          // ignore cookie restrictions
        }
        router.replace(nextUrl);
      }
    }

    if (!userProfile && hasRedirected) {
      sessionStorage.removeItem('lang_redirected');
    }
  }, [userProfile, language, pathname, router, loading]);

  return null;
}
