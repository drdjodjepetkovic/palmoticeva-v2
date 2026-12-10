"use client";

import React, { useEffect, useRef, useState, Suspense } from 'react';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { X } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useLanguage } from '@/context/language-context';
import { useEventBus } from '@/context/event-bus-context';
import { UserEventType } from '@/lib/events';
import { MascotAvatar, type MascotMood } from '@/components/ai/mascot-avatar';
import { logAnalyticsEvent } from '@/lib/firebase/client';
import { useModalBackHandler } from '@/hooks/use-modal-back-handler';

const AiAssistant = dynamic(() => import('@/components/ai/ai-assistant'), {
  ssr: false,
});

const LABELS: Record<
  string,
  {
    title: string;
    subtitle: string;
    aria: string;
    closeTipAria: string;
    cycleSavedTip: string;
    bookingSentTip: string;
    thinkingSubtitle: string;
  }
> = {
  'se-lat': {
    title: 'Palmotićeva asistent',
    subtitle: 'Informativni vodič za cene, zakazivanje i kalendar',
    thinkingSubtitle: 'Pripremam odgovor...',
    aria: 'Otvori Palmotićeva asistenta',
    closeTipAria: 'Zatvori poruku',
    cycleSavedTip: 'Ciklus je uspešno sačuvan!',
    bookingSentTip: 'Zahtev za termin je poslat!',
  },
  se: {
    title: 'Палмотићева асистент',
    subtitle: 'Информативни водич за цене, заказивање и календар',
    thinkingSubtitle: 'Припремам одговор...',
    aria: 'Отвори Палмотићева асистента',
    closeTipAria: 'Затвори поруку',
    cycleSavedTip: 'Циклус је успешно сачуван!',
    bookingSentTip: 'Захтев за термин је послат!',
  },
  en: {
    title: 'Palmotićeva Assistant',
    subtitle: 'Informational guide for pricing, booking, and cycle calendar',
    thinkingSubtitle: 'Preparing your answer...',
    aria: 'Open Palmotićeva assistant',
    closeTipAria: 'Close message',
    cycleSavedTip: 'Cycle entry saved!',
    bookingSentTip: 'Appointment request sent!',
  },
  ru: {
    title: 'Ассистент «Палмотичева»',
    subtitle: 'Информационный гид по ценам, записи и календарю цикла',
    thinkingSubtitle: 'Готовлю ответ...',
    aria: 'Открыть ассистента Палмотичева',
    closeTipAria: 'Закрыть сообщение',
    cycleSavedTip: 'Цикл успешно сохранен!',
    bookingSentTip: 'Запрос на прием отправлен!',
  },
};

export function MascotAssistant() {
  const [open, setOpen] = useState(false);
  const [fabMood, setFabMood] = useState<MascotMood>('idle');
  const [headerMood, setHeaderMood] = useState<MascotMood>('idle');
  const [chatLoading, setChatLoading] = useState(false);
  const [bubbleTip, setBubbleTip] = useState<string | null>(null);
  const [queuedPrompt, setQueuedPrompt] = useState<string | null>(null);
  const [isDocked, setIsDocked] = useState(false);

  const moodTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const headerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevLoadingRef = useRef(false);

  const pathname = usePathname();
  const { language } = useLanguage();
  const { on } = useEventBus();

  const copy = LABELS[language] || LABELS['se-lat'];

  useModalBackHandler(open, () => setOpen(false), 'ai-assistant');

  const triggerReaction = (mood: MascotMood, tip?: string, durationMs = 4200) => {
    if (moodTimerRef.current) clearTimeout(moodTimerRef.current);
    setFabMood(mood);
    if (tip) setBubbleTip(tip);
    if (mood !== 'idle' || tip) {
      moodTimerRef.current = setTimeout(() => {
        setFabMood('idle');
        setBubbleTip(null);
      }, durationMs);
    }
  };

  useEffect(() => {
    setIsDocked(false);
  }, [pathname]);

  useEffect(() => {
    const unsubCycle = on(UserEventType.CycleLogged, () => {
      triggerReaction('wink', copy.cycleSavedTip, 4200);
    });
    const unsubFirstCycle = on(UserEventType.FirstCycleLogged, () => {
      triggerReaction('wink', copy.cycleSavedTip, 4200);
    });
    const unsubBooking = on(UserEventType.AppointmentInquirySent, () => {
      triggerReaction('wink', copy.bookingSentTip, 4500);
    });
    const unsubReact = on(UserEventType.MascotReact, (payload) => {
      triggerReaction(payload.mood, payload.tip, payload.durationMs ?? 4200);
    });
    const unsubOpenPrompt = on(UserEventType.MascotOpenWithPrompt, (payload) => {
      if (payload?.prompt) {
        setQueuedPrompt(payload.prompt);
      }
      setBubbleTip(null);
      setOpen(true);
      logAnalyticsEvent('mascot_opened_with_prompt', { language });
    });
    const unsubDocked = on(UserEventType.MascotDocked, (payload) => {
      setIsDocked(Boolean(payload?.docked));
    });

    return () => {
      unsubCycle();
      unsubFirstCycle();
      unsubBooking();
      unsubReact();
      unsubOpenPrompt();
      unsubDocked();
      if (moodTimerRef.current) clearTimeout(moodTimerRef.current);
    };
  }, [on, copy.cycleSavedTip, copy.bookingSentTip, language]);

  // Sync dialog header mascot mood with AI loading state
  useEffect(() => {
    if (headerTimerRef.current) clearTimeout(headerTimerRef.current);
    if (chatLoading) {
      setHeaderMood('thinking');
    } else if (prevLoadingRef.current && !chatLoading) {
      setHeaderMood('wink');
      headerTimerRef.current = setTimeout(() => {
        setHeaderMood('idle');
      }, 3200);
    } else {
      setHeaderMood('idle');
    }
    prevLoadingRef.current = chatLoading;
    return () => {
      if (headerTimerRef.current) clearTimeout(headerTimerRef.current);
    };
  }, [chatLoading]);

  // Keep admin workspace uncluttered
  if (pathname?.includes('/admin')) {
    return null;
  }

  return (
    <>
      <div
        aria-hidden={isDocked && !bubbleTip}
        className={`fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] md:bottom-6 z-40 flex flex-col items-end gap-2 print:hidden transition-all duration-300 ease-out ${
          isDocked && !bubbleTip
            ? 'opacity-0 scale-50 translate-y-3 pointer-events-none'
            : 'opacity-100 scale-100 translate-y-0'
        }`}
      >
        {bubbleTip && !open && (
          <div className="max-w-[230px] rounded-2xl rounded-br-sm bg-white px-3.5 py-2 text-xs font-medium text-[#003561] shadow-[0_10px_28px_rgba(0,53,97,0.18)] ring-1 ring-[#003561]/10 flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 duration-200">
            <span className="leading-snug">{bubbleTip}</span>
            <button
              type="button"
              onClick={() => setBubbleTip(null)}
              aria-label={copy.closeTipAria}
              className="text-[#42474f] hover:text-[#003561] p-0.5 shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <button
          type="button"
          tabIndex={isDocked && !bubbleTip ? -1 : 0}
          onClick={() => {
            setBubbleTip(null);
            setOpen(true);
            logAnalyticsEvent('mascot_fab_clicked', { language });
          }}
          aria-label={copy.aria}
          className="relative h-14 w-14 rounded-full bg-[#003561] p-0.5 shadow-[0_10px_28px_rgba(0,53,97,0.36)] ring-2 ring-[#F2C94C]/85 hover:scale-105 active:scale-95 transition-transform overflow-hidden"
        >
          <MascotAvatar mood={fabMood} animated alt={copy.title} />
        </button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="w-[calc(100vw-1rem)] max-w-[min(32rem,calc(100vw-1rem))] p-0 overflow-hidden rounded-2xl border-0 shadow-2xl gap-0 [&>button]:text-white [&>button]:opacity-85 [&>button:hover]:opacity-100 [&>button]:top-3.5 [&>button]:right-3.5">
          <DialogHeader className="px-4 py-3 pr-12 bg-[#003561] text-white flex flex-row items-center space-y-0 min-w-0">
            <div className="flex items-center gap-2.5 text-left min-w-0">
              <div className="h-10 w-10 rounded-full bg-[#003561] ring-1 ring-[#F2C94C]/70 shrink-0 overflow-hidden">
                <MascotAvatar mood={headerMood} animated alt={copy.title} />
              </div>
              <div className="min-w-0">
                <DialogTitle className="font-headline text-base font-normal text-white truncate">
                  {copy.title}
                </DialogTitle>
                <DialogDescription className="text-[11px] text-white/75 line-clamp-1">
                  {chatLoading ? copy.thinkingSubtitle : copy.subtitle}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
          <div className="h-[68dvh] max-h-[540px] w-full min-w-0 max-w-full overflow-hidden bg-white">
            <Suspense fallback={<Skeleton className="h-full w-full" />}>
              <AiAssistant
                embedded
                onNavigate={() => setOpen(false)}
                onLoadingChange={setChatLoading}
                initialPrompt={queuedPrompt}
                onPromptConsumed={() => setQueuedPrompt(null)}
              />
            </Suspense>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
