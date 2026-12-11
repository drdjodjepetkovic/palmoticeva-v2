"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { isSignInWithEmailLink, signInWithEmailLink } from 'firebase/auth';
import { CheckCircle2, Loader2, Mail, AlertTriangle, ArrowRight } from 'lucide-react';
import { auth } from '@/lib/firebase/client';
import { useLanguage } from '@/context/language-context';
import { useAuth } from '@/hooks/use-auth';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  EmailLinkSignIn,
  MAGIC_LINK_EMAIL_STORAGE_KEY,
} from '@/components/auth/email-link-signin';
import type { LanguageCode } from '@/types/content';

const EMAIL_REGEX = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/;

const COPY: Record<
  LanguageCode,
  {
    heroTitle: string;
    verifyingTitle: string;
    verifyingDesc: string;
    needEmailTitle: string;
    needEmailDesc: string;
    emailPlaceholder: string;
    confirmBtn: string;
    successTitle: string;
    successDesc: string;
    invalidLinkTitle: string;
    invalidLinkDesc: string;
    expiredLinkDesc: string;
    invalidEmailError: string;
  }
> = {
  'se-lat': {
    heroTitle: 'Prijava putem email linka',
    verifyingTitle: 'Prijavljujemo Vas na Palm +...',
    verifyingDesc: 'Proveravamo Vaš jednokratni link i pripremamo Vaše nalaze.',
    needEmailTitle: 'Potvrdite Vašu email adresu',
    needEmailDesc:
      'Link ste otvorili u drugom pregledaču. Unesite email adresu na koju je link stigao da biste završili prijavu.',
    emailPlaceholder: 'npr. ana@yahoo.com',
    confirmBtn: 'Potvrdi i prijavi se',
    successTitle: 'Prijava je uspešna!',
    successDesc: 'Preusmeravamo Vas na Vaše nalaze...',
    invalidLinkTitle: 'Link za prijavu više nije važeći',
    invalidLinkDesc: 'Ovaj link je neispravan ili je već iskorišćen. Zatražite novi jednokratni link ispod.',
    expiredLinkDesc: 'Link je istekao ili je već iskorišćen. Pošaljite sebi novi link jednim klikom ispod.',
    invalidEmailError: 'Unesite ispravnu email adresu.',
  },
  se: {
    heroTitle: 'Пријава путем емаил линка',
    verifyingTitle: 'Пријављујемо Вас на Palm +...',
    verifyingDesc: 'Проверавамо Ваш једнократни линк и припремамо Ваше налазе.',
    needEmailTitle: 'Потврдите Вашу емаил адресу',
    needEmailDesc:
      'Линк сте отворили у другом прегледачу. Унесите емаил адресу на коју је линк стигао да бисте завршили пријаву.',
    emailPlaceholder: 'нпр. ana@yahoo.com',
    confirmBtn: 'Потврди и пријави се',
    successTitle: 'Пријава је успешна!',
    successDesc: 'Преусмеравамо Вас на Ваше налазе...',
    invalidLinkTitle: 'Линк за пријаву више није важећи',
    invalidLinkDesc: 'Овај линк је неисправан или је већ искоришћен. Затражите нови линк испод.',
    expiredLinkDesc: 'Линк је истекао или је већ искоришћен. Пошаљите себи нови линк испод.',
    invalidEmailError: 'Унесите исправну емаил адресу.',
  },
  en: {
    heroTitle: 'Email link sign-in',
    verifyingTitle: 'Signing you in to Palm +...',
    verifyingDesc: 'Verifying your one-time link and preparing your medical reports.',
    needEmailTitle: 'Confirm your email address',
    needEmailDesc:
      'You opened this link in another browser. Enter the email address where you received the link to complete sign-in.',
    emailPlaceholder: 'e.g. ana@yahoo.com',
    confirmBtn: 'Confirm & sign in',
    successTitle: 'Signed in successfully!',
    successDesc: 'Redirecting you to My Results...',
    invalidLinkTitle: 'This sign-in link is no longer valid',
    invalidLinkDesc: 'This link is invalid or has already been used. Request a fresh one-click link below.',
    expiredLinkDesc: 'This link has expired or was already used. Request a new link below.',
    invalidEmailError: 'Please enter a valid email address.',
  },
  ru: {
    heroTitle: 'Вход по ссылке из письма',
    verifyingTitle: 'Выполняем вход в Palm +...',
    verifyingDesc: 'Проверяем одноразовую ссылку и подготавливаем Ваши анализы.',
    needEmailTitle: 'Подтвердите Ваш email',
    needEmailDesc:
      'Вы открыли ссылку в другом браузере. Введите email, на который пришла ссылка, чтобы завершить вход.',
    emailPlaceholder: 'например, ana@yahoo.com',
    confirmBtn: 'Подтвердить и войти',
    successTitle: 'Вход выполнен!',
    successDesc: 'Переходим в раздел «Мои анализы»...',
    invalidLinkTitle: 'Ссылка для входа больше недействительна',
    invalidLinkDesc: 'Эта ссылка недействительна или уже использована. Запросите новую ссылку ниже.',
    expiredLinkDesc: 'Срок действия ссылки истек или она уже использована. Запросите новую ниже.',
    invalidEmailError: 'Введите корректный email.',
  },
};

function resolveSafeNextPath(nextRaw: string | null, lang: LanguageCode): string {
  const fallback = `/${lang}/my-profile/results`;
  if (!nextRaw) return fallback;
  const trimmed = nextRaw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return fallback;
  return trimmed;
}

function EmailLinkCallbackInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { language } = useLanguage();
  const { user, loading: authLoading } = useAuth();

  const langKey: LanguageCode = language in COPY ? language : 'se-lat';
  const copy = COPY[langKey];
  const nextPath = resolveSafeNextPath(searchParams.get('next'), langKey);

  const [status, setStatus] = useState<'checking' | 'need_email' | 'signing_in' | 'success' | 'error'>(
    'checking'
  );
  const [manualEmail, setManualEmail] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const attemptedRef = useRef(false);

  const completeSignIn = useCallback(
    async (emailToUse: string) => {
      const cleaned = emailToUse.trim().toLowerCase();
      if (!EMAIL_REGEX.test(cleaned)) {
        setErrorMessage(copy.invalidEmailError);
        return;
      }

      setErrorMessage(null);
      setStatus('signing_in');
      try {
        await signInWithEmailLink(auth, cleaned, window.location.href);
        try {
          localStorage.removeItem(MAGIC_LINK_EMAIL_STORAGE_KEY);
        } catch {
          // ignore storage errors
        }
        setStatus('success');
        router.replace(nextPath);
      } catch (err: any) {
        console.error('[auth/email-link] Sign-in error:', err?.code || err);
        setStatus('error');
        setErrorMessage(
          err?.code === 'auth/expired-action-code' || err?.code === 'auth/invalid-action-code'
            ? copy.expiredLinkDesc
            : copy.invalidLinkDesc
        );
      }
    },
    [copy.expiredLinkDesc, copy.invalidEmailError, copy.invalidLinkDesc, nextPath, router]
  );

  useEffect(() => {
    if (attemptedRef.current) return;
    if (typeof window === 'undefined') return;

    const currentUrl = window.location.href;
    if (!isSignInWithEmailLink(auth, currentUrl)) {
      if (!authLoading && user) {
        router.replace(nextPath);
        return;
      }
      if (!authLoading) {
        setStatus('error');
        setErrorMessage(copy.invalidLinkDesc);
      }
      return;
    }

    attemptedRef.current = true;
    const qpEmail = (searchParams.get('email') || '').trim().toLowerCase();
    let storedEmail = '';
    try {
      storedEmail = (localStorage.getItem(MAGIC_LINK_EMAIL_STORAGE_KEY) || '').trim().toLowerCase();
    } catch {
      // ignore
    }

    const resolvedEmail = qpEmail || storedEmail;
    if (resolvedEmail && EMAIL_REGEX.test(resolvedEmail)) {
      completeSignIn(resolvedEmail);
    } else {
      setStatus('need_email');
    }
  }, [authLoading, completeSignIn, copy.invalidLinkDesc, nextPath, router, searchParams, user]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    completeSignIn(manualEmail);
  };

  return (
    <div className="min-h-[70vh] pb-24">
      <section className="atelier-hero py-6 md:py-8">
        <div className="container mx-auto px-4 max-w-lg text-center relative z-10">
          <h1 className="text-[clamp(1.5rem,3vw,2.1rem)] font-headline font-normal text-white tracking-tight">
            {copy.heroTitle}
          </h1>
        </div>
      </section>

      <div className="container mx-auto px-4 max-w-lg py-8">
        <Card className="atelier-card border-0 rounded-2xl overflow-hidden">
          <CardContent className="p-6 sm:p-7 space-y-5 text-center">
            {(status === 'checking' || status === 'signing_in') && (
              <div className="py-4 space-y-3">
                <div className="mx-auto h-12 w-12 rounded-2xl bg-[#EAF3F8] text-[#003561] flex items-center justify-center">
                  <Loader2 className="h-6 w-6 animate-spin text-[#00A3AD]" />
                </div>
                <h2 className="font-headline text-lg font-bold text-[#003561]">
                  {copy.verifyingTitle}
                </h2>
                <p className="text-sm text-[#42474f] leading-relaxed">{copy.verifyingDesc}</p>
              </div>
            )}

            {status === 'success' && (
              <div className="py-4 space-y-3">
                <div className="mx-auto h-12 w-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <h2 className="font-headline text-lg font-bold text-[#003561]">
                  {copy.successTitle}
                </h2>
                <p className="text-sm text-[#42474f]">{copy.successDesc}</p>
              </div>
            )}

            {status === 'need_email' && (
              <form onSubmit={handleManualSubmit} className="space-y-4 text-left">
                <div className="flex items-start gap-3">
                  <div className="h-10 w-10 rounded-xl bg-[#FDF4D7] text-[#003561] flex items-center justify-center shrink-0">
                    <Mail className="h-5 w-5" />
                  </div>
                  <div className="space-y-1">
                    <h2 className="font-headline text-lg font-bold text-[#003561]">
                      {copy.needEmailTitle}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#42474f] leading-relaxed">
                      {copy.needEmailDesc}
                    </p>
                  </div>
                </div>
                <Input
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  value={manualEmail}
                  onChange={(e) => {
                    setManualEmail(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder={copy.emailPlaceholder}
                  className="h-11 text-base"
                  autoFocus
                />
                {errorMessage && (
                  <p className="text-xs text-destructive font-medium">{errorMessage}</p>
                )}
                <Button type="submit" className="w-full h-11 rounded-xl font-semibold">
                  {copy.confirmBtn}
                  <ArrowRight className="h-4 w-4 ml-1.5" />
                </Button>
              </form>
            )}

            {status === 'error' && (
              <div className="space-y-4">
                <div className="mx-auto h-12 w-12 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center">
                  <AlertTriangle className="h-6 w-6" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="font-headline text-lg font-bold text-[#003561]">
                    {copy.invalidLinkTitle}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#42474f] leading-relaxed">
                    {errorMessage || copy.invalidLinkDesc}
                  </p>
                </div>
                <EmailLinkSignIn
                  defaultExpanded
                  defaultEmail={(searchParams.get('email') || '').trim()}
                  returnTo={nextPath}
                />
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function EmailLinkCallbackPage() {
  return (
    <Suspense
      fallback={
        <div className="container mx-auto px-4 py-16 flex justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-[#003561]/50" />
        </div>
      }
    >
      <EmailLinkCallbackInner />
    </Suspense>
  );
}
