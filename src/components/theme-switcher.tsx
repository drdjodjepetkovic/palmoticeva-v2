"use client";

import * as React from "react";
import { Landmark } from "lucide-react";

export default function ThemeSwitcher() {
  React.useEffect(() => {
    if (!document.body.className.includes('theme-london')) {
      document.body.className = `${document.body.className.replace(/theme-\w+/g, '').trim()} theme-london`.trim();
    }
  }, []);

  return (
    <div className="inline-flex items-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-sm font-medium text-foreground">
      <Landmark className="h-4 w-4 text-primary" />
      <span>Clinical Atelier (Palmotićeva London)</span>
    </div>
  );
}
