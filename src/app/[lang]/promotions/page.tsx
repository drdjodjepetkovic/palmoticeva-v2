"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BadgeCheck, Check, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/context/language-context";
import { normalizeActiveLanguage } from "@/lib/i18n/normalize-lang";
import type { LanguageCode } from "@/types/content";

type PromoItem = {
  id: string;
  serviceQuery: string;
  image: string;
  title: Record<LanguageCode, string>;
  imageTagline: Record<LanguageCode, string>;
  goldBadge: Record<LanguageCode, string>;
  priceAmount: string;
  priceAddendum?: Record<LanguageCode, string>;
  valueHighlight: Record<LanguageCode, string>;
  features: Record<LanguageCode, string[]>;
  ctaText: Record<LanguageCode, string>;
  featured?: boolean;
};

const PAGE_COPY: Record<
  LanguageCode,
  {
    eyebrow: string;
    title: string;
    subtitle: string;
    includedHeading: string;
  }
> = {
  "se-lat": {
    eyebrow: "Palm + · Specijalni paketi",
    title: "Akcije i specijalne ponude",
    subtitle:
      "Izdvojene ginekološke i estetske procedure sa uključenim besplatnim konsultacijama i postoperativnim kontrolama.",
    includedHeading: "Šta je sve uključeno bez doplate",
  },
  se: {
    eyebrow: "Palm + · Специјални пакети",
    title: "Акције и специјалне понуде",
    subtitle:
      "Издвојене гинеколошке и естетске процедуре са укљученим бесплатним консултацијама и постоперативним контролама.",
    includedHeading: "Шта је све укључено без доплате",
  },
  en: {
    eyebrow: "Palm + · Special Packages",
    title: "Promotions & Special Offers",
    subtitle:
      "Selected gynecological and aesthetic procedures with complimentary consultations and postoperative follow-ups.",
    includedHeading: "Included at no extra charge",
  },
  ru: {
    eyebrow: "Palm + · Специальные пакеты",
    title: "Акции и специальные предложения",
    subtitle:
      "Избранные гинекологические и эстетические процедуры с бесплатной консультацией и послеоперационным контролем.",
    includedHeading: "Что включено без доплаты",
  },
};

const PROMOTIONS: PromoItem[] = [
  {
    id: "diagnostic-hysteroscopy",
    serviceQuery: "Dijagnostička histeroskopija",
    image: "/images/promo-diagnostic-hysteroscopy.jpg",
    title: {
      "se-lat": "Dijagnostička histeroskopija",
      se: "Дијагностичка хистероскопија",
      en: "Diagnostic Hysteroscopy",
      ru: "Диагностическая гистероскопия",
    },
    imageTagline: {
      "se-lat": "Mogućnost ciljane biopsije endometrijuma",
      se: "Могућност циљане биопсије ендометријума",
      en: "Targeted endometrial biopsy option",
      ru: "Возможность прицельной биопсии эндометрия",
    },
    goldBadge: {
      "se-lat": "Besplatna konsultacija · Ušteda 2.500 RSD",
      se: "Бесплатна консултација · Уштеда 2.500 РСД",
      en: "Free Consultation · Save 2,500 RSD",
      ru: "Бесплатная консультация · Экономия 2 500 RSD",
    },
    priceAmount: "39.000",
    valueHighlight: {
      "se-lat": "Preoperativna konsultacija uključena (redovno 2.500 RSD)",
      se: "Преоперативна консултација укључена (редовно 2.500 РСД)",
      en: "Preoperative consultation included (2,500 RSD value)",
      ru: "Предоперационная консультация включена (обычно 2 500 RSD)",
    },
    features: {
      "se-lat": [
        "Besplatna preoperativna konsultacija ginekologa",
        "Procena NK ćelija",
        "Ciljana priprema za VTO",
        "Endometrial Scratching po indikaciji",
      ],
      se: [
        "Бесплатна преоперативна консултација гинеколога",
        "Процена НК ћелија",
        "Циљана припрема за ВТО",
        "Endometrial Scratching по индикацији",
      ],
      en: [
        "Complimentary preoperative gynecologist consultation",
        "NK cell assessment",
        "Targeted IVF preparation",
        "Endometrial scratching when indicated",
      ],
      ru: [
        "Бесплатная предоперационная консультация гинеколога",
        "Оценка NK-клеток",
        "Подготовка к ЭКО",
        "Скретчинг эндометрия по показаниям",
      ],
    },
    ctaText: {
      "se-lat": "Zakaži po akcijskoj ponudi",
      se: "Закажи по акцијској понуди",
      en: "Book Special Offer",
      ru: "Записаться по акции",
    },
  },
  {
    id: "operative-hysteroscopy",
    serviceQuery: "Operativna histeroskopija",
    image: "/images/promo-operative-hysteroscopy.jpg",
    featured: true,
    title: {
      "se-lat": "Operativna histeroskopija",
      se: "Оперативна хистероскопија",
      en: "Operative Hysteroscopy",
      ru: "Оперативная гистероскопия",
    },
    imageTagline: {
      "se-lat": "Ambulantna intervencija · brz oporavak istog dana",
      se: "Амбулантна интервенција · брз опоравак истог дана",
      en: "Outpatient procedure · same-day recovery",
      ru: "Амбулаторная процедура · восстановление в тот же день",
    },
    goldBadge: {
      "se-lat": "Najtraženiji paket · Besplatna konsultacija + kontrole",
      se: "Најтраженији пакет · Бесплатна консултација + контроле",
      en: "Most Requested · Free Consultation + Follow-ups",
      ru: "Самый популярный · Консультация + контроль",
    },
    priceAmount: "53.000",
    priceAddendum: {
      "se-lat": "+ HP nalaz 5.500 RSD",
      se: "+ ХП налаз 5.500 РСД",
      en: "+ Histopathology (HP) 5,500 RSD",
      ru: "+ гистология (HP) 5 500 RSD",
    },
    valueHighlight: {
      "se-lat": "Besplatna konsultacija (2.500 RSD) + postoperativne kontrole",
      se: "Бесплатна консултација (2.500 РСД) + постоперативне контроле",
      en: "Free consultation (2,500 RSD) + postoperative check-ups",
      ru: "Бесплатная консультация (2 500 RSD) + послеоперационный контроль",
    },
    features: {
      "se-lat": [
        "Besplatna konsultacija pre intervencije",
        "Besplatno postoperativno praćenje i kontrole",
        "Ambulantna intervencija bez bolničkog zadržavanja",
        "HP nalaz gotov u roku od 4 dana",
      ],
      se: [
        "Бесплатна консултација пре интервенције",
        "Бесплатно постоперативно праћење и контроле",
        "Амбулантна интервенција без болничког задржавања",
        "ХП налаз готов у року од 4 дана",
      ],
      en: [
        "Complimentary pre-procedure consultation",
        "Complimentary postoperative follow-up & check-ups",
        "Outpatient procedure with no hospital stay",
        "Histopathology report ready within 4 days",
      ],
      ru: [
        "Бесплатная консультация перед процедурой",
        "Бесплатное послеоперационное наблюдение и контроль",
        "Амбулаторная процедура без госпитализации",
        "Результат гистологии готов за 4 дня",
      ],
    },
    ctaText: {
      "se-lat": "Zakaži po akcijskoj ponudi",
      se: "Закажи по акцијској понуди",
      en: "Book Special Offer",
      ru: "Записаться по акции",
    },
  },
  {
    id: "labioplasty",
    serviceQuery: "Labioplastika",
    image: "/images/promo-labioplasty.jpg",
    title: {
      "se-lat": "Labioplastika",
      se: "Лабиопластика",
      en: "Labiaplasty",
      ru: "Лабиопластика",
    },
    imageTagline: {
      "se-lat": "Diskretan i individualan pristup u analgosedaciji",
      se: "Дискретан и индивидуалан приступ у аналгоседацији",
      en: "Discreet, personalized care under analgosedation",
      ru: "Деликатный индивидуальный подход под анальгоседацией",
    },
    goldBadge: {
      "se-lat": "Sve uključeno · Analgosedacija + besplatne kontrole",
      se: "Све укључено · Аналгоседација + бесплатне контроле",
      en: "All-Inclusive · Sedation + Free Follow-ups",
      ru: "Всё включено · Седация + бесплатный контроль",
    },
    priceAmount: "69.000",
    valueHighlight: {
      "se-lat": "Uključena konsultacija (2.500 RSD) + analgosedacija (6.500 RSD) + kontrole",
      se: "Укључена консултација (2.500 РСД) + аналгоседација (6.500 РСД) + контроле",
      en: "Includes consultation (2,500 RSD) + sedation (6,500 RSD) + follow-ups",
      ru: "Консультация (2 500 RSD) + седация (6 500 RSD) + контроль включены",
    },
    features: {
      "se-lat": [
        "Besplatna preoperativna konsultacija",
        "Bez bola u analgosedaciji uključeno u cenu",
        "Besplatne postoperativne kontrole i nega",
        "Brz oporavak uz diskretan, individualan pristup",
        "Visoko zadovoljstvo pacijentkinja",
      ],
      se: [
        "Бесплатна преоперативна консултација",
        "Без бола у аналгоседацији укључено у цену",
        "Бесплатне постоперативне контроле и нега",
        "Брз опоравак уз дискретан, индивидуалан приступ",
        "Високо задовољство пацијенткиња",
      ],
      en: [
        "Complimentary preoperative consultation",
        "Painless analgosedation included in package",
        "Complimentary postoperative care & check-ups",
        "Fast recovery with discreet, personalized care",
        "High patient satisfaction",
      ],
      ru: [
        "Бесплатная предоперационная консультация",
        "Безболезненная анальгоседация включена в стоимость",
        "Бесплатный послеоперационный уход и контроль",
        "Быстрое восстановление и деликатный подход",
        "Высокая удовлетворенность пациенток",
      ],
    },
    ctaText: {
      "se-lat": "Zakaži po akcijskoj ponudi",
      se: "Закажи по акцијској понуди",
      en: "Book Special Offer",
      ru: "Записаться по акции",
    },
  },
];

export default function PromotionsPage() {
  const { language } = useLanguage();
  const lang: LanguageCode = normalizeActiveLanguage(language);
  const copy = PAGE_COPY[lang];

  return (
    <div className="min-h-screen pb-24">
      {/* Compact London Navy Atelier Hero — no cash pill */}
      <section className="atelier-hero py-6 md:py-9">
        <div className="container mx-auto px-4 md:px-6 max-w-5xl text-center relative z-10">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 backdrop-blur-sm px-3 py-1 text-[11px] font-semibold tracking-wider uppercase text-[#F2C94C] mb-2.5">
            <Sparkles className="h-3.5 w-3.5" />
            {copy.eyebrow}
          </span>
          <h1 className="text-[clamp(1.6rem,3.6vw,2.45rem)] font-headline font-normal text-white tracking-tight leading-[1.15]">
            {copy.title}
          </h1>
          <p className="text-white/80 text-xs sm:text-sm mt-2 max-w-2xl mx-auto leading-relaxed">
            {copy.subtitle}
          </p>
        </div>
      </section>

      {/* Luxury Boutique-Clinic Promo Cards */}
      <div className="container mx-auto px-4 md:px-6 max-w-6xl py-7 md:py-12">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-7 items-stretch">
          {PROMOTIONS.map((promo, index) => (
            <article
              key={promo.id}
              className={`group rounded-2xl bg-white overflow-hidden flex flex-col transition-all duration-300 ${
                promo.featured
                  ? "ring-2 ring-[#F2C94C] shadow-[0_18px_44px_rgba(0,40,74,0.16)] lg:-translate-y-2"
                  : "border border-[#DCE6F0] shadow-[0_10px_28px_rgba(0,40,74,0.08)] hover:-translate-y-1 hover:shadow-[0_16px_38px_rgba(0,40,74,0.13)]"
              }`}
            >
              {/* Top 16:9 Luxury Visual Header */}
              <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#00284a] shrink-0">
                <Image
                  src={promo.image}
                  alt={promo.title[lang]}
                  fill
                  sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
                  priority={index === 0 || Boolean(promo.featured)}
                  className="object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                />
                {/* London Navy Depth Gradient */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-[#00284a]/95 via-[#003561]/55 to-[#00284a]/20"
                />

                {/* Top Gold Value Badge */}
                <div className="absolute inset-x-0 top-0 p-3.5 sm:p-4 flex items-start">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F2C94C] text-[#003561] px-3 py-1 text-[11px] font-bold tracking-wide shadow-[0_4px_14px_rgba(0,0,0,0.22)] leading-tight">
                    <Sparkles className="h-3 w-3 shrink-0" />
                    <span>{promo.goldBadge[lang]}</span>
                  </span>
                </div>

                {/* Procedure Name in Clean White Outfit Font */}
                <div className="absolute inset-x-0 bottom-0 px-5 pb-4 pt-8">
                  <h2 className="font-body text-xl sm:text-[1.35rem] font-bold text-white tracking-tight leading-snug drop-shadow-[0_2px_8px_rgba(0,0,0,0.45)]">
                    {promo.title[lang]}
                  </h2>
                  <p className="font-body text-xs text-white/85 mt-0.5 leading-snug">
                    {promo.imageTagline[lang]}
                  </p>
                </div>
              </div>

              {/* Contrasting Price & Real Value Block */}
              <div
                className={`px-5 sm:px-6 py-4 border-b ${
                  promo.featured
                    ? "bg-[#FDF8E6] border-[#F2C94C]/35"
                    : "bg-[#F7FAFC] border-[#E3ECF4]"
                }`}
              >
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <div className="flex items-baseline">
                    <span className="font-body text-[2rem] sm:text-[2.2rem] font-extrabold text-[#003561] tracking-tight leading-none">
                      {promo.priceAmount}
                    </span>
                    <span className="ml-1.5 text-sm font-semibold text-[#42474f]">
                      RSD
                    </span>
                  </div>
                  {promo.priceAddendum && (
                    <span className="inline-flex items-center rounded-md bg-[#003561]/8 px-2 py-0.5 text-[11.5px] font-semibold text-[#003561]">
                      {promo.priceAddendum[lang]}
                    </span>
                  )}
                </div>

                {/* Transparent Included Value Highlight */}
                <div className="mt-3 flex items-start gap-2 rounded-xl bg-[#FDF4D7] border border-[#F2C94C]/55 px-3 py-2 text-[11.5px] font-semibold text-[#003561] leading-snug">
                  <BadgeCheck className="h-4 w-4 text-[#007A82] shrink-0 mt-0.5" />
                  <span>{promo.valueHighlight[lang]}</span>
                </div>
              </div>

              {/* Included Features Checklist + CTA */}
              <div className="p-5 sm:p-6 flex-grow flex flex-col">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#007A82] mb-3.5">
                  {copy.includedHeading}
                </p>

                <ul className="space-y-2.5 mb-6 flex-grow">
                  {promo.features[lang].map((feature, fIdx) => (
                    <li
                      key={fIdx}
                      className="flex items-start gap-2.5 text-[13.5px] leading-snug"
                    >
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                          promo.featured
                            ? "bg-[#F2C94C]/30 text-[#003561]"
                            : "bg-[#00A3AD]/12 text-[#007A82]"
                        }`}
                      >
                        <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                      </span>
                      <span className="text-[#1a2b3c] font-medium">
                        {feature}
                      </span>
                    </li>
                  ))}
                </ul>

                <Button
                  asChild
                  size="lg"
                  variant={promo.featured ? "secondary" : "default"}
                  className={`w-full h-12 rounded-xl text-[14.5px] group/btn ${
                    promo.featured
                      ? "bg-[#F2C94C] text-[#003561] hover:bg-[#e5bc3e] font-bold shadow-[0_6px_18px_rgba(242,201,76,0.38)]"
                      : "bg-[#003561] text-white hover:bg-[#004980] font-semibold shadow-atelier"
                  }`}
                >
                  <Link
                    href={`/${lang}/appointments?usluga=${encodeURIComponent(
                      promo.title[lang]
                    )}`}
                    className="no-underline"
                  >
                    <span>{promo.ctaText[lang]}</span>
                    <ArrowRight className="ml-2 h-4 w-4 shrink-0 transition-transform group-hover/btn:translate-x-0.5" />
                  </Link>
                </Button>
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
