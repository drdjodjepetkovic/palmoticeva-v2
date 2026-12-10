'use client';

import { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/context/language-context';

const ERROR_COPY: Record<string, { title: string; desc: string; retry: string }> = {
  'se-lat': {
    title: 'Nešto je pošlo po zlu',
    desc: 'Došlo je do greške prilikom učitavanja stranice.',
    retry: 'Pokušaj ponovo',
  },
  se: {
    title: 'Нешто је пошло по злу',
    desc: 'Дошло је до грешке приликом учитавања странице.',
    retry: 'Покушај поново',
  },
  en: {
    title: 'Something went wrong',
    desc: 'An error occurred while loading this page.',
    retry: 'Try again',
  },
  ru: {
    title: 'Что-то пошло не так',
    desc: 'Произошла ошибка при загрузке страницы.',
    retry: 'Попробовать снова',
  },
};

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { language } = useLanguage();
  const copy = ERROR_COPY[language] || ERROR_COPY['se-lat'];

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex flex-col items-center justify-center min-h-[50vh] p-4 text-center">
      <h2 className="font-headline text-2xl font-normal text-[#003561] mb-3">{copy.title}</h2>
      <p className="text-muted-foreground mb-6 text-sm">{copy.desc}</p>
      <Button onClick={() => reset()}>{copy.retry}</Button>
    </div>
  );
}
