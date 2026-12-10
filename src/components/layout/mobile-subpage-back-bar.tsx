"use client";

import React from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { useLanguage } from '@/context/language-context';

const BACK_LABELS: Record<string, string> = {
  'se-lat': 'Nazad',
  se: 'Назад',
  en: 'Back',
  ru: 'Назад',
};

const TOP_LEVEL_TAB_SEGMENTS = new Set(['', 'menstrual-calendar', 'appointments', 'my-profile']);

/**
 * Native iOS-style mobile back bar rendered on subpages that are not one of the
 * 4 root bottom-nav tabs. Essential in iOS Standalone PWA mode where Safari's
 * native back bar does not exist.
 */
export function MobileSubpageBackBar() {
  const pathname = usePathname();
  const router = useRouter();
  const { language } = useLanguage();

  if (!pathname) return null;

  // Strip leading /{lang} prefix
  const stripped = pathname.replace(/^\/(se-lat|se|en|ru)(?=\/|$)/, '').replace(/^\/+/, '');
  if (!stripped || TOP_LEVEL_TAB_SEGMENTS.has(stripped) || stripped.startsWith('admin')) {
    return null;
  }

  const label = BACK_LABELS[language] || BACK_LABELS['se-lat'];
  const fallbackHref = stripped.startsWith('my-profile/')
    ? `/${language}/my-profile`
    : stripped.startsWith('articles/')
    ? `/${language}/articles`
    : `/${language}`;

  const handleBack = () => {
    if (
      typeof window !== 'undefined' &&
      window.history.length > 1 &&
      document.referrer &&
      document.referrer.startsWith(window.location.origin)
    ) {
      router.back();
    } else {
      router.push(fallbackHref);
    }
  };

  return (
    <div className="md:hidden bg-[#00284a] text-white/95 border-b border-white/10 print:hidden">
      <div className="container mx-auto px-3 max-w-5xl">
        <button
          type="button"
          onClick={handleBack}
          className="inline-flex items-center gap-1 min-h-[44px] px-1.5 -ml-1.5 text-sm font-medium text-white/95 hover:text-[#F2C94C] active:opacity-75 transition-colors touch-manipulation"
        >
          <ChevronLeft className="h-5 w-5 text-[#F2C94C]" />
          <span>{label}</span>
        </button>
      </div>
    </div>
  );
}
