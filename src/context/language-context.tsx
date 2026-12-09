"use client";

import { createContext, useState, useEffect, ReactNode, useContext, useCallback } from 'react';
import type { LanguageCode } from '@/types/content';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { db } from '@/lib/firebase/client';
import { doc, updateDoc } from 'firebase/firestore';
import { useAuth } from './auth-context';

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

const SUPPORTED_LANGUAGES: LanguageCode[] = ['en', 'se-lat', 'se', 'ru'];
const DEFAULT_LANGUAGE: LanguageCode = 'se-lat';

export const LanguageProvider = ({ children }: { children: ReactNode }) => {
  const params = useParams();
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useAuth();

  const langFromParam = Array.isArray(params.lang) ? params.lang[0] : params.lang;
  const initialLang =
    langFromParam && SUPPORTED_LANGUAGES.includes(langFromParam as LanguageCode)
      ? (langFromParam as LanguageCode)
      : DEFAULT_LANGUAGE;

  const [language, setLanguageState] = useState<LanguageCode>(initialLang);

  // Sync context state directly from the active URL [lang] segment so explicit URLs
  // (/se-lat/..., /se/..., /en/..., /ru/...) are never hijacked by navigator.language.
  useEffect(() => {
    if (initialLang !== language) {
      setLanguageState(initialLang);
    }
  }, [initialLang, language]);

  const setLanguage = useCallback(
    async (newLang: LanguageCode) => {
      if (newLang === language) return;

      setLanguageState(newLang);

      // Persist explicit user language choice for SSR middleware (guest & signed-in)
      try {
        document.cookie = `palm_lang=${newLang}; Path=/; Max-Age=31536000; SameSite=Lax`;
      } catch {
        // ignore cookie restrictions
      }

      if (user) {
        try {
          const userDocRef = doc(db, 'users', user.uid);
          await updateDoc(userDocRef, { preferredLanguage: newLang });
        } catch (error) {
          console.error('Failed to save language preference:', error);
        }
      } else {
        try {
          localStorage.setItem('language', newLang);
        } catch {
          // ignore storage restrictions
        }
      }

      const newPathname = pathname.replace(new RegExp(`^/${language}(?=/|$)`), `/${newLang}`);
      router.push(newPathname);
    },
    [language, pathname, router, user]
  );

  return (
    <LanguageContext.Provider value={{ language, setLanguage }}>
      {children}
    </LanguageContext.Provider>
  );
};
