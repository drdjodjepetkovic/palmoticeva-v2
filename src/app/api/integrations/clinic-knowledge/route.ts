import { createHash } from 'crypto';
import { NextResponse } from 'next/server';
import { dbAdmin } from '@/lib/firebase/admin';
import { verifyBridgeSecret } from '@/lib/results/bridge-auth';
import { CLINIC_TRUTH, getYearsOfExperience } from '@/lib/data/clinic-truth';
import { fetchPalmLondonPricelist } from '@/lib/data/palmlondon-pricelist';
import { PREP_CHECKLISTS } from '@/lib/data/prep-checklists';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface KnowledgeOverrideItem {
  id: string;
  questionPattern: string;
  instruction: string;
  language: string;
  updatedAt: string | null;
}

const ACTIVE_PROMOTIONS = [
  {
    id: 'diagnostic-hysteroscopy',
    priceRsd: 39000,
    priceDisplay: '39.000 RSD',
    title: {
      sr: 'Dijagnostička histeroskopija',
      en: 'Diagnostic Hysteroscopy',
      ru: 'Диагностическая гистероскопия',
    },
    subtitle: {
      sr: 'Mogućnost ciljane biopsije endometrijuma · Besplatna konsultacija uključena',
      en: 'Targeted endometrial biopsy option · Free preoperative consultation included',
      ru: 'Возможность прицельной биопсии эндометрия · Бесплатная консультация включена',
    },
    features: {
      sr: [
        'Besplatna preoperativna konsultacija ginekologa',
        'Procena NK ćelija',
        'Ciljana priprema za VTO',
        'Endometrial Scratching po indikaciji',
      ],
      en: [
        'Complimentary preoperative gynecologist consultation',
        'NK cell assessment',
        'Targeted IVF preparation',
        'Endometrial scratching when indicated',
      ],
      ru: [
        'Бесплатная предоперационная консультация гинеколога',
        'Оценка NK-клеток',
        'Подготовка к ЭКО',
        'Скретчинг эндометрия по показаниям',
      ],
    },
  },
  {
    id: 'operative-hysteroscopy',
    priceRsd: 53000,
    hpAddonRsd: 5500,
    priceDisplay: '53.000 RSD + HP nalaz 5.500 RSD',
    title: {
      sr: 'Operativna histeroskopija',
      en: 'Operative Hysteroscopy',
      ru: 'Оперативная гистероскопия',
    },
    subtitle: {
      sr: '+ HP nalaz 5.500 RSD · Besplatna konsultacija + postoperativne kontrole',
      en: '+ Histopathology (HP) 5,500 RSD · Free consultation + postoperative check-ups',
      ru: '+ гистология (HP) 5 500 RSD · Бесплатная консультация + послеоперационный контроль',
    },
    features: {
      sr: [
        'Besplatna konsultacija pre intervencije',
        'Besplatno postoperativno praćenje i kontrole',
        'Ambulantna intervencija bez bolničkog zadržavanja',
        'HP nalaz gotov u roku od 4 dana',
      ],
      en: [
        'Complimentary pre-procedure consultation',
        'Complimentary postoperative follow-up & check-ups',
        'Outpatient procedure with no hospital stay',
        'Histopathology report ready within 4 days',
      ],
      ru: [
        'Бесплатная консультация перед процедурой',
        'Бесплатное послеоперационное наблюдение и контроль',
        'Амбулаторная процедура без госпитализации',
        'Результат гистологии готов за 4 дня',
      ],
    },
  },
  {
    id: 'labioplasty',
    priceRsd: 69000,
    priceDisplay: '69.000 RSD',
    title: {
      sr: 'Labioplastika',
      en: 'Labiaplasty',
      ru: 'Лабиопластика',
    },
    subtitle: {
      sr: 'Uključena konsultacija, analgosedacija i besplatne postoperativne kontrole',
      en: 'Includes consultation, analgosedation, and complimentary follow-ups',
      ru: 'Включены консультация, анальгоседация и бесплатный послеоперационный контроль',
    },
    features: {
      sr: [
        'Besplatna preoperativna konsultacija',
        'Bez bola u analgosedaciji uključeno u cenu',
        'Besplatne postoperativne kontrole i nega',
        'Brz oporavak uz diskretan, individualan pristup',
      ],
      en: [
        'Complimentary preoperative consultation',
        'Painless analgosedation included in package',
        'Complimentary postoperative care & check-ups',
        'Fast recovery with discreet, personalized care',
      ],
      ru: [
        'Бесплатная предоперационная консультация',
        'Безболезненная анальгоседация включена в стоимость',
        'Бесплатный послеоперационный уход и контроль',
        'Быстрое восстановление и деликатный подход',
      ],
    },
  },
];

function formatOverrideTimestamp(raw: unknown): string | null {
  if (!raw) return null;
  if (typeof raw === 'string' && raw.trim()) return raw.trim();
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) return raw.toISOString();
  if (typeof raw === 'object' && raw !== null) {
    const obj = raw as { toDate?: unknown; seconds?: unknown; _seconds?: unknown };
    if (typeof obj.toDate === 'function') {
      try {
        const d = (obj.toDate as () => Date)();
        if (!Number.isNaN(d.getTime())) return d.toISOString();
      } catch {
        return null;
      }
    }
    const secs =
      typeof obj.seconds === 'number'
        ? obj.seconds
        : typeof obj._seconds === 'number'
        ? obj._seconds
        : null;
    if (secs !== null) return new Date(secs * 1000).toISOString();
  }
  return null;
}

async function fetchActiveOverrides(): Promise<KnowledgeOverrideItem[]> {
  try {
    const snap = await dbAdmin.collection('ai_knowledge_overrides').limit(200).get();
    if (snap.empty) return [];

    const items: KnowledgeOverrideItem[] = [];
    snap.forEach((docSnap) => {
      const d = (docSnap.data() || {}) as Record<string, unknown>;
      if (d.active === false) return;
      const instruction = String(d.instruction || '').trim();
      const questionPattern = String(d.questionPattern || '').trim();
      if (!instruction && !questionPattern) return;

      items.push({
        id: docSnap.id,
        questionPattern,
        instruction,
        language:
          typeof d.language === 'string' && d.language.trim() ? d.language.trim() : 'all',
        updatedAt: formatOverrideTimestamp(d.updatedAt),
      });
    });

    items.sort((a, b) => a.id.localeCompare(b.id));
    return items;
  } catch (err) {
    console.warn('[api/integrations/clinic-knowledge] Could not read ai_knowledge_overrides:', err);
    return [];
  }
}

export async function GET(request: Request) {
  const auth = verifyBridgeSecret(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status || 401 });
  }

  try {
    const [rawPricelist, overrides] = await Promise.all([
      fetchPalmLondonPricelist(),
      fetchActiveOverrides(),
    ]);

    const clinicTruth = {
      ...CLINIC_TRUTH,
      yearsOfExperience: getYearsOfExperience(),
      bookingPolicy:
        'Zakazivanje, promena i otkazivanje termina vrše se isključivo pozivom na 011 322 60 40 ili 011 322 69 45 u toku radnog vremena (ne zakazujemo preko WhatsApp-a i ne šaljemo link za online zakazivanje).',
      doctorSchedulePolicy:
        'Ne navoditi fiksne smene lekara po danima (zbog zamena, odmora i intervencija) — navesti radno vreme ordinacije (Pon–Pet 08:00–20:00, Sub 08:00–15:00) i uputiti na poziv 011 322 60 40 za tačan termin željenog lekara.',
      paymentPolicy:
        'Plaćanje u ordinaciji je isključivo gotovinom u dinarima (RSD). Ordinacija ne prima platne kartice.',
    };

    const pricelist = {
      source: rawPricelist.source,
      updatedAt: rawPricelist.updatedAt || null,
      categories: rawPricelist.categories.map((cat) => ({
        key: cat.category_key,
        name: {
          sr: cat.category_name['se-lat'],
          en: cat.category_name.en || cat.category_name['se-lat'],
          ru: cat.category_name.ru || cat.category_name['se-lat'],
        },
        description: cat.description
          ? {
              sr: cat.description['se-lat'],
              en: cat.description.en || cat.description['se-lat'],
              ru: cat.description.ru || cat.description['se-lat'],
            }
          : null,
        services: cat.services.map((s) => ({
          name: {
            sr: s.name['se-lat'],
            en: s.name.en || s.name['se-lat'],
            ru: s.name.ru || s.name['se-lat'],
          },
          price: s.price,
          prices: {
            sr: s.localizedPrice?.['se-lat'] || s.price,
            en: s.localizedPrice?.en || s.price,
            ru: s.localizedPrice?.ru || s.price,
          },
          description: s.description
            ? {
                sr: s.description['se-lat'],
                en: s.description.en || s.description['se-lat'],
                ru: s.description.ru || s.description['se-lat'],
              }
            : null,
          slug: s.slug || null,
        })),
      })),
    };

    const prepChecklists = PREP_CHECKLISTS.map((c) => ({
      id: c.id,
      title: {
        sr: c.title['se-lat'],
        en: c.title.en || c.title['se-lat'],
        ru: c.title.ru || c.title['se-lat'],
      },
      items: {
        sr: c.items.map((item) => item.text['se-lat']),
        en: c.items.map((item) => item.text.en || item.text['se-lat']),
        ru: c.items.map((item) => item.text.ru || item.text['se-lat']),
      },
    }));

    const promotions = ACTIVE_PROMOTIONS;

    const hashPayload = {
      clinicTruth,
      pricelistCategories: pricelist.categories,
      promotions,
      prepChecklists,
      overrides,
    };
    const versionHash = createHash('sha256')
      .update(JSON.stringify(hashPayload))
      .digest('hex')
      .slice(0, 16);

    return NextResponse.json({
      success: true,
      versionHash,
      generatedAt: new Date().toISOString(),
      clinicTruth,
      pricelist,
      promotions,
      prepChecklists,
      overrides,
    });
  } catch (error: any) {
    console.error('[api/integrations/clinic-knowledge] Error:', error);
    return NextResponse.json(
      { error: `Clinic knowledge error: ${error?.message || 'Unknown error'}` },
      { status: 500 }
    );
  }
}
