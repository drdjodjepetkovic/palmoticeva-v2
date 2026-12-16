'use client';

import Header from '@/components/header';
import { MobileSubpageBackBar } from '@/components/layout/mobile-subpage-back-bar';
import { MobileBottomNav } from '@/components/layout/mobile-bottom-nav';
import { FloatingMascotButton } from '@/components/ai/floating-mascot-button';
import { VerifiedPushPrompt } from '@/components/notifications/verified-push-prompt';
import { useAuth } from '@/hooks/use-auth';
import { useEffect, useState } from 'react';
import AppWalkthrough, { GuestOnboardingAutoTrigger } from '@/components/onboarding/app-walkthrough';

export default function AppLayoutContent({ children }: { children: React.ReactNode }) {
  const { showWalkthrough } = useAuth();
  const [isClient, setIsClient] = useState(false);

  useEffect(() => {
    setIsClient(true);
  }, []);

  return (
    <div className="relative flex min-h-[100dvh] flex-col bg-background">
      {isClient && <GuestOnboardingAutoTrigger />}
      {isClient && showWalkthrough && <AppWalkthrough />}
      <Header />
      <MobileSubpageBackBar />
      <main className="flex-1 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-8 flex flex-col">
        {children}
      </main>
      {isClient && !showWalkthrough && <VerifiedPushPrompt />}
      <FloatingMascotButton />
      <MobileBottomNav />
    </div>
  );
}
