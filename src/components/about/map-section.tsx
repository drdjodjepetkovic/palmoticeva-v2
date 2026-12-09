"use client";

import { useState } from "react";
import { useLanguage } from "@/context/language-context";
import { Button } from "@/components/ui/button";
import { ArrowRight } from 'lucide-react';
import type { AboutPageContent } from "@/lib/data/content";
import { useContent } from "@/hooks/use-content";

type MapProps = {
  map: AboutPageContent['map'];
  contact: AboutPageContent['contact'];
  footer: AboutPageContent['footer'];
};

export function MapSection({ map, contact, footer }: MapProps) {
  const { language } = useLanguage();
  const { t } = useContent(['about_directions_button']);
  const [isOverlayVisible, setIsOverlayVisible] = useState(true);

  if (!map || !contact || !footer) return null;

  const mapQuery = "Palmotićeva 33, 11000 Beograd, Srbija";
  const mapUrl = `https://maps.google.com/maps?q=${encodeURIComponent(mapQuery)}&t=&z=16&ie=UTF8&iwloc=B&output=embed`;
  const navigationUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(mapQuery)}`;

  return (
    <section className="atelier-card overflow-hidden">
      <div className="relative h-[420px] sm:h-[460px]">
        <iframe
          src={mapUrl}
          width="100%"
          height="100%"
          style={{ border: 0 }}
          allowFullScreen={false}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          title="Lokacija ordinacije Palmotićeva"
          className="grayscale-[50%] contrast-110"
        />

        {isOverlayVisible && (
          <div
            className="absolute inset-0 z-10 flex flex-col justify-end items-center text-center cursor-pointer"
            onClick={() => setIsOverlayVisible(false)}
          >
            <div className="pt-20 pb-6 px-4 bg-gradient-to-t from-white via-white/90 to-transparent w-full">
              <div className="max-w-xl mx-auto">
                <h2 className="text-3xl font-headline font-bold text-[#00284a]">
                  {map.title[language]}
                </h2>
                <p className="mt-1.5 text-base text-[#42474f]">
                  {contact.addressLine1?.[language]}, {contact.addressLine2?.[language]}
                </p>
                <Button asChild size="lg" className="mt-5" onClick={(e) => e.stopPropagation()}>
                  <a href={navigationUrl} target="_blank" rel="noopener noreferrer" className="no-underline">
                    {t('about_directions_button')} <ArrowRight className="h-4 w-4 ml-2" />
                  </a>
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      <footer className="py-5 px-4 bg-[#f3f3f8]/80 text-center text-xs text-[#42474f] space-y-1">
        <p className="font-semibold text-[#00284a]">{footer.copyright[language].replace('{year}', new Date().getFullYear().toString())}</p>
        <p>{footer.address[language]}</p>
        <p>{footer.phones[language]}</p>
        <p>{footer.email[language]}</p>
      </footer>
    </section>
  );
}
