import { MetadataRoute } from 'next';

const URL = 'https://ginekologija.palmoticeva.com';
const languages = ['se-lat', 'en', 'ru'];

/**
 * SEO Option 1 ("Clean App" Separation):
 * Main clinic pages (pricelist, about, FAQ, articles, services, booking) are indexed
 * exclusively on the primary website https://www.palmoticeva.com to prevent keyword
 * cannibalization. Only the 2 unique PWA app entry points live in this sitemap.
 */
const indexableAppPages = ['', '/menstrual-calendar'];

export default function sitemap(): MetadataRoute.Sitemap {
  const sitemapEntries: MetadataRoute.Sitemap = [];
  const lastModified = new Date();

  languages.forEach((lang) => {
    indexableAppPages.forEach((page) => {
      sitemapEntries.push({
        url: `${URL}/${lang}${page}`,
        lastModified,
        changeFrequency: 'monthly',
        priority: page === '' ? 1.0 : 0.9,
        alternates: {
          languages: {
            'sr-Latn': `${URL}/se-lat${page}`,
            en: `${URL}/en${page}`,
            ru: `${URL}/ru${page}`,
            'x-default': `${URL}/se-lat${page}`,
          },
        },
      });
    });
  });

  return sitemapEntries;
}
