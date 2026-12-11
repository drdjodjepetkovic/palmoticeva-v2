"use client";

import { useLanguage } from "@/context/language-context";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { MapPin, Mail, Phone, Clock, ArrowRight, Banknote } from 'lucide-react';
import type { AboutPageContent } from "@/lib/data/content";
import { useContent } from "@/hooks/use-content";

type ContactProps = {
  contact: AboutPageContent['contact'];
};

const CASH_NOTE: Record<string, string> = {
  'se-lat': 'Napomena: plaćanje u ordinaciji je u gotovini (RSD).',
  se: 'Напомена: плаћање у ординацији је у готовини (РСД).',
  en: 'Note: payment at the clinic is in cash (RSD).',
  ru: 'Примечание: оплата в клинике производится наличными (RSD).',
};

export function ContactSection({ contact }: ContactProps) {
  const { language } = useLanguage();
  const { role } = useAuth();
  const { t } = useContent([
    'about_directions_button',
    'about_booking_button'
  ]);
  const showCashNote = role !== 'verified' && role !== 'admin';

  if (!contact) return null;

  const mapQuery = "ginekološka ordinacija palmotićeva";
  const mapUrl = `https://www.google.com/maps?q=${encodeURIComponent(mapQuery)}`;
  const navigationUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(mapQuery)}`;

  const formatPhoneLink = (phone: string | undefined) => {
    if (!phone) return '#';
    const compact = phone.replace(/[\s()-]/g, '');
    if (compact.startsWith('+')) return `tel:${compact}`;
    if (compact.startsWith('0')) return `tel:+381${compact.slice(1)}`;
    return `tel:${compact}`;
  };

  return (
    <section className="grid md:grid-cols-2 gap-6 items-stretch">
      <Card className="atelier-card border-0 flex flex-col">
        <CardHeader className="pb-4">
          <h2 className="font-headline text-xl font-bold text-[#00284a] section-title">
            {contact.addressTitle?.[language]}
          </h2>
        </CardHeader>
        <CardContent className="space-y-4 text-sm flex-grow text-[#42474f]">
          {contact.addressLine1?.[language] && contact.addressLine2?.[language] && (
            <a href={mapUrl} target="_blank" rel="noopener noreferrer" className="flex items-start gap-3.5 hover:text-[#00284a] transition-colors">
              <MapPin className="h-5 w-5 mt-0.5 text-[#00A3AD] flex-shrink-0" />
              <span>{contact.addressLine1[language]}<br />{contact.addressLine2[language]}</span>
            </a>
          )}
          {contact.email?.[language] && (
            <a href={`mailto:${contact.email[language]}`} className="flex items-start gap-3.5 hover:text-[#00284a] transition-colors">
              <Mail className="h-5 w-5 mt-0.5 text-[#00A3AD] flex-shrink-0" />
              <span className="break-all">{contact.email[language]}</span>
            </a>
          )}
          {(contact.phone1?.[language] || contact.phone2?.[language]) && (
            <div className="flex items-start gap-3.5">
              <Phone className="h-5 w-5 mt-0.5 text-[#00A3AD] flex-shrink-0" />
              <div className="space-y-1">
                {contact.phone1?.[language] && (
                  <a href={formatPhoneLink(contact.phone1[language])} className="hover:text-[#00284a] transition-colors block font-medium text-[#00284a]">
                    {contact.phone1[language]}
                  </a>
                )}
                {contact.phone2?.[language] && (
                  <a href={formatPhoneLink(contact.phone2[language])} className="hover:text-[#00284a] transition-colors block font-medium text-[#00284a]">
                    {contact.phone2[language]}
                  </a>
                )}
              </div>
            </div>
          )}
        </CardContent>
        <div className="p-6 pt-0">
          <Button asChild variant="outline" className="w-full">
            <a href={navigationUrl} target="_blank" rel="noopener noreferrer" className="no-underline">
              {t('about_directions_button')} <ArrowRight className="h-4 w-4 ml-2" />
            </a>
          </Button>
        </div>
      </Card>

      <Card className="atelier-card border-0 flex flex-col">
        <CardHeader className="pb-4">
          <h2 className="font-headline text-xl font-bold text-[#00284a] section-title">
            {contact.hoursTitle?.[language]}
          </h2>
        </CardHeader>
        <CardContent className="space-y-4 text-sm flex-grow text-[#42474f]">
          {contact.weekdays?.[language] && (
            <div className="flex items-start gap-3.5">
              <Clock className="h-5 w-5 mt-0.5 text-[#00A3AD] flex-shrink-0" />
              <div>
                <strong className="text-[#00284a]">{contact.weekdays[language]}</strong> {contact.weekdaysHours?.[language]}
              </div>
            </div>
          )}
          {contact.saturday?.[language] && (
            <div className="flex items-start gap-3.5">
              <Clock className="h-5 w-5 mt-0.5 text-[#00A3AD] flex-shrink-0" />
              <div>
                <strong className="text-[#00284a]">{contact.saturday[language]}</strong> {contact.saturdayHours?.[language]}
              </div>
            </div>
          )}
          {showCashNote && (
            <div className="flex items-start gap-2.5 pt-2 text-xs text-slate-400">
              <Banknote className="h-4 w-4 mt-0.5 text-slate-400 flex-shrink-0" />
              <span>{CASH_NOTE[language] || CASH_NOTE['se-lat']}</span>
            </div>
          )}
        </CardContent>
        <div className="p-6 pt-0">
          <Button asChild className="w-full" size="lg">
            <Link href={`/${language}/appointments`} className="no-underline">
              {t('about_booking_button')} <ArrowRight className="h-4 w-4 ml-2" />
            </Link>
          </Button>
        </div>
      </Card>
    </section>
  );
}
