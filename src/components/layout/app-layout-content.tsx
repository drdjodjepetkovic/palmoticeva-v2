'use client';

import Header from '@/components/header';
import { MobileBottomNav } from '@/components/layout/mobile-bottom-nav';
import { FloatingMascotButton } from '@/components/ai/floating-mascot-button';
import { useAuth } from '@/hooks/use-auth';
import { useEffect, useState } from 'react';
import AppWalkthrough from '@/components/onboarding/app-walkthrough';

export default function AppLayoutContent({ children }: { children: React.ReactNode }) {
  const { loading, showWalkthrough } = useAuth();
  const [isClient, setIsClient] = useState(false);

  useEffect(() => {
    setIsClient(true);
  }, []);

  if (loading || !isClient) return null;

  return (
    <div className="relative flex min-h-screen flex-col" style={{ minHeight: '100svh' }}>
      {showWalkthrough && <AppWalkthrough />}
      <Header />
      <main className="flex-1 pb-20 md:pb-8 flex flex-col">{children}</main>
      <FloatingMascotButton />
      <MobileBottomNav />
    </div>
  );
}
