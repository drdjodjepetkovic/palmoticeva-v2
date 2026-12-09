"use client";

import React, { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

export type MascotMood = 'idle' | 'wink' | 'thinking';

interface MascotAvatarProps {
  mood?: MascotMood;
  animated?: boolean;
  alt?: string;
  className?: string;
}

export function MascotAvatar({
  mood = 'idle',
  animated = true,
  alt = 'Palmotićeva asistent',
  className,
}: MascotAvatarProps) {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener?.('change', handler);
    return () => mq.removeEventListener?.('change', handler);
  }, []);

  useEffect(() => {
    setVideoFailed(false);
    const el = videoRef.current;
    if (el) {
      el.load();
      el.play().catch(() => {
        // Autoplay may be blocked in some power-saving modes; poster stays visible
      });
    }
  }, [mood]);

  const shouldAnimate = animated && !prefersReducedMotion && !videoFailed;

  if (!shouldAnimate) {
    return (
      <img
        src="/images/mascot-idle.webp"
        alt={alt}
        className={cn('h-full w-full rounded-full object-cover pointer-events-none select-none', className)}
      />
    );
  }

  return (
    <video
      key={mood}
      ref={videoRef}
      autoPlay
      loop
      muted
      playsInline
      preload="metadata"
      poster="/images/mascot-idle.webp"
      aria-label={alt}
      onError={() => setVideoFailed(true)}
      className={cn('h-full w-full rounded-full object-cover scale-[1.04] pointer-events-none select-none', className)}
    >
      <source src={`/mascot/${mood}.webm`} type="video/webm" />
      <source src={`/mascot/${mood}.mp4`} type="video/mp4" />
    </video>
  );
}
