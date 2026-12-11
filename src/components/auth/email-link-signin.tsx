"use client";

import { useEffect, useState } from 'react';
import { Mail, Loader2, CheckCircle2, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useLanguage } from '@/context/language-context';
import type { LanguageCode } from '@/types/content';
import { cn } from '@/lib/utils';

export const MAGIC_LINK_EMAIL_STORAGE_KEY = 'palm_email_for_signin';

const EMAIL_REGEX = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/;

const COPY: Record<
  LanguageCode,
  {
    trigger: string;
    helper: string;
    placeholder: string;
    submitBtn: string;
    sendingBtn: string;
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
    placeholder: 'npr. ana@yahoo.com',
    submitBtn: 'Pošalji link za prijavu',
    sendingBtn: 'Šaljem link...',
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
    placeholder: 'нпр. ana@yahoo.com',
    submitBtn: 'Пошаљи линк за пријаву',
    sendingBtn: 'Шаљем линк...',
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
    placeholder: 'e.g. ana@yahoo.com',
    submitBtn: 'Send sign-in link',
    sendingBtn: 'Sending link...',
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
    placeholder: 'например, ana@yahoo.com',
    submitBtn: 'Отправить ссылку для входа',
    sendingBtn: 'Отправляем ссылку...',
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
  className?: string;
}

export function EmailLinkSignIn({
  returnTo,
  defaultEmail = '',
  defaultExpanded = false,
  onBeforeSend,
  className,
}: EmailLinkSignInProps) {
  const { language } = useLanguage();
  const langKey: LanguageCode = language in COPY ? language : 'se-lat';
  const copy = COPY[langKey];

  const [expanded, setExpanded] = useState(defaultExpanded);
  const [email, setEmail] = useState(defaultEmail);
  const [isSending, setIsSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
    } catch {
      setError(copy.genericError);
    } finally {
      setIsSending(false);
    }
  };

  if (sentTo) {
    return (
      <div
        className={cn(
          'rounded-xl border border-[#00A3AD]/35 bg-[#EAF3F8]/80 p-3.5 text-left space-y-2',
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
          onClick={() => setExpanded(true)}
          className="inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-medium text-[#003561] hover:text-[#007A82] underline-offset-4 hover:underline transition-colors py-1"
        >
          <Mail className="h-3.5 w-3.5 text-[#00A3AD] shrink-0" />
          <span>{copy.trigger}</span>
        </button>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className={cn(
        'rounded-xl border border-[#003561]/15 bg-white/90 p-3.5 space-y-2.5 text-left',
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
      <div className="flex flex-col sm:flex-row gap-2">
        <Input
          type="email"
          inputMode="email"
          autoComplete="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (error) setError(null);
          }}
          placeholder={copy.placeholder}
          disabled={isSending}
          className="h-10 text-sm bg-white"
        />
        <Button
          type="submit"
          variant="outline"
          disabled={isSending || !email.trim()}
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
      </div>
      {error && <p className="text-xs text-destructive font-medium">{error}</p>}
    </form>
  );
}
