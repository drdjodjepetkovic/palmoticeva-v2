"use client";

import { createContext, useState, useEffect, ReactNode, useContext, useCallback } from 'react';
import type { LanguageCode } from '@/types/content';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { db } from '@/lib/firebase/client';
import { doc, updateDoc } from 'firebase/firestore';
import { useAuth } from './auth-context';
import { buildLanguageSwitchUrl, normalizeActiveLanguage } from '@/lib/i18n/normalize-lang';

interface LanguageContextType {
  language: LanguageCode;
  setLanguage: (language: LanguageCode) => void;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (context === undefined) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
};

export const LanguageProvider = ({ children }: { children: ReactNode }) => {
  const params = useParams();
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useAuth();

  const langFromParam = Array.isArray(params.lang) ? params.lang[0] : params.lang;
  const initialLang: LanguageCode = normalizeActiveLanguage(langFromParam);

  const [language, setLanguageState] = useState<LanguageCode>(initialLang);

  // Sync context state directly from the active URL [lang] segment so explicit URLs
  // (/se-lat/..., /en/..., /ru/...) are never hijacked by navigator.language.
  useEffect(() => {
    if (initialLang !== language) {
      setLanguageState(initialLang);
    }
  }, [initialLang, language]);

  const setLanguage = useCallback(
    async (newLang: LanguageCode) => {
      const targetLang: LanguageCode = normalizeActiveLanguage(newLang);
      if (targetLang === language && pathname.startsWith(`/${targetLang}`)) return;

      setLanguageState(targetLang);

      // Persist explicit user language choice for SSR middleware (guest & signed-in)
      try {
        document.cookie = `palm_lang=${targetLang}; Path=/; Max-Age=31536000; SameSite=Lax`;
      } catch {
        // ignore cookie restrictions
      }

      if (user) {
        try {
          const userDocRef = doc(db, 'users', user.uid);
          await updateDoc(userDocRef, { preferredLanguage: targetLang });
        } catch (error) {
          console.error('Failed to save language preference:', error);
        }
      } else {
        try {
          localStorage.setItem('language', targetLang);
        } catch {
          // ignore storage restrictions
        }
      }

      const currentSearch = typeof window !== 'undefined' ? window.location.search : '';
      const nextUrl = buildLanguageSwitchUrl(pathname, currentSearch, targetLang);
      router.push(nextUrl);
    },
    [language, pathname, router, user]
  );

  return (
    <LanguageContext.Provider value={{ language, setLanguage }}>
      {children}
    </LanguageContext.Provider>
  );
};
