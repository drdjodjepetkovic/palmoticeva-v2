
"use client";

import { useLanguage } from "@/context/language-context";
import Link from "next/link";
import React, { useState, useEffect, useMemo, Suspense } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useContent } from "@/hooks/use-content";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/context/auth-context";
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { Cycle } from '@/types/user';
import * as LucideIcons from "lucide-react";
import {
  HeartPulse, Share2, Star, Lightbulb, Bell, Newspaper,
  ArrowRight, Home, BookOpen, CalendarPlus, Phone, Tag, HelpCircle, CalendarHeart
} from 'lucide-react';
import { CycleStats } from '@/components/menstrual-calendar/cycle-stats';
import { CycleLegend } from '@/components/menstrual-calendar/cycle-legend';
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';
import dynamic from "next/dynamic";
import type { HomeCard, GamificationBadge } from '@/lib/data/content';
import { defaultAboutPageContent, getAllBadges } from '@/lib/data/content';
import { CLINIC_TRUTH, getYearsOfExperience } from '@/lib/data/clinic-truth';
import { useSearchParams } from "next/navigation";
import AppWalkthrough from "@/components/onboarding/app-walkthrough";
import { useEventBus } from "@/context/event-bus-context";
import { UserEventType } from "@/lib/events";

const AiAssistant = dynamic(() => import("@/components/ai/ai-assistant"), {
  ssr: false,
});

const contentIds = [
  'hero_main_text',
  'hero_button_text',
  'homepage_notifications_title',
  'homepage_notifications_view_all',
  'homepage_notifications_none',
  'homepage_calendar_card_title',
  'homepage_calendar_card_desc',
  'homepage_smart_calendar_title',
  'homepage_smart_calendar_desc',
  'homepage_cycle_summary_title',
  'homepage_cycle_empty_state',
  'homepage_about_card_title',
  'homepage_about_card_desc',
  'badge_our_patient_title',
  'badge_our_patient_desc',
  'badge_explorer_title',
  'badge_explorer_desc',
  'badge_routine_queen_title',
  'badge_routine_queen_desc',
  'badge_punctual_title',
  'badge_punctual_desc',
  'badge_ambassador_title',
  'badge_ambassador_desc',
  'badge_golden_recommendation_title',
  'badge_golden_recommendation_desc',
  'badge_installer_title',
  'badge_installer_desc',
  'averagePeriod',
  'averageCycle',
  'days',
  'legendPeriodStart',
  'legendFertileStart',
  'legendOvulation',
  'legendFertileEnd',
  'homepage_appointment_card_title',
  'homepage_appointment_card_desc',
  'promotions_card_title',
  'promotions_card_desc',
  'faq_card_title',
  'faq_card_desc',
  'rate_us_card_title',
  'rate_us_card_desc',
  'share_app_card_title',
  'share_app_card_desc',
  'share_link_copied_toast',
  'gamification_dialog_title',
  'gamification_dialog_desc',
  'gamification_dialog_button',
  'homepage_articles_card_title',
  'homepage_articles_card_desc',
  'health_corner_title',
  'health_corner_read_more',
  'fact_1', 'fact_2', 'fact_3', 'fact_4', 'fact_5',
  'fact_6', 'fact_7', 'fact_8', 'fact_9', 'fact_10',
  'fact_11', 'fact_12', 'fact_13', 'fact_14', 'fact_15',
  'fact_16', 'fact_17', 'fact_18', 'fact_19', 'fact_20',
  'fact_21', 'fact_22', 'fact_23', 'fact_24', 'fact_25',
  'fact_26', 'fact_27', 'fact_28', 'fact_29', 'fact_30',
  'gamification_title',
  'gamification_details_button'
];

const HERO_COPY: Record<string, { eyebrow: string; title: string; subtitle: string; bookCta: string; pricelistCta: string }> = {
  'se-lat': {
    eyebrow: `Palmotićeva 33 · Beograd · Od ${CLINIC_TRUTH.foundedYear}.`,
    title: 'Ginekološka ordinacija Palmotićeva',
    subtitle: 'Vaš lični portal za zakazivanje pregleda, pametni menstrualni kalendar, cenovnik i nalaze.',
    bookCta: 'Zakažite pregled',
    pricelistCta: 'Cenovnik',
  },
  se: {
    eyebrow: `Палмотићева 33 · Београд · Од ${CLINIC_TRUTH.foundedYear}.`,
    title: 'Гинеколошка ординација Палмотићева',
    subtitle: 'Ваш лични портал за заказивање прегледа, паметни менструални календар, ценовник и налазе.',
    bookCta: 'Закажите преглед',
    pricelistCta: 'Ценовник',
  },
  en: {
    eyebrow: `Palmotićeva 33 · Belgrade · Since ${CLINIC_TRUTH.foundedYear}`,
    title: 'Palmotićeva Gynecology Clinic',
    subtitle: 'Your personal patient portal for appointments, smart cycle calendar, pricelist, and medical results.',
    bookCta: 'Book Appointment',
    pricelistCta: 'Price List',
  },
  ru: {
    eyebrow: `Палмотичева 33 · Белград · С ${CLINIC_TRUTH.foundedYear} года`,
    title: 'Гинекологическая клиника «Палмотичева»',
    subtitle: 'Ваш личный портал для записи на прием, умного календаря цикла, прайс-листа и результатов анализов.',
    bookCta: 'Записаться на прием',
    pricelistCta: 'Прайс-лист',
  },
};

function DashboardCards({ t, language }: { t: (id: string, fallback?: string) => string; language: string }) {
  const { user, userProfile } = useAuth();
  const unreadCount = userProfile?.unreadNotifications || 0;
  const linkTarget = user ? `/${language}/my-profile/notifications` : `/${language}/menstrual-calendar`;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <Link href={`/${language}/menstrual-calendar`} className="h-full block group no-underline">
        <Card className="h-full atelier-card border-0 hover:-translate-y-0.5 transition-all duration-300">
          <CardContent className="flex items-center p-5 gap-4">
            <div className="w-12 h-12 rounded-xl bg-[#00A3AD]/10 text-[#007A82] flex items-center justify-center flex-shrink-0 group-hover:bg-[#00A3AD] group-hover:text-white transition-colors">
              <CalendarHeart className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <h3 className="font-headline text-base font-bold text-[#00284a] leading-snug">
                {t('homepage_smart_calendar_title')}
              </h3>
              <p className="text-sm text-[#42474f] mt-0.5">
                {t('homepage_smart_calendar_desc')}
              </p>
            </div>
          </CardContent>
        </Card>
      </Link>

      <Link href={linkTarget} className="h-full block group no-underline">
        <Card className="h-full atelier-card border-0 hover:-translate-y-0.5 transition-all duration-300">
          <CardContent className="flex items-center p-5 gap-4">
            <div className="relative w-12 h-12 rounded-xl bg-[#00284a]/[0.06] text-[#00284a] flex items-center justify-center flex-shrink-0 group-hover:bg-[#00284a] group-hover:text-white transition-colors">
              <Bell className="h-6 w-6" />
              {user && unreadCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#00A3AD] text-white text-[11px] font-bold shadow-sm">
                  {unreadCount}
                </span>
              )}
            </div>
            <div className="min-w-0">
              <h3 className="font-headline text-base font-bold text-[#00284a] leading-snug">
                {t('homepage_notifications_title')}
              </h3>
              <p className="text-sm text-[#42474f] mt-0.5">
                {user && unreadCount > 0
                  ? `${unreadCount} ${unreadCount === 1 ? 'novo obaveštenje' : 'novih obaveštenja'}`
                  : t('homepage_notifications_none')}
              </p>
            </div>
          </CardContent>
        </Card>
      </Link>
    </div>
  );
}

function CycleSummarySection({
  t,
  language,
  cycleData,
  loading,
}: {
  t: (id: string, fallback?: string) => string;
  language: string;
  cycleData: { cycles: Cycle[]; avgCycleLength: number; avgPeriodLength: number } | null;
  loading: boolean;
}) {
  const { user } = useAuth();

  if (!user) return null;

  if (loading) {
    return (
      <Card className="atelier-card border-0">
        <CardHeader className="p-5">
          <CardTitle className="text-base"><Skeleton className="h-5 w-32" /></CardTitle>
        </CardHeader>
        <CardContent className="p-5 pt-0">
          <Skeleton className="h-36 w-full rounded-xl" />
        </CardContent>
      </Card>
    );
  }

  if (!cycleData || cycleData.cycles.length === 0) {
    return (
      <Card className="atelier-card border-0">
        <CardHeader className="p-5 pb-2">
          <h2 className="text-lg font-headline font-bold text-[#00284a] section-title">
            {t('homepage_cycle_summary_title', 'Pregled ciklusa')}
          </h2>
        </CardHeader>
        <CardContent className="p-5 pt-2 text-sm text-[#42474f]">
          {t('homepage_cycle_empty_state', 'Unesite svoj prvi ciklus u kalendar da biste ovde videli pregled.')}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="atelier-card border-0">
      <CardHeader className="p-5 pb-3">
        <h2 className="text-lg font-headline font-bold text-[#00284a] section-title">
          {t('homepage_cycle_summary_title', 'Pregled ciklusa')}
        </h2>
      </CardHeader>
      <CardContent className="p-5 pt-0">
        <CycleStats avgPeriodLength={cycleData.avgPeriodLength} avgCycleLength={cycleData.avgCycleLength} t={t} language={language} />
        <div className="mt-4">
          <CycleLegend cycles={cycleData.cycles} avgCycleLength={cycleData.avgCycleLength} language={language as any} t={t} />
        </div>
      </CardContent>
    </Card>
  );
}

function HealthCorner({ t, language }: { t: (id: string, fallback?: string) => string; language: string }) {
  const facts = useMemo(() => [
    'fact_1', 'fact_2', 'fact_3', 'fact_4', 'fact_5',
    'fact_6', 'fact_7', 'fact_8', 'fact_9', 'fact_10',
    'fact_11', 'fact_12', 'fact_13', 'fact_14', 'fact_15',
    'fact_16', 'fact_17', 'fact_18', 'fact_19', 'fact_20',
    'fact_21', 'fact_22', 'fact_23', 'fact_24', 'fact_25',
    'fact_26', 'fact_27', 'fact_28', 'fact_29', 'fact_30',
  ], []);
  const [randomFactId, setRandomFactId] = useState('fact_4');

  useEffect(() => {
    setRandomFactId(facts[Math.floor(Math.random() * facts.length)]);
  }, [facts]);

  return (
    <Card className="atelier-card border-0">
      <CardContent className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <h2 className="text-lg font-headline font-bold text-[#00284a] section-title flex items-center gap-2">
            <span>{t('health_corner_title', 'Kutak zdravlja')}</span>
          </h2>
          <p className="text-sm sm:text-base text-[#42474f] leading-relaxed pl-4 flex items-start gap-2">
            <Lightbulb className="h-4 w-4 text-[#00A3AD] shrink-0 mt-1" />
            <span>{t(randomFactId)}</span>
          </p>
        </div>
        <Button asChild className="shrink-0 w-full sm:w-auto">
          <Link href={`/${language}/articles`} className="no-underline">
            {t('health_corner_read_more', 'Pročitajte sve članke')} <ArrowRight className="h-4 w-4 ml-2" />
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}

const iconMap: { [key: string]: React.ElementType } = {
  Tag, HelpCircle, Star, Share2, Home, BookOpen, CalendarPlus, Phone,
  Newspaper,
  User: LucideIcons.User,
};

function HomePageCards({ t, language }: { t: (id: string, fallback?: string) => string; language: string }) {
  const { emit } = useEventBus();
  const [cards] = useState<HomeCard[]>(defaultAboutPageContent.home_cards);

  const handleShareClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    emit(UserEventType.BadgeUnlocked, { badgeKey: 'ambassador' });

    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Ginekologija Palmotićeva',
          text: 'Preuzmi aplikaciju Ginekološke ordinacije Palmotićeva!',
          url: window.location.origin
        });
      } catch {
        navigator.clipboard?.writeText(window.location.origin);
        emit(UserEventType.ToastShow, { title: t('share_link_copied_toast') });
      }
    } else {
      navigator.clipboard?.writeText(window.location.origin);
      emit(UserEventType.ToastShow, { title: t('share_link_copied_toast') });
    }
  };

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {cards.map(card => {
        const Icon = iconMap[card.icon] || HeartPulse;
        const isShare = card.key === 'share';
        const isRate = card.key === 'rate_us';

        return (
          <Link
            href={card.external ? card.link : `/${language}${card.link}`}
            key={card.key}
            target={card.external ? "_blank" : "_self"}
            rel={card.external ? "noopener noreferrer" : ""}
            onClick={(e) => {
              if (isShare) handleShareClick(e);
              if (isRate) emit(UserEventType.BadgeUnlocked, { badgeKey: 'golden_recommendation' });
            }}
            className="block group no-underline h-full"
          >
            <Card className="h-full atelier-card border-0 hover:-translate-y-0.5 transition-all duration-300">
              <CardContent className="p-5 flex items-start gap-4 text-left">
                <div className="w-11 h-11 rounded-xl bg-[#00284a]/[0.06] text-[#007A82] flex items-center justify-center flex-shrink-0 group-hover:bg-[#00284a] group-hover:text-white transition-colors">
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-headline text-base font-bold text-[#00284a] leading-snug">
                    {t(card.titleKey, card.titleKey)}
                  </h3>
                  <p className="text-sm text-[#42474f] mt-1 leading-relaxed">
                    {t(card.descKey, card.descKey)}
                  </p>
                </div>
              </CardContent>
            </Card>
          </Link>
        );
      })}
    </div>
  );
}

function HomePageInternal() {
  const { language } = useLanguage();
  const { user, userProfile } = useAuth();
  const searchParams = useSearchParams();
  const { emit } = useEventBus();

  const { t } = useContent(contentIds);
  const [cycleData, setCycleData] = useState<{ cycles: Cycle[], avgCycleLength: number, avgPeriodLength: number } | null>(null);
  const [cycleLoading, setCycleLoading] = useState(true);
  const [isGamificationDialogOpen, setIsGamificationDialogOpen] = useState(false);

  const showTour = searchParams.get('tour') === 'true';
  const hero = HERO_COPY[language] || HERO_COPY['se-lat'];
  const yearsCount = getYearsOfExperience();

  useEffect(() => {
    if (!user) { setCycleLoading(false); return; }
    const fetchData = async () => {
      setCycleLoading(true);
      const dataRef = doc(db, 'users', user.uid, 'cycleData', 'main');
      const docSnap = await getDoc(dataRef);
      if (docSnap.exists()) {
        const data = docSnap.data();
        const cycles = data.cycles?.map((c: any) => ({
          id: c.id,
          startDate: c.startDate.toDate(),
          endDate: c.endDate ? c.endDate.toDate() : null,
          type: c.type || 'regular'
        })) || [];
        setCycleData({
          cycles,
          avgCycleLength: data.avgCycleLength || 28,
          avgPeriodLength: data.avgPeriodLength || 5,
        });
        if (cycles.length > 0) emit(UserEventType.BadgeUnlocked, { badgeKey: 'explorer' });
        if (cycles.length >= 3) emit(UserEventType.BadgeUnlocked, { badgeKey: 'routine_queen' });
      } else {
        setCycleData(null);
      }
      setCycleLoading(false);
    };
    fetchData();
  }, [user, emit]);

  const tSafe = (id: string, fallback?: string): string => {
    return t(id) || fallback || '';
  };

  if (showTour) {
    return <AppWalkthrough />;
  }

  const allBadges = getAllBadges(userProfile, cycleData?.cycles?.length || 0);

  return (
    <div className="min-h-screen pb-24">
      <section className="atelier-hero py-6 md:py-8">
        <div className="container mx-auto px-4 md:px-6 max-w-5xl relative z-10">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <span className="inline-flex items-center rounded-full bg-white/10 backdrop-blur-sm px-3 py-1 text-[11px] font-medium tracking-wider uppercase text-[#99CCCF]">
                {hero.eyebrow} · {yearsCount}+
              </span>
              <h1 className="text-[clamp(1.5rem,3.4vw,2.35rem)] font-headline font-normal text-white tracking-tight leading-[1.15]">
                {hero.title}
              </h1>
              <p className="text-white/80 text-xs sm:text-sm leading-relaxed">
                {hero.subtitle}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Button asChild variant="secondary" size="default">
                <Link href={`/${language}/appointments`} className="no-underline">
                  {hero.bookCta} <ArrowRight className="h-4 w-4 ml-1.5" />
                </Link>
              </Button>
              <Link
                href={`/${language}/pricelist`}
                className="inline-flex items-center justify-center h-11 px-5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-sm font-semibold backdrop-blur-sm transition-colors no-underline"
              >
                {hero.pricelistCta}
              </Link>
            </div>
          </div>
        </div>
      </section>

      <div className="container mx-auto px-4 md:px-6 max-w-5xl py-6 md:py-8 space-y-5">
        <div className="h-[460px] sm:h-[480px]">
          <Suspense fallback={<Skeleton className="h-full w-full rounded-xl" />}>
            <AiAssistant />
          </Suspense>
        </div>

        <HealthCorner t={tSafe} language={language} />

        <DashboardCards t={tSafe} language={language} />

        <CycleSummarySection t={tSafe} language={language} cycleData={cycleData} loading={cycleLoading} />

        <HomePageCards t={tSafe} language={language} />
      </div>

      {user && (
        <Dialog open={isGamificationDialogOpen} onOpenChange={setIsGamificationDialogOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>{tSafe('gamification_dialog_title')}</DialogTitle>
              <DialogDescription>
                {tSafe('gamification_dialog_desc')}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              {allBadges.map((badge) => (
                <div key={badge.key} className={cn("flex items-center gap-4 transition-opacity", !badge.unlocked && "opacity-40")}>
                  <div className={cn("flex-shrink-0 rounded-full h-12 w-12 flex items-center justify-center", badge.unlocked ? `${badge.colorClass} bg-opacity-10` : 'bg-muted')}>
                    <badge.icon className={cn("h-6 w-6", badge.unlocked ? badge.colorClass : 'text-muted-foreground')} />
                  </div>
                  <div>
                    <h3 className="font-semibold">{tSafe(`badge_${badge.key}_title`)}</h3>
                    <p className="text-sm text-muted-foreground">{tSafe(`badge_${badge.key}_desc`)}</p>
                  </div>
                </div>
              ))}
            </div>
            <DialogFooter>
              <DialogClose asChild>
                <Button>{tSafe('gamification_dialog_button')}</Button>
              </DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense>
      <HomePageInternal />
    </Suspense>
  );
}
