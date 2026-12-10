"use client";

import { useLanguage } from "@/context/language-context";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ChevronDown, Globe } from "lucide-react";
import type { LanguageCode } from "@/types/content";
import { cn } from "@/lib/utils";

const shortCodes: Record<LanguageCode, string> = {
  en: "EN",
  se: "SR",
  "se-lat": "SR",
  ru: "RU",
};

const options: { code: LanguageCode; short: string; label: string }[] = [
  { code: "se-lat", short: "SR", label: "Srpski" },
  { code: "en", short: "EN", label: "English" },
  { code: "ru", short: "RU", label: "Русский" },
];

export default function LanguageSwitcher() {
  const { language, setLanguage } = useLanguage();
  const ariaLabel =
    language === "en"
      ? "Select language"
      : language === "ru"
      ? "Выбрать язык"
      : language === "se"
      ? "Изаберите језик"
      : "Izaberite jezik";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={ariaLabel}
          className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full bg-white/[0.08] border border-white/20 text-white hover:bg-white/15 transition-colors text-xs font-semibold tracking-wide focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2C94C]"
        >
          <Globe className="h-4 w-4 text-[#00A3AD]" />
          <span>{shortCodes[language] || "SR"}</span>
          <ChevronDown className="h-3.5 w-3.5 text-white/70" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-36 rounded-xl shadow-atelier-hover border-0 p-1">
        {options.map((opt) => {
          const active =
            opt.code === language || (opt.code === "se-lat" && language === "se");
          return (
            <DropdownMenuItem
              key={opt.code}
              onClick={() => setLanguage(opt.code)}
              className={cn(
                "rounded-lg cursor-pointer flex items-center justify-between text-xs py-2 px-2.5",
                active
                  ? "bg-[#EAF3F8] text-[#003561] font-semibold"
                  : "text-[#191c1f] hover:bg-[#F2F6FA]"
              )}
            >
              <span>{opt.label}</span>
              <span className="text-[11px] opacity-65 font-semibold">{opt.short}</span>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
