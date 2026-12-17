"use client";

import { notFound, useParams } from 'next/navigation';
import Image from "next/image";
import { Calendar, User, ArrowLeft, CalendarPlus, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useLanguage } from "@/context/language-context";
import { useContent } from "@/hooks/use-content";
import { type Article, defaultArticlesData } from '@/lib/data/content/articles';
import { Button } from '@/components/ui/button';
import { format, type Locale } from 'date-fns';
import { ru, srLatn, enUS } from 'date-fns/locale';
import { normalizeActiveLanguage, type ActiveLanguageCode } from '@/lib/i18n/normalize-lang';

const localeMap: Record<ActiveLanguageCode, Locale> = {
  en: enUS,
  ru: ru,
  'se-lat': srLatn,
};

const MAIN_SITE_GUIDE_SLUGS: Record<string, string> = {
  histeroskopija: 'histeroskopija',
  endometrioza: 'endometrioza',
  'sta-je-papa-test': 'papa-test',
  'labioplastika-smanjenje-malih-usana': 'labioplastika',
  loop: 'konizacija',
};

const ACTION_COPY: Record<
  ActiveLanguageCode,
  { bookBtn: string; mainSiteBtn: string }
> = {
  'se-lat': {
    bookBtn: 'Zakažite pregled u ordinaciji',
    mainSiteBtn: 'Opširnije na palmoticeva.com',
  },
  en: {
    bookBtn: 'Book a clinic appointment',
    mainSiteBtn: 'Read full guide on palmoticeva.com',
  },
  ru: {
    bookBtn: 'Записаться на прием в клинику',
    mainSiteBtn: 'Подробнее на palmoticeva.com',
  },
};

function buildMainSiteGuideUrl(slug: string, lang: ActiveLanguageCode): string | null {
  const mappedSlug = MAIN_SITE_GUIDE_SLUGS[slug];
  if (!mappedSlug) return null;
  if (lang === 'en') return `https://www.palmoticeva.com/en/${mappedSlug}`;
  if (lang === 'ru') return `https://www.palmoticeva.com/ru/${mappedSlug}`;
  return `https://www.palmoticeva.com/${mappedSlug}`;
}

function ArticleDetailView({
  article,
  language,
  backLabel,
}: {
  article: Article;
  language: ActiveLanguageCode;
  backLabel: string;
}) {
  const title = article.title[language] || article.title['se-lat'];
  const rawContent = article.content[language] || article.content['se-lat'];
  const content = rawContent
    .replace(/već 25 godina/g, 'već 28 godina (od 1998. godine)')
    .replace(/for 25 years/g, 'for 28 years (since 1998)')
    .replace(/уже 25 лет/g, 'уже 28 лет (с 1998 года)');
  const author = article.author[language] || article.author['se-lat'];
  const locale = localeMap[language] || srLatn;
  const actions = ACTION_COPY[language];
  const mainSiteUrl = buildMainSiteGuideUrl(article.slug, language);

  return (
    <div className="pb-24">
      <section className="atelier-hero py-8 md:py-10">
        <div className="container mx-auto max-w-3xl px-4 relative z-10">
          <div className="mb-4">
            <Link
              href={`/${language}/articles`}
              className="inline-flex items-center gap-2 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-sm px-3.5 py-1.5 text-xs font-medium text-white transition-colors no-underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{backLabel}</span>
            </Link>
          </div>
          <h1 className="text-[clamp(1.6rem,3.6vw,2.5rem)] font-headline font-normal tracking-tight text-white leading-[1.2]">
            {title}
          </h1>
          <div className="mt-4 flex flex-wrap items-center gap-4 text-xs sm:text-sm text-white/80">
            <div className="flex items-center gap-1.5">
              <User className="h-4 w-4 text-[#99CCCF]" />
              <span>{author}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Calendar className="h-4 w-4 text-[#99CCCF]" />
              <span>{format(new Date(article.date), 'd. MMMM yyyy.', { locale })}</span>
            </div>
          </div>
        </div>
      </section>

      <div className="container mx-auto max-w-3xl px-4 py-8 md:py-10">
        <article className="space-y-8">
          <div className="relative aspect-video rounded-2xl overflow-hidden shadow-atelier">
            <Image
              src={article.image}
              alt={title}
              fill
              className="object-cover w-full h-auto"
              priority
            />
          </div>

          <div className="atelier-card p-6 md:p-10 space-y-8">
            <div
              className="services-prose prose prose-lg dark:prose-invert max-w-none mx-auto prose-p:leading-relaxed"
              dangerouslySetInnerHTML={{ __html: content }}
            />

            <div className="pt-4 border-t border-[#003561]/10 flex flex-col sm:flex-row gap-3">
              <Button asChild className="h-11 rounded-xl flex-1">
                <Link
                  href={`/${language}/appointments?usluga=${encodeURIComponent(title)}`}
                  className="no-underline"
                >
                  <CalendarPlus className="h-4 w-4 mr-2" />
                  {actions.bookBtn}
                </Link>
              </Button>
              {mainSiteUrl && (
                <Button asChild variant="outline" className="h-11 rounded-xl border-[#003561]/20">
                  <a
                    href={mainSiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="no-underline"
                  >
                    <ExternalLink className="h-4 w-4 mr-2 text-[#007A82]" />
                    {actions.mainSiteBtn}
                  </a>
                </Button>
              )}
            </div>
          </div>
        </article>
      </div>
    </div>
  );
}

export default function ArticlePage() {
  const params = useParams();
  const { language } = useLanguage();
  const activeLang = normalizeActiveLanguage(language);
  const { content: t, loading: tLoading } = useContent(['article_back_button']);

  const slug = params.slug as string;
  const article = defaultArticlesData.articles.find((a) => a.slug === slug) || null;
  const backLabel = tLoading ? '...' : (t['article_back_button'] || 'Nazad na članke');

  if (!article) notFound();

  return <ArticleDetailView article={article} language={activeLang} backLabel={backLabel} />;
}
