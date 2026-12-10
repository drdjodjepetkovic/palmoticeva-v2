"use client";

import Link from "next/link";
import React from "react";
import { usePathname } from "next/navigation";
import { signInWithPopup, signOut } from "firebase/auth";
import { auth, googleProvider, isConfigured } from "@/lib/firebase/client";
import { useAuth } from "@/hooks/use-auth";
import { useContent } from "@/hooks/use-content";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { LogIn, LogOut, User, BadgeCheck, Shield } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "./ui/skeleton";
import LanguageSwitcher from "./language-switcher";
import { useLanguage } from "@/context/language-context";

const contentIds = [
  'header_brand',
  'header_nav_home',
  'header_nav_calendar',
  'header_nav_pricelist',
  'header_nav_appointments',
  'header_nav_profile',
  'header_nav_admin',
  'header_button_signin',
  'header_menu_logout',
];

const NavLink = ({ href, children }: { href: string; children: React.ReactNode }) => {
  const { language } = useLanguage();
  const pathname = usePathname();
  const fullHref = href === '/' ? `/${language}` : `/${language}${href}`;
  const isActive =
    href === '/'
      ? pathname === `/${language}` || pathname === `/${language}/`
      : pathname.startsWith(fullHref);

  return (
    <Link
      href={fullHref}
      aria-current={isActive ? 'page' : undefined}
      className={`text-sm font-medium transition-colors whitespace-nowrap py-1 border-b-2 no-underline ${
        isActive
          ? 'text-white border-[#F2C94C]'
          : 'text-white/80 hover:text-white border-transparent'
      }`}
    >
      {children}
    </Link>
  );
};

export default function Header() {
  const { user, userProfile, role, loading: authLoading } = useAuth();
  const { t } = useContent(contentIds);
  const { language } = useLanguage();

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error: any) {
      if (error.code !== 'auth/popup-closed-by-user' && error.code !== 'auth/cancelled-popup-request') {
        console.error("Error signing in with Google: ", error);
      }
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error("Error signing out: ", error);
    }
  };

  const getInitials = (name?: string | null) => {
    if (!name) return 'P';
    return name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((n) => n[0])
      .join('')
      .toUpperCase();
  };

  const signInLabel =
    language === 'en' ? 'Sign in' : language === 'ru' ? 'Войти' : language === 'se' ? 'Пријава' : 'Prijava';
  const mainNavAria =
    language === 'en'
      ? 'Main navigation'
      : language === 'ru'
      ? 'Основная навигация'
      : language === 'se'
      ? 'Главна навигација'
      : 'Glavna navigacija';
  const verifiedAria =
    language === 'en'
      ? 'Verified patient'
      : language === 'ru'
      ? 'Верифицированная пациентка'
      : language === 'se'
      ? 'Верификована пацијенткиња'
      : 'Verifikovana pacijentkinja';

  return (
    <header className="bg-[#003561] border-b border-white/10 sticky top-0 z-50">
      <div className="container mx-auto flex h-16 items-center justify-between px-4 md:px-6 max-w-5xl">
        <div className="flex items-center gap-7">
          <Link href={`/${language}`} className="flex items-center font-bold text-lg no-underline">
            <span className="font-body text-white text-[17px] md:text-[19px] font-medium tracking-[0.12em] uppercase whitespace-nowrap">
              {t('header_brand') || 'Palmotićeva'} +
            </span>
          </Link>

          <nav aria-label={mainNavAria} className="hidden md:flex items-center gap-5">
            <NavLink href="/">{t('header_nav_home') || 'Početna'}</NavLink>
            <NavLink href="/menstrual-calendar">{t('header_nav_calendar') || 'Kalendar'}</NavLink>
            <NavLink href="/pricelist">{t('header_nav_pricelist') || 'Cenovnik'}</NavLink>
            <NavLink href="/appointments">{t('header_nav_appointments') || 'Zakazivanje'}</NavLink>
            {user && <NavLink href="/my-profile">{t('header_nav_profile') || 'Moj profil'}</NavLink>}
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          <LanguageSwitcher />

          {authLoading ? (
            <Skeleton className="h-9 w-9 rounded-full bg-white/15" />
          ) : user ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label={t('header_nav_profile') || 'Moj profil'}
                  className="relative h-9 w-9 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2C94C] transition-transform active:scale-95"
                >
                  <Avatar className="h-9 w-9 ring-2 ring-white/25">
                    <AvatarImage
                      src={userProfile?.photoURL || user.photoURL || ''}
                      alt={userProfile?.displayName || 'Profil'}
                      referrerPolicy="no-referrer"
                    />
                    <AvatarFallback className="bg-[#004980] text-white text-xs font-semibold">
                      {getInitials(userProfile?.displayName || user.displayName)}
                    </AvatarFallback>
                  </Avatar>
                  {(role === 'verified' || role === 'admin') && (
                    <BadgeCheck
                      className="absolute -bottom-0.5 -right-0.5 h-4 w-4 text-[#2563EB] bg-white rounded-full p-[1px] shadow-sm"
                      aria-label={verifiedAria}
                    />
                  )}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-56 rounded-xl shadow-atelier-hover border-0" align="end" forceMount>
                <DropdownMenuLabel className="font-normal">
                  <div className="flex flex-col space-y-1">
                    <p className="text-sm font-semibold leading-none text-[#003561]">
                      {userProfile?.displayName || user.displayName}
                    </p>
                    <p className="text-xs leading-none text-muted-foreground">
                      {userProfile?.email || user.email}
                    </p>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href={`/${language}/my-profile`} className="w-full cursor-pointer">
                    <User className="mr-2 h-4 w-4 text-[#003561]" />
                    <span>{t('header_nav_profile') || 'Moj profil'}</span>
                  </Link>
                </DropdownMenuItem>
                {role === 'admin' && (
                  <DropdownMenuItem asChild>
                    <Link href={`/${language}/admin`} className="w-full cursor-pointer">
                      <Shield className="mr-2 h-4 w-4 text-[#007A82]" />
                      <span>{t('header_nav_admin') || 'Admin'}</span>
                    </Link>
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleSignOut} className="cursor-pointer">
                  <LogOut className="mr-2 h-4 w-4" />
                  <span>{t('header_menu_logout') || 'Odjava'}</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Button
              onClick={handleSignIn}
              disabled={!isConfigured()}
              variant="secondary"
              size="sm"
              className="h-9 rounded-full px-3.5 text-xs font-semibold gap-1.5"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>{signInLabel}</span>
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}
