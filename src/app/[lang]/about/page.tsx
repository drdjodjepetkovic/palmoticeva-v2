"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { useLanguage } from "@/context/language-context";
import { StorySection } from "@/components/about/story-section";
import { ContactSection } from "@/components/about/contact-section";
import { TeamSection } from "@/components/about/team-section";
import { MapSection } from "@/components/about/map-section";
import { doc, getDoc } from 'firebase/firestore';
import { db } from "@/lib/firebase/client";
import { type AboutPageContent, defaultAboutPageContent } from '@/lib/data/content';
import { CLINIC_TRUTH, getYearsOfExperience } from '@/lib/data/clinic-truth';

export default function AboutPage() {
  const { language } = useLanguage();
  const [content, setContent] = useState<AboutPageContent>(defaultAboutPageContent);

  const fetchContent = useCallback(async () => {
    try {
      const docRef = doc(db, 'page_content', 'about');
      const docSnap = await getDoc(docRef);

      if (docSnap.exists()) {
        const data = docSnap.data() as AboutPageContent;
        if (typeof data.version === 'number' && data.version >= defaultAboutPageContent.version) {
          setContent({
            ...defaultAboutPageContent,
            ...data,
            home_cards: data.home_cards?.length ? data.home_cards : defaultAboutPageContent.home_cards,
          });
        }
      }
    } catch (error) {
      console.error("Error fetching about page content: ", error);
    }
  }, []);

  useEffect(() => {
    fetchContent();
  }, [fetchContent]);

  const years = getYearsOfExperience();
  const subtitleMap: Record<string, string> = {
    'se-lat': `Palmotićeva 33, Beograd · Više od ${years} godina tradicije (od ${CLINIC_TRUTH.foundedYear}.)`,
    se: `Палмотићева 33, Београд · Више од ${years} година традиције (од ${CLINIC_TRUTH.foundedYear}.)`,
    en: `Palmotićeva 33, Belgrade · Over ${years} years of excellence (since ${CLINIC_TRUTH.foundedYear})`,
    ru: `Палмотичева 33, Белград · Более ${years} лет опыта (с ${CLINIC_TRUTH.foundedYear} года)`,
  };

  return (
    <div className="min-h-screen pb-24">
      <section className="atelier-hero py-8 md:py-10">
        <div className="container mx-auto px-4 md:px-6 max-w-5xl text-center relative z-10">
          <h1 className="text-[clamp(1.6rem,3.6vw,2.45rem)] font-headline font-normal text-white tracking-tight leading-[1.15]">
            {content.title?.[language] || defaultAboutPageContent.title['se-lat']}
          </h1>
          <p className="mt-2 text-xs sm:text-sm text-white/80 max-w-2xl mx-auto">
            {subtitleMap[language] || subtitleMap['se-lat']}
          </p>
        </div>
      </section>

      <div className="container mx-auto px-4 md:px-6 max-w-5xl py-8 md:py-12 grid grid-cols-1 gap-10 md:gap-12">
        <StorySection story={content.story} />
        <ContactSection contact={content.contact} />
        <TeamSection team={content.team} />
        <MapSection map={content.map} contact={content.contact} footer={content.footer} />
      </div>
    </div>
  );
}
