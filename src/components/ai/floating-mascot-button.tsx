"use client";

import React, { useState, Suspense } from 'react';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useLanguage } from '@/context/language-context';

const AiAssistant = dynamic(() => import('@/components/ai/ai-assistant'), {
  ssr: false,
});

const LABELS: Record<string, { title: string; subtitle: string; aria: string }> = {
  'se-lat': {
    title: 'Palmotićeva asistent',
    subtitle: 'Informativni vodič za cene, zakazivanje i kalendar',
    aria: 'Otvori Palmotićeva asistenta',
  },
  se: {
    title: 'Палмотићева асистент',
    subtitle: 'Информативни водич за цене, заказивање и календар',
    aria: 'Отвори Палмотићева асистента',
  },
  en: {
    title: 'Palmotićeva Assistant',
    subtitle: 'Informational guide for pricing, booking, and cycle calendar',
    aria: 'Open Palmotićeva assistant',
  },
  ru: {
    title: 'Ассистент «Палмотичева»',
    subtitle: 'Информационный гид по ценам, записи и календарю цикла',
    aria: 'Открыть ассистента Палмотичева',
  },
};

export function FloatingMascotButton() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const { language } = useLanguage();

  // Keep admin workspace uncluttered
  if (pathname?.includes('/admin')) {
    return null;
  }

  const copy = LABELS[language] || LABELS['se-lat'];

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={copy.aria}
        className="fixed right-4 bottom-20 md:bottom-6 z-40 h-14 w-14 rounded-full bg-[#003561] p-0.5 shadow-[0_10px_28px_rgba(0,53,97,0.36)] ring-2 ring-[#F2C94C]/80 hover:scale-105 active:scale-95 transition-transform print:hidden"
      >
        <img
          src="/images/mascot-idle.webp"
          alt={copy.title}
          className="h-full w-full rounded-full object-cover"
        />
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg w-[calc(100vw-1.5rem)] p-0 overflow-hidden rounded-2xl border-0 shadow-2xl gap-0 [&>button]:text-white [&>button]:opacity-85 [&>button:hover]:opacity-100 [&>button]:top-3.5 [&>button]:right-3.5">
          <DialogHeader className="px-4 py-3 pr-12 bg-[#003561] text-white flex flex-row items-center space-y-0">
            <div className="flex items-center gap-2.5 text-left">
              <img
                src="/images/mascot-idle.webp"
                alt={copy.title}
                className="h-9 w-9 rounded-full ring-1 ring-[#F2C94C]/60 shrink-0"
              />
              <div>
                <DialogTitle className="font-headline text-base font-normal text-white">
                  {copy.title}
                </DialogTitle>
                <DialogDescription className="text-[11px] text-white/75">
                  {copy.subtitle}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
          <div className="h-[68vh] max-h-[540px] bg-white">
            <Suspense fallback={<Skeleton className="h-full w-full" />}>
              <AiAssistant embedded onNavigate={() => setOpen(false)} />
            </Suspense>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
