"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ArrowRight, Banknote, Check } from "lucide-react";
import Link from "next/link";
import { useLanguage } from "@/context/language-context";
import type { LanguageCode } from "@/types/content";

type PromoItem = {
  serviceQuery: string;
  title: Record<LanguageCode, string>;
  price: string;
  subtitle: Record<LanguageCode, string>;
  features: Record<LanguageCode, string[]>;
  buttonText: Record<LanguageCode, string>;
  badge?: Record<LanguageCode, string>;
  featured?: boolean;
};

const HERO_COPY: Record<LanguageCode, { title: string; subtitle: string; cashBadge: string }> = {
  "se-lat": {
    title: "Akcije i specijalne ponude",
    subtitle: "Izdvojene ginekološke i estetske intervencije uz besplatne konsultacije i postoperativne kontrole.",
    cashBadge: "Isključivo gotovina (RSD)",
  },
  se: {
    title: "Акције и специјалне понуде",
    subtitle: "Издвојене гинеколошке и естетске интервенције уз бесплатне консултације и постоперативне контроле.",
    cashBadge: "Искључиво готовина (РСД)",
  },
  en: {
    title: "Promotions & Special Offers",
    subtitle: "Selected gynecological and aesthetic procedures with complimentary consultations and follow-up check-ups.",
    cashBadge: "Cash payment only (RSD)",
  },
  ru: {
    title: "Акции и специальные предложения",
    subtitle: "Избранные гинекологические и эстетические процедуры с бесплатной консультацией и послеоперационным контролем.",
    cashBadge: "Оплата только наличными (RSD)",
  },
};

const promotions: PromoItem[] = [
  {
    serviceQuery: "Dijagnostička histeroskopija",
    title: {
      "se-lat": "Dijagnostička histeroskopija",
      se: "Дијагностичка хистероскопија",
      en: "Diagnostic Hysteroscopy",
      ru: "Диагностическая гистероскопия",
    },
    price: "39.000 RSD",
    subtitle: {
      "se-lat": "Mogućnost ciljane biopsije endometrijuma",
      se: "Могућност циљане биопсије ендометријума",
      en: "Targeted endometrial biopsy option",
      ru: "Возможность прицельной биопсии эндометрия",
    },
    features: {
      "se-lat": ["Procena NK ćelija", "Preoperativna konsultacija", "Priprema za VTO", "Endometrial Scratching"],
      se: ["Процена НК ћелија", "Преоперативна консултација", "Припрема за ВТО", "Endometrial Scratching"],
      en: ["NK cell assessment", "Preoperative consultation", "IVF preparation", "Endometrial scratching"],
      ru: ["Оценка NK-клеток", "Предоперационная консультация", "Подготовка к ЭКО", "Скретчинг эндометрия"],
    },
    buttonText: {
      "se-lat": "Zakažite pregled",
      se: "Закажите преглед",
      en: "Book Appointment",
      ru: "Записаться на прием",
    },
  },
  {
    serviceQuery: "Operativna histeroskopija",
    featured: true,
    badge: {
      "se-lat": "Najtraženije",
      se: "Најтраженије",
      en: "Most Requested",
      ru: "Самое популярное",
    },
    title: {
      "se-lat": "Operativna histeroskopija",
      se: "Оперативна хистероскопија",
      en: "Operative Hysteroscopy",
      ru: "Оперативная гистероскопия",
    },
    price: "53.000 RSD",
    subtitle: {
      "se-lat": "+ HP nalaz 5.500 RSD",
      se: "+ ХП налаз 5.500 РСД",
      en: "+ Histopathology (HP) 5,500 RSD",
      ru: "+ гистология (HP) 5 500 RSD",
    },
    features: {
      "se-lat": ["Ambulantna intervencija", "HP nalaz u roku od 4 dana", "Besplatna konsultacija", "Postoperativno praćenje"],
      se: ["Амбулантна интервенција", "ХП налаз у року од 4 дана", "Бесплатна консултација", "Постоперативно праћење"],
      en: ["Outpatient procedure", "HP report within 4 days", "Free consultation", "Postoperative follow-up"],
      ru: ["Амбулаторная процедура", "Результат гистологии за 4 дня", "Бесплатная консультация", "Послеоперационное наблюдение"],
    },
    buttonText: {
      "se-lat": "Zakažite pregled",
      se: "Закажите преглед",
      en: "Book Appointment",
      ru: "Записаться на прием",
    },
  },
  {
    serviceQuery: "Labioplastika",
    title: {
      "se-lat": "Labioplastika",
      se: "Лабиопластика",
      en: "Labiaplasty",
      ru: "Лабиопластика",
    },
    price: "69.000 RSD",
    subtitle: {
      "se-lat": "Besplatna konsultacija",
      se: "Бесплатна консултација",
      en: "Free consultation included",
      ru: "Бесплатная консультация включена",
    },
    features: {
      "se-lat": [
        "Postoperativna nega",
        "Diskretan i individualan pristup",
        "Brz oporavak",
        "Bez bola u analgosedaciji",
        "Besplatne kontrole",
        "Visoko zadovoljstvo pacijentkinja",
      ],
      se: [
        "Постоперативна нега",
        "Дискретан и индивидуалан приступ",
        "Брз опоравак",
        "Без бола у аналгоседацији",
        "Бесплатне контроле",
        "Високо задовољство пацијенткиња",
      ],
      en: [
        "Postoperative care",
        "Discreet, personalized approach",
        "Fast recovery",
        "Painless under analgosedation",
        "Free follow-up check-ups",
        "High patient satisfaction",
      ],
      ru: [
        "Послеоперационный уход",
        "Деликатный индивидуальный подход",
        "Быстрое восстановление",
        "Безболезненно под анальгоседацией",
        "Бесплатные контрольные осмотры",
        "Высокая удовлетворенность пациенток",
      ],
    },
    buttonText: {
      "se-lat": "Zakažite konsultaciju",
      se: "Закажите консултацију",
      en: "Book Free Consultation",
      ru: "Записаться на консультацию",
    },
  },
];

function renderPrice(raw: string) {
  const clean = raw.replace(/\s*RSD$/i, "").trim();
  return (
    <div className="text-center my-4">
      <span className="font-headline text-4xl sm:text-[2.6rem] font-bold text-[#00284a] tracking-tight">
        {clean}
      </span>
      <span className="ml-1.5 text-sm font-semibold text-[#42474f]">RSD</span>
    </div>
  );
}

export default function PromotionsPage() {
  const { language } = useLanguage();
  const lang = (language in HERO_COPY ? language : "se-lat") as LanguageCode;
  const hero = HERO_COPY[lang];

  return (
    <div className="min-h-screen pb-24">
      <section className="atelier-hero py-8 md:py-10">
        <div className="container mx-auto px-4 md:px-6 max-w-5xl text-center relative z-10">
          <h1 className="text-[clamp(1.6rem,3.6vw,2.4rem)] font-headline font-normal text-white tracking-tight leading-[1.15]">
            {hero.title}
          </h1>
          <p className="text-white/80 text-xs sm:text-sm mt-2 max-w-2xl mx-auto leading-relaxed">
            {hero.subtitle}
          </p>
          <div className="mt-4 flex justify-center">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 backdrop-blur-sm px-3.5 py-1.5 text-xs font-medium text-white/95">
              <Banknote className="h-3.5 w-3.5 text-[#99CCCF]" />
              {hero.cashBadge}
            </span>
          </div>
        </div>
      </section>

      <div className="container mx-auto px-4 md:px-6 max-w-5xl py-10 md:py-14">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8 items-stretch">
          {promotions.map((promo, index) => (
            <Card
              key={index}
              className={`atelier-card border-0 flex flex-col transition-all duration-300 ${
                promo.featured
                  ? "ring-1 ring-[#00A3AD]/30 shadow-[0_12px_32px_rgba(0,40,74,0.10)] lg:-translate-y-1.5"
                  : "hover:-translate-y-1"
              }`}
            >
              <CardContent className="p-7 sm:p-8 flex-grow flex flex-col">
                <div className="min-h-[28px] flex justify-center mb-2">
                  {promo.badge && (
                    <span className="inline-flex items-center rounded-full bg-[#00284a] text-white px-3 py-0.5 text-[11px] font-semibold tracking-wide uppercase">
                      {promo.badge[lang]}
                    </span>
                  )}
                </div>
                <h2 className="text-xl sm:text-2xl font-headline font-bold text-center text-[#00284a] leading-snug">
                  {promo.title[lang]}
                </h2>
                {renderPrice(promo.price)}
                <p className="text-center text-sm mb-7 text-[#42474f]">
                  {promo.subtitle[lang]}
                </p>
                <ul className="space-y-3 mb-8 flex-grow">
                  {promo.features[lang].map((feature, fIdx) => (
                    <li key={fIdx} className="flex items-start gap-3 text-sm">
                      <span className="w-5 h-5 rounded-full bg-[#00A3AD]/10 text-[#007A82] flex items-center justify-center shrink-0 mt-0.5">
                        <Check className="h-3.5 w-3.5" />
                      </span>
                      <span className="text-[#191c1f] leading-relaxed">{feature}</span>
                    </li>
                  ))}
                </ul>
                <Button asChild size="lg" className="w-full">
                  <Link
                    href={`/${language}/appointments?usluga=${encodeURIComponent(promo.serviceQuery)}`}
                    className="no-underline"
                  >
                    {promo.buttonText[lang]}
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Link>
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
