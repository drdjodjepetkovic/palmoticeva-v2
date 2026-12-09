"use client";

import { notFound, useParams } from 'next/navigation';
import Image from "next/image";
import { Calendar, User, ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useLanguage } from "@/context/language-context";
import { useContent } from "@/hooks/use-content";
import { useEffect, useState, useCallback } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { type Article, defaultArticlesData } from '@/lib/data/content/articles';
import { Skeleton } from '@/components/ui/skeleton';
import { format, type Locale } from 'date-fns';
import { sr, ru, srLatn, enUS } from 'date-fns/locale';
import type { LanguageCode } from '@/types/content';

const localeMap: Record<LanguageCode, Locale> = {
  "en": enUS,
  "se": sr,
  "ru": ru,
  "se-lat": srLatn,
};

function ArticlePageSkeleton() {
  return (
    <div>
      <Skeleton className="w-full h-44" />
      <div className="container mx-auto max-w-3xl px-4 py-10 md:py-12">
        <div className="space-y-4">
          <Skeleton className="h-64 w-full rounded-2xl" />
          <Skeleton className="h-6 w-full" />
          <Skeleton className="h-6 w-5/6" />
          <Skeleton className="h-6 w-full" />
          <Skeleton className="h-6 w-4/6" />
        </div>
      </div>
    </div>
  );
}

function FirestoreArticleView({
  article,
  language,
  backLabel,
}: {
  article: Article;
  language: LanguageCode;
  backLabel: string;
}) {
  const title = article.title[language] || article.title['se-lat'];
  const rawContent = article.content[language] || article.content['se-lat'];
  const content = rawContent
    .replace(/već 25 godina/g, 'već 28 godina (od 1998. godine)')
    .replace(/већ 25 година/g, 'већ 28 година (од 1998. године)')
    .replace(/for 25 years/g, 'for 28 years (since 1998)')
    .replace(/уже 25 лет/g, 'уже 28 лет (с 1998 года)');
  const author = article.author[language] || article.author['se-lat'];
  const locale = localeMap[language] || srLatn;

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

          <div className="atelier-card p-6 md:p-10">
            <div
              className="services-prose prose prose-lg dark:prose-invert max-w-none mx-auto prose-p:leading-relaxed"
              dangerouslySetInnerHTML={{ __html: content }}
            />
          </div>
        </article>
      </div>
    </div>
  );
}

export default function ArticlePage() {
  const params = useParams();
  const { language } = useLanguage();
  const { content: t, loading: tLoading } = useContent(['article_back_button']);

  const slug = params.slug as string;
  const [article, setArticle] = useState<Article | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchFirestoreArticle = useCallback(async () => {
    setLoading(true);
    try {
      const docRef = doc(db, 'articles', slug);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        setArticle(docSnap.data() as Article);
      } else {
        const foundArticle = defaultArticlesData.articles.find((a) => a.slug === slug);
        setArticle(foundArticle || null);
      }
    } catch (error) {
      console.warn("Falling back to bundled article:", error);
      const foundArticle = defaultArticlesData.articles.find((a) => a.slug === slug);
      setArticle(foundArticle || null);
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    fetchFirestoreArticle();
  }, [fetchFirestoreArticle]);

  const backLabel = tLoading ? '...' : (t['article_back_button'] || 'Nazad na članke');

  if (loading) return <ArticlePageSkeleton />;
  if (!article) notFound();

  return <FirestoreArticleView article={article} language={language} backLabel={backLabel} />;
}
