"use client";

import { useLanguage } from "@/context/language-context";
import { Card, CardContent } from "@/components/ui/card";
import type { AboutPageContent } from "@/lib/data/content";

type TeamProps = {
  team: AboutPageContent['team'];
};

export function TeamSection({ team }: TeamProps) {
  const { language } = useLanguage();

  if (!team || !Array.isArray(team.members)) return null;

  return (
    <section className="space-y-6">
      <div className="space-y-2">
        {team.title?.[language] && (
          <h2 className="text-2xl sm:text-3xl font-headline font-bold text-[#00284a] section-title">
            {team.title[language]}
          </h2>
        )}
        {team.subtitle?.[language] && (
          <p className="max-w-3xl text-[#42474f] pl-4 leading-relaxed">
            {team.subtitle[language]}
          </p>
        )}
      </div>

      <div className="space-y-6">
        {team.members.map((member, index) => {
          const name = member.name?.[language];
          const specialization = member.specialization?.[language];
          const bio = member.bio?.[language];

          return (
            <Card key={index} className="atelier-card border-0 text-left">
              <CardContent className="p-6 sm:p-8 flex flex-col md:flex-row items-center md:items-start gap-6 sm:gap-8">
                <div className="w-32 h-32 flex-shrink-0 rounded-full overflow-hidden ring-2 ring-[#00284a]/10 shadow-sm">
                  <img
                    src={member.avatar}
                    alt={name || "Lekar ordinacije Palmotićeva"}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="text-center md:text-left flex-grow">
                  {name && (
                    <h3 className="font-headline text-xl sm:text-2xl font-bold text-[#00284a]">
                      {name}
                    </h3>
                  )}
                  {specialization && (
                    <p className="text-[#007A82] font-semibold text-sm sm:text-base mt-1 mb-4">
                      {specialization}
                    </p>
                  )}
                  {bio && (
                    <p className="text-[#42474f] text-sm sm:text-base leading-relaxed whitespace-pre-line">
                      {bio}
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
