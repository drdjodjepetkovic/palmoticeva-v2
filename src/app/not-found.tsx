"use client";

import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/context/language-context';

const NOT_FOUND_COPY: Record<string, { title: string; desc: string; homeBtn: string }> = {
  'se-lat': {
    title: 'Stranica nije pronađena',
    desc: 'Žao nam je, stranica koju ste tražili ne postoji ili je premeštena.',
    homeBtn: 'Nazad na početnu',
  },
  se: {
    title: 'Страница није пронађена',
    desc: 'Жао нам је, страница коју сте тражили не постоји или је премештена.',
    homeBtn: 'Назад на почетну',
  },
  en: {
    title: 'Page Not Found',
    desc: 'Sorry, the page you were looking for does not exist or has been moved.',
    homeBtn: 'Back to Home',
  },
  ru: {
    title: 'Страница не найдена',
    desc: 'К сожалению, запрошенная страница не существует или была перемещена.',
    homeBtn: 'На главную',
  },
};

export default function NotFound() {
  const { language } = useLanguage();
  const copy = NOT_FOUND_COPY[language] || NOT_FOUND_COPY['se-lat'];

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center p-6">
      <h1 className="font-headline text-6xl font-normal text-[#003561]">404</h1>
      <h2 className="font-headline text-2xl font-normal text-[#003561] mt-4 mb-2">{copy.title}</h2>
      <p className="text-sm text-muted-foreground max-w-md mb-6">{copy.desc}</p>
      <Button asChild>
        <Link href={`/${language}`}>{copy.homeBtn}</Link>
      </Button>
    </div>
  );
}
