"use client";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useContent } from "@/hooks/use-content";
import { useLanguage } from "@/context/language-context";
import { HelpCircle, ArrowRight } from "lucide-react";
import Link from "next/link";

const contentIds = [
  'faq_page_title', 'faq_page_subtitle',
  'faq1_q', 'faq1_a',
  'faq2_q', 'faq2_a',
  'faq3_q', 'faq3_a',
  'faq4_q', 'faq4_a',
  'faq6_q', 'faq6_a',
  'faq7_q', 'faq7_a',
  'faq8_q', 'faq8_a',
  'faq9_q', 'faq9_a',
  'faq10_q', 'faq10_a',
  'faq11_q', 'faq11_a',
  'faq12_q', 'faq12_a',
  'faq13_q', 'faq13_a',
  'faq14_q', 'faq14_a',
  'faq20_q', 'faq20_a',
  'faq21_q', 'faq21_a',
  'faq22_q', 'faq22_a',
  'faq23_q', 'faq23_a',
  'faq_cta_title', 'faq_cta_button'
];

export default function FAQPage() {
  const { t } = useContent(contentIds);
  const { language } = useLanguage();

  const faqs = [
    { id: 'faq1', q: 'faq1_q', a: 'faq1_a' },
    { id: 'faq2', q: 'faq2_q', a: 'faq2_a' },
    { id: 'faq3', q: 'faq3_q', a: 'faq3_a' },
    { id: 'faq4', q: 'faq4_q', a: 'faq4_a' },
    { id: 'faq20', q: 'faq20_q', a: 'faq20_a' },
    { id: 'faq21', q: 'faq21_q', a: 'faq21_a' },
    { id: 'faq6', q: 'faq6_q', a: 'faq6_a' },
    { id: 'faq7', q: 'faq7_q', a: 'faq7_a' },
    { id: 'faq8', q: 'faq8_q', a: 'faq8_a' },
    { id: 'faq9', q: 'faq9_q', a: 'faq9_a' },
    { id: 'faq10', q: 'faq10_q', a: 'faq10_a' },
    { id: 'faq11', q: 'faq11_q', a: 'faq11_a' },
    { id: 'faq12', q: 'faq12_q', a: 'faq12_a' },
    { id: 'faq13', q: 'faq13_q', a: 'faq13_a' },
    { id: 'faq14', q: 'faq14_q', a: 'faq14_a' },
    { id: 'faq22', q: 'faq22_q', a: 'faq22_a' },
    { id: 'faq23', q: 'faq23_q', a: 'faq23_a' },
  ];

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs
      .map((faq) => ({
        "@type": "Question",
        name: t(faq.q),
        acceptedAnswer: {
          "@type": "Answer",
          text: t(faq.a),
        },
      }))
      .filter((item) => item.name && item.acceptedAnswer.text),
  };

  return (
    <div className="min-h-screen pb-24">
      <section className="atelier-hero py-8 md:py-10">
        <div className="container mx-auto max-w-4xl px-4 text-center relative z-10">
          <h1 className="text-[clamp(1.6rem,3.6vw,2.4rem)] font-headline font-normal text-white tracking-tight leading-[1.15]">
            {t('faq_page_title')}
          </h1>
          <p className="mt-2.5 text-xs sm:text-sm text-white/80 max-w-2xl mx-auto leading-relaxed">
            {t('faq_page_subtitle')}
          </p>
        </div>
      </section>

      <div className="container mx-auto max-w-4xl px-4 py-8 md:py-12 space-y-8">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema).replace(/</g, '\\u003c') }}
        />

        <Card className="atelier-card border-0">
          <CardContent className="p-5 sm:p-8">
            <Accordion type="single" collapsible className="w-full">
              {faqs.map((faq) => (
                <AccordionItem
                  key={faq.id}
                  value={faq.id}
                  className="border-b border-[#00284a]/[0.07] last:border-b-0"
                >
                  <AccordionTrigger className="text-left font-headline text-base sm:text-lg font-semibold text-[#00284a] hover:text-[#007A82] data-[state=open]:text-[#007A82] hover:no-underline py-5">
                    {t(faq.q)}
                  </AccordionTrigger>
                  <AccordionContent className="text-sm sm:text-base text-[#42474f] leading-relaxed pb-5 whitespace-pre-line">
                    {t(faq.a)}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </CardContent>
        </Card>

        <Card className="atelier-card border-0">
          <CardContent className="p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-[#00A3AD]/10 text-[#007A82] flex items-center justify-center shrink-0">
                <HelpCircle className="h-5 w-5" />
              </div>
              <h2 className="font-headline text-xl font-bold text-[#00284a]">
                {t('faq_cta_title')}
              </h2>
            </div>
            <Button asChild size="lg" className="w-full sm:w-auto shrink-0">
              <Link href={`/${language}/appointments`} className="no-underline">
                {t('faq_cta_button')}
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
