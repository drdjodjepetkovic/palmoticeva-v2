"use client";

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useLanguage } from '@/context/language-context';

// This page is obsolete as of the new verification flow.
// We redirect users to their profile page preserving active locale.
export default function VerifyCodePage() {
  const router = useRouter();
  const { language } = useLanguage();

  useEffect(() => {
    router.replace(`/${language}/my-profile`);
  }, [router, language]);

  return (
    <div className="container mx-auto py-10 px-4 md:px-6 flex justify-center">
      <p>Preusmeravanje...</p>
    </div>
  );
}