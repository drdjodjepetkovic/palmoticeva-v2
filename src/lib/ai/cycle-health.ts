import { Cycle, DailyEvent } from '@/types/user';
import { diffCalendarDays } from '@/lib/cycle-utils';

export interface CycleHealthReport {
  averageCycleLength: number;
  averagePeriodLength: number;
  regularity: 'Regular' | 'Irregular' | 'Unknown';
  commonSymptoms: string[];
  veryLongCycles: number[];
  prolongedBleedings: number[];
  textSummary: string;
}

export function analyzeCycleHealth(cycles: Cycle[], events: DailyEvent[]): CycleHealthReport {
  if (!cycles || cycles.length === 0) {
    return {
      averageCycleLength: 0,
      averagePeriodLength: 0,
      regularity: 'Unknown',
      commonSymptoms: [],
      veryLongCycles: [],
      prolongedBleedings: [],
      textSummary: 'Nema dovoljno podataka za analizu ciklusa.',
    };
  }

  const sortedCycles = [...cycles].sort((a, b) =>
    diffCalendarDays(new Date(a.startDate), new Date(b.startDate))
  );

  const cycleLengths: number[] = [];
  const veryLongCycles: number[] = [];
  let hasAmenorrheaGap = false;

  for (let i = 0; i < sortedCycles.length - 1; i++) {
    const currentStart = new Date(sortedCycles[i].startDate);
    const nextStart = new Date(sortedCycles[i + 1].startDate);
    const length = diffCalendarDays(nextStart, currentStart);
    if (length >= 45) {
      veryLongCycles.push(length);
    }
    if (length >= 90) {
      hasAmenorrheaGap = true;
    }
    // Exclude extreme amenorrhea (>=100d) from typical average so mean stays realistic,
    // while still tracking it explicitly in veryLongCycles and textSummary.
    if (length > 15 && length < 100) {
      cycleLengths.push(length);
    }
  }

  const averageCycleLength =
    cycleLengths.length > 0
      ? Math.round(cycleLengths.reduce((a, b) => a + b, 0) / cycleLengths.length)
      : 0;

  // Bleeding duration (endDate marks end of period bleeding)
  const periodLengths: number[] = [];
  const prolongedBleedings: number[] = [];

  sortedCycles.forEach((cycle) => {
    if (cycle.endDate) {
      const start = new Date(cycle.startDate);
      const end = new Date(cycle.endDate);
      const length = diffCalendarDays(end, start) + 1; // inclusive
      if (length > 7) {
        prolongedBleedings.push(length);
      }
      if (length > 0 && length < 15) {
        periodLengths.push(length);
      }
    }
  });

  const averagePeriodLength =
    periodLengths.length > 0
      ? Math.round(periodLengths.reduce((a, b) => a + b, 0) / periodLengths.length)
      : 0;

  let regularity: 'Regular' | 'Irregular' | 'Unknown' = 'Unknown';
  if (cycleLengths.length >= 2) {
    const minLen = Math.min(...cycleLengths);
    const maxLen = Math.max(...cycleLengths);
    regularity = maxLen - minLen <= 4 && veryLongCycles.length === 0 ? 'Regular' : 'Irregular';
  } else if (veryLongCycles.length > 0) {
    regularity = 'Irregular';
  }

  const symptomCounts: Record<string, number> = {};
  events.forEach((event) => {
    if (event.pain) symptomCounts['Bolovi'] = (symptomCounts['Bolovi'] || 0) + 1;
    if (event.mood) symptomCounts['Promene raspoloženja'] = (symptomCounts['Promene raspoloženja'] || 0) + 1;
    if (event.spotting) symptomCounts['Tačkasto krvarenje'] = (symptomCounts['Tačkasto krvarenje'] || 0) + 1;
    if (event.hotFlashes) symptomCounts['Valunzi'] = (symptomCounts['Valunzi'] || 0) + 1;
    if (event.insomnia) symptomCounts['Nesanica'] = (symptomCounts['Nesanica'] || 0) + 1;
  });

  const commonSymptoms = Object.entries(symptomCounts)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 3)
    .map(([name]) => name);

  let textSummary = `**IZVEŠTAJ O CIKLUSIMA:**\n`;
  textSummary += `- Ukupan broj zabeleženih ciklusa: ${cycles.length}\n`;

  if (averageCycleLength > 0) {
    textSummary += `- Prosečna dužina ciklusa: ${averageCycleLength} dana (${
      regularity === 'Regular' ? 'Redovni' : 'Neredovni'
    })\n`;
  } else {
    textSummary += `- Prosečna dužina ciklusa: Nema dovoljno podataka (potrebna bar 2 ciklusa)\n`;
  }

  if (averagePeriodLength > 0) {
    textSummary += `- Prosečno trajanje menstruacije: ${averagePeriodLength} dana\n`;
  }

  if (commonSymptoms.length > 0) {
    textSummary += `- Najčešći simptomi: ${commonSymptoms.join(', ')}\n`;
  } else {
    textSummary += `- Nema zabeleženih simptoma.\n`;
  }

  if (averageCycleLength > 0 && (averageCycleLength < 21 || averageCycleLength > 35)) {
    textSummary += `\n⚠️ **NAPOMENA:** Vaši ciklusi su ${
      averageCycleLength < 21 ? 'kraći' : 'duži'
    } od proseka (21-35 dana). Preporučuje se konsultacija sa ginekologom.\n`;
  }

  if (hasAmenorrheaGap) {
    textSummary += `\n⚠️ **NAPOMENA:** Zabeležen je razmak između ciklusa od 90 ili više dana (produženi izostanak menstruacije / amenoreja ili pauza u praćenju). Preporučuje se ginekološki pregled i ultrazvuk.\n`;
  } else if (veryLongCycles.length > 0) {
    textSummary += `\n⚠️ **NAPOMENA:** Zabeležen je ciklus duži od 45 dana (${veryLongCycles.join(', ')} dana). Preporučuje se konsultacija sa ginekologom.\n`;
  }

  if (prolongedBleedings.length > 0) {
    const hasHeavyOrExtreme = prolongedBleedings.some((d) => d >= 15);
    textSummary += hasHeavyOrExtreme
      ? `\n⚠️ **NAPOMENA:** Zabeleženo je produženo krvarenje od 15 ili više dana (${prolongedBleedings.join(', ')} dana). Savetuje se pregled ginekologa.\n`
      : `\n⚠️ **NAPOMENA:** Vaše menstruacije traju duže od 7 dana (${prolongedBleedings.join(', ')} dana), što može ukazivati na obilnija krvarenja.\n`;
  }

  return {
    averageCycleLength,
    averagePeriodLength,
    regularity,
    commonSymptoms,
    veryLongCycles,
    prolongedBleedings,
    textSummary,
  };
}
