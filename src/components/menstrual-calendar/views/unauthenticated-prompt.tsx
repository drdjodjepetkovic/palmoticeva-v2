"use client";

import React from 'react';
import { useContent } from '@/hooks/use-content';
import { useLanguage } from '@/context/language-context';
import { isConfigured, signInWithGoogle } from '@/lib/firebase/client';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Lock, BrainCircuit, HeartPulse, CheckCircle, Smartphone, UserPlus, ArrowRight, CalendarHeart, Sparkles } from 'lucide-react';
import { useEventBus } from '@/context/event-bus-context';
import { UserEventType } from '@/lib/events';
import { EmailLinkSignIn } from '@/components/auth/email-link-signin';

const unauthenticatedContentIds = [
  'unauth_calendar_cta_button',
  'unauth_calendar_main_title',
  'unauth_calendar_main_subtitle',
  'unauth_benefit1_title',
  'unauth_benefit1_desc',
  'unauth_benefit2_title',
  'unauth_benefit2_desc',
  'unauth_benefit3_title',
  'unauth_benefit3_desc',
  'unauth_benefit4_title',
  'unauth_benefit4_desc',
  'unauth_benefit5_title',
  'unauth_benefit5_desc',
  'unauth_benefit6_title',
  'unauth_benefit6_desc',
];

export function UnauthenticatedCalendarPrompt() {
  const { language } = useLanguage();
  const { t } = useContent(unauthenticatedContentIds);
  const { emit } = useEventBus();

  const guideBtnLabel: Record<string, string> = {
    'se-lat': 'Šta dobijam prijavom? (Vizuelni vodič)',
    se: 'Шта добијам пријавом? (Визуелни водич)',
    en: 'What signing in unlocks (Visual guide)',
    ru: 'Что открывает вход? (Визуальный гид)',
  };

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
    } catch (error: any) {
      if (error.code !== 'auth/popup-closed-by-user' && error.code !== 'auth/cancelled-popup-request') {
        console.error("Error signing in with Google: ", error);
      }
    }
  };

  const benefits = [
    { icon: Lock, titleKey: "unauth_benefit5_title", descriptionKey: "unauth_benefit5_desc" },
    { icon: BrainCircuit, titleKey: "unauth_benefit1_title", descriptionKey: "unauth_benefit1_desc" },
    { icon: HeartPulse, titleKey: "unauth_benefit2_title", descriptionKey: "unauth_benefit2_desc" },
    { icon: CheckCircle, titleKey: "unauth_benefit3_title", descriptionKey: "unauth_benefit3_desc" },
    { icon: Smartphone, titleKey: "unauth_benefit4_title", descriptionKey: "unauth_benefit4_desc" },
    { icon: UserPlus, titleKey: "unauth_benefit6_title", descriptionKey: "unauth_benefit6_desc" },
  ];

  const signInHint: Record<string, string> = {
    'se-lat': 'Brza i bezbedna prijava Google nalogom. Besplatno i bez reklama.',
    se: 'Брза и безбедна пријава Google налогом. Бесплатно и без реклама.',
    en: 'Fast, private sign-in with your Google account. Free and ad-free.',
    ru: 'Быстрый и безопасный вход через Google. Бесплатно и без рекламы.',
  };

  return (
    <div className="min-h-screen pb-28">
      <section className="atelier-hero py-8 md:py-10">
        <div className="container mx-auto max-w-4xl px-4 text-center relative z-10">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 backdrop-blur-sm px-3 py-1 text-[11px] font-medium tracking-wider uppercase text-[#F2C94C] mb-3">
            <CalendarHeart className="h-3.5 w-3.5" />
            Palm + Smart Calendar
          </span>
          <h1 className="text-[clamp(1.6rem,3.6vw,2.4rem)] font-headline font-normal text-white tracking-tight leading-[1.15]">
            {t('unauth_calendar_main_title')}
          </h1>
          <p className="mt-2.5 text-xs sm:text-sm text-white/80 max-w-2xl mx-auto leading-relaxed">
            {t('unauth_calendar_main_subtitle')}
          </p>
        </div>
      </section>

      <div className="container mx-auto max-w-4xl px-4 py-8 md:py-10 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {benefits.map((benefit, index) => {
            const Icon = benefit.icon;
            return (
              <Card key={index} className="atelier-card border-0">
                <CardContent className="p-5 sm:p-6 flex items-start gap-4">
                  <div className="w-11 h-11 rounded-xl bg-[#FDF4D7] text-[#003561] flex items-center justify-center shrink-0">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-headline text-base font-normal text-[#003561] leading-snug">
                      {t(benefit.titleKey)}
                    </h2>
                    <p className="text-sm text-[#42474f] mt-1 leading-relaxed">
                      {t(benefit.descriptionKey)}
                    </p>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        <Card className="atelier-card border-0">
          <CardContent className="p-6 sm:p-8 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="space-y-2">
                <p className="text-sm text-[#42474f]">
                  {signInHint[language] || signInHint['se-lat']}
                </p>
                <button
                  type="button"
                  onClick={() => emit(UserEventType.WalkthroughStart)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#007A82] hover:text-[#003561] transition-colors"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{guideBtnLabel[language] || guideBtnLabel['se-lat']}</span>
                </button>
              </div>
              <Button
                size="lg"
                variant="secondary"
                className="w-full sm:w-auto shrink-0 font-semibold"
                onClick={handleSignIn}
                disabled={!isConfigured()}
              >
                {t('unauth_calendar_cta_button')}
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </div>
            <EmailLinkSignIn returnTo={`/${language}/menstrual-calendar`} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
