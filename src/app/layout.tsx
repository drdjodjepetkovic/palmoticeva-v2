
"use client";

import './globals.css';
import { usePathname } from 'next/navigation';
import { LanguageProvider, useLanguage } from '@/context/language-context';
import { AuthProvider } from '@/context/auth-context';
import { Toaster } from '@/components/ui/toaster';
import { cn } from '@/lib/utils';
import Script from 'next/script';
import { Outfit, Roboto_Slab, Press_Start_2P } from 'next/font/google';
import { AppStateSynchronizer } from '@/components/app-state-synchronizer';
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

const pressStart2P = Press_Start_2P({
  subsets: ['latin', 'cyrillic'],
  weight: '400',
  variable: '--font-pixel',
  display: 'swap',
});


const YEARS_OF_EXPERIENCE = getYearsOfExperience();
const APP_NAME = "Palm +";
const APP_TITLE = `Ginekologija Palmotićeva | ${YEARS_OF_EXPERIENCE} godina poverenja i savremene nege`;
const APP_DESCRIPTION = "Ginekološka ordinacija Palmotićeva u centru Beograda: pregledi, vođenje trudnoće, histeroskopija, laparoskopija i estetska ginekologija uz savremenu tehnologiju.";
const APP_URL = CLINIC_TRUTH.siteUrl;
const OG_IMAGE_URL = "https://firebasestorage.googleapis.com/v0/b/palmoticeva-portal.firebasestorage.app/o/images%2Fpalmoticeva-cekaonica-mural.png?alt=media";

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "MedicalClinic",
  "@id": `${APP_URL}/#clinic`,
  "name": "Ginekološka ordinacija Palmotićeva",
  "description": APP_DESCRIPTION,
  "url": APP_URL,
  "sameAs": [CLINIC_TRUTH.mainSiteUrl],
  "logo": "https://ginekologija.palmoticeva.com/pwa/icon-512x512.png",
  "image": OG_IMAGE_URL,
  "telephone": [
    CLINIC_TRUTH.phones.primaryRaw,
    CLINIC_TRUTH.phones.altRaw,
  ],
  "email": CLINIC_TRUTH.email,
  "foundingDate": String(CLINIC_TRUTH.foundedYear),
  "address": {
    "@type": "PostalAddress",
    "streetAddress": CLINIC_TRUTH.address.street,
    "addressLocality": CLINIC_TRUTH.address.city,
    "postalCode": CLINIC_TRUTH.address.postalCode,
    "addressCountry": CLINIC_TRUTH.address.country,
  },
  "geo": {
    "@type": "GeoCoordinates",
    "latitude": CLINIC_TRUTH.address.geo.lat,
    "longitude": CLINIC_TRUTH.address.geo.lng,
  },
  "founder": {
    "@type": "Physician",
    "name": CLINIC_TRUTH.doctors[0].fullName,
    "identifier": `LKS ${CLINIC_TRUTH.doctors[0].licenseNumber}`,
  },
  "employee": CLINIC_TRUTH.doctors.map((doc) => ({
    "@type": "Physician",
    "name": doc.fullName,
    "identifier": `LKS ${doc.licenseNumber}`,
  })),
  "openingHoursSpecification": [
    {
      "@type": "OpeningHoursSpecification",
      "dayOfWeek": [
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
        "Friday"
      ],
      "opens": "08:00",
      "closes": "20:00"
    },
    {
      "@type": "OpeningHoursSpecification",
      "dayOfWeek": "Saturday",
      "opens": "08:00",
      "closes": "15:00"
    }
  ],
  "priceRange": "$$$",
  "medicalSpecialty": ["https://schema.org/Gynecologic", "https://schema.org/Obstetric"],
  "availableService": [
    { "@type": "MedicalProcedure", "name": "Histeroskopija" },
    { "@type": "MedicalProcedure", "name": "Laparoskopija" },
    { "@type": "MedicalProcedure", "name": "Labioplastika" },
    { "@type": "MedicalProcedure", "name": "Eksplorativna kiretaža" },
    { "@type": "MedicalProcedure", "name": "Biopsija grlića materice" },
    { "@type": "MedicalTest", "name": "PAPA test" },
    { "@type": "MedicalTest", "name": "Kolposkopija" },
    { "@type": "MedicalTest", "name": "Ultrazvučni pregled" }
  ],
  "isAcceptingNewPatients": true,
  "paymentAccepted": ["Cash"],
  "currenciesAccepted": CLINIC_TRUTH.currenciesAccepted,
  "knowsAbout": ["Women's Health", "Pregnancy", "Menopause", "Infertility"]
};

function RootLayoutContent({ children }: { children: React.ReactNode }) {
  const { language } = useLanguage();
  const pathname = usePathname();
  const canonicalUrl = `${APP_URL}${!pathname || pathname === '/' ? '/se-lat' : pathname}`;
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
        <link rel="canonical" href={canonicalUrl} />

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

        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={APP_TITLE} />
        <meta name="twitter:description" content={APP_DESCRIPTION} />
        <meta name="twitter:image" content={OG_IMAGE_URL} />

        {/* --- JSON-LD STRUCTURED DATA --- */}
        <Script
          id="json-ld"
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
        />
      </head>
      <body className={cn(
        "theme-london min-h-screen bg-background text-foreground antialiased",
        inter.variable,
        headlineFont.variable,
        pressStart2P.variable
      )}>
        {/* Temporarily disabled - causing blank logo */}
        {/* <Suspense fallback={<SplashScreen />}> */}
        <UserInteractionHub />
        <PwaInstallToast />
        <Suspense fallback={null}>
          <TourHandler />
        </Suspense>
        <AppStateSynchronizer />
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
