import { NextResponse, type NextRequest } from 'next/server';

const supportedLangs = ['en', 'se', 'ru', 'se-lat'];
const defaultLang = 'se-lat';

function detectPreferredLang(acceptLanguageHeader: string | null): string {
  if (!acceptLanguageHeader) return defaultLang;

  const locales = acceptLanguageHeader
    .split(',')
    .map((part) => part.split(';')[0]?.trim().toLowerCase() || '')
    .filter(Boolean);

  for (const loc of locales) {
    if (loc.startsWith('sr') || loc.startsWith('hr') || loc.startsWith('bs') || loc.startsWith('sh')) {
      return 'se-lat';
    }
    if (loc.startsWith('ru')) {
      return 'ru';
    }
    if (loc.startsWith('en')) {
      return 'en';
    }
  }

  return defaultLang;
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const public_files = [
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
