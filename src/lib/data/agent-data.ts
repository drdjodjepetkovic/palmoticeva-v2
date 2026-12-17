import {
  defaultPricelistData,
  type ServiceCategory,
  type Service,
} from './pricelist';
import { defaultAboutPageContent } from './content';
import { defaultContent } from './default-content';
import { defaultArticlesData } from './content/articles';
import type { LanguageCode } from '@/types/content';
import { fetchPalmLondonPricelist } from './palmlondon-pricelist';
import { CLINIC_TRUTH } from './clinic-truth';
import { PREP_CHECKLISTS } from './prep-checklists';

export async function getAgentContextData(lang: LanguageCode) {
  let pricelistDataForAgent = '';
  let faqDataForAgent = '';
  let teamDataForAgent = '';
  let promotionsDataForAgent = '';

  try {
    // --- FETCH LIVE PRICELIST FROM PALMOTICEVA.COM (Single Source of Truth) ---
    // Legacy Firestore `faq` and `knowledge_base` collections are intentionally NOT read
    // because they contain outdated statements (card payments, false 50% cancellation fee, old Sat hours).
    const palmPricelist = await fetchPalmLondonPricelist();

    if (palmPricelist.categories.length > 0) {
      pricelistDataForAgent = palmPricelist.categories
        .map((cat) => {
          const catName = cat.category_name[lang] ?? cat.category_name['se-lat'];
          const items = cat.services
            .map((s) => {
              const name = s.name[lang] ?? s.name['se-lat'];
              const desc = s.description?.[lang] ?? s.description?.['se-lat'] ?? '';
              return `- ${name}: ${s.price}${desc ? ` (${desc})` : ''}`;
            })
            .join('\n');
          return `\n### ${catName}\n${items}`;
        })
        .join('');
    }
  } catch (error) {
    console.error('Error fetching live pricelist for agent:', error);
    // Fallback to defaults will happen below if pricelistDataForAgent is empty
  }

  /* ---------- TEAM (Static + LKS licenses from clinic-truth across ALL 4 languages) ---------- */
  const teamData = defaultAboutPageContent.team.members
    .map((member) => {
      const name = member.name[lang] ?? member.name['se-lat'];
      const canonicalLatinName = (member.name['se-lat'] || name).toLowerCase();
      const spec = member.specialization[lang] ?? member.specialization['se-lat'];
      const bio = (member.bio[lang] ?? member.bio['se-lat'])
        .replace(/\n/g, ' ')
        .replace(/\*/g, '-');
      const licenseMatch = CLINIC_TRUTH.doctors.find((d) =>
        canonicalLatinName.includes(d.id === 'slobodanka' ? 'slobodanka' : 'đorđe')
      );

      return `Ime: ${name}${licenseMatch ? ` (Licenca LKS: ${licenseMatch.licenseNumber})` : ''}
Specijalizacija: ${spec}
Biografija: ${bio}`;
    })
    .join('\n\n');
  teamDataForAgent = `### TIM LEKARA\n${teamData}`;

  /* ---------- PRICELIST FALLBACK ---------- */
  if (!pricelistDataForAgent) {
    const formatService = (s: Service): string => {
      const name = s.name[lang] ?? s.name['se-lat'];
      const desc = s.description?.[lang] ?? s.description?.['se-lat'] ?? '';
      return `- ${name}: ${s.price}${desc ? ` (${desc})` : ''}`;
    };

    const formatCategory = (cat: ServiceCategory): string => {
      const catName = cat.category_name[lang] ?? cat.category_name['se-lat'];
      const services = cat.services.map(formatService).join('\n');
      return `\n### ${catName}\n${services}`;
    };

    pricelistDataForAgent = defaultPricelistData.categories
      .map(formatCategory)
      .join('');
  }

  /* ---------- VERIFIED FAQ + OFFICIAL CLINIC POLICIES (Single Source of Truth) ---------- */
  const faqKeys = Object.keys(defaultContent)
    .filter((key) => key.startsWith('faq') && key.endsWith('_q'))
    .map((key) => key.replace('_q', ''));

  const curatedFaq = faqKeys
    .map((key) => {
      const q =
        defaultContent[`${key}_q`]?.[lang] ??
        defaultContent[`${key}_q`]?.['se-lat'] ??
        '';
      const a =
        defaultContent[`${key}_a`]?.[lang] ??
        defaultContent[`${key}_a`]?.['se-lat'] ??
        '';
      return q && a ? `Pitanje: ${q}\nOdgovor: ${a}` : '';
    })
    .filter(Boolean)
    .join('\n\n');

  const verifiedClinicFacts = [
    `### ZVANIČNE INFORMACIJE ORDINACIJE (CLINIC TRUTH)`,
    `- Adresa: ${CLINIC_TRUTH.address.street}, ${CLINIC_TRUTH.address.postalCode} ${CLINIC_TRUTH.address.city}`,
    `- Telefoni za zakazivanje i informacije: ${CLINIC_TRUTH.phones.primaryDisplay} i ${CLINIC_TRUTH.phones.altDisplay}`,
    `- Email: ${CLINIC_TRUTH.email}`,
    `- Radno vreme: Ponedeljak–Petak ${CLINIC_TRUTH.hours.monFri}, Subota ${CLINIC_TRUTH.hours.sat}, Nedelja: ${CLINIC_TRUTH.hours.sun}`,
    `- Način plaćanja: ${CLINIC_TRUTH.paymentPolicy}. Ordinacija NE prima platne kartice.`,
    `- Otkazivanje ili promena termina: Ne naplaćuje se nikakva naknada za otkazivanje termina. Molimo pacijentkinje da nas blagovremeno obaveste pozivom na ${CLINIC_TRUTH.phones.primaryDisplay}.`,
    `- Zakazivanje termina: Isključivo putem stranice za online zakazivanje (/appointments) ili telefonom na ${CLINIC_TRUTH.phones.primaryDisplay}. Ne zakazujemo termine putem WhatsApp-a.`,
    `- Verifikacija naloga i PDF nalazi: Pacijentkinje mogu poslati zahtev za verifikaciju direktno u Palm + aplikaciji (u sekciji Moj profil ili na početnoj strani), nakon čega im ordinacija otključava pristup PDF nalazima.`,
  ].join('\n');

  const prepChecklistsForAgent = [
    '### PRIPREMA ZA PREGLEDE I INTERVENCIJE',
    ...PREP_CHECKLISTS.map((checklist) => {
      const title = checklist.title[lang] ?? checklist.title['se-lat'];
      const subtitle = checklist.subtitle[lang] ?? checklist.subtitle['se-lat'];
      const steps = checklist.items
        .map((item) => `- ${item.text[lang] ?? item.text['se-lat']}`)
        .join('\n');
      return `#### ${title} (${subtitle})\n${steps}`;
    }),
  ].join('\n\n');

  faqDataForAgent = `${verifiedClinicFacts}\n\n${curatedFaq}\n\n${prepChecklistsForAgent}`;

  /* ---------- PROMOTIONS (Localized across se-lat, en, ru) ---------- */
  const effectiveLang: 'se-lat' | 'en' | 'ru' =
    lang === 'en' ? 'en' : lang === 'ru' ? 'ru' : 'se-lat';

  const promotionsByLang: Record<
    'se-lat' | 'en' | 'ru',
    Array<{ title: string; price: string; subtitle: string; features: string[] }>
  > = {
    'se-lat': [
      {
        title: 'Dijagnostička histeroskopija',
        price: '39.000 RSD',
        subtitle: 'Mogućnost ciljane biopsije endometrijuma · besplatna preoperativna konsultacija (ušteda 2.500 RSD)',
        features: [
          'Besplatna preoperativna konsultacija ginekologa',
          'Procena NK ćelija',
          'Ciljana priprema za VTO',
          'Endometrial Scratching po indikaciji',
        ],
      },
      {
        title: 'Operativna histeroskopija',
        price: '53.000 RSD (+ HP nalaz 5.500 RSD)',
        subtitle: 'Besplatna konsultacija + besplatne postoperativne kontrole',
        features: [
          'Ambulantna intervencija bez bolničkog zadržavanja',
          'HP nalaz gotov u roku od 4 dana',
          'Besplatna preoperativna konsultacija',
          'Besplatno postoperativno praćenje i kontrole',
        ],
      },
      {
        title: 'Labioplastika',
        price: '69.000 RSD',
        subtitle: 'Sve uključeno · besplatna konsultacija + analgosedacija + besplatne kontrole',
        features: [
          'Besplatna preoperativna konsultacija',
          'Bez bola u analgosedaciji uključeno u cenu',
          'Besplatne postoperativne kontrole i nega',
          'Brz oporavak uz diskretan, individualan pristup',
        ],
      },
    ],
    en: [
      {
        title: 'Diagnostic Hysteroscopy',
        price: '39,000 RSD',
        subtitle: 'Targeted endometrial biopsy option · complimentary preoperative consultation (2,500 RSD value)',
        features: [
          'Complimentary preoperative gynecologist consultation',
          'NK cell assessment',
          'Targeted IVF preparation',
          'Endometrial scratching when indicated',
        ],
      },
      {
        title: 'Operative Hysteroscopy',
        price: '53,000 RSD (+ Histopathology HP 5,500 RSD)',
        subtitle: 'Complimentary consultation + postoperative follow-up check-ups',
        features: [
          'Outpatient procedure with same-day recovery',
          'Histopathology (HP) report ready within 4 days',
          'Complimentary pre-procedure consultation',
          'Complimentary postoperative care and check-ups',
        ],
      },
      {
        title: 'Labiaplasty',
        price: '69,000 RSD',
        subtitle: 'All-inclusive package · consultation + analgosedation + follow-ups included',
        features: [
          'Complimentary preoperative consultation',
          'Painless analgosedation included in package price',
          'Complimentary postoperative care and check-ups',
          'Fast recovery with discreet, personalized care',
        ],
      },
    ],
    ru: [
      {
        title: 'Диагностическая гистероскопия',
        price: '39 000 RSD',
        subtitle: 'Возможность прицельной биопсии эндометрия · бесплатная предоперационная консультация (экономия 2 500 RSD)',
        features: [
          'Бесплатная предоперационная консультация гинеколога',
          'Оценка NK-клеток',
          'Подготовка к ЭКО',
          'Скретчинг эндометрия по показаниям',
        ],
      },
      {
        title: 'Оперативная гистероскопия',
        price: '53 000 RSD (+ гистология HP 5 500 RSD)',
        subtitle: 'Бесплатная консультация + бесплатный послеоперационный контроль',
        features: [
          'Амбулаторная процедура без госпитализации',
          'Результат гистологии (HP) готов за 4 дня',
          'Бесплатная консультация перед процедурой',
          'Бесплатное послеоперационное наблюдение и контроль',
        ],
      },
      {
        title: 'Лабиопластика',
        price: '69 000 RSD',
        subtitle: 'Всё включено · консультация + анальгоседация + бесплатный контроль',
        features: [
          'Бесплатная предоперационная консультация',
          'Безболезненная анальгоседация включена в стоимость',
          'Бесплатный послеоперационный уход и контроль',
          'Быстрое восстановление и деликатный подход',
        ],
      },
    ],
  };

  const promoLabels =
    effectiveLang === 'en'
      ? { promo: 'Promotion', price: 'Price', details: 'Details', includes: 'Includes' }
      : effectiveLang === 'ru'
      ? { promo: 'Акция', price: 'Цена', details: 'Детали', includes: 'Включает' }
      : { promo: 'Akcija', price: 'Cena', details: 'Detalji', includes: 'Uključuje' };

  promotionsDataForAgent = promotionsByLang[effectiveLang]
    .map(
      (p) => `${promoLabels.promo}: ${p.title}
${promoLabels.price}: ${p.price}
${promoLabels.details}: ${p.subtitle}
${promoLabels.includes}: ${p.features.join(', ')}`
    )
    .join('\n\n');

  /* ---------- ARTICLES ---------- */
  const articlesDataForAgent = defaultArticlesData.articles
    .map(article => {
      const title = article.title[lang] ?? article.title['se-lat'];
      const summary = article.summary[lang] ?? article.summary['se-lat'];
      return `Naslov: ${title}
Slug: ${article.slug}
Opis: ${summary}`;
    })
    .join('\n\n');

  /* ---------- RETURN ---------- */
  return {
    pricelistDataForAgent,
    promotionsDataForAgent,
    faqDataForAgent,
    teamDataForAgent,
    articlesDataForAgent,
  };
}
