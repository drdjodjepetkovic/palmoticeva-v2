"use client";

import { useEffect, useId, useState } from 'react';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { Mail, Loader2, CheckCircle2, ArrowRight, Eye, EyeOff, KeyRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useLanguage } from '@/context/language-context';
import { auth } from '@/lib/firebase/client';
import { isPlayReviewerDemoEmail } from '@/lib/auth/account-deletion-guard';
import type { LanguageCode } from '@/types/content';
import { cn } from '@/lib/utils';

export const MAGIC_LINK_EMAIL_STORAGE_KEY = 'palm_email_for_signin';

const EMAIL_REGEX = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/;

const COPY: Record<
  LanguageCode,
  {
    trigger: string;
    helper: string;
    emailLabel: string;
    placeholder: string;
    submitBtn: string;
    sendingBtn: string;
    passwordLabel: string;
    passwordPlaceholder: string;
    showPasswordAria: string;
    hidePasswordAria: string;
    passwordSubmitBtn: string;
    passwordSigningInBtn: string;
    invalidCredentials: string;
    sentTitle: string;
    sentDesc: (email: string) => string;
    sendAnother: string;
    invalidEmail: string;
    genericError: string;
  }
> = {
  'se-lat': {
    trigger: 'Nemate Gmail? Prijavite se putem emaila',
    helper: 'Važi za Yahoo, Hotmail, iCloud, mts.rs i poslovne adrese — bez lozinke.',
    emailLabel: 'Email adresa',
    placeholder: 'npr. ana@yahoo.com',
    submitBtn: 'Pošalji link za prijavu',
    sendingBtn: 'Šaljem link...',
    passwordLabel: 'Lozinka za demo recenziju',
    passwordPlaceholder: 'Unesite lozinku',
    showPasswordAria: 'Prikaži lozinku',
    hidePasswordAria: 'Sakrij lozinku',
    passwordSubmitBtn: 'Prijavi se',
    passwordSigningInBtn: 'Prijavljujem...',
    invalidCredentials: 'Neispravna lozinka za demo nalog. Proverite podatke i pokušajte ponovo.',
    sentTitle: 'Proverite sanduče',
    sentDesc: (email) =>
      `Poslali smo Vam link za prijavu jednim klikom na adresu ${email}. Proverite i Spam/Promotions folder ako ne stigne za minut.`,
    sendAnother: 'Pošalji na drugu adresu',
    invalidEmail: 'Unesite ispravnu email adresu.',
    genericError: 'Slanje linka trenutno nije uspelo. Pokušajte ponovo.',
  },
  se: {
    trigger: 'Немате Gmail? Пријавите се путем емаила',
    helper: 'Важи за Yahoo, Hotmail, iCloud, mts.rs и пословне адресе — без лозинке.',
    emailLabel: 'Емаил адреса',
    placeholder: 'нпр. ana@yahoo.com',
    submitBtn: 'Пошаљи линк за пријаву',
    sendingBtn: 'Шаљем линк...',
    passwordLabel: 'Лозинка за демо рецензију',
    passwordPlaceholder: 'Унесите лозинку',
    showPasswordAria: 'Прикажи лозинку',
    hidePasswordAria: 'Сакриј лозинку',
    passwordSubmitBtn: 'Пријави се',
    passwordSigningInBtn: 'Пријављујем...',
    invalidCredentials: 'Неисправна лозинка за демо налог. Проверите податке и покушајте поново.',
    sentTitle: 'Проверите сандуче',
    sentDesc: (email) =>
      `Послали смо Вам линк за пријаву једним кликом на адресу ${email}. Проверите и Spam фолдер ако не стигне за минут.`,
    sendAnother: 'Пошаљи на другу адресу',
    invalidEmail: 'Унесите исправну емаил адресу.',
    genericError: 'Слање линка тренутно није успело. Покушајте поново.',
  },
  en: {
    trigger: "Don't have Gmail? Sign in via email",
    helper: 'Works with Yahoo, Hotmail, iCloud, and work email addresses — password-free.',
    emailLabel: 'Email address',
    placeholder: 'e.g. ana@yahoo.com',
    submitBtn: 'Send sign-in link',
    sendingBtn: 'Sending link...',
    passwordLabel: 'Review demo password',
    passwordPlaceholder: 'Enter password',
    showPasswordAria: 'Show password',
    hidePasswordAria: 'Hide password',
    passwordSubmitBtn: 'Sign in',
    passwordSigningInBtn: 'Signing in...',
    invalidCredentials: 'Incorrect password for the review demo account. Please try again.',
    sentTitle: 'Check your inbox',
    sentDesc: (email) =>
      `We sent a one-click sign-in link to ${email}. Check your Spam folder if it does not arrive within a minute.`,
    sendAnother: 'Use another email address',
    invalidEmail: 'Please enter a valid email address.',
    genericError: 'Could not send sign-in link right now. Please try again.',
  },
  ru: {
    trigger: 'Нет Gmail? Войдите по email',
    helper: 'Подходит для Yahoo, Hotmail, iCloud и рабочих адресов — без пароля.',
    emailLabel: 'Email адрес',
    placeholder: 'например, ana@yahoo.com',
    submitBtn: 'Отправить ссылку для входа',
    sendingBtn: 'Отправляем ссылку...',
    passwordLabel: 'Пароль демо-аккаунта',
    passwordPlaceholder: 'Введите пароль',
    showPasswordAria: 'Показать пароль',
    hidePasswordAria: 'Скрыть пароль',
    passwordSubmitBtn: 'Войти',
    passwordSigningInBtn: 'Вход...',
    invalidCredentials: 'Неверный пароль для демо-аккаунта. Попробуйте еще раз.',
    sentTitle: 'Проверьте почту',
    sentDesc: (email) =>
      `Мы отправили ссылку для входа в один клик на адрес ${email}. Если письмо не пришло за минуту, проверьте папку «Спам».`,
    sendAnother: 'Отправить на другой адрес',
    invalidEmail: 'Введите корректный email.',
    genericError: 'Не удалось отправить ссылку. Попробуйте еще раз.',
  },
};

export interface EmailLinkSignInProps {
  returnTo?: string;
  defaultEmail?: string;
  defaultExpanded?: boolean;
  onBeforeSend?: () => void;
  tone?: 'light' | 'dark';
  className?: string;
}

export function EmailLinkSignIn({
  returnTo,
  defaultEmail = '',
  defaultExpanded = false,
  onBeforeSend,
  tone = 'light',
  className,
}: EmailLinkSignInProps) {
  const { language } = useLanguage();
  const langKey: LanguageCode = language in COPY ? language : 'se-lat';
  const copy = COPY[langKey];

  const baseId = useId();
  const emailInputId = `${baseId}-email`;
  const passwordInputId = `${baseId}-password`;
  const errorId = `${baseId}-error`;

  const [expanded, setExpanded] = useState(defaultExpanded);
  const [email, setEmail] = useState(defaultEmail);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isReviewerAccount = isPlayReviewerDemoEmail(email);

  useEffect(() => {
    if (defaultEmail && !email) {
      setEmail(defaultEmail);
    }
  }, [defaultEmail, email]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = email.trim().toLowerCase();
    if (!EMAIL_REGEX.test(cleaned)) {
      setError(copy.invalidEmail);
      return;
    }

    setError(null);
    setIsSending(true);
    try {
      onBeforeSend?.();

      if (isPlayReviewerDemoEmail(cleaned)) {
        if (!password) {
          setError(copy.invalidCredentials);
          return;
        }
        await signInWithEmailAndPassword(auth, cleaned, password);
        return;
      }

      try {
        localStorage.setItem(MAGIC_LINK_EMAIL_STORAGE_KEY, cleaned);
      } catch {
        // ignore storage errors
      }

      const res = await fetch('/api/auth/send-magic-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleaned,
          lang: langKey,
          returnTo: returnTo || `/${langKey}/my-profile/results`,
        }),
      });

      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(payload?.error || copy.genericError);
        return;
      }

      setSentTo(cleaned);
    } catch (err: any) {
      const code = err?.code || '';
      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        setError(copy.invalidCredentials);
      } else {
        setError(copy.genericError);
      }
    } finally {
      setIsSending(false);
    }
  };

  if (sentTo) {
    return (
      <div
        role="status"
        className={cn(
          'rounded-xl border p-3.5 text-left space-y-2',
          tone === 'dark'
            ? 'border-white/25 bg-white text-[#003561]'
            : 'border-[#00A3AD]/35 bg-[#EAF3F8]/80',
          className
        )}
      >
        <div className="flex items-start gap-2.5">
          <CheckCircle2 className="h-4 w-4 text-[#00A3AD] shrink-0 mt-0.5" />
          <div className="space-y-1 min-w-0">
            <p className="text-xs sm:text-sm font-semibold text-[#003561]">
              {copy.sentTitle}
            </p>
            <p className="text-xs text-[#334155] leading-relaxed break-words">
              {copy.sentDesc(sentTo)}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setSentTo(null);
            setError(null);
          }}
          className="text-xs font-semibold text-[#007A82] hover:underline pl-6"
        >
          {copy.sendAnother}
        </button>
      </div>
    );
  }

  if (!expanded) {
    return (
      <div className={cn('pt-1 text-center', className)}>
        <button
          type="button"
          aria-expanded={false}
          onClick={() => setExpanded(true)}
          className={cn(
            'inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-medium underline-offset-4 hover:underline transition-colors py-1',
            tone === 'dark'
              ? 'text-white/90 hover:text-[#F2C94C]'
              : 'text-[#003561] hover:text-[#007A82]'
          )}
        >
          <Mail
            className={cn(
              'h-3.5 w-3.5 shrink-0',
              tone === 'dark' ? 'text-[#F2C94C]' : 'text-[#00A3AD]'
            )}
          />
          <span>{copy.trigger}</span>
        </button>
      </div>
    );
  }

  return (
    <form
      method="post"
      onSubmit={handleSubmit}
      className={cn(
        'rounded-xl border p-3.5 space-y-2.5 text-left',
        tone === 'dark'
          ? 'border-white/25 bg-white text-[#003561]'
          : 'border-[#003561]/15 bg-white/90',
        className
      )}
    >
      <div className="space-y-0.5">
        <p className="text-xs font-semibold text-[#003561] flex items-center gap-1.5">
          <Mail className="h-3.5 w-3.5 text-[#00A3AD] shrink-0" />
          {copy.trigger}
        </p>
        <p className="text-[11px] text-[#4a5b6d] leading-snug">{copy.helper}</p>
      </div>

      <div className="space-y-2">
        <div className="space-y-1">
          <label htmlFor={emailInputId} className="block text-[11px] font-semibold text-[#003561]">
            {copy.emailLabel}
          </label>
          <div className={cn('flex flex-col gap-2', !isReviewerAccount && 'sm:flex-row')}>
            <Input
              id={emailInputId}
              name="email"
              type="email"
              inputMode="email"
              autoComplete={isReviewerAccount ? 'username' : 'email'}
              spellCheck={false}
              autoCapitalize="none"
              autoCorrect="off"
              enterKeyHint={isReviewerAccount ? 'next' : 'done'}
              required
              aria-invalid={Boolean(error)}
              aria-describedby={error ? errorId : undefined}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError(null);
              }}
              placeholder={copy.placeholder}
              disabled={isSending}
              className="h-10 text-base sm:text-sm bg-white text-[#003561]"
            />
            {!isReviewerAccount && (
              <Button
                type="submit"
                variant="outline"
                disabled={isSending}
                className="h-10 shrink-0 rounded-xl border-[#003561]/25 text-[#003561] hover:bg-[#EAF3F8] font-semibold text-xs sm:text-sm"
              >
                {isSending ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                    {copy.sendingBtn}
                  </>
                ) : (
                  <>
                    {copy.submitBtn}
                    <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
                  </>
                )}
              </Button>
            )}
          </div>
        </div>

        {isReviewerAccount && (
          <div className="space-y-2 pt-0.5">
            <div className="space-y-1">
              <label
                htmlFor={passwordInputId}
                className="flex items-center gap-1.5 text-[11px] font-semibold text-[#003561]"
              >
                <KeyRound className="h-3 w-3 text-[#00A3AD]" />
                <span>{copy.passwordLabel}</span>
              </label>
              <div className="relative">
                <Input
                  id={passwordInputId}
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  enterKeyHint="done"
                  required
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? errorId : undefined}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder={copy.passwordPlaceholder}
                  disabled={isSending}
                  className="h-10 pr-10 text-base sm:text-sm bg-white text-[#003561]"
                />
                <button
                  type="button"
                  aria-pressed={showPassword}
                  aria-label={showPassword ? copy.hidePasswordAria : copy.showPasswordAria}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-[#4a5b6d] hover:text-[#003561] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#003561]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              disabled={isSending}
              className="w-full h-10 rounded-xl bg-[#003561] text-white hover:bg-[#004980] font-semibold text-xs sm:text-sm"
            >
              {isSending ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                  {copy.passwordSigningInBtn}
                </>
              ) : (
                <>
                  {copy.passwordSubmitBtn}
                  <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
                </>
              )}
            </Button>
          </div>
        )}
      </div>

      {error && (
        <p id={errorId} role="alert" className="text-xs text-destructive font-medium">
          {error}
        </p>
      )}
    </form>
  );
}
