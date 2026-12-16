"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CalendarHeart,
  CalendarPlus,
  CheckCircle2,
  FileText,
  Lock,
  LogIn,
  Sparkles,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/auth-context";
import { doc, updateDoc } from "firebase/firestore";
import { db, isConfigured, logAnalyticsEvent, signInWithGoogle } from "@/lib/firebase/client";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/context/language-context";
import { useEventBus } from "@/context/event-bus-context";
import { UserEventType } from "@/lib/events";
import { useModalBackHandler } from "@/hooks/use-modal-back-handler";
import { EmailLinkSignIn } from "@/components/auth/email-link-signin";
import type { LanguageCode } from "@/types/content";

const WALKTHROUGH_LANG_OPTIONS: Array<{ code: LanguageCode; label: string }> = [
  { code: "se-lat", label: "Srpski" },
  { code: "en", label: "English" },
  { code: "ru", label: "Русский" },
];

export const GUEST_WALKTHROUGH_SEEN_KEY = "palm_guest_walkthrough_seen_v1";

type StepDef = {
  badge: string;
  title: string;
  description: string;
  highlights: string[];
  icon: React.ElementType;
};

type WalkthroughLangPack = {
  headerEyebrow: string;
  next: string;
  back: string;
  startMember: string;
  signInCta: string;
  continueGuest: string;
  skip: string;
  steps: StepDef[];
};

const STEPS_BY_LANG: Record<string, WalkthroughLangPack> = {
  "se-lat": {
    headerEyebrow: "Šta dobijate prijavom u Palm +",
    next: "Dalje",
    back: "Nazad",
    startMember: "Započni korišćenje",
    signInCta: "Prijavi se Google nalogom",
    continueGuest: "Nastavi prvo kao gost",
    skip: "Zatvori vodič",
    steps: [
      {
        badge: "1/4 · Zahteva prijavu",
        title: "Menstrualni kalendar i plodni dani",
        description:
          "Pametni kalendar ne može da radi bez prijave jer se Vaši ciklusi, plodni dani, simptomi i režim trudnoće ili menopauze čuvaju privatno na Vašem ličnom nalogu — 100% besplatno i bez reklama.",
        highlights: [
          "Tačan proračun ciklusa, ovulacije i plodnih dana",
          "Režim trudnoće po nedeljama i režim menopauze",
          "PDF izveštaj ciklusa spreman za ginekološki pregled",
        ],
        icon: CalendarHeart,
      },
      {
        badge: "2/4 · Kartoteka ordinacije",
        title: "Automatski PDF nalazi i preporuke lekara",
        description:
          "Kada se prijavite istom email adresom koju ste ostavili u Ginekološkoj ordinaciji Palmotićeva (ili je naknadno povežete 6-cifrenim kodom u Moj profil), svi Vaši laboratorijski i ginekološki PDF nalazi stižu direktno u aplikaciju.",
        highlights: [
          "Automatsko prepoznavanje pacijentkinje po email adresi",
          "Lako povezivanje drugog emaila kodom u Moj profil",
          "Preporuke i napomene lekara uz svaki poslati nalaz",
        ],
        icon: FileText,
      },
      {
        badge: "3/4 · Briga o zdravlju",
        title: "Brzo zakazivanje i godišnji PAPA podsetnik",
        description:
          "Sačuvani podaci sa profila popunjavaju se automatski pri zakazivanju pregleda, a aplikacija Vas diskretno podseća kada je vreme za redovnu godišnju PAPA kontrolu.",
        highlights: [
          "Slanje upita za termin za manje od 15 sekundi",
          "Interaktivne ček-liste za pripremu pred pregled",
          "Lični PAPA podsetnik i zdravstveni karton u džepu",
        ],
        icon: CalendarPlus,
      },
      {
        badge: "4/4 · Dostupan 24/7",
        title: "Informativni AI asistent ordinacije",
        description:
          "Pitajte sve o cenama, radnom vremenu, pripremi za intervencije ili fazama svog ciklusa — asistent koristi zvanične instrukcije lekara Ordinacije Palmotićeva.",
        highlights: [
          "Proverene cene i uputstva za pripremu 24/7",
          "Uvid u fazu Vašeg prijavljenog ciklusa",
          "Privatno, bezbedno i potpuno besplatno",
        ],
        icon: Sparkles,
      },
    ],
  },
  se: {
    headerEyebrow: "Шта добијате пријавом у Palm +",
    next: "Даље",
    back: "Назад",
    startMember: "Започни коришћење",
    signInCta: "Пријави се Google налогом",
    continueGuest: "Настави прво као гост",
    skip: "Затвори водич",
    steps: [
      {
        badge: "1/4 · Захтева пријаву",
        title: "Менструални календар и плодни дани",
        description:
          "Паметни календар не може да ради без пријаве јер се Ваши циклуси, плодни дани и симптоми чувају приватно на Вашем личном налогу — 100% бесплатно и без реклама.",
        highlights: [
          "Тачан прорачун циклуса, овулације и плодних дана",
          "Режим трудноће по недељама и режим менопаузе",
          "ПДФ извештај циклуса спреман за преглед лекара",
        ],
        icon: CalendarHeart,
      },
      {
        badge: "2/4 · Картотека ординације",
        title: "Аутоматски ПДФ налази и препоруке лекара",
        description:
          "Када се пријавите истом емаил адресом коју сте оставили у Ординацији Палмотићева (или је повежете 6-цифреним кодом у Мој профил), сви Ваши ПДФ налази стижу директно у апликацију.",
        highlights: [
          "Аутоматско повезивање по емаил адреси са картона",
          "Повезивање другог емаила кодом у Мој профил",
          "Напомене и препоруке лекара уз сваки налаз",
        ],
        icon: FileText,
      },
      {
        badge: "3/4 · Брига о здрављу",
        title: "Брзо заказивање и годишњи ПАПА подсетник",
        description:
          "Сачувани подаци са профила се аутоматски попуњавају при заказивању термина, уз годишњи ПАПА подсетник и чек-листе за припрему.",
        highlights: [
          "Слање упита за термин за мање од 15 секунди",
          "Интерактивне чек-листе за припрему пред преглед",
          "Годишњи ПАПА подсетник и картон у џепу",
        ],
        icon: CalendarPlus,
      },
      {
        badge: "4/4 · Доступан 24/7",
        title: "Информативни АИ асистент ординације",
        description:
          "Питајте све о ценама, припреми за прегледе или фазама свог циклуса — асистент користи званичне инструкције лекара Ординације Палмотићева.",
        highlights: [
          "Проверене цене и упутства за припрему 24/7",
          "Увид у фазу Вашег пријављеног циклуса",
          "Приватно, безбедно и потпуно бесплатно",
        ],
        icon: Sparkles,
      },
    ],
  },
  en: {
    headerEyebrow: "What signing in to Palm + unlocks",
    next: "Next",
    back: "Back",
    startMember: "Get Started",
    signInCta: "Sign in with Google",
    continueGuest: "Browse as guest first",
    skip: "Close guide",
    steps: [
      {
        badge: "1/4 · Login Required",
        title: "Smart Cycle Calendar & Fertile Days",
        description:
          "The menstrual calendar requires signing in so your cycle dates, fertile window, pregnancy/menopause logs, and symptoms stay encrypted on your private account — 100% free and ad-free.",
        highlights: [
          "Cycle day, ovulation & fertile window predictions",
          "Dedicated Pregnancy & Menopause tracking modes",
          "One-tap PDF cycle report for your gynecologist",
        ],
        icon: CalendarHeart,
      },
      {
        badge: "2/4 · Clinic Records Sync",
        title: "Automatic PDF Lab Results & Doctor Notes",
        description:
          "Sign in with the same email address on file at Palmotićeva Gynecology Clinic (or link your clinic email via 6-digit code in My Profile) to receive your PDF medical reports automatically.",
        highlights: [
          "Instant matching with your clinic email on file",
          "Link a secondary clinic email via code in My Profile",
          "Doctor notes & recommendations alongside every PDF",
        ],
        icon: FileText,
      },
      {
        badge: "3/4 · Preventive Care",
        title: "15-Second Booking & Annual PAPA Reminder",
        description:
          "Your saved profile details auto-fill appointment inquiries, while interactive prep checklists and annual PAPA reminders keep your checkups on track.",
        highlights: [
          "Auto-filled fast appointment requests",
          "Step-by-step exam preparation checklists",
          "Annual PAPA reminder & Pocket Medical Summary",
        ],
        icon: CalendarPlus,
      },
      {
        badge: "4/4 · Available 24/7",
        title: "Clinic Informational AI Assistant",
        description:
          "Get instant answers about clinic pricing, exam preparation, and your logged cycle phases — guided by official instructions from Palmotićeva's doctors.",
        highlights: [
          "Verified clinic prices & preparation guidance 24/7",
          "Personalized summary of your logged cycle phase",
          "Private, ad-free, and free for all patients",
        ],
        icon: Sparkles,
      },
    ],
  },
  ru: {
    headerEyebrow: "Что открывает вход в Palm +",
    next: "Далее",
    back: "Назад",
    startMember: "Начать",
    signInCta: "Войти через Google",
    continueGuest: "Продолжить как гость",
    skip: "Закрыть гид",
    steps: [
      {
        badge: "1/4 · Требуется вход",
        title: "Календарь цикла и фертильные дни",
        description:
          "Умный календарь работает только после входа, чтобы ваши циклы, фертильные дни и симптомы надежно хранились в личном приватном аккаунте — бесплатно и без рекламы.",
        highlights: [
          "Прогноз цикла, овуляции и фертильного окна",
          "Режимы ведения беременности и менопаузы",
          "PDF-отчет о циклах для приема у гинеколога",
        ],
        icon: CalendarHeart,
      },
      {
        badge: "2/4 · Связь с клиникой",
        title: "Автоматические PDF-анализы и рекомендации врача",
        description:
          "Войдите с тем же email, который вы оставили в клинике «Палмотичева» (или привяжите его 6-значным кодом в разделе «Мой профиль»), чтобы автоматически получать PDF-результаты анализов.",
        highlights: [
          "Автоматическая синхронизация по email из карты клиники",
          "Привязка дополнительного email по коду в «Мой профиль»",
          "Комментарии и рекомендации врача к каждому анализу",
        ],
        icon: FileText,
      },
      {
        badge: "3/4 · Забота о здоровье",
        title: "Быстрая запись и ежегодное напоминание о ПАП-тесте",
        description:
          "Данные профиля заполняются автоматически при записи на прием, а чек-листы и напоминание о ПАП-тесте помогают следить за здоровьем.",
        highlights: [
          "Отправка запроса на запись за 15 секунд",
          "Интерактивные чек-листы подготовки к осмотру",
          "Напоминание о ПАП-тесте и медкарта в кармане",
        ],
        icon: CalendarPlus,
      },
      {
        badge: "4/4 · Доступен 24/7",
        title: "Информационный ИИ-ассистент клиники",
        description:
          "Узнавайте цены, правила подготовки и фазы вашего цикла в любое время — ассистент обучен по официальным инструкциям врачей клиники «Палмотичева».",
        highlights: [
          "Точные цены и инструкции по подготовке 24/7",
          "Обзор текущей фазы вашего цикла",
          "Приватно, безопасно и без рекламы",
        ],
        icon: Sparkles,
      },
    ],
  },
};

/**
 * Auto-triggers the visual onboarding guide once for first-time unauthenticated visitors
 * so guests immediately see why signing in unlocks the cycle calendar, PDF results, and PAPA reminders.
 */
export function GuestOnboardingAutoTrigger() {
  const { user, loading, showWalkthrough, setShowWalkthrough } = useAuth();
  const pathname = usePathname();

  React.useEffect(() => {
    if (loading || user || showWalkthrough) return;
    if (typeof window === "undefined") return;

    // Only auto-open the welcome guide on the localized home screen — NEVER obstruct
    // public compliance URLs (/privacy, /delete-account), magic-link callbacks (/auth/email-link),
    // or deep-linked subpages.
    const cleanPath = (pathname || window.location.pathname || "/").replace(/\/+$/, "") || "/";
    const isHomeRoute = /^\/(se-lat|se|en|ru)?$/.test(cleanPath);
    if (!isHomeRoute) return;

    let alreadySeen = false;
    try {
      alreadySeen = localStorage.getItem(GUEST_WALKTHROUGH_SEEN_KEY) === "1";
    } catch {
      alreadySeen = true;
    }
    if (alreadySeen) return;

    const timer = window.setTimeout(() => {
      setShowWalkthrough(true);
    }, 750);

    return () => window.clearTimeout(timer);
  }, [loading, pathname, user, showWalkthrough, setShowWalkthrough]);

  return null;
}

export default function AppWalkthrough() {
  const [step, setStep] = React.useState(0);
  const [isSigningIn, setIsSigningIn] = React.useState(false);
  const dialogRef = React.useRef<HTMLDialogElement | null>(null);
  const closingRef = React.useRef(false);
  const pressedOutsideRef = React.useRef(false);
  const { user, showWalkthrough, setShowWalkthrough } = useAuth();
  const { language, setLanguage } = useLanguage();
  const { emit } = useEventBus();

  const pack = STEPS_BY_LANG[language] || STEPS_BY_LANG["se-lat"];
  const currentStep = pack.steps[step] || pack.steps[0];
  const isLastStep = step === pack.steps.length - 1;
  const isGuest = !user;

  React.useEffect(() => {
    if (showWalkthrough) {
      closingRef.current = false;
      setStep(0);
    }
  }, [showWalkthrough]);

  const markGuestSeen = () => {
    try {
      localStorage.setItem(GUEST_WALKTHROUGH_SEEN_KEY, "1");
    } catch {
      // ignore storage restrictions
    }
  };

  const handleClose = React.useCallback(async () => {
    if (closingRef.current) return;
    closingRef.current = true;
    const dlg = dialogRef.current;
    if (dlg && dlg.open) {
      dlg.returnValue = "";
      dlg.close();
    }
    markGuestSeen();
    setShowWalkthrough(false);
    emit(UserEventType.WalkthroughComplete);
    if (user) {
      try {
        const userDocRef = doc(db, "users", user.uid);
        await updateDoc(userDocRef, { hasCompletedOnboarding: true });
      } catch (error) {
        console.error("Failed to update onboarding status:", error);
      }
    }
  }, [emit, setShowWalkthrough, user]);

  useModalBackHandler(showWalkthrough, handleClose, "palm-onboarding-walkthrough");

  React.useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (showWalkthrough) {
      if (!dlg.open) {
        try {
          dlg.showModal();
        } catch {
          // ignore if already modal
        }
      }
    } else if (dlg.open) {
      dlg.returnValue = "";
      dlg.close();
    }
  }, [showWalkthrough]);

  const isPointerOutsideDialog = (e: React.PointerEvent<HTMLDialogElement>) => {
    const dlg = dialogRef.current;
    if (!dlg || e.target !== dlg) return false;
    const r = dlg.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDialogElement>) => {
    if (typeof HTMLDialogElement !== "undefined" && "closedBy" in HTMLDialogElement.prototype) {
      return;
    }
    pressedOutsideRef.current = isPointerOutsideDialog(e);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDialogElement>) => {
    if (typeof HTMLDialogElement !== "undefined" && "closedBy" in HTMLDialogElement.prototype) {
      return;
    }
    if (pressedOutsideRef.current && isPointerOutsideDialog(e)) {
      void handleClose();
    }
    pressedOutsideRef.current = false;
  };

  const handleNext = () => {
    if (!isLastStep) {
      setStep((s) => Math.min(pack.steps.length - 1, s + 1));
    } else {
      void handleClose();
    }
  };

  const handleBack = () => {
    setStep((s) => Math.max(0, s - 1));
  };

  const handleGuestSignIn = async () => {
    if (isSigningIn) return;
    setIsSigningIn(true);
    markGuestSeen();
    logAnalyticsEvent("walkthrough_google_signin_clicked", { language, step });
    try {
      await signInWithGoogle();
      const dlg = dialogRef.current;
      if (dlg && dlg.open) {
        dlg.returnValue = "";
        dlg.close();
      }
      setShowWalkthrough(false);
    } catch (err: any) {
      if (
        err?.code !== "auth/popup-closed-by-user" &&
        err?.code !== "auth/cancelled-popup-request"
      ) {
        console.error("Walkthrough sign-in error:", err);
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  if (!showWalkthrough || !currentStep) return null;

  const Icon = currentStep.icon;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="palm-walkthrough-title"
      {...({ closedby: "any" } as Record<string, string>)}
      onClose={() => {
        if (dialogRef.current) {
          dialogRef.current.returnValue = "";
        }
        void handleClose();
      }}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      className="palm-walkthrough-dialog m-auto w-[calc(100%-2rem)] max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-3xl bg-[#003561] text-white p-5 sm:p-6 shadow-2xl border border-white/12 animate-in fade-in-50"
    >
      <div className="relative">
        <button
          type="button"
          onClick={() => void handleClose()}
          aria-label={pack.skip}
          className="absolute -top-1 -right-1 h-8 w-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="pr-9 space-y-2.5">
          <div
            role="group"
            aria-label="Izbor jezika / Language"
            className="inline-flex items-center gap-1 rounded-full bg-white/10 p-1 border border-white/15"
          >
            {WALKTHROUGH_LANG_OPTIONS.map((opt) => {
              const isActive =
                opt.code === "se-lat"
                  ? language === "se-lat" || language === "se"
                  : language === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => setLanguage(opt.code)}
                  aria-pressed={isActive}
                  className={cn(
                    "px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors",
                    isActive
                      ? "bg-[#F2C94C] text-[#003561] shadow-xs"
                      : "text-white/80 hover:text-white hover:bg-white/10"
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#F2C94C]">
              {isGuest && <Lock className="h-3 w-3" />}
              {pack.headerEyebrow}
            </span>
          </div>
        </div>

        <div className="mt-4 rounded-2xl bg-white/[0.07] border border-white/10 p-4 sm:p-5">
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-2xl bg-[#F2C94C] text-[#003561] flex items-center justify-center shrink-0 shadow-sm">
              <Icon className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <span className="inline-block rounded-full bg-[#00A3AD]/25 border border-[#00A3AD]/40 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#9BF2F7]">
                {currentStep.badge}
              </span>
              <h1
                id="palm-walkthrough-title"
                className="font-headline text-lg sm:text-xl font-bold text-white leading-snug mt-1"
              >
                {currentStep.title}
              </h1>
            </div>
          </div>

          <p className="text-xs sm:text-sm text-white/85 mt-3 leading-relaxed">
            {currentStep.description}
          </p>

          <ul className="mt-3.5 space-y-2 border-t border-white/10 pt-3">
            {currentStep.highlights.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2 text-xs text-white/95">
                <CheckCircle2 className="h-4 w-4 text-[#F2C94C] shrink-0 mt-0.5" />
                <span className="leading-snug">{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-1.5" aria-hidden="true">
              {pack.steps.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setStep(idx)}
                  aria-label={`Slide ${idx + 1}`}
                  className={cn(
                    "h-2 rounded-full transition-all",
                    idx === step ? "w-6 bg-[#F2C94C]" : "w-2 bg-white/30 hover:bg-white/50"
                  )}
                />
              ))}
            </div>

            <div className="flex items-center gap-2">
              {step > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleBack}
                  className="text-white/85 hover:text-white hover:bg-white/10 h-9 px-3"
                >
                  <ArrowLeft className="mr-1 h-3.5 w-3.5" />
                  {pack.back}
                </Button>
              )}
              {(!isGuest || !isLastStep) && (
                <Button
                  type="button"
                  autoFocus={step === 0}
                  onClick={handleNext}
                  variant="secondary"
                  size="sm"
                  className="h-9 px-4 bg-[#F2C94C] text-[#003561] hover:bg-[#e5bc3f] font-bold"
                >
                  {isLastStep ? pack.startMember : pack.next}
                  <ArrowRight className="ml-1.5 h-4 w-4" />
                </Button>
              )}
            </div>
          </div>

          {isGuest && (
            <div className="pt-1 space-y-2">
              <Button
                type="button"
                onClick={handleGuestSignIn}
                disabled={!isConfigured() || isSigningIn}
                className="w-full h-11 rounded-xl bg-white text-[#003561] hover:bg-[#FDF4D7] font-bold shadow-md"
              >
                <LogIn className="h-4 w-4 mr-2" />
                {pack.signInCta}
              </Button>
              <EmailLinkSignIn tone="dark" onBeforeSend={markGuestSeen} />
              {isLastStep && (
                <button
                  type="button"
                  onClick={() => void handleClose()}
                  className="w-full text-center text-xs text-white/75 hover:text-white py-1 transition-colors"
                >
                  {pack.continueGuest}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
