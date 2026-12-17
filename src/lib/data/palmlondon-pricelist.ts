import { defaultPricelistData, type Service, type ServiceCategory } from './pricelist';

const PALMLONDON_FIRESTORE_PRICELIST_URL =
  'https://firestore.googleapis.com/v1/projects/palmlondon-prod-2026/databases/(default)/documents/pricelist?pageSize=50';

type FirestoreValue = {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  arrayValue?: { values?: FirestoreValue[] };
  mapValue?: { fields?: Record<string, FirestoreValue> };
};

type FirestoreDocument = {
  name: string;
  fields?: Record<string, FirestoreValue>;
  updateTime?: string;
};

const CATEGORY_ICONS: Record<string, string> = {
  '1-ginekoski-pregledi': 'Stethoscope',
  '2-mikrobioski-brisevi': 'FlaskConical',
  '3-ultrazvucna-dijagnostika': 'Waves',
  '4-vodjenje-trudnoce': 'Baby',
  '5-minimalno-invazivne': 'Microscope',
  '6-operativna-ginekologija': 'Scissors',
  '7-reproduktivna-medicina': 'TestTube',
  '8-estetska-ginekologija': 'Sparkles',
};

const CATEGORY_IMAGES: Record<string, string> = {
  '1-ginekoski-pregledi': '/pricelist/cat-pregledi.webp',
  '2-mikrobioski-brisevi': '/pricelist/cat-dijagnostika.webp',
  '3-ultrazvucna-dijagnostika': '/pricelist/cat-ultrazvuk.webp',
  '4-vodjenje-trudnoce': '/pricelist/cat-trudnoca.webp',
  '5-minimalno-invazivne': '/pricelist/cat-intervencije.webp',
  '6-operativna-ginekologija': '/pricelist/cat-intervencije-anest.webp',
  '7-reproduktivna-medicina': '/pricelist/cat-sterilitet.webp',
  '8-estetska-ginekologija': '/pricelist/cat-estetska.webp',
};

function getStr(fields: Record<string, FirestoreValue> | undefined, key: string): string {
  return fields?.[key]?.stringValue?.trim() ?? '';
}

function getNum(fields: Record<string, FirestoreValue> | undefined, key: string): number {
  const v = fields?.[key];
  if (!v) return 999;
  if (typeof v.integerValue === 'string') return Number(v.integerValue);
  if (typeof v.doubleValue === 'number') return v.doubleValue;
  return 999;
}

function formatPriceWithCurrency(rawPrice: string): string {
  const clean = rawPrice.trim();
  if (!clean) return '';
  if (/rsd|eur|€|%|[a-z]{3}/i.test(clean)) return clean;
  // Convert space thousand separators (e.g. "3 000") to dot ("3.000 RSD") to match portal convention
  const normalized = clean.replace(/(\d)\s+(\d{3})\b/g, '$1.$2');
  return `${normalized} RSD`;
}

function inferArticleSlug(nameSr: string): string | undefined {
  const lower = nameSr.toLowerCase();
  if (lower.includes('histeroskop')) return 'histeroskopija';
  if (lower.includes('endometrioz')) return 'endometrioza';
  if (lower.includes('papa')) return 'sta-je-papa-test';
  if (lower.includes('prekid trudno')) return 'bezbedan-prekid-trudnoce';
  if (lower.includes('labioplastik')) return 'labioplastika-smanjenje-malih-usana';
  if (lower.includes('loop') || lower.includes('konizacij')) return 'loop';
  return undefined;
}

function mapPalmLondonDoc(doc: FirestoreDocument): { order: number; category: ServiceCategory } | null {
  const fields = doc.fields;
  if (!fields) return null;

  const docId = doc.name.split('/').pop() || 'other';
  const order = getNum(fields, 'order');
  const nameSr = getStr(fields, 'name');
  if (!nameSr) return null;

  const rawItems = fields.items?.arrayValue?.values ?? [];
  const services: Service[] = rawItems
    .map((itemVal): Service | null => {
      const f = itemVal.mapValue?.fields;
      if (!f) return null;
      const itemSr = getStr(f, 'name');
      const priceSr = formatPriceWithCurrency(getStr(f, 'price'));
      if (!itemSr || !priceSr) return null;

      const priceEnRaw = getStr(f, 'price_en');
      const priceRuRaw = getStr(f, 'price_ru');
      const priceEn = priceEnRaw ? formatPriceWithCurrency(priceEnRaw) : priceSr;
      const priceRu = priceRuRaw ? formatPriceWithCurrency(priceRuRaw) : priceSr;

      const itemEn = getStr(f, 'name_en') || itemSr;
      const itemRu = getStr(f, 'name_ru') || itemSr;
      const descSr = getStr(f, 'shortDesc');
      const descEn = getStr(f, 'shortDesc_en') || descSr;
      const descRu = getStr(f, 'shortDesc_ru') || descSr;

      const service: Service = {
        name: {
          'se-lat': itemSr,
          se: itemSr,
          en: itemEn,
          ru: itemRu,
        },
        price: priceSr,
        ...(priceEnRaw || priceRuRaw
          ? {
              localizedPrice: {
                'se-lat': priceSr,
                se: priceSr,
                en: priceEn,
                ru: priceRu,
              },
            }
          : {}),
      };

      if (descSr || descEn || descRu) {
        service.description = {
          'se-lat': descSr,
          se: descSr,
          en: descEn,
          ru: descRu,
        };
      }

      const slug = inferArticleSlug(itemSr);
      if (slug) service.slug = slug;

      return service;
    })
    .filter((s): s is Service => s !== null);

  if (services.length === 0) return null;

  const catDescSr = getStr(fields, 'description');
  const catDescEn = getStr(fields, 'description_en') || catDescSr;
  const catDescRu = getStr(fields, 'description_ru') || catDescSr;
  const catImage = getStr(fields, 'image') || CATEGORY_IMAGES[docId] || '/pricelist/cat-pregledi.webp';

  return {
    order,
    category: {
      category_key: docId,
      icon: CATEGORY_ICONS[docId] || 'Stethoscope',
      image: catImage,
      category_name: {
        'se-lat': nameSr,
        se: nameSr,
        en: getStr(fields, 'name_en') || nameSr,
        ru: getStr(fields, 'name_ru') || nameSr,
      },
      ...(catDescSr
        ? {
            description: {
              'se-lat': catDescSr,
              se: catDescSr,
              en: catDescEn,
              ru: catDescRu,
            },
          }
        : {}),
      services,
    },
  };
}

export async function fetchPalmLondonPricelist(): Promise<{
  categories: ServiceCategory[];
  source: 'palmlondon' | 'fallback';
  updatedAt?: string;
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);

  try {
    const res = await fetch(PALMLONDON_FIRESTORE_PRICELIST_URL, {
      next: { revalidate: 3600 },
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`PalmLondon pricelist HTTP ${res.status}`);
    }

    const json = (await res.json()) as { documents?: FirestoreDocument[] };
    const docs = json.documents ?? [];
    const mapped = docs
      .map(mapPalmLondonDoc)
      .filter((entry): entry is { order: number; category: ServiceCategory } => entry !== null)
      .sort((a, b) => a.order - b.order);

    if (mapped.length === 0) {
      return { categories: defaultPricelistData.categories, source: 'fallback' };
    }

    const latestUpdate = docs
      .map((d) => d.updateTime)
      .filter((t): t is string => !!t)
      .sort()
      .pop();

    return {
      categories: mapped.map((m) => m.category),
      source: 'palmlondon',
      updatedAt: latestUpdate,
    };
  } catch (error) {
    console.warn('[Pricelist] Falling back to bundled pricelist:', error);
    return { categories: defaultPricelistData.categories, source: 'fallback' };
  } finally {
    clearTimeout(timer);
  }
}
