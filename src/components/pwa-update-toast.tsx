
"use client";

import { usePwaUpdate } from "@/hooks/use-pwa-update";
import { useLanguage } from "@/context/language-context";
import { Button } from "@/components/ui/button";
import { Toast, ToastAction, ToastDescription, ToastTitle } from "@/components/ui/toast";
import { Rocket } from "lucide-react";

const UPDATE_COPY: Record<string, { title: string; desc: string; refresh: string }> = {
  'se-lat': {
    title: 'Nova verzija dostupna',
    desc: 'Osvežite aplikaciju da vidite najnovije izmene.',
    refresh: 'Osveži',
  },
  se: {
    title: 'Нова верзија доступна',
    desc: 'Освежите апликацију да видите најновије измене.',
    refresh: 'Освежи',
  },
  en: {
    title: 'New version available',
    desc: 'Refresh the app to get the latest updates.',
    refresh: 'Refresh',
  },
  ru: {
    title: 'Доступна новая версия',
    desc: 'Обновите приложение, чтобы загрузить последние улучшения.',
    refresh: 'Обновить',
  },
};

export function PwaUpdateToast() {
  const { updateAvailable, refresh } = usePwaUpdate();
  const { language } = useLanguage();
  const copy = UPDATE_COPY[language] || UPDATE_COPY['se-lat'];

  if (!updateAvailable) {
    return null;
  }

  return (
    <Toast duration={Infinity}>
      <div className="grid gap-1">
        <ToastTitle className="flex items-center gap-2">
          <Rocket className="h-5 w-5 text-primary" />
          <span>{copy.title}</span>
        </ToastTitle>
        <ToastDescription>{copy.desc}</ToastDescription>
      </div>
      <ToastAction asChild altText={copy.refresh}>
        <Button onClick={refresh}>{copy.refresh}</Button>
      </ToastAction>
    </Toast>
  );
}
