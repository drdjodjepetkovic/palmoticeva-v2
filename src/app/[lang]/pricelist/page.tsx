"use client";

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useLanguage } from "@/context/language-context";
import { useContent } from "@/hooks/use-content";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from '@/components/ui/button';
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { ServiceCategory } from '@/lib/data/pricelist';
import type { LanguageCode } from '@/types/content';
import Link from 'next/link';
import { Tooltip, TooltipProvider, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import * as LucideIcons from 'lucide-react';
import { defaultPricelistData } from '@/lib/data/pricelist';

const contentIds = [
  'pricelistTitle',
  'downloadPricelist',
  'searchServices',
  'noServicesFound',
];

const LOCALIZED_FALLBACKS: Record<string, Record<LanguageCode, string>> = {
  pricelistTitle: {
    'se-lat': 'Cenovnik Usluga',
    se: 'Ценовник Услуга',
    en: 'Price List',
    ru: 'Прайс-лист услуг',
  },
  printPricelist: {
    'se-lat': 'Štampaj / Sačuvaj PDF',
    se: 'Штампај / Сачувај ПДФ',
    en: 'Print / Save PDF',
    ru: 'Печать / Сохранить PDF',
  },
  searchServices: {
    'se-lat': 'Pretražite usluge...',
    se: 'Претражите услуге...',
    en: 'Search services...',
    ru: 'Поиск услуг...',
  },
  noServicesFound: {
    'se-lat': 'Nema usluga koje odgovaraju pretrazi.',
    se: 'Нема услуга које одговарају претрази.',
    en: 'No services match your search.',
    ru: 'Услуги по вашему запросу не найдены.',
  },
  paymentNotice: {
    'se-lat': 'Plaćanje se vrši isključivo u gotovini (RSD). Cenovnik se automatski usklađuje sa zvaničnim cenovnikom na palmoticeva.com.',
    se: 'Плаћање се врши искључиво у готовини (РСД). Ценовник се аутоматски усклађује са званичним ценовником на palmoticeva.com.',
    en: 'Cash payment only (RSD). Prices are synced automatically with the official pricelist on palmoticeva.com.',
    ru: 'Оплата только наличными (RSD). Цены автоматически синхронизируются с официальным прайс-листом на palmoticeva.com.',
  },
  readArticleLabel: {
    'se-lat': 'Pročitaj više o ovoj usluzi',
    se: 'Прочитај више о овој услузи',
    en: 'Read more about this service',
    ru: 'Подробнее об этой услуге',
  },
};

const getIcon = (name: string): React.ElementType => {
  const IconComponent = (LucideIcons as unknown as Record<string, React.ElementType>)[name];
  return IconComponent || LucideIcons.HelpCircle;
};

const CATEGORIES_PER_PAGE = 20;

export default function PricelistPage() {
  const { language } = useLanguage();
  const { content } = useContent(contentIds);
  const [searchTerm, setSearchTerm] = useState('');
  const [allCategories, setAllCategories] = useState<ServiceCategory[]>([]);
  const [visibleCategories, setVisibleCategories] = useState<ServiceCategory[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);

  const observer = useRef<IntersectionObserver>();
  const lastElementRef = useCallback((node: HTMLElement | null) => {
    if (isLoading) return;
    if (observer.current) observer.current.disconnect();
    observer.current = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting && hasMore) {
        setPage(prevPage => prevPage + 1);
      }
    });
    if (node) observer.current.observe(node);
  }, [isLoading, hasMore]);

  const langKey: LanguageCode = language in LOCALIZED_FALLBACKS.pricelistTitle ? language : 'se-lat';
  const T = (id: string, fallback?: string) =>
    content[id] || LOCALIZED_FALLBACKS[id]?.[langKey] || fallback || id;

  const fetchContent = useCallback(async () => {
    setIsLoading(true);
    try {
      const response = await fetch('/api/pricelist');
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = await response.json();
      const dataToSet: ServiceCategory[] =
        Array.isArray(data?.categories) && data.categories.length > 0
          ? data.categories
          : defaultPricelistData.categories;
      setAllCategories(dataToSet);
      setVisibleCategories(dataToSet);
      setHasMore(false);
    } catch (error) {
      console.error("Error fetching pricelist content: ", error);
      setAllCategories(defaultPricelistData.categories);
      setVisibleCategories(defaultPricelistData.categories);
      setHasMore(false);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchContent();
  }, [fetchContent]);

  useEffect(() => {
    if (page > 1) {
      const nextPageCategories = allCategories.slice(0, page * CATEGORIES_PER_PAGE);
      setVisibleCategories(nextPageCategories);
      setHasMore(allCategories.length > nextPageCategories.length);
    }
  }, [page, allCategories]);

  const filteredCategories = (searchTerm ? allCategories : visibleCategories)
    .map(category => ({
      ...category,
      services: category.services.filter(service =>
        (service.name[language] || service.name['se-lat'])?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (category.category_name[language] || category.category_name['se-lat'])?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (service.description?.[language] || service.description?.['se-lat'])?.toLowerCase().includes(searchTerm.toLowerCase())
      ),
    }))
    .filter(category => category.services.length > 0);

  return (
    <div className="container mx-auto px-4 md:px-6 py-10 pb-24">
      <header className="text-center mb-4">
        <h1 className="text-3xl sm:text-4xl font-headline font-bold">{T('pricelistTitle')}</h1>
      </header>

      <div className="max-w-3xl mx-auto">
        <div className="text-center mb-5 print:hidden">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2"
          >
            <LucideIcons.Printer className="h-4 w-4" />
            <span>{LOCALIZED_FALLBACKS.printPricelist[langKey]}</span>
          </Button>
        </div>

        <div className="mb-6 rounded-lg border border-primary/20 bg-primary/5 px-4 py-3 text-xs sm:text-sm text-foreground/85 flex items-start gap-2.5">
          <LucideIcons.Banknote className="h-4 w-4 text-primary shrink-0 mt-0.5" />
          <p className="leading-snug">{LOCALIZED_FALLBACKS.paymentNotice[langKey]}</p>
        </div>

        <div className="sticky top-[65px] z-10 py-3 mb-6 bg-background/95 backdrop-blur-sm print:hidden">
          <div className="relative">
            <LucideIcons.Search className="absolute right-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
            <Input
              type="text"
              placeholder={T('searchServices')}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full text-base pr-10"
            />
          </div>
        </div>

        {isLoading ? (
          <div className="space-y-6">
            {Array.from({ length: 4 }).map((_, i) => (
              <Card key={i} className="shadow-lg">
                <CardHeader><Skeleton className="h-6 w-1/2" /></CardHeader>
                <CardContent className="space-y-4">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : filteredCategories.length > 0 ? (
          <div className="space-y-6">
            <TooltipProvider>
              {filteredCategories.map((category, catIndex) => {
                const Icon = getIcon(category.icon);
                const isLastCategory = catIndex === filteredCategories.length - 1;
                return (
                  <Card key={category.category_key} ref={isLastCategory ? lastElementRef : null} className="shadow-lg">
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 text-primary text-lg sm:text-xl">
                        <Icon className="h-5 w-5 sm:h-6 sm:w-6 shrink-0" />
                        <span>{category.category_name[language] || category.category_name['se-lat']}</span>
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <ul className="divide-y">
                        {category.services.map((service, index) => {
                          const serviceName = service.name[language] || service.name['se-lat'];
                          const serviceDescription = service.description?.[language] || service.description?.['se-lat'];
                          const displayPrice = service.localizedPrice?.[language] || service.price;
                          return (
                            <li key={index} className="py-3 flex justify-between items-start gap-3 sm:gap-4">
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-foreground font-medium break-words text-sm">{serviceName}</span>
                                  {service.slug && (
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <Link
                                          href={`/${language}/articles/${service.slug}`}
                                          aria-label={`${LOCALIZED_FALLBACKS.readArticleLabel[langKey]}: ${serviceName}`}
                                          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md hover:bg-muted print:hidden"
                                        >
                                          <LucideIcons.Newspaper className="h-4 w-4 text-primary hover:text-primary/80" />
                                        </Link>
                                      </TooltipTrigger>
                                      <TooltipContent>
                                        <p>{LOCALIZED_FALLBACKS.readArticleLabel[langKey]}</p>
                                      </TooltipContent>
                                    </Tooltip>
                                  )}
                                </div>
                                {serviceDescription && (
                                  <p className="text-xs text-muted-foreground mt-0.5 leading-snug break-words">
                                    {serviceDescription}
                                  </p>
                                )}
                              </div>
                              <span className="font-semibold text-foreground/90 whitespace-nowrap text-right shrink-0 text-sm pt-0.5">
                                {displayPrice}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </CardContent>
                  </Card>
                );
              })}
            </TooltipProvider>
            {hasMore && !searchTerm && (
              <div className="text-center p-4">
                <Skeleton className="h-6 w-24 mx-auto" />
              </div>
            )}
          </div>
        ) : (
          <p className="text-center text-muted-foreground mt-10">{T('noServicesFound')}</p>
        )}
      </div>
    </div>
  );
}
