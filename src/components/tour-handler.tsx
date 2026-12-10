
'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { useEventBus } from '@/context/event-bus-context';
import { UserEventType } from '@/lib/events';

export function TourHandler() {
  const { emit } = useEventBus();
  const searchParams = useSearchParams();
  const triggeredRef = useRef(false);

  useEffect(() => {
    const isTourActive = searchParams.get('tour') === 'true';
    if (isTourActive && !triggeredRef.current) {
      triggeredRef.current = true;
      emit(UserEventType.WalkthroughStart);
    } else if (!isTourActive) {
      triggeredRef.current = false;
    }
  }, [searchParams, emit]);

  return null;
}
