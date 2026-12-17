import { CLINIC_TRUTH, getYearsOfExperience } from '@/lib/data/clinic-truth';
import { normalizeActiveLanguage, type ActiveLanguageCode } from '@/lib/i18n/normalize-lang';

export interface LocalizedSeoMetadata {
  lang: ActiveLanguageCode;
  htmlLang: 'sr-Latn' | 'en' | 'ru';
  ogLocale: 'sr_RS' | 'en_US' | 'ru_RU';
  title: string;
  description: string;
  shouldIndex: boolean;
  canonicalUrl: string;
  alternates: {
    'sr-Latn': string;
    en: string;
    ru: string;
    'x-default': string;
  };
}

const SUBPAGE_TITLES: Record<string, Record<ActiveLanguageCode, string>> = {
  '/menstrual-calendar': {
    'se-lat': 'Kalendar ciklusa · Palm + · Ordinacija Palmotićeva',
    en: 'Menstrual Cycle Calendar · Palm + · Palmotićeva Clinic',
    ru: 'Календарь менструального цикла · Palm + · Клиника «Палмотичева»',
  },
  '/pricelist': {
    'se-lat': 'Cenovnik usluga · Palm + · Ordinacija Palmotićeva',
    en: 'Price List · Palm + · Palmotićeva Clinic Belgrade',
    ru: 'Прайс-лист услуг · Palm + · Клиника «Палмотичева»',
  },
  '/appointments': {
    'se-lat': 'Zakazivanje termina · Palm + · Ordinacija Palmotićeva',
    en: 'Book an Appointment · Palm + · Palmotićeva Clinic',
    ru: 'Запись на прием · Palm + · Клиника «Палмотичева»',
  },
  '/promotions': {
    'se-lat': 'Akcije i specijalne ponude · Palm + · Ordinacija Palmotićeva',
    en: 'Promotions & Special Offers · Palm + · Palmotićeva Clinic',
    ru: 'Акции и специальные предложения · Palm + · Клиника «Палмотичева»',
  },
  '/articles': {
    'se-lat': 'Zdravstveni vodiči · Palm + · Ordinacija Palmotićeva',
    en: 'Health Guides · Palm + · Palmotićeva Clinic',
    ru: 'Медицинские статьи · Palm + · Клиника «Палмотичева»',
  },
  '/priprema': {
    'se-lat': 'Priprema za pregled · Palm + · Ordinacija Palmotićeva',
    en: 'Exam Preparation · Palm + · Palmotićeva Clinic',
    ru: 'Подготовка к осмотру · Palm + · Клиника «Палмотичева»',
  },
  '/about': {
    'se-lat': 'O ordinaciji i lekarima · Palm + · Ordinacija Palmotićeva',
    en: 'About Our Doctors · Palm + · Palmotićeva Clinic',
    ru: 'О клинике и врачах · Palm + · Клиника «Палмотичева»',
  },
  '/faq': {
    'se-lat': 'Najčešća pitanja · Palm + · Ordinacija Palmotićeva',
    en: 'Frequently Asked Questions · Palm + · Palmotićeva Clinic',
    ru: 'Часто задаваемые вопросы · Palm + · Клиника «Палмотичева»',
  },
  '/privacy': {
    'se-lat': 'Politika privatnosti · Palm + · Ordinacija Palmotićeva',
    en: 'Privacy Policy · Palm + · Palmotićeva Clinic',
    ru: 'Политика конфиденциальности · Palm + · Клиника «Палмотичева»',
  },
  '/delete-account': {
    'se-lat': 'Brisanje naloga · Palm + · Ordinacija Palmotićeva',
    en: 'Delete Account · Palm + · Palmotićeva Clinic',
    ru: 'Удаление аккаунта · Palm + · Клиника «Палмотичева»',
  },
};

export function isIndexableAppPath(pathname: string | null | undefined, isPreview = false): boolean {
  if (isPreview) return false;
  if (!pathname || pathname === '/') return true;
  const normalized = pathname.replace(/\/+$/, '') || '/';
  return /^\/(se-lat|en|ru)(\/(menstrual-calendar|privacy|delete-account))?$/.test(normalized);
}

export function buildLocalizedSeoMeta(params: {
  pathname: string | null | undefined;
  language?: string | null;
  siteUrl?: string;
  isPreview?: boolean;
  yearsOfExperience?: number;
}): LocalizedSeoMetadata {
  const baseUrl = (params.siteUrl || CLINIC_TRUTH.siteUrl).replace(/\/+$/, '');
  const years = params.yearsOfExperience ?? getYearsOfExperience();
  const rawPath = (params.pathname || '/').replace(/\/+$/, '') || '/';

  const pathMatch = rawPath.match(/^\/(se-lat|se|en|ru)(\/.*)?$/);
  const derivedLang = pathMatch
    ? normalizeActiveLanguage(pathMatch[1])
    : normalizeActiveLanguage(params.language);
  const subPath = pathMatch ? pathMatch[2] || '' : rawPath === '/' ? '' : rawPath;

  const baseCopy: Record<
    ActiveLanguageCode,
    {
      htmlLang: 'sr-Latn' | 'en' | 'ru';
      ogLocale: 'sr_RS' | 'en_US' | 'ru_RU';
      title: string;
      description: string;
    }
  > = {
    'se-lat': {
      htmlLang: 'sr-Latn',
      ogLocale: 'sr_RS',
      title: 'Palm + · Ordinacija Palmotićeva — Kalendar ciklusa i nalazi',
      description: `Besplatna aplikacija Ginekološke ordinacije Palmotićeva u Beogradu (${years} godina poverenja): pametni kalendar ciklusa bez reklama, PDF nalazi i brzo zakazivanje.`,
    },
    en: {
      htmlLang: 'en',
      ogLocale: 'en_US',
      title: 'Palm + · Palmotićeva Clinic Belgrade — Cycle Calendar & Medical Results',
      description: `Free women's health app by Palmotićeva Gynecology Clinic in Belgrade (${years} years of trust): ad-free menstrual cycle calendar, PDF medical reports, and online booking.`,
    },
    ru: {
      htmlLang: 'ru',
      ogLocale: 'ru_RU',
      title: 'Palm + · Клиника «Палмотичева» Белград — Календарь цикла и анализы',
      description: `Бесплатное приложение гинекологической клиники «Палмотичева» в Белграде (${years} лет доверия): календарь цикла без рекламы, PDF-анализы и онлайн-запись.`,
    },
  };

  const selected = baseCopy[derivedLang];
  const subpageTitle = subPath ? SUBPAGE_TITLES[subPath]?.[derivedLang] : undefined;
  const canonicalPath = `/${derivedLang}${subPath}`;
  const isLegacyCyrillicPath = rawPath === '/se' || rawPath.startsWith('/se/');
  const shouldIndex = isLegacyCyrillicPath
    ? false
    : isIndexableAppPath(canonicalPath, Boolean(params.isPreview));

  return {
    lang: derivedLang,
    htmlLang: selected.htmlLang,
    ogLocale: selected.ogLocale,
    title: subpageTitle || selected.title,
    description: selected.description,
    shouldIndex,
    canonicalUrl: `${baseUrl}${canonicalPath}`,
    alternates: {
      'sr-Latn': `${baseUrl}/se-lat${subPath}`,
      en: `${baseUrl}/en${subPath}`,
      ru: `${baseUrl}/ru${subPath}`,
      'x-default': `${baseUrl}/se-lat${subPath}`,
    },
  };
}
