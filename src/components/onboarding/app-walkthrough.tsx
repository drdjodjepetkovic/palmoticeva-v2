"use client";

import * as React from "react";
import { X, CalendarHeart, CalendarPlus, FileText, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/auth-context";
import { doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/context/language-context";
import { useEventBus } from "@/context/event-bus-context";
import { UserEventType } from "@/lib/events";

type StepDef = { title: string; description: string; icon: React.ElementType };

const STEPS_BY_LANG: Record<string, { next: string; start: string; skip: string; steps: StepDef[] }> = {
  'se-lat': {
    next: 'Dalje',
    start: 'Započni',
    skip: 'Preskoči',
    steps: [
      {
        title: 'Vaš pametni kalendar',
        description: 'Pratite ciklus, plodne dane i simptome na jednom privatnom mestu bez reklama.',
        icon: CalendarHeart,
      },
      {
        title: 'Brzo zakazivanje termina',
        description: 'Podaci sa profila se automatski popunjavaju — izaberite pregled i pošaljite upit za par sekundi.',
        icon: CalendarPlus,
      },
      {
        title: 'PDF nalazi i asistent',
        description: 'Verifikovane pacijentkinje vide svoje PDF nalaze u profilu, a naš asistent u uglu je uvek tu za brza pitanja.',
        icon: FileText,
      },
    ],
  },
  se: {
    next: 'Даље',
    start: 'Започни',
    skip: 'Прескочи',
    steps: [
      {
        title: 'Ваш паметни календар',
        description: 'Пратите циклус, плодне дане и симптоме на једном приватном месту без реклама.',
        icon: CalendarHeart,
      },
      {
        title: 'Брзо заказивање термина',
        description: 'Подаци са профила се аутоматски попуњавају — изаберите преглед и пошаљите упит за пар секунди.',
        icon: CalendarPlus,
      },
      {
        title: 'ПДФ налази и асистент',
        description: 'Верификоване пацијенткиње виде своје ПДФ налазе у профилу, а наш асистент у углу је увек ту за брза питања.',
        icon: FileText,
      },
    ],
  },
  en: {
    next: 'Next',
    start: 'Get Started',
    skip: 'Skip',
    steps: [
      {
        title: 'Your Smart Calendar',
        description: 'Track your cycle, fertile window, and symptoms in one private, ad-free place.',
        icon: CalendarHeart,
      },
      {
        title: 'Fast Appointment Booking',
        description: 'Your saved profile details auto-fill so you can book a visit in seconds.',
        icon: CalendarPlus,
      },
      {
        title: 'PDF Results & Assistant',
        description: 'Verified patients access PDF results in Profile, and our corner assistant is always ready to help.',
        icon: FileText,
      },
    ],
  },
  ru: {
    next: 'Далее',
    start: 'Начать',
    skip: 'Пропустить',
    steps: [
      {
        title: 'Ваш умный календарь',
        description: 'Отслеживайте цикл, фертильные дни и симптомы в одном приватном пространстве без рекламы.',
        icon: CalendarHeart,
      },
      {
        title: 'Быстрая запись на прием',
        description: 'Данные вашего профиля заполняются автоматически — отправьте запрос за пару секунд.',
        icon: CalendarPlus,
      },
      {
        title: 'PDF-анализы и ассистент',
        description: 'Верифицированные пациентки видят свои PDF-результаты в профиле, а наш ассистент всегда рядом.',
        icon: FileText,
      },
    ],
  },
};

export default function AppWalkthrough() {
  const [step, setStep] = React.useState(0);
  const { user, showWalkthrough, setShowWalkthrough } = useAuth();
  const { language } = useLanguage();
  const { emit } = useEventBus();

  const pack = STEPS_BY_LANG[language] || STEPS_BY_LANG['se-lat'];
  const currentStep = pack.steps[step];

  const handleComplete = async () => {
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
  };

  const handleNext = () => {
    if (step + 1 < pack.steps.length) {
      setStep(step + 1);
    } else {
      handleComplete();
    }
  };

  if (!showWalkthrough || !currentStep) return null;

  const Icon = currentStep.icon;

  return (
    <div className="fixed inset-0 z-[100] bg-[#001b33]/70 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in-50">
      <div className="relative w-full max-w-sm rounded-2xl bg-[#003561] text-white p-6 shadow-2xl">
        <button
          type="button"
          onClick={handleComplete}
          aria-label={pack.skip}
          className="absolute top-3.5 right-3.5 h-8 w-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex flex-col items-center text-center pt-2">
          <div className="h-14 w-14 rounded-2xl bg-[#F2C94C] text-[#003561] flex items-center justify-center mb-4 shadow-sm">
            <Icon className="h-7 w-7" />
          </div>
          <h3 className="font-headline text-xl font-normal text-white">
            {currentStep.title}
          </h3>
          <p className="text-sm text-white/80 mt-2 leading-relaxed">
            {currentStep.description}
          </p>
        </div>

        <div className="flex items-center justify-between mt-7">
          <div className="flex gap-1.5">
            {pack.steps.map((_, idx) => (
              <span
                key={idx}
                className={cn(
                  "h-2 rounded-full transition-all",
                  idx === step ? "w-5 bg-[#F2C94C]" : "w-2 bg-white/30"
                )}
              />
            ))}
          </div>
          <Button onClick={handleNext} variant="secondary" size="sm" className="px-4">
            {step === pack.steps.length - 1 ? pack.start : pack.next}
            <ArrowRight className="ml-1.5 h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
