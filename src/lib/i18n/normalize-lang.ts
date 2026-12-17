import type { LanguageCode } from '@/types/content';

export const ACTIVE_LANGUAGES = ['se-lat', 'en', 'ru'] as const;
export type ActiveLanguageCode = (typeof ACTIVE_LANGUAGES)[number];

/**
 * Normalizes any raw locale code into one of the three active app languages (`se-lat`, `en`, `ru`).
 * Legacy Serbian Cyrillic (`se`) and unknown/empty values always map to Serbian Latin (`se-lat`).
 */
export function normalizeActiveLanguage(raw: unknown): ActiveLanguageCode {
  if (typeof raw === 'string') {
    const trimmed = raw.trim().toLowerCase();
    if (trimmed === 'en') return 'en';
    if (trimmed === 'ru') return 'ru';
  }
  return 'se-lat';
}

function normalizeQuerySearch(search: string | null | undefined): string {
  if (!search) return '';
  const trimmed = search.trim();
  if (!trimmed || trimmed === '?') return '';
  const rawQuery = trimmed.startsWith('?') ? trimmed.slice(1) : trimmed;
  const params = new URLSearchParams(rawQuery);
  const serialized = params.toString();
  return serialized ? `?${serialized}` : '';
}

/**
 * Detects `/se` or `/se/...` Cyrillic paths and returns the `/se-lat` redirect target
 * (preserving query parameters), or `null` if no Cyrillic redirect is needed.
 */
export function resolveCyrillicRedirectPath(
  pathname: string,
  search?: string | null
): string | null {
  if (pathname === '/se') {
    return `/se-lat${normalizeQuerySearch(search)}`;
  }
  if (pathname.startsWith('/se/')) {
    return `/se-lat/${pathname.slice(4)}${normalizeQuerySearch(search)}`;
  }
  return null;
}

/**
 * Builds the localized route URL when switching languages while preserving existing query parameters.
 */
export function buildLanguageSwitchUrl(
  pathname: string,
  search: string | null | undefined,
  targetLang: LanguageCode | string
): string {
  const normalizedLang = normalizeActiveLanguage(targetLang);
  const safePath = pathname && pathname.startsWith('/') ? pathname : `/${pathname || ''}`;
  const hasLocalePrefix = /^\/(se-lat|se|en|ru)(?=\/|$)/.test(safePath);

  const nextPathname = hasLocalePrefix
    ? safePath.replace(/^\/(se-lat|se|en|ru)(?=\/|$)/, `/${normalizedLang}`)
    : safePath === '/'
      ? `/${normalizedLang}`
      : `/${normalizedLang}${safePath}`;

  return `${nextPathname}${normalizeQuerySearch(search)}`;
}
