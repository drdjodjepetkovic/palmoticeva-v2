"use client";

import Link from "next/link";
import { useLanguage } from "@/context/language-context";
import { useAuth } from "@/hooks/use-auth";
import { CalendarHeart, CalendarPlus, Home, User } from 'lucide-react';
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TAB_LABELS: Record<
  string,
  { home: string; calendar: string; book: string; profile: string; navAria: string }
> = {
  'se-lat': { home: 'Početna', calendar: 'Kalendar', book: 'Zakaži', profile: 'Profil', navAria: 'Brza navigacija' },
  se: { home: 'Почетна', calendar: 'Календар', book: 'Закажи', profile: 'Профил', navAria: 'Брза навигација' },
  en: { home: 'Home', calendar: 'Calendar', book: 'Book', profile: 'Profile', navAria: 'Quick navigation' },
  ru: { home: 'Главная', calendar: 'Календарь', book: 'Запись', profile: 'Профиль', navAria: 'Быстрая навигация' },
};

export function MobileBottomNav() {
  const { language } = useLanguage();
  const { userProfile } = useAuth();
  const pathname = usePathname();

  const labels = TAB_LABELS[language] || TAB_LABELS['se-lat'];
  const totalUnread =
    Math.max(0, userProfile?.unreadResultsCount || 0) +
    Math.max(0, userProfile?.unreadNotifications || 0);

  const navItems = [
    { href: '/', label: labels.home, icon: Home, badge: 0 },
    { href: '/menstrual-calendar', label: labels.calendar, icon: CalendarHeart, badge: 0 },
    { href: '/appointments', label: labels.book, icon: CalendarPlus, badge: 0 },
    { href: '/my-profile', label: labels.profile, icon: User, badge: totalUnread },
  ];

  return (
    <nav
      aria-label={labels.navAria}
      className="fixed bottom-0 left-0 right-0 md:hidden bg-[#003561] text-white shadow-[0_-4px_18px_rgba(0,32,64,0.22)] z-50 pb-[env(safe-area-inset-bottom)] print:hidden"
    >
      <div className="grid h-16 grid-cols-4">
        {navItems.map((item) => {
          const Icon = item.icon;
          const fullPath = item.href === '/' ? `/${language}` : `/${language}${item.href}`;
          const isActive =
            item.href === '/'
              ? pathname === `/${language}` || pathname === `/${language}/`
              : pathname.startsWith(fullPath);

          return (
            <Link
              href={fullPath}
              key={item.href}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                "relative flex flex-col items-center justify-center text-center text-[11px] font-medium transition-colors no-underline",
                isActive ? "text-[#F2C94C] font-semibold" : "text-white/75 hover:text-white"
              )}
            >
              {isActive && (
                <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[3px] rounded-b-full bg-[#F2C94C]" />
              )}
              <span className="relative">
                <Icon className="h-5 w-5 mb-0.5" />
                {item.badge > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#00A3AD] px-1 text-[10px] font-bold leading-none text-white ring-2 ring-[#003561]">
                    {item.badge > 9 ? '9+' : item.badge}
                  </span>
                )}
              </span>
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
