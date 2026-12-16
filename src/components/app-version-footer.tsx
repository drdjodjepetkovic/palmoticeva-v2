"use client";

import React, { useState } from 'react';
import Link from 'next/link';
import { Check, RefreshCw } from 'lucide-react';
import { APP_BUILD_ID, APP_VERSION } from '@/lib/generated-version';
import { useLanguage } from '@/context/language-context';

const COPY: Record<
  string,
  {
    upToDate: string;
    updating: string;
    checkTitle: string;
    privacy: string;
    deleteAccount: string;
  }
> = {
  'se-lat': {
    upToDate: 'Najnovija verzija',
    updating: 'Ažuriranje...',
    checkTitle: 'Dodirnite za proveru nove verzije',
    privacy: 'Politika privatnosti',
    deleteAccount: 'Brisanje naloga',
  },
  se: {
    upToDate: 'Најновија верзија',
    updating: 'Ажурирање...',
    checkTitle: 'Додирните за проверу нове верзије',
    privacy: 'Политика приватности',
    deleteAccount: 'Брисање налога',
  },
  en: {
    upToDate: 'Up to date',
    updating: 'Updating...',
    checkTitle: 'Tap to check for updates',
    privacy: 'Privacy Policy',
    deleteAccount: 'Delete Account',
  },
  ru: {
    upToDate: 'Актуальная версия',
    updating: 'Обновление...',
    checkTitle: 'Нажмите, чтобы проверить обновления',
    privacy: 'Конфиденциальность',
    deleteAccount: 'Удаление аккаунта',
  },
};

/**
 * Subtle, unobtrusive app version stamp & legal links placed at the bottom of My Profile.
 * Tapping the version stamp manually checks `/api/version` and refreshes immediately if a newer deploy is live.
 */
export function AppVersionFooter() {
  const { language } = useLanguage();
  const [status, setStatus] = useState<'idle' | 'checking' | 'latest' | 'updating'>('idle');
  const copy = COPY[language] || COPY['se-lat'];

  const handleCheck = async () => {
    if (status === 'checking' || status === 'updating') return;
    setStatus('checking');
    try {
      const res = await fetch(`/api/version?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (res.ok) {
        const data = (await res.json()) as { buildId?: string };
        if (data?.buildId && data.buildId !== APP_BUILD_ID) {
          setStatus('updating');
          window.location.reload();
          return;
        }
      }
      setStatus('latest');
      window.setTimeout(() => setStatus('idle'), 2500);
    } catch {
      setStatus('idle');
    }
  };

  return (
    <div className="pt-3 pb-1 flex flex-col items-center gap-1.5">
      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-[#4a5b6d]/80">
        <Link
          href={`/${language}/privacy`}
          className="hover:text-[#003561] underline underline-offset-2 transition-colors"
        >
          {copy.privacy}
        </Link>
        <span aria-hidden="true">·</span>
        <Link
          href={`/${language}/delete-account`}
          className="hover:text-[#003561] underline underline-offset-2 transition-colors"
        >
          {copy.deleteAccount}
        </Link>
      </div>
      <button
        type="button"
        onClick={handleCheck}
        title={copy.checkTitle}
        className="inline-flex items-center gap-1.5 text-[11px] text-[#4a5b6d]/65 hover:text-[#003561]/80 transition-colors py-1 px-2.5 rounded-full touch-manipulation"
      >
        {status === 'checking' && <RefreshCw className="h-3 w-3 animate-spin" />}
        {status === 'latest' && <Check className="h-3 w-3 text-[#007A82]" />}
        <span>
          {status === 'updating'
            ? copy.updating
            : status === 'latest'
            ? `Palm + · v${APP_VERSION} · ${copy.upToDate}`
            : `Palm + · v${APP_VERSION} (${APP_BUILD_ID})`}
        </span>
      </button>
    </div>
  );
}
