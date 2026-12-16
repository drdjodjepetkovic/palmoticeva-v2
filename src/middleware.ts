import { NextResponse, type NextRequest } from 'next/server';

const supportedLangs = ['en', 'se', 'ru', 'se-lat'];
const defaultLang = 'se-lat';

function detectPreferredLang(acceptLanguageHeader: string | null): string {
  if (!acceptLanguageHeader) return defaultLang;

  const locales = acceptLanguageHeader
    .split(',')
    .map((part) => part.split(';')[0]?.trim().toLowerCase() || '')
    .filter(Boolean);

  // Default to Serbian Latin (`se-lat`) even on phones whose OS UI is set to English (`en-US`),
  // since Palm + serves Belgrade patients first and offers a 1-tap Srpski | English | Русский
  // switcher right on the onboarding header. Auto-select Russian only when `ru` is primary.
  const primary = locales[0] || '';
  if (primary.startsWith('ru')) {
    return 'ru';
  }

  return defaultLang;
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const public_files = [
    '/.well-known/',
    '/offline.html',
    '/firebase-messaging-sw.js',
    '/sw.js',
    '/manifest.json',
    '/favicon.ico',
    '/favicon.png',
    '/images/',
    '/pwa/',
    '/page-headers/',
    '/mascot/',
  ];

  const isPublicFile = public_files.some((file) => pathname.startsWith(file)) || pathname.includes('workbox-');

  if (
    pathname === '/preuzmi' ||
    pathname.startsWith('/preuzmi/') ||
    pathname.startsWith('/api/') ||
    pathname.startsWith('/__/') ||
    pathname.startsWith('/monitoring') ||
    pathname.startsWith('/_next/') ||
    isPublicFile
  ) {
    return NextResponse.next();
  }

  const pathnameHasLang = supportedLangs.some(
    (lang) => pathname.startsWith(`/${lang}/`) || pathname === `/${lang}`
  );

  if (pathnameHasLang) {
    return NextResponse.next();
  }

  const cookieLang = request.cookies.get('palm_lang')?.value;
  const detectedLang =
    cookieLang && supportedLangs.includes(cookieLang)
      ? cookieLang
      : detectPreferredLang(request.headers.get('accept-language'));
  request.nextUrl.pathname = pathname === '/' ? `/${detectedLang}` : `/${detectedLang}${pathname}`;
  return NextResponse.redirect(request.nextUrl);
}

export const config = {
  matcher: [
    '/((?!api|__|monitoring|_next/static|_next/image|favicon.ico|.*\\..*).*)',
  ],
};
