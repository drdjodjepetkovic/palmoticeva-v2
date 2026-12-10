"use client";

import React, { useState, useEffect, useCallback } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { isIosStandalonePwa } from '@/lib/firebase/client';
import { useLanguage } from '@/context/language-context';
import { useContent } from '@/hooks/use-content';
import { Skeleton } from '@/components/ui/skeleton';
import { defaultPricelistData, type Service, type ServiceCategory } from '@/lib/data/pricelist';
import type { LanguageCode } from '@/types/content';
import * as LucideIcons from 'lucide-react';

const contentIds = [
  'pricelistTitle',
  'downloadPricelist',
  'searchServices',
  'noServicesFound',
];

const FALLBACK_IMAGES: Record<string, string> = {
  '1-ginekoski-pregledi': '/pricelist/cat-pregledi.webp',
  '2-mikrobioski-brisevi': '/pricelist/cat-dijagnostika.webp',
  '3-ultrazvucna-dijagnostika': '/pricelist/cat-ultrazvuk.webp',
  '4-vodjenje-trudnoce': '/pricelist/cat-trudnoca.webp',
  '5-minimalno-invazivne': '/pricelist/cat-intervencije.webp',
  '6-operativna-ginekologija': '/pricelist/cat-intervencije-anest.webp',
  '7-reproduktivna-medicina': '/pricelist/cat-sterilitet.webp',
  '8-estetska-ginekologija': '/pricelist/cat-estetska.webp',
  examinations_and_consultations: '/pricelist/cat-pregledi.webp',
  diagnostics_and_swabs: '/pricelist/cat-dijagnostika.webp',
  ultrasound_diagnostics: '/pricelist/cat-ultrazvuk.webp',
  pregnancy_care: '/pricelist/cat-trudnoca.webp',
  interventions: '/pricelist/cat-intervencije.webp',
  aesthetic_gynecology: '/pricelist/cat-estetska.webp',
};

const COPY: Record<
  LanguageCode,
  {
    title: string;
    subtitle: string;
    printBtn: string;
    searchPlaceholder: string;
    noResults: string;
    showAll: string;
    servicesUnit: string;
    bookDefault: string;
    bookPrefix: string;
    paymentNotice: string;
    readMore: string;
    cashBadge: string;
  }
> = {
  'se-lat': {
    title: 'Cenovnik Usluga',
    subtitle: 'Transparentne cene ginekoloških pregleda, ultrazvuka, dijagnostike i procedura.',
    printBtn: 'Štampaj / Sačuvaj PDF',
    searchPlaceholder: 'Pretražite usluge...',
    noResults: 'Nema usluga koje odgovaraju vašoj pretrazi.',
    showAll: 'Prikaži sve kategorije',
    servicesUnit: 'usluga',
    bookDefault: 'Zakažite termin',
    bookPrefix: 'Zakažite',
    paymentNotice:
      'Plaćanje se vrši isključivo u gotovini (RSD). Cenovnik se automatski usklađuje sa zvaničnim cenovnikom na palmoticeva.com.',
    readMore: 'Pročitaj detaljno o proceduri',
    cashBadge: 'Isključivo gotovina (RSD)',
  },
  se: {
    title: 'Ценовник Услуга',
    subtitle: 'Транспарентне цене гинеколошких прегледа, ултразвука, дијагностике и процедура.',
    printBtn: 'Штампај / Сачувај ПДФ',
    searchPlaceholder: 'Претражите услуге...',
    noResults: 'Нема услуга које одговарају вашој претрази.',
    showAll: 'Прикажи све категорије',
    servicesUnit: 'услуга',
    bookDefault: 'Закажите термин',
    bookPrefix: 'Закажите',
    paymentNotice:
      'Плаћање се врши искључиво у готовини (РСД). Ценовник се аутоматски усклађује са званичним ценовником на palmoticeva.com.',
    readMore: 'Прочитај детаљно о процедури',
    cashBadge: 'Искључиво готовина (РСД)',
  },
  en: {
    title: 'Price List',
    subtitle: 'Transparent pricing for gynecological exams, ultrasound, diagnostics, and procedures.',
    printBtn: 'Print / Save PDF',
    searchPlaceholder: 'Search services...',
    noResults: 'No services match your search.',
    showAll: 'Show all categories',
    servicesUnit: 'services',
    bookDefault: 'Book Appointment',
    bookPrefix: 'Book',
    paymentNotice:
      'Cash payment only (RSD). Prices are synced automatically with the official pricelist on palmoticeva.com.',
    readMore: 'Read more about this procedure',
    cashBadge: 'Cash only (RSD)',
  },
  ru: {
    title: 'Прайс-лист услуг',
    subtitle: 'Прозрачные цены на гинекологические осмотры, УЗИ, диагностику и процедуры.',
    printBtn: 'Печать / Сохранить PDF',
    searchPlaceholder: 'Поиск услуг...',
    noResults: 'Услуги по вашему запросу не найдены.',
    showAll: 'Показать все категории',
    servicesUnit: 'услуг',
    bookDefault: 'Записаться на приём',
    bookPrefix: 'Записаться',
    paymentNotice:
      'Оплата только наличными (RSD). Цены автоматически синхронизируются с официальным прайс-листом на palmoticeva.com.',
    readMore: 'Подробнее о процедуре',
    cashBadge: 'Только наличные (RSD)',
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
              className={`w-full flex items-center gap-3 px-4 py-3.5 text-left transition-all duration-150 cursor-pointer ${
                isSelected
                  ? 'bg-[#00284a] text-white'
                  : `${rowBase} hover:bg-[#00284a]/5 text-[var(--color-on-surface)]`
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 transition-colors ${
                  isSelected ? 'bg-[#00A3AD]' : 'bg-[#00284a]/40'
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
                  isSelected ? 'text-white' : 'text-[var(--color-on-surface)]'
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
                    <LucideIcons.Newspaper className="h-3.5 w-3.5" />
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

  const handleTabClick = (key: string) => {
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

  const selectedCategoryObj =
    activeTab && !isSearching
      ? allCategories.find((c) => c.category_key === activeTab)
      : undefined;

  return (
    <div className="min-h-screen pb-24">
      {/* ── Clinical Atelier Compact Hero ───────────────────────────── */}
      <section className="atelier-hero py-6 md:py-8">
        <div className="container mx-auto px-4 md:px-6 max-w-5xl text-center relative z-10">
          <h1 className="text-[clamp(1.6rem,3.5vw,2.4rem)] font-headline font-normal text-white tracking-tight leading-[1.15]">
            {titleText}
          </h1>
          <p className="text-white/80 text-xs sm:text-sm mt-2 max-w-2xl mx-auto">
            {copy.subtitle}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5 print:hidden">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 backdrop-blur-sm px-3 py-1.5 text-xs font-medium text-white/95">
              <LucideIcons.Banknote className="h-3.5 w-3.5 text-[#99CCCF]" />
              {copy.cashBadge}
            </span>
            <button
              type="button"
              onClick={async () => {
                if (isIosStandalonePwa() && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
                  try {
                    await navigator.share({
                      title: titleText,
                      url: 'https://www.palmoticeva.com/cenovnik',
                    });
                    return;
                  } catch (err: any) {
                    if (err?.name === 'AbortError') return;
                  }
                }
                window.print();
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-white text-[#00284a] hover:bg-[#deeaf5] px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer shadow-sm"
            >
              <LucideIcons.Printer className="h-3.5 w-3.5" />
              <span>{copy.printBtn}</span>
            </button>
          </div>
        </div>
      </section>

      <div className="container mx-auto px-4 md:px-6 max-w-5xl py-6 md:py-8">
        {/* ── 8 Visual Category Filter Cards (PalmLondon Pattern) ───── */}
        {!isLoading && allCategories.length > 0 && (
          <div className="print:hidden">
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
              {allCategories.map((cat) => {
                const isActive = activeTab === cat.category_key;
                const catName = cat.category_name[language] || cat.category_name['se-lat'];
                const catImage =
                  cat.image || FALLBACK_IMAGES[cat.category_key] || '/pricelist/cat-pregledi.webp';
                const catDesc = cat.description?.[language] || cat.description?.['se-lat'];

                return (
                  <button
                    key={cat.category_key}
                    type="button"
                    onClick={() => handleTabClick(cat.category_key)}
                    className={`relative overflow-hidden rounded-xl transition-all duration-300 group cursor-pointer h-[84px] md:h-auto md:aspect-square ${
                      isActive
                        ? 'ring-2 ring-[#00284a] ring-offset-2 ring-offset-background shadow-lg'
                        : 'hover:shadow-[var(--shadow-atelier-hover)]'
                    }`}
                  >
                    <Image
                      src={catImage}
                      alt={catName}
                      fill
                      sizes="(max-width: 768px) 50vw, 150px"
                      className={`object-cover transition-transform duration-500 ${
                        isActive ? 'scale-105' : 'group-hover:scale-110'
                      }`}
                    />
                    <div
                      className={`absolute inset-0 transition-opacity duration-300 ${
                        isActive ? 'bg-[#00284a]/65' : 'bg-black/50 group-hover:bg-black/60'
                      }`}
                    />
                    <div className="absolute inset-0 flex flex-col items-center justify-center p-2 text-center">
                      <span className="text-[11px] font-bold leading-tight tracking-tight text-white drop-shadow uppercase">
                        {catName}
                      </span>
                      {isActive && catDesc && (
                        <span className="text-[9px] text-white/85 mt-1 leading-tight line-clamp-2 px-1 hidden md:block">
                          {catDesc}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {activeTab && !isSearching && (
              <div className="mt-4 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab(null);
                    setSelectedService(null);
                    setExpandedServiceName(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#00284a] bg-white hover:bg-[#00284a] hover:text-white rounded-full shadow-atelier transition-all duration-200 cursor-pointer"
                >
                  <LucideIcons.X className="w-3.5 h-3.5" />
                  <span>{copy.showAll}</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* ── Search Bar ────────────────────────────────────────────── */}
        <div className="relative max-w-[520px] mx-auto mt-5 mb-6 print:hidden">
          <LucideIcons.Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#00284a]/45 pointer-events-none" />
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
            placeholder={content['searchServices'] || copy.searchPlaceholder}
            className="w-full h-[48px] pl-11 pr-10 rounded-xl bg-[#f0f7fa] text-[var(--color-on-surface)] text-base md:text-sm placeholder:text-[var(--color-on-surface-variant)]/75 border-2 border-[#00284a]/20 focus:border-[#00284a] focus:ring-2 focus:ring-[#00284a]/15 focus:outline-none transition-all shadow-sm"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center rounded-full bg-[#00284a]/10 hover:bg-[#00284a]/20 transition-colors cursor-pointer"
            >
              <LucideIcons.X className="w-3.5 h-3.5 text-[#00284a]" />
            </button>
          )}
        </div>

        {/* ── Payment & Live-Sync Notice ────────────────────────────── */}
        <div className="max-w-3xl mx-auto mb-6 rounded-xl bg-white/85 px-4 py-3 text-xs sm:text-sm text-[var(--color-on-surface-variant)] shadow-atelier flex items-start gap-2.5">
          <LucideIcons.Info className="h-4 w-4 text-[#00A3AD] shrink-0 mt-0.5" />
          <p className="leading-snug">{copy.paymentNotice}</p>
        </div>

        {/* ── Service Listings ──────────────────────────────────────── */}
        {isLoading ? (
          <div className="space-y-6 max-w-4xl mx-auto">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="atelier-card p-6 space-y-4">
                <Skeleton className="h-6 w-1/2" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ))}
          </div>
        ) : isSearching && filteredCategories.length === 0 ? (
          <p className="text-center py-16 text-[var(--color-on-surface-variant)] text-sm">
            {content['noServicesFound'] || copy.noResults}
          </p>
        ) : selectedCategoryObj ? (
          <div>
            {/* Mobile: Table directly */}
            <div className="md:hidden mb-4">
              <p className="text-[11px] font-bold uppercase tracking-widest text-[#00284a] mb-2 px-1">
                {selectedCategoryObj.category_name[language] ||
                  selectedCategoryObj.category_name['se-lat']}
                <span className="text-[var(--color-on-surface-variant)]/85 font-normal normal-case tracking-normal ml-2">
                  — {selectedCategoryObj.services.length} {copy.servicesUnit}
                </span>
              </p>
              <PriceTable
                items={selectedCategoryObj.services}
                language={language}
                selectedServiceName={selectedName}
                expandedServiceName={expandedServiceName}
                onSelect={handleServiceSelect}
                readMoreLabel={copy.readMore}
              />
            </div>

            {/* Desktop: Left photo card + Right alternating table */}
            <div className="hidden md:grid md:grid-cols-[260px_1fr] lg:grid-cols-[310px_1fr] gap-6 items-start">
              <div className="relative w-full aspect-[3/4] rounded-2xl overflow-hidden sticky top-24 shadow-atelier">
                <Image
                  src={
                    selectedCategoryObj.image ||
                    FALLBACK_IMAGES[selectedCategoryObj.category_key] ||
                    '/pricelist/cat-pregledi.webp'
                  }
                  alt={
                    selectedCategoryObj.category_name[language] ||
                    selectedCategoryObj.category_name['se-lat']
                  }
                  fill
                  sizes="310px"
                  className="object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-5">
                  <h2 className="text-white font-headline font-bold text-lg leading-tight">
                    {selectedCategoryObj.category_name[language] ||
                      selectedCategoryObj.category_name['se-lat']}
                  </h2>
                  {(selectedCategoryObj.description?.[language] ||
                    selectedCategoryObj.description?.['se-lat']) && (
                    <p className="text-white/80 text-xs mt-1.5 leading-relaxed">
                      {selectedCategoryObj.description?.[language] ||
                        selectedCategoryObj.description?.['se-lat']}
                    </p>
                  )}
                  <p className="text-white/60 text-[11px] mt-2">
                    {selectedCategoryObj.services.length} {copy.servicesUnit}
                  </p>
                </div>
              </div>
              <div>
                <PriceTable
                  items={selectedCategoryObj.services}
                  language={language}
                  selectedServiceName={selectedName}
                  expandedServiceName={expandedServiceName}
                  onSelect={handleServiceSelect}
                  readMoreLabel={copy.readMore}
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-6 max-w-4xl mx-auto">
            {filteredCategories.map((cat) => {
              const catName = cat.category_name[language] || cat.category_name['se-lat'];
              return (
                <div key={cat.category_key}>
                  <h2 className="text-xs font-bold uppercase tracking-widest text-[#00284a] mb-2 px-1 font-body">
                    {catName}
                    <span className="text-[var(--color-on-surface-variant)]/85 font-normal normal-case tracking-normal ml-2">
                      — {cat.services.length} {copy.servicesUnit}
                    </span>
                  </h2>
                  <PriceTable
                    items={cat.services}
                    language={language}
                    selectedServiceName={selectedName}
                    expandedServiceName={expandedServiceName}
                    onSelect={handleServiceSelect}
                    readMoreLabel={copy.readMore}
                  />
                </div>
              );
            })}
          </div>
        )}

        {/* ── Dynamic Appointment CTA ───────────────────────────────── */}
        <div className="mt-10 text-center print:hidden">
          <Link
            href={ctaHref}
            className={`inline-flex items-center gap-3 px-6 md:px-8 py-3.5 md:py-4 bg-[#00284a] hover:bg-[#003e6e] text-white font-semibold text-sm md:text-[15px] rounded-xl transition-all duration-300 shadow-atelier hover:shadow-atelier-hover no-underline group max-w-full ${
              selectedName
                ? 'ring-2 ring-[#00A3AD] ring-offset-2 ring-offset-background'
                : ''
            }`}
          >
            <span className="truncate">{ctaText}</span>
            <LucideIcons.ArrowRight className="w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform" />
          </Link>
        </div>
      </div>
    </div>
  );
}
