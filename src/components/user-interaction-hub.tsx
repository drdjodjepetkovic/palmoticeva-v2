"use client";

import { useEffect } from 'react';
import { useEventBus } from '@/context/event-bus-context';
import { UserEventType } from '@/lib/events';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/use-auth';
import { doc, updateDoc, arrayUnion } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';

/**
 * Central listener for app-wide toasts, silent badge tracking, and walkthrough triggers.
 * Aggressive immediate PWA / push-notification popups are intentionally disabled so onboarding stays calm.
 */
export function UserInteractionHub() {
  const { on } = useEventBus();
  const { toast } = useToast();
  const { user, userProfile, setShowWalkthrough } = useAuth();

  useEffect(() => {
    const unsubscribe = on(UserEventType.ToastShow, (payload) => {
      toast(payload);
    });
    return unsubscribe;
  }, [on, toast]);

  useEffect(() => {
    const unsubscribe = on(UserEventType.BadgeUnlocked, async (payload) => {
      if (!user || userProfile?.unlockedBadges?.includes(payload.badgeKey)) {
        return;
      }
      try {
        const userDocRef = doc(db, 'users', user.uid);
        await updateDoc(userDocRef, {
          unlockedBadges: arrayUnion(payload.badgeKey),
        });
      } catch (error) {
        console.error('Failed to unlock badge:', error);
      }
    });

    return unsubscribe;
  }, [on, user, userProfile]);

  useEffect(() => {
    const unsubscribe = on(UserEventType.WalkthroughStart, () => {
      setShowWalkthrough(true);
    });
    return unsubscribe;
  }, [on, setShowWalkthrough]);

  return null;
}
