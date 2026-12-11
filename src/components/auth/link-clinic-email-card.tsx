"use client";

import { useState } from 'react';
import { Mail, KeyRound, Loader2, CheckCircle2, ArrowRight, ShieldCheck } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/hooks/use-auth';
import { useLanguage } from '@/context/language-context';
import { useToast } from '@/hooks/use-toast';
import type { LanguageCode } from '@/types/content';
import { cn } from '@/lib/utils';

const EMAIL_REGEX = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/;

const COPY: Record<
  LanguageCode,
  {
    title: string;
    subtitle: string;
    linkedLabel: string;
    emailPlaceholder: string;
    sendCodeBtn: string;
    sendingCodeBtn: string;
    codeSentHint: (email: string) => string;
    codePlaceholder: string;
    verifyBtn: string;
    verifyingBtn: string;
    changeEmail: string;
    resendCode: string;
    invalidEmail: string;
    invalidCode: string;
    requestErrorFallback: string;
    verifyErrorFallback: string;
    successTitle: string;
    successDescWithFiles: (email: string, files: number) => string;
    successDescVerified: (email: string) => string;
    successDescLinked: (email: string) => string;
  }
> = {
  'se-lat': {
    title: 'Koristite drugi email u ordinaciji?',
    subtitle:
      'Ako je u kartoteci ordinacije upisana druga adresa (Yahoo, Hotmail, iCloud, poslovni email...), potvrdite je 6-cifrenim kodom — profil se automatski verifikuje i nalazi se odmah otključavaju.',
    linkedLabel: 'Povezane adrese iz kartoteke',
    emailPlaceholder: 'npr. ana@yahoo.com',
    sendCodeBtn: 'Pošalji 6-cifreni kod',
    sendingCodeBtn: 'Šaljem kod...',
    codeSentHint: (email) =>
      `Poslali smo 6-cifreni kod na ${email} (važi 10 minuta). Unesite ga ispod:`,
    codePlaceholder: '123456',
    verifyBtn: 'Potvrdi i poveži',
    verifyingBtn: 'Proveravam...',
    changeEmail: 'Promeni email',
    resendCode: 'Pošalji novi kod',
    invalidEmail: 'Unesite ispravnu email adresu.',
    invalidCode: 'Unesite 6-cifreni kod iz email poruke.',
    requestErrorFallback: 'Slanje koda nije uspelo. Pokušajte ponovo.',
    verifyErrorFallback: 'Potvrda koda nije uspela. Pokušajte ponovo.',
    successTitle: 'Email adresa je uspešno povezana!',
    successDescWithFiles: (email, files) =>
      `Adresa ${email} je povezana, profil je verifikovan i ${files} nalaz(a) je odmah otključano u Moji nalazi.`,
    successDescVerified: (email) =>
      `Adresa ${email} je povezana sa kartotekom ordinacije — Vaš profil je sada verifikovan!`,
    successDescLinked: (email) =>
      `Adresa ${email} je sačuvana na Vašem profilu. Svi budući nalazi poslati na ovu adresu stizaće automatski ovde.`,
  },
  se: {
    title: 'Користите други емаил у ординацији?',
    subtitle:
      'Ако је у картотеци ординације уписана друга адреса (Yahoo, Hotmail, iCloud, пословни емаил...), потврдите је 6-цифреним кодом — профил се аутоматски верификује и налази се одмах откључавају.',
    linkedLabel: 'Повезане адресе из картотеке',
    emailPlaceholder: 'нпр. ana@yahoo.com',
    sendCodeBtn: 'Пошаљи 6-цифрени код',
    sendingCodeBtn: 'Шаљем код...',
    codeSentHint: (email) =>
      `Послали смо 6-цифрени код на ${email} (важи 10 минута). Унесите га испод:`,
    codePlaceholder: '123456',
    verifyBtn: 'Потврди и повежи',
    verifyingBtn: 'Проверавам...',
    changeEmail: 'Промени емаил',
    resendCode: 'Пошаљи нови код',
    invalidEmail: 'Унесите исправну емаил адресу.',
    invalidCode: 'Унесите 6-цифрени код из емаил поруке.',
    requestErrorFallback: 'Слање кода није успело. Покушајте поново.',
    verifyErrorFallback: 'Потврда кода није успела. Покушајте поново.',
    successTitle: 'Емаил адреса је успешно повезана!',
    successDescWithFiles: (email, files) =>
      `Адреса ${email} је повезана, профил је верификован и ${files} налаз(а) је одмах откључано у Моји налази.`,
    successDescVerified: (email) =>
      `Адреса ${email} је повезана са картотеком ординације — Ваш профил је сада верификован!`,
    successDescLinked: (email) =>
      `Адреса ${email} је сачувана на Вашем профилу. Сви будући налази послати на ову адресу стизаће аутоматски овде.`,
  },
  en: {
    title: 'Use another email at the clinic?',
    subtitle:
      'If your clinic chart uses a different email (Yahoo, Hotmail, iCloud, work email...), verify it with a 6-digit code — your profile will be verified and your reports unlocked immediately.',
    linkedLabel: 'Linked clinic email addresses',
    emailPlaceholder: 'e.g. ana@yahoo.com',
    sendCodeBtn: 'Send 6-digit code',
    sendingCodeBtn: 'Sending code...',
    codeSentHint: (email) =>
      `We sent a 6-digit code to ${email} (valid for 10 minutes). Enter it below:`,
    codePlaceholder: '123456',
    verifyBtn: 'Verify & link',
    verifyingBtn: 'Verifying...',
    changeEmail: 'Change email',
    resendCode: 'Resend code',
    invalidEmail: 'Please enter a valid email address.',
    invalidCode: 'Please enter the 6-digit code from your email.',
    requestErrorFallback: 'Could not send code. Please try again.',
    verifyErrorFallback: 'Verification failed. Please try again.',
    successTitle: 'Email linked successfully!',
    successDescWithFiles: (email, files) =>
      `${email} is now linked, your profile is verified, and ${files} report(s) are unlocked in My Results.`,
    successDescVerified: (email) =>
      `${email} matched your clinic chart — your profile is now verified!`,
    successDescLinked: (email) =>
      `${email} is now saved to your profile. Future reports sent to this address will arrive here automatically.`,
  },
  ru: {
    title: 'В клинике указан другой email?',
    subtitle:
      'Если в Вашей карте указан другой адрес (Yahoo, Hotmail, iCloud, рабочий email...), подтвердите его 6-значным кодом — профиль автоматически верифицируется, и анализы сразу откроются.',
    linkedLabel: 'Привязанные адреса из карты клиники',
    emailPlaceholder: 'например, ana@yahoo.com',
    sendCodeBtn: 'Отправить 6-значный код',
    sendingCodeBtn: 'Отправляем код...',
    codeSentHint: (email) =>
      `Мы отправили 6-значный код на ${email} (действует 10 минут). Введите его ниже:`,
    codePlaceholder: '123456',
    verifyBtn: 'Подтвердить и привязать',
    verifyingBtn: 'Проверяем...',
    changeEmail: 'Изменить email',
    resendCode: 'Отправить код снова',
    invalidEmail: 'Введите корректный email.',
    invalidCode: 'Введите 6-значный код из письма.',
    requestErrorFallback: 'Не удалось отправить код. Попробуйте снова.',
    verifyErrorFallback: 'Не удалось подтвердить код. Попробуйте снова.',
    successTitle: 'Email успешно привязан!',
    successDescWithFiles: (email, files) =>
      `Адрес ${email} привязан, профиль верифицирован, и ${files} анализ(а) уже открыты в разделе «Мои анализы».`,
    successDescVerified: (email) =>
      `Адрес ${email} совпал с картой клиники — Ваш профиль верифицирован!`,
    successDescLinked: (email) =>
      `Адрес ${email} сохранен в Вашем профиле. Все будущие анализы на этот адрес будут приходить сюда автоматически.`,
  },
};

export interface LinkClinicEmailCardProps {
  onLinked?: () => void;
  className?: string;
}

export function LinkClinicEmailCard({ onLinked, className }: LinkClinicEmailCardProps) {
  const { user, userProfile } = useAuth();
  const { language } = useLanguage();
  const { toast } = useToast();

  const langKey: LanguageCode = language in COPY ? language : 'se-lat';
  const copy = COPY[langKey];

  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [targetEmail, setTargetEmail] = useState('');
  const [code, setCode] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!user) return null;

  const linkedEmails = Array.isArray(userProfile?.linkedEmails)
    ? userProfile!.linkedEmails.filter((e): e is string => typeof e === 'string' && e.includes('@'))
    : [];

  const handleRequestCode = async (e?: React.FormEvent, overrideEmail?: string) => {
    e?.preventDefault();
    const cleaned = (overrideEmail ?? email).trim().toLowerCase();
    if (!EMAIL_REGEX.test(cleaned)) {
      setError(copy.invalidEmail);
      return;
    }

    setError(null);
    setSuccessMsg(null);
    setIsBusy(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/auth/link-email/request', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ email: cleaned, lang: langKey }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(payload?.error || copy.requestErrorFallback);
        return;
      }

      setTargetEmail(cleaned);
      setCode('');
      setStep('code');
    } catch {
      setError(copy.requestErrorFallback);
    } finally {
      setIsBusy(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = code.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      setError(copy.invalidCode);
      return;
    }

    setError(null);
    setIsBusy(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/auth/link-email/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ code: cleanCode, email: targetEmail }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(payload?.error || copy.verifyErrorFallback);
        return;
      }

      const filesClaimed = typeof payload?.filesClaimed === 'number' ? payload.filesClaimed : 0;
      const verifiedNow = Boolean(payload?.verified || payload?.verifiedByClinicChart);
      const description =
        filesClaimed > 0
          ? copy.successDescWithFiles(targetEmail, filesClaimed)
          : verifiedNow
          ? copy.successDescVerified(targetEmail)
          : copy.successDescLinked(targetEmail);

      setSuccessMsg(description);
      setStep('email');
      setEmail('');
      setCode('');
      setTargetEmail('');

      toast({
        title: copy.successTitle,
        description,
      });
      onLinked?.();
    } catch {
      setError(copy.verifyErrorFallback);
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <Card
      className={cn(
        'atelier-card border border-[#003561]/12 rounded-2xl overflow-hidden bg-white',
        className
      )}
    >
      <CardHeader className="pb-3">
        <CardTitle className="font-headline text-base sm:text-lg font-normal text-[#003561] flex items-center gap-2">
          <div className="h-8 w-8 rounded-lg bg-[#EAF3F8] text-[#003561] flex items-center justify-center shrink-0">
            <Mail className="h-4 w-4 text-[#00A3AD]" />
          </div>
          <span>{copy.title}</span>
        </CardTitle>
        <p className="text-xs sm:text-sm text-[#42474f] leading-relaxed">{copy.subtitle}</p>
      </CardHeader>

      <CardContent className="space-y-4">
        {linkedEmails.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wide text-[#003561]/70">
              {copy.linkedLabel}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {linkedEmails.map((em) => (
                <span
                  key={em}
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-medium text-emerald-900 break-all"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                  {em}
                </span>
              ))}
            </div>
          </div>
        )}

        {successMsg && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-3 flex items-start gap-2.5">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
            <p className="text-xs sm:text-sm text-emerald-900 leading-relaxed">{successMsg}</p>
          </div>
        )}

        {step === 'email' ? (
          <form onSubmit={handleRequestCode} className="space-y-2.5">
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
                placeholder={copy.emailPlaceholder}
                disabled={isBusy}
                className="h-11 text-sm"
              />
              <Button
                type="submit"
                disabled={isBusy || !email.trim()}
                className="h-11 shrink-0 rounded-xl font-semibold text-xs sm:text-sm"
              >
                {isBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                    {copy.sendingCodeBtn}
                  </>
                ) : (
                  <>
                    {copy.sendCodeBtn}
                    <ArrowRight className="h-4 w-4 ml-1.5" />
                  </>
                )}
              </Button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleVerifyCode} className="space-y-3">
            <p className="text-xs sm:text-sm text-[#003561] bg-[#FDF4D7]/70 border border-[#F2C94C]/60 rounded-xl px-3.5 py-2.5 leading-relaxed">
              {copy.codeSentHint(targetEmail)}
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <KeyRound className="h-4 w-4 text-[#00A3AD] absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={code}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                    setCode(digits);
                    if (error) setError(null);
                  }}
                  placeholder={copy.codePlaceholder}
                  disabled={isBusy}
                  className="h-11 pl-9 text-base font-bold tracking-[0.25em] text-center text-[#003561]"
                />
              </div>
              <Button
                type="submit"
                disabled={isBusy || code.replace(/\D/g, '').length !== 6}
                className="h-11 shrink-0 rounded-xl font-semibold text-xs sm:text-sm"
              >
                {isBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                    {copy.verifyingBtn}
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4 mr-1.5" />
                    {copy.verifyBtn}
                  </>
                )}
              </Button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setStep('email');
                  setCode('');
                  setError(null);
                }}
                className="text-[#4a5b6d] hover:text-[#003561] underline-offset-4 hover:underline"
              >
                {copy.changeEmail}
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleRequestCode(undefined, targetEmail)}
                className="font-semibold text-[#007A82] hover:underline"
              >
                {copy.resendCode}
              </button>
            </div>
          </form>
        )}

        {error && <p className="text-xs text-destructive font-medium">{error}</p>}
      </CardContent>
    </Card>
  );
}
