"use client";

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { ArrowRight, Newspaper, Printer, Search, X } from 'lucide-react';
import { isIosStandalonePwa } from '@/lib/firebase/client';
import { useLanguage } from '@/context/language-context';
import { useAuth } from '@/hooks/use-auth';
import { useContent } from '@/hooks/use-content';
import { Skeleton } from '@/components/ui/skeleton';
import { defaultPricelistData, type Service, type ServiceCategory } from '@/lib/data/pricelist';
import type { LanguageCode } from '@/types/content';

const contentIds = ['pricelistTitle', 'noServicesFound'];

const SHORT_CATEGORY_LABELS: Record<string, Record<LanguageCode, string>> = {
  '1-ginekoski-pregledi': {
    'se-lat': 'Ginekološki pregledi',
    se: 'Гинеколошки прегледи',
    en: 'Gynecology Exams',
    ru: 'Осмотры',
  },
  '2-mikrobioski-brisevi': {
    'se-lat': 'Brisevi i PCR',
    se: 'Брисеви и PCR',
    en: 'Swabs & PCR',
    ru: 'Мазки и ПЦР',
  },
  '3-ultrazvucna-dijagnostika': {
    'se-lat': 'Ultrazvuk',
    se: 'Ултразвук',
    en: 'Ultrasound',
    ru: 'УЗИ',
  },
  '4-vodjenje-trudnoce': {
    'se-lat': 'Trudnoća',
    se: 'Трудноћа',
    en: 'Pregnancy',
    ru: 'Беременность',
  },
  '5-minimalno-invazivne': {
    'se-lat': 'Minimalno invazivne',
    se: 'Минимално инвазивне',
    en: 'Minimally Invasive',
    ru: 'Малые процедуры',
  },
  '6-operativna-ginekologija': {
    'se-lat': 'Operativna',
    se: 'Оперативна',
    en: 'Operative',
    ru: 'Оперативная',
  },
  '7-reproduktivna-medicina': {
    'se-lat': 'Reproduktivna',
    se: 'Репродуктивна',
    en: 'Reproductive',
    ru: 'Репродукция',
  },
  '8-estetska-ginekologija': {
    'se-lat': 'Estetska',
    se: 'Естетска',
    en: 'Aesthetic',
    ru: 'Эстетика',
  },
  examinations_and_consultations: {
    'se-lat': 'Ginekološki pregledi',
    se: 'Гинеколошки прегледи',
    en: 'Gynecology Exams',
    ru: 'Осмотры',
  },
  diagnostics_and_swabs: {
    'se-lat': 'Brisevi i PCR',
    se: 'Брисеви и PCR',
    en: 'Swabs & PCR',
    ru: 'Мазки и ПЦР',
  },
  ultrasound_examinations: {
    'se-lat': 'Ultrazvuk',
    se: 'Ултразвук',
    en: 'Ultrasound',
    ru: 'УЗИ',
  },
  ultrasound_diagnostics: {
    'se-lat': 'Ultrazvuk',
    se: 'Ултразвук',
    en: 'Ultrasound',
    ru: 'УЗИ',
  },
  pregnancy_monitoring: {
    'se-lat': 'Trudnoća',
    se: 'Трудноћа',
    en: 'Pregnancy',
    ru: 'Беременность',
  },
  pregnancy_care: {
    'se-lat': 'Trudnoća',
    se: 'Трудноћа',
    en: 'Pregnancy',
    ru: 'Беременность',
  },
  interventions: {
    'se-lat': 'Operativna',
    se: 'Оперативна',
    en: 'Procedures',
    ru: 'Процедуры',
  },
  aesthetic_gynecology: {
    'se-lat': 'Estetska',
    se: 'Естетска',
    en: 'Aesthetic',
    ru: 'Эстетика',
  },
  assisted_reproduction_and_paternity: {
    'se-lat': 'Reproduktivna',
    se: 'Репродуктивна',
    en: 'Reproductive',
    ru: 'Репродукция',
  },
  other_services: {
    'se-lat': 'Ostale usluge',
    se: 'Остале услуге',
    en: 'Other Services',
    ru: 'Прочее',
  },
};

const COPY: Record<
  LanguageCode,
  {
    title: string;
    subtitle: string;
    printBtn: string;
    searchPlaceholder: string;
    allChip: string;
    noResults: string;
    servicesUnit: string;
    bookDefault: string;
    bookPrefix: string;
    readMore: string;
    cashFootnote: string;
  }
> = {
  'se-lat': {
    title: 'Cenovnik naših usluga',
    subtitle: 'Transparentne cene ginekoloških pregleda, ultrazvuka, dijagnostike i procedura.',
    printBtn: 'Štampaj / Sačuvaj PDF',
    searchPlaceholder: 'Pretražite pregled, bris, ultrazvuk...',
    allChip: 'Sve',
    noResults: 'Nema usluga koje odgovaraju vašoj pretrazi.',
    servicesUnit: 'usluga',
    bookDefault: 'Zakažite termin',
    bookPrefix: 'Zakažite',
    readMore: 'Pročitaj detaljno o proceduri',
    cashFootnote: 'Napomena za nove pacijentkinje: plaćanje u ordinaciji je u gotovini (RSD).',
  },
  se: {
    title: 'Ценовник наших услуга',
    subtitle: 'Транспарентне цене гинеколошких прегледа, ултразвука, дијагностике и процедура.',
    printBtn: 'Штампај / Сачувај ПДФ',
    searchPlaceholder: 'Претражите преглед, брис, ултразвук...',
    allChip: 'Све',
    noResults: 'Нема услуга које одговарају вашој претрази.',
    servicesUnit: 'услуга',
    bookDefault: 'Закажите термин',
    bookPrefix: 'Закажите',
    readMore: 'Прочитај детаљно о процедури',
    cashFootnote: 'Напомена за нове пацијенткиње: плаћање у ординацији је у готовини (РСД).',
  },
  en: {
    title: 'Our Price List',
    subtitle: 'Transparent pricing for gynecological exams, ultrasound, diagnostics, and procedures.',
    printBtn: 'Print / Save PDF',
    searchPlaceholder: 'Search exam, swab, ultrasound...',
    allChip: 'All',
    noResults: 'No services match your search.',
    servicesUnit: 'services',
    bookDefault: 'Book Appointment',
    bookPrefix: 'Book',
    readMore: 'Read more about this procedure',
    cashFootnote: 'Note for new patients: payment at the clinic is in cash (RSD).',
  },
  ru: {
    title: 'Прайс-лист наших услуг',
    subtitle: 'Прозрачные цены на гинекологические осмотры, УЗИ, диагностику и процедуры.',
    printBtn: 'Печать / Сохранить PDF',
    searchPlaceholder: 'Поиск осмотра, мазка, УЗИ...',
    allChip: 'Все',
    noResults: 'Услуги по вашему запросу не найдены.',
    servicesUnit: 'услуг',
    bookDefault: 'Записаться на приём',
    bookPrefix: 'Записаться',
    readMore: 'Подробнее о процедуре',
    cashFootnote: 'Примечание для новых пациенток: оплата в клинике производится наличными (RSD).',
  },
};

function renderFormattedPrice(rawPrice: string) {
  const clean = String(rawPrice || '').trim();
  const withoutCurrency = clean.replace(/\s*RSD$/i, '').trim();
  const hasRsd = /RSD$/i.test(clean);

  if (withoutCurrency.includes('+')) {
    const parts = withoutCurrency.split('+');
    return (
      <>
        {parts[0].trim()}
        {hasRsd && <span className="text-[10px] font-medium opacity-85 ml-1">RSD</span>}
        {' + '}
        <span className="text-[11px] font-normal">{parts.slice(1).join('+').trim()}</span>
      </>
    );
  }

  return (
    <>
      {withoutCurrency}
      {hasRsd && <span className="text-[10px] font-normal opacity-60 ml-1">RSD</span>}
    </>
  );
}

interface PriceTableProps {
  items: Service[];
  language: LanguageCode;
  selectedServiceName: string | null;
  expandedServiceName: string | null;
  onSelect: (service: Service) => void;
  readMoreLabel: string;
}

function PriceTable({
  items,
  language,
  selectedServiceName,
  expandedServiceName,
  onSelect,
  readMoreLabel,
}: PriceTableProps) {
  return (
    <div className="atelier-card overflow-hidden">
      {items.map((service, idx) => {
        const serviceName = service.name[language] || service.name['se-lat'];
        const serviceDesc = service.description?.[language] || service.description?.['se-lat'];
        const displayPrice = service.localizedPrice?.[language] || service.price;
        const isSelected = selectedServiceName === serviceName;
        const isExpanded = expandedServiceName === serviceName;
        const rowBase = idx % 2 === 0 ? 'bg-white' : 'bg-[#f4f6f9]';

        return (
          <div key={`${serviceName}-${idx}`}>
            <button
              type="button"
              onClick={() => onSelect(service)}
              className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-all duration-150 cursor-pointer ${
                isSelected
                  ? 'bg-[#003561] text-white'
                  : `${rowBase} hover:bg-[#003561]/5 text-[var(--color-on-surface)]`
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 transition-colors ${
                  isSelected ? 'bg-[#F2C94C]' : 'bg-[#003561]/35'
                }`}
              />
              <span
                className={`flex-1 min-w-0 text-[13px] md:text-[14px] leading-snug break-words ${
                  isSelected ? 'font-semibold text-white' : 'font-medium text-[var(--color-on-surface)]'
                }`}
              >
                {serviceName}
              </span>
              <span
                className={`text-[13px] md:text-[14px] font-semibold shrink-0 whitespace-nowrap text-right ${
                  isSelected ? 'text-white' : 'text-[#003561]'
                }`}
              >
                {renderFormattedPrice(displayPrice)}
              </span>
            </button>

            {(isExpanded || serviceDesc) && (
              <div
                className={`px-5 pb-3 pt-2 border-l-4 border-[#00A3AD] bg-[#f0f7fa]/85 ${
                  isExpanded ? 'block' : 'hidden md:hidden print:block'
                }`}
              >
                {serviceDesc && (
                  <p className="text-[12px] text-[var(--color-on-surface-variant)] leading-relaxed">
                    {serviceDesc}
                  </p>
                )}
                {service.slug && isExpanded && (
                  <Link
                    href={`/${language}/articles/${service.slug}`}
                    className="inline-flex items-center gap-1.5 mt-2 text-xs font-semibold text-[#007A82] hover:text-[#002C51] underline underline-offset-2 print:hidden"
                  >
                    <Newspaper className="h-3.5 w-3.5" />
                    <span>{readMoreLabel}</span>
                  </Link>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function PricelistPage() {
  const { language } = useLanguage();
  const { role } = useAuth();
  const { content } = useContent(contentIds);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState<string | null>(null);
  const [selectedService, setSelectedService] = useState<Service | null>(null);
  const [expandedServiceName, setExpandedServiceName] = useState<string | null>(null);
  const [allCategories, setAllCategories] = useState<ServiceCategory[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const langKey: LanguageCode = language in COPY ? language : 'se-lat';
  const copy = COPY[langKey];
  const titleText = content['pricelistTitle'] || copy.title;
  const showCashFootnote = role !== 'verified' && role !== 'admin';

  const fetchContent = useCallback(async () => {
    setIsLoading(true);
    try {
      const response = await fetch('/api/pricelist');
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      const categories: ServiceCategory[] =
        Array.isArray(data?.categories) && data.categories.length > 0
          ? data.categories
          : defaultPricelistData.categories;
      setAllCategories(categories);
    } catch (error) {
      console.error('Error fetching pricelist content:', error);
      setAllCategories(defaultPricelistData.categories);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchContent();
  }, [fetchContent]);

  const totalServicesCount = useMemo(
    () => allCategories.reduce((acc, cat) => acc + cat.services.length, 0),
    [allCategories]
  );

  const handleSelectAll = () => {
    setActiveTab(null);
    setSearchTerm('');
    setSelectedService(null);
    setExpandedServiceName(null);
  };

  const handleTabClick = (key: string) => {
    setSearchTerm('');
    setActiveTab((prev) => (prev === key ? null : key));
    setSelectedService(null);
    setExpandedServiceName(null);
  };

  const handleServiceSelect = (service: Service) => {
    const name = service.name[language] || service.name['se-lat'];
    if (expandedServiceName === name) {
      setExpandedServiceName(null);
      setSelectedService(null);
    } else {
      setExpandedServiceName(name);
      setSelectedService(service);
    }
  };

  const query = searchTerm.trim().toLowerCase();
  const isSearching = query.length > 0;

  const filteredCategories = isSearching
    ? allCategories
        .map((cat) => ({
          ...cat,
          services: cat.services.filter((service) => {
            const nameMatch = (service.name[language] || service.name['se-lat'])
              ?.toLowerCase()
              .includes(query);
            const catMatch = (cat.category_name[language] || cat.category_name['se-lat'])
              ?.toLowerCase()
              .includes(query);
            const descMatch = (service.description?.[language] || service.description?.['se-lat'])
              ?.toLowerCase()
              .includes(query);
            return Boolean(nameMatch || catMatch || descMatch);
          }),
        }))
        .filter((cat) => cat.services.length > 0)
    : activeTab
    ? allCategories.filter((cat) => cat.category_key === activeTab)
    : allCategories;

  const selectedName = selectedService
    ? selectedService.name[language] || selectedService.name['se-lat']
    : null;
  const ctaText = selectedName ? `${copy.bookPrefix}: ${selectedName}` : copy.bookDefault;
  const ctaHref = selectedName
    ? `/${language}/appointments?usluga=${encodeURIComponent(selectedName)}`
    : `/${language}/appointments`;

  return (
    <div className="min-h-screen pb-24">
      {/* ── Compact London Hero (only Print/PDF button, no cash pill) ── */}
      <section className="atelier-hero py-4 md:py-6">
        <div className="container mx-auto px-4 md:px-6 max-w-4xl text-center relative z-10">
          <h1 className="text-[clamp(1.45rem,3.4vw,2.2rem)] font-headline font-normal text-white tracking-tight leading-[1.15]">
            {titleText}
          </h1>
          <p className="text-white/80 text-xs sm:text-sm mt-1.5 max-w-2xl mx-auto">
            {copy.subtitle}
          </p>
          <div className="mt-3 flex items-center justify-center print:hidden">
            <button
              type="button"
              onClick={async () => {
                if (
                  isIosStandalonePwa() &&
                  typeof navigator !== 'undefined' &&
                  typeof navigator.share === 'function'
                ) {
                  try {
                    const localizedMainPricelistUrl =
                      language === 'en'
                        ? 'https://www.palmoticeva.com/en/cenovnik'
                        : language === 'ru'
                        ? 'https://www.palmoticeva.com/ru/cenovnik'
                        : 'https://www.palmoticeva.com/cenovnik';
                    await navigator.share({
                      title: titleText,
                      url: localizedMainPricelistUrl,
                    });
                    return;
                  } catch (err: unknown) {
                    if (err instanceof Error && err.name === 'AbortError') return;
                  }
                }
                window.print();
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-white text-[#003561] hover:bg-[#EAF3F8] px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer shadow-sm"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>{copy.printBtn}</span>
            </button>
          </div>
        </div>
      </section>

      <div className="container mx-auto px-4 md:px-6 max-w-4xl pt-4 pb-8 md:py-6">
        {/* ── 1) Search Input Right at the Top (16px to avoid iOS zoom) ── */}
        <div className="relative mb-3 print:hidden">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#003561]/45 pointer-events-none" />
          <label htmlFor="pricelist-search" className="sr-only">
            {copy.searchPlaceholder}
          </label>
          <input
            id="pricelist-search"
            name="pricelist-search"
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              if (e.target.value.trim()) setActiveTab(null);
            }}
            placeholder={copy.searchPlaceholder}
            className="w-full h-[46px] pl-10 pr-10 rounded-xl bg-white text-[var(--color-on-surface)] text-[16px] placeholder:text-[#4a5b6d]/70 border border-[#DCE6F0] focus:border-[#003561] focus:ring-2 focus:ring-[#003561]/15 focus:outline-none transition-all shadow-sm"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center rounded-full bg-[#003561]/10 hover:bg-[#003561]/20 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5 text-[#003561]" />
            </button>
          )}
        </div>

        {/* ── 2) Compact Category Chips (horizontal scroll on mobile, wrap on desktop) ── */}
        {!isLoading && allCategories.length > 0 && (
          <div className="mb-4 print:hidden">
            <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                aria-pressed={!activeTab && !isSearching}
                onClick={handleSelectAll}
                className={`h-[38px] px-3.5 rounded-full text-xs font-semibold shrink-0 inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap border ${
                  !activeTab && !isSearching
                    ? 'bg-[#003561] text-white border-[#003561] shadow-sm'
                    : 'bg-white text-[#003561] border-[#DCE6F0] hover:border-[#003561]/35 hover:bg-[#F2F6FA]'
                }`}
              >
                {!activeTab && !isSearching && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#F2C94C] shrink-0" aria-hidden="true" />
                )}
                <span>
                  {copy.allChip} ({totalServicesCount})
                </span>
              </button>

              {allCategories.map((cat) => {
                const isActive = activeTab === cat.category_key && !isSearching;
                const chipLabel =
                  SHORT_CATEGORY_LABELS[cat.category_key]?.[langKey] ||
                  cat.category_name[language] ||
                  cat.category_name['se-lat'];

                return (
                  <button
                    key={cat.category_key}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => handleTabClick(cat.category_key)}
                    className={`h-[38px] px-3.5 rounded-full text-xs font-semibold shrink-0 inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap border ${
                      isActive
                        ? 'bg-[#003561] text-white border-[#003561] shadow-sm'
                        : 'bg-white text-[#003561] border-[#DCE6F0] hover:border-[#003561]/35 hover:bg-[#F2F6FA]'
                    }`}
                  >
                    {isActive && (
                      <span className="w-1.5 h-1.5 rounded-full bg-[#F2C94C] shrink-0" aria-hidden="true" />
                    )}
                    <span>{chipLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ── 3) Service Prices Immediately Visible Above the Fold ──── */}
        {isLoading ? (
          <div className="space-y-5">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="atelier-card p-5 space-y-3">
                <Skeleton className="h-5 w-1/3" />
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
              </div>
            ))}
          </div>
        ) : isSearching && filteredCategories.length === 0 ? (
          <p className="text-center py-14 text-[var(--color-on-surface-variant)] text-sm">
            {content['noServicesFound'] || copy.noResults}
          </p>
        ) : (
          <div className="space-y-5">
            {filteredCategories.map((cat) => {
              const catName = cat.category_name[language] || cat.category_name['se-lat'];
              const catDesc = cat.description?.[language] || cat.description?.['se-lat'];
              return (
                <section key={cat.category_key}>
                  <div className="mb-2 px-1">
                    <h2 className="text-xs font-bold uppercase tracking-widest text-[#003561] font-body">
                      {catName}
                      <span className="text-[var(--color-on-surface-variant)]/85 font-normal normal-case tracking-normal ml-2">
                        — {cat.services.length} {copy.servicesUnit}
                      </span>
                    </h2>
                    {activeTab === cat.category_key && catDesc && (
                      <p className="text-xs text-[#4a5b6d] mt-0.5 leading-snug">{catDesc}</p>
                    )}
                  </div>
                  <PriceTable
                    items={cat.services}
                    language={language}
                    selectedServiceName={selectedName}
                    expandedServiceName={expandedServiceName}
                    onSelect={handleServiceSelect}
                    readMoreLabel={copy.readMore}
                  />
                </section>
              );
            })}
          </div>
        )}

        {/* ── Dynamic Appointment CTA ───────────────────────────────── */}
        <div className="mt-8 text-center print:hidden">
          <Link
            href={ctaHref}
            className={`inline-flex items-center gap-3 px-6 md:px-8 py-3.5 md:py-4 bg-[#003561] hover:bg-[#004980] text-white font-semibold text-sm md:text-[15px] rounded-xl transition-all duration-300 shadow-atelier hover:shadow-atelier-hover no-underline group max-w-full ${
              selectedName
                ? 'ring-2 ring-[#F2C94C] ring-offset-2 ring-offset-background'
                : ''
            }`}
          >
            <span className="truncate">{ctaText}</span>
            <ArrowRight className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform" />
          </Link>
        </div>

        {/* ── Discreet 1-line cash footnote ONLY for non-verified users ── */}
        {showCashFootnote && (
          <p className="mt-6 text-xs text-slate-400 text-center max-w-lg mx-auto">
            {copy.cashFootnote}
          </p>
        )}
      </div>
    </div>
  );
}
