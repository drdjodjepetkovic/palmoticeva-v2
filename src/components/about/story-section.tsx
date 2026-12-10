"use client";

import { useLanguage } from "@/context/language-context";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Hospital } from 'lucide-react';
import type { AboutPageContent } from "@/lib/data/content";

type StoryProps = {
  story: AboutPageContent['story'];
};

export function StorySection({ story }: StoryProps) {
  const { language } = useLanguage();

  if (!story) return null;

  return (
    <section>
      <Card className="atelier-card border-0 overflow-hidden">
        <CardHeader className="pb-4">
          <h2 className="text-2xl font-headline font-bold text-[#00284a] section-title flex items-center gap-3">
            <Hospital className="h-6 w-6 text-[#00A3AD] shrink-0" />
            <span>{story.title?.[language]}</span>
          </h2>
        </CardHeader>
        <CardContent className="space-y-6">
          <p className="text-[#42474f] leading-relaxed text-base">
            {story.content?.[language]}
          </p>
          {story.imageUrl && (
            <div className="aspect-video bg-[#edeef2] rounded-xl overflow-hidden shadow-sm relative">
              <img
                src={story.imageUrl}
                alt={story.title?.[language] || "Čekaonica u ordinaciji Palmotićeva"}
                className="w-full h-full object-cover"
              />
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
