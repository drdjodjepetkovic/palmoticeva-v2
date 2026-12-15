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

  /* ---------- PROMOTIONS (Static for now) ---------- */
  const promotions = [
    {
      title: 'Dijagnostička histeroskopija',
      price: '39000',
      subtitle: 'mogućnost biopsije endometrijuma',
      features: [
        'NK ćelije',
        'Konsultacija',
        'Priprema za VTO',
        'Endometrial Scratching',
      ],
    },
    {
      title: 'Operativna histeroskopija',
      price: '53000',
      subtitle: '+ HP nalaz 5500',
      features: [
        'Ambulantno lečenje',
        'HP u roku od 4 dana',
        'Besplatna konsultacija',
        'Postoperativno lečenje',
      ],
    },
    {
      title: 'Labioplastika',
      price: '69000',
      subtitle: 'Besplatna konsultacija',
      features: [
        'Postoperativna nega',
        'Potpuna saradnja',
        'Brz oporavak',
        'Bez bola u analgosedaciji',
        'Besplatne kontrole',
        'Zadovoljne pacijentkinje',
      ],
    },
  ];

  promotionsDataForAgent = promotions
    .map(
      (p) => `Akcija: ${p.title}
Cena: ${p.price} RSD
Detalji: ${p.subtitle}
Uključuje: ${p.features.join(', ')}`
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
