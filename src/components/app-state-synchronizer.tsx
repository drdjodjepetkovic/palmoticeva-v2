"use client";

import { useEffect } from 'react';
import { useAuth } from '@/context/auth-context';
import { useLanguage } from '@/context/language-context';
import { useRouter, usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

const SUPPORTED_LANGUAGES = ['en', 'se', 'ru', 'se-lat'];

export function AppStateSynchronizer() {
  const { userProfile, loading } = useAuth();
  const { language } = useLanguage();
  const router = useRouter();
  const pathname = usePathname();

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

    // Redirect user to their preferred language ONCE after login
    const hasRedirected = sessionStorage.getItem('lang_redirected');
    const preferredLang = userProfile?.preferredLanguage;
    const isValidPreferred = Boolean(preferredLang && SUPPORTED_LANGUAGES.includes(preferredLang));

    if (userProfile && isValidPreferred && preferredLang !== language && !hasRedirected) {
      const newPathname = pathname.replace(new RegExp(`^/${language}(?=/|$)`), `/${preferredLang}`);
      if (pathname !== newPathname) {
        sessionStorage.setItem('lang_redirected', 'true');
        try {
          document.cookie = `palm_lang=${preferredLang}; Path=/; Max-Age=31536000; SameSite=Lax`;
        } catch {
          // ignore cookie restrictions
        }
        router.replace(newPathname);
      }
    }

    if (!userProfile && hasRedirected) {
      sessionStorage.removeItem('lang_redirected');
    }
  }, [userProfile, language, pathname, router, loading]);

  return null;
}
