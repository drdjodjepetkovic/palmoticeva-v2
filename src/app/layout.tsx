
"use client";

import './globals.css';
import { usePathname } from 'next/navigation';
import { LanguageProvider, useLanguage } from '@/context/language-context';
import { AuthProvider } from '@/context/auth-context';
import { Toaster } from '@/components/ui/toaster';
import { cn } from '@/lib/utils';
import { Outfit, Roboto_Slab } from 'next/font/google';
import { AppStateSynchronizer } from '@/components/app-state-synchronizer';
import { AppVersionWatcher } from '@/components/app-version-watcher';
import { TourHandler } from '@/components/tour-handler';
import { Suspense } from 'react';
import SplashScreen from '@/components/layout/splash-screen';
import { EventBusProvider } from '@/context/event-bus-context';
import { UserInteractionHub } from '@/components/user-interaction-hub';
import { PwaInstallToast } from '@/components/pwa-install-toast';
import { CLINIC_TRUTH, getYearsOfExperience } from '@/lib/data/clinic-truth';


// 2026-04-18 — fontovi usaglašeni sa palmoticeva.com (PalmLondon repo): Outfit za body, Roboto Slab za naslove.
const inter = Outfit({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-body',
  display: 'swap',
});

const headlineFont = Roboto_Slab({
  subsets: ['latin', 'cyrillic'],
  weight: ['400', '700'],
  variable: '--font-headline',
  display: 'swap',
});


const YEARS_OF_EXPERIENCE = getYearsOfExperience();
const APP_NAME = "Palm +";
const APP_TITLE = `Palm + · Ordinacija Palmotićeva — Kalendar ciklusa i nalazi`;
const APP_DESCRIPTION = `Besplatna aplikacija Ginekološke ordinacije Palmotićeva u Beogradu (${YEARS_OF_EXPERIENCE} godina poverenja): pametni kalendar ciklusa bez reklama, PDF nalazi i brzo zakazivanje.`;
const APP_URL = CLINIC_TRUTH.siteUrl;
const OG_IMAGE_URL = `${APP_URL}/images/palm-plus-og-1200x630.jpg`;

// SEO Option 1: Declare this subdomain as the clinic's WebApplication (PWA),
// attributing the MedicalClinic entity to the canonical main website https://www.palmoticeva.com.
const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  "@id": `${APP_URL}/#app`,
  "name": "Palm + · Ginekologija Palmotićeva",
  "alternateName": "Palm +",
  "applicationCategory": "HealthApplication",
  "operatingSystem": "iOS, Android, Web",
  "browserRequirements": "Requires JavaScript",
  "isAccessibleForFree": true,
  "description": APP_DESCRIPTION,
  "url": APP_URL,
  "image": OG_IMAGE_URL,
  "inLanguage": ["sr-Latn", "en", "ru"],
  "offers": {
    "@type": "Offer",
    "price": "0",
    "priceCurrency": "RSD",
  },
  "publisher": {
    "@type": "MedicalClinic",
    "@id": `${CLINIC_TRUTH.mainSiteUrl}/#clinic`,
    "name": "Ginekološka ordinacija Palmotićeva",
    "url": CLINIC_TRUTH.mainSiteUrl,
    "telephone": CLINIC_TRUTH.phones.primaryRaw,
    "email": CLINIC_TRUTH.email,
    "address": {
      "@type": "PostalAddress",
      "streetAddress": CLINIC_TRUTH.address.street,
      "addressLocality": CLINIC_TRUTH.address.city,
      "postalCode": CLINIC_TRUTH.address.postalCode,
      "addressCountry": CLINIC_TRUTH.address.country,
    },
  },
};

function isIndexableAppPath(pathname: string | null): boolean {
  if (process.env.NEXT_PUBLIC_IS_PREVIEW === 'true') return false;
  if (!pathname || pathname === '/') return true;
  const normalized = pathname.replace(/\/+$/, '') || '/';
  return /^\/(se-lat|se|en|ru)(\/(menstrual-calendar|privacy|delete-account))?$/.test(normalized);
}

function RootLayoutContent({ children }: { children: React.ReactNode }) {
  const { language } = useLanguage();
  const pathname = usePathname();
  const canonicalUrl = `${APP_URL}${!pathname || pathname === '/' ? '/se-lat' : pathname}`;
  const shouldIndex = isIndexableAppPath(pathname);
  // 2026-04-18 — favicon sada dolazi iz lokalnog `src/app/favicon.ico` (Next.js App Router auto-pickup), kopiran iz PalmLondon repo-a.
  // Stari Firebase Storage URL ostavljen u istoriji za rollback ako bude trebalo.
  const iconUrl = "/favicon.ico";
  const htmlLang =
    language === 'se-lat'
      ? 'sr-Latn'
      : language === 'se'
      ? 'sr-Cyrl'
      : language === 'en'
      ? 'en'
      : language === 'ru'
      ? 'ru'
      : 'sr-Latn';

  return (
    <html lang={htmlLang} suppressHydrationWarning>
      <head>
        {/* --- CORE METADATA --- */}
        <title>{APP_TITLE}</title>
        <meta name="description" content={APP_DESCRIPTION} />
        <meta name="robots" content={shouldIndex ? "index, follow" : "noindex, follow"} />
        {shouldIndex && <link rel="canonical" href={canonicalUrl} />}

        {/* --- PWA & APP METADATA --- */}
        <meta name="application-name" content={APP_NAME} />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content={APP_NAME} />
        <meta name="format-detection" content="telephone=no" />
        <link rel="manifest" href="/manifest.json" />

        {/* --- FAVICONS & APPLE SPECIFIC ICONS --- */}
        <link rel="icon" type="image/x-icon" href={iconUrl} />
        <link rel="icon" type="image/png" sizes="64x64" href="/favicon.png" />
        <link rel="icon" type="image/png" sizes="192x192" href="/pwa/icon-192x192.png" />
        <link rel="apple-touch-icon" href="/pwa/apple-touch-icon.png" />
        <link rel="apple-touch-icon" sizes="152x152" href="/pwa/icon-152x152.png" />
        <link rel="apple-touch-icon" sizes="167x167" href="/pwa/icon-167x167.png" />
        <link rel="apple-touch-icon" sizes="180x180" href="/pwa/icon-180x180.png" />

        {/* --- SPLASH SCREENS --- */}
        <link rel="apple-touch-startup-image" media="screen and (device-width: 1024px) and (device-height: 1366px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" href="/pwa/splash/apple-splash-2048-2732.png" />
        <link rel="apple-touch-startup-image" media="screen and (device-width: 834px) and (device-height: 1194px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" href="/pwa/splash/apple-splash-1668-2388.png" />
        <link rel="apple-touch-startup-image" media="screen and (device-width: 768px) and (device-height: 1024px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" href="/pwa/splash/apple-splash-1536-2048.png" />
        <link rel="apple-touch-startup-image" media="screen and (device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" href="/pwa/splash/apple-splash-1290-2796.png" />
        <link rel="apple-touch-startup-image" media="screen and (device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" href="/pwa/splash/apple-splash-1179-2556.png" />
        <link rel="apple-touch-startup-image" media="screen and (device-width: 428px) and (device-height: 926px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" href="/pwa/splash/apple-splash-1284-2778.png" />
        <link rel="apple-touch-startup-image" media="screen and (device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" href="/pwa/splash/apple-splash-1170-2532.png" />
        <link rel="apple-touch-startup-image" media="screen and (device-width: 375px) and (device-height: 812px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" href="/pwa/splash/apple-splash-1125-2436.png" />
        <link rel="apple-touch-startup-image" media="screen and (device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" href="/pwa/splash/apple-splash-1242-2688.png" />
        <link rel="apple-touch-startup-image" media="screen and (device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" href="/pwa/splash/apple-splash-828-1792.png" />
        <link rel="apple-touch-startup-image" media="screen and (device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" href="/pwa/splash/apple-splash-750-1334.png" />

        {/* --- THEME & VIEWPORT --- */}
        <meta name="theme-color" content="#003561" />
        <meta name="viewport" content="initial-scale=1, viewport-fit=cover, width=device-width" />

        {/* --- SOCIAL MEDIA & SEO (OPEN GRAPH / TWITTER CARDS) --- */}
        <meta property="og:type" content="website" />
        <meta property="og:url" content={canonicalUrl} />
        <meta property="og:title" content={APP_TITLE} />
        <meta property="og:description" content={APP_DESCRIPTION} />
        <meta property="og:image" content={OG_IMAGE_URL} />
        <meta property="og:image:secure_url" content={OG_IMAGE_URL} />
        <meta property="og:image:type" content="image/jpeg" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />

        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={APP_TITLE} />
        <meta name="twitter:description" content={APP_DESCRIPTION} />
        <meta name="twitter:image" content={OG_IMAGE_URL} />

        {/* --- JSON-LD STRUCTURED DATA --- */}
        <script
          id="json-ld"
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
        />
      </head>
      <body className={cn(
        "theme-london min-h-[100dvh] bg-background text-foreground antialiased",
        inter.variable,
        headlineFont.variable
      )}>
        {/* Temporarily disabled - causing blank logo */}
        {/* <Suspense fallback={<SplashScreen />}> */}
        <UserInteractionHub />
        <PwaInstallToast />
        <Suspense fallback={null}>
          <TourHandler />
        </Suspense>
        <AppStateSynchronizer />
        <AppVersionWatcher />
        {children}
        {/* </Suspense> */}
        <Toaster />
      </body>
    </html>
  );
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <EventBusProvider>
      <AuthProvider>
        <LanguageProvider>
          <RootLayoutContent>{children}</RootLayoutContent>
        </LanguageProvider>
      </AuthProvider>
    </EventBusProvider>
  );
}
