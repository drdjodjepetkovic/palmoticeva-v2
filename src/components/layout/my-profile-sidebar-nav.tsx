"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { useContent } from "@/hooks/use-content";
import { useLanguage } from "@/context/language-context";
import { User, FileText, FileUp, BarChart3, BrainCircuit, FolderKanban, PieChart, Bell, Users } from 'lucide-react';
import { Skeleton } from "../ui/skeleton";
import { useAuth } from "@/hooks/use-auth";

const contentIds = [
  'profile_nav_profile',
  'profile_nav_appointments',
  'profile_nav_ai_feedback',
  'profile_nav_notifications'
];

type SidebarNavItem = {
  titleKey: string;
  title?: string;
  href: string;
  icon: typeof User;
  disabled: boolean;
  isExternal: boolean;
  roles: string[];
  badge?: number;
  badgeTone?: 'primary' | 'teal';
};

export function MyProfileSidebarNav() {
  const pathname = usePathname();
  const { language } = useLanguage();
  const { content, loading } = useContent(contentIds);
  const { role, userProfile } = useAuth();
  
  const T = (id: string, fallback?: string) => content[id] || fallback || id;
  const resultsTitle =
    language === 'en'
      ? 'My Results'
      : language === 'ru'
      ? 'Мои результаты'
      : language === 'se'
      ? 'Моји налази'
      : 'Moji nalazi';
  const adminLabels =
    language === 'en'
      ? { sendResult: 'Send Report', users: 'Users', analytics: 'Analytics', reports: 'Reports' }
      : language === 'ru'
      ? { sendResult: 'Отправить анализ', users: 'Пользователи', analytics: 'Аналитика', reports: 'Отчеты' }
      : language === 'se'
      ? { sendResult: 'Пошаљи налаз', users: 'Корисници', analytics: 'Аналитика', reports: 'Извештаји' }
      : { sendResult: 'Pošalji nalaz', users: 'Korisnici', analytics: 'Analitika', reports: 'Izveštaji' };

  const items: SidebarNavItem[] = [
    { titleKey: 'profile_nav_profile', href: `/${language}/my-profile`, icon: User, disabled: false, isExternal: false, roles: ['authenticated', 'verified', 'admin'] },
    { titleKey: 'profile_nav_notifications', href: `/${language}/my-profile/notifications`, icon: Bell, disabled: false, isExternal: false, roles: ['authenticated', 'verified', 'admin'], badge: userProfile?.unreadNotifications, badgeTone: 'primary' },
    { titleKey: 'profile_nav_results', title: resultsTitle, href: `/${language}/my-profile/results`, icon: FileText, disabled: false, isExternal: false, roles: ['verified', 'admin'], badge: userProfile?.unreadResultsCount, badgeTone: 'teal' },
    { titleKey: 'profile_nav_admin_send_result', title: adminLabels.sendResult, href: `/${language}/admin/send-result`, icon: FileUp, disabled: false, isExternal: false, roles: ['admin'] },
    { titleKey: 'profile_nav_admin_users', title: adminLabels.users, href: `/${language}/admin`, icon: Users, disabled: false, isExternal: false, roles: ['admin'] },
    { titleKey: 'profile_nav_analytics', href: `/${language}/admin/analytics`, title: adminLabels.analytics, icon: BarChart3, disabled: false, isExternal: false, roles: ['admin'] },
    { titleKey: 'profile_nav_reports', href: `/${language}/admin/reports`, title: adminLabels.reports, icon: PieChart, disabled: false, isExternal: false, roles: ['admin'] },
    { titleKey: 'profile_nav_ai_feedback', href: `/${language}/admin/ai-feedback`, icon: BrainCircuit, disabled: false, isExternal: false, roles: ['admin'] },
    { titleKey: 'storage_manager', href: `/${language}/admin/storage-manager`, title: 'Storage Manager', icon: FolderKanban, disabled: false, isExternal: false, roles: ['admin'] },
  ];

  return (
    <nav className="flex flex-wrap items-center gap-1.5 lg:flex-col lg:flex-nowrap lg:items-stretch lg:space-y-1">
      {items.map((item) => {
        if (!item.roles.includes(role)) {
          return null;
        }
        
        const Icon = item.icon;
        const isActive = !item.isExternal && pathname === item.href;
        
        const commonProps = {
          className: cn(
            buttonVariants({ variant: "ghost" }),
            isActive
              ? "bg-[#003561] text-white hover:bg-[#003561]/95 hover:text-white lg:bg-muted lg:text-foreground lg:hover:bg-muted lg:hover:text-foreground"
              : "bg-white/80 border border-[#003561]/10 lg:bg-transparent lg:border-transparent hover:bg-muted/70",
            "justify-start gap-2 relative whitespace-nowrap shrink-0 rounded-full lg:rounded-md h-9 lg:h-10 px-3.5 lg:px-3 text-xs sm:text-sm",
            item.disabled && "cursor-not-allowed opacity-50"
          ),
          "aria-disabled": item.disabled,
        };

        const content = (
            <>
                <Icon className="h-4 w-4" />
                {loading && !item.title ? <Skeleton className="h-4 w-24" /> : (item.title || T(item.titleKey))}
                {typeof item.badge === 'number' && item.badge > 0 && (
                     <span className={cn(
                        "ml-auto text-xs font-bold leading-none",
                        "flex h-5 min-w-[20px] px-1.5 items-center justify-center rounded-full",
                        item.badgeTone === 'teal'
                          ? "bg-[#00A3AD] text-white"
                          : "bg-primary text-primary-foreground"
                    )}>
                        {item.badge > 99 ? '99+' : item.badge}
                    </span>
                )}
            </>
        );

        if (item.isExternal) {
          return (
            <a
              key={item.href}
              href={item.disabled ? '#' : item.href}
              target="_blank"
              rel="noopener noreferrer"
              {...commonProps}
            >
              {content}
            </a>
          );
        }
        
        return (
          <Link
            key={item.href}
            href={item.disabled ? '#' : item.href}
            {...commonProps}
          >
            {content}
          </Link>
        )
      })}
    </nav>
  );
}
