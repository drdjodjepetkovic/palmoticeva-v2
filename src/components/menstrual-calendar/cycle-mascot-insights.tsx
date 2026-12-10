"use client";

import React, { useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { Sparkles, CalendarPlus, Plus } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { MascotAvatar, type MascotMood } from '@/components/ai/mascot-avatar';
import { useEventBus } from '@/context/event-bus-context';
import { UserEventType } from '@/lib/events';
import { logAnalyticsEvent } from '@/lib/firebase/client';
import type { Cycle } from '@/types/user';
import type { LanguageCode } from '@/types/content';
import { diffCalendarDays, getTodayBelgrade, toBelgradeDateKey } from '@/lib/cycle-utils';

interface CycleMascotInsightsProps {
  cycles: Cycle[];
  activeCycle: Cycle | undefined;
  avgCycleLength: number;
  avgPeriodLength: number;
  daysUntilPeriod: number | null;
  periodDays: Set<string>;
  fertileDays: Set<string>;
  ovulationDays: Set<string>;
  language: LanguageCode;
  onQuickLogClick: () => void;
}

const INSIGHT_COPY: Record<
  LanguageCode,
  {
    badge: string;
    explainBtn: string;
    updateBtn: string;
    bookBtn: string;
    pauseTitle: string;
    pauseText: string;
    longBleedingTitle: string;
    longBleedingText: string;
    outlierCycleTitle: string;
    outlierCycleText: string;
    phasePeriodTitle: string;
    phasePeriodText: string;
    phaseOvulationTitle: string;
    phaseOvulationText: string;
    phaseFertileTitle: string;
    phaseFertileText: string;
    phaseLutealTitle: string;
    phaseLutealText: string;
    phaseFollicularTitle: string;
    phaseFollicularText: string;
    promptExplain: (phase: string, dayText: string) => string;
  }
> = {
  'se-lat': {
    badge: 'Uvid asistenta',
    explainBtn: 'Objasni mi moju fazu',
    updateBtn: 'Unesi poslednju menstruaciju',
    bookBtn: 'Zakaži pregled',
    pauseTitle: 'Primetila sam pauzu u unosima',
    pauseText:
      'Prošlo je više od 45 dana od poslednjeg unosa. Unesite datum poslednje menstruacije kako bi prognoze ponovo bile tačne — a ako ciklus zaista kasni, javite se na pregled.',
    longBleedingTitle: 'Duže krvarenje u poslednjem ciklusu',
    longBleedingText:
      'Poslednje zabeleženo krvarenje trajalo je duže od 8 dana. Preporučujemo da ovaj kalendar pokažete svom ginekologu na konsultaciji.',
    outlierCycleTitle: 'Ciklus odstupa od uobičajenog raspona',
    outlierCycleText:
      'Poslednji zabeleženi ciklus je kraći od 21 ili duži od 35 dana. Povremene varijacije su česte, ali ako se ponavljaju, podelite kalendar sa ginekologom.',
    phasePeriodTitle: 'Menstrualna faza',
    phasePeriodText:
      'Vaš ciklus je trenutno u fazi menstruacije. Odmarajte se više, unosite dovoljno tečnosti i slobodno zabeležite simptome klikom u centar kruga.',
    phaseOvulationTitle: 'Dan procenjene ovulacije',
    phaseOvulationText:
      'Danas je procenjeni dan ovulacije — vrhunac plodnog perioda u ovom ciklusu. Zabeležite kako se osećate radi još tačnijeg praćenja.',
    phaseFertileTitle: 'Plodni dani',
    phaseFertileText:
      'Nalazite se u procenjenom plodnom prozoru ciklusa. Imajte na umu da je kalendar informativan i ne služi kao kontracepcija.',
    phaseLutealTitle: 'Lutealna faza (pred menstruaciju)',
    phaseLutealText:
      'Približava se sledeći ciklus — moguće su blage promene energije ili raspoloženja. Blaga fizička aktivnost i kvalitetan san mogu pomoći.',
    phaseFollicularTitle: 'Folikularna faza',
    phaseFollicularText:
      'Telo se obnavlja i nivo energije obično raste. Odličan je period za redovan ginekološki ili ultrazvučni pregled.',
    promptExplain: (phase, dayText) =>
      `Objasni mi kratko i jasno šta se dešava u telu tokom faze "${phase}" (${dayText}) i na šta da obratim pažnju.`,
  },
  se: {
    badge: 'Увид асистента',
    explainBtn: 'Објасни ми моју фазу',
    updateBtn: 'Унеси последњу менструацију',
    bookBtn: 'Закажи преглед',
    pauseTitle: 'Приметила сам паузу у уносима',
    pauseText:
      'Прошло је више од 45 дана од последњег уноса. Унесите датум последње менструације како би прогнозе поново биле тачне — а ако циклус заиста касни, јавите се на преглед.',
    longBleedingTitle: 'Дуже крварење у последњем циклусу',
    longBleedingText:
      'Последње забележено крварење трајало је дуже од 8 дана. Препоручујемо да овај календар покажете свом гинекологу на консултацији.',
    outlierCycleTitle: 'Циклус одступа од уобичајеног распона',
    outlierCycleText:
      'Последњи забележени циклус је краћи од 21 или дужи од 35 дана. Повремене варијације су честе, али ако се понављају, поделите календар са гинекологом.',
    phasePeriodTitle: 'Менструална фаза',
    phasePeriodText:
      'Ваш циклус је тренутно у фази менструације. Одмарајте се више, уносите довољно течности и забележите симптоме кликом у центар круга.',
    phaseOvulationTitle: 'Дан процењене овулације',
    phaseOvulationText:
      'Данас је процењени дан овулације — врхунац плодног периода у овом циклусу.',
    phaseFertileTitle: 'Плодни дани',
    phaseFertileText:
      'Налазите се у процењеном плодном прозору циклуса. Календар је информативан и не служи као контрацепција.',
    phaseLutealTitle: 'Лутеална фаза (пред менструацију)',
    phaseLutealText:
      'Приближава се следећи циклус — могуће су благе промене енергије или расположења.',
    phaseFollicularTitle: 'Фоликуларна фаза',
    phaseFollicularText:
      'Тело се обнавља и ниво енергије обично расте. Одличан је период за редован гинеколошки преглед.',
    promptExplain: (phase, dayText) =>
      `Објасни ми кратко и јасно шта се дешава у телу током фазе "${phase}" (${dayText}) и на шта да обратим пажњу.`,
  },
  en: {
    badge: 'Assistant insight',
    explainBtn: 'Explain my phase',
    updateBtn: 'Log latest period',
    bookBtn: 'Book appointment',
    pauseTitle: 'Pause in tracking noticed',
    pauseText:
      'It has been over 45 days since your last entry. Tap below to update your latest period date — or book a visit if your period is actually delayed.',
    longBleedingTitle: 'Longer bleeding duration logged',
    longBleedingText:
      'Your last recorded bleeding lasted more than 8 days. We recommend sharing your cycle report with your gynecologist.',
    outlierCycleTitle: 'Cycle outside typical range',
    outlierCycleText:
      'Your latest cycle interval was shorter than 21 or longer than 35 days. Occasional shifts happen, but if repeated, share your calendar with your doctor.',
    phasePeriodTitle: 'Menstrual phase',
    phasePeriodText:
      'You are currently in your menstrual phase. Prioritize rest, hydration, and tap the center of the wheel to note any symptoms.',
    phaseOvulationTitle: 'Estimated ovulation day',
    phaseOvulationText:
      'Today is your estimated ovulation day — the peak of your fertile window this cycle.',
    phaseFertileTitle: 'Fertile window',
    phaseFertileText:
      'You are currently in your estimated fertile window. Remember predictions are informational and not a contraceptive method.',
    phaseLutealTitle: 'Luteal phase',
    phaseLutealText:
      'Your next period is approaching — mild shifts in energy or mood are common. Gentle movement and rest can help.',
    phaseFollicularTitle: 'Follicular phase',
    phaseFollicularText:
      'Energy typically builds during this phase. It is also a convenient time for a routine gynecological checkup.',
    promptExplain: (phase, dayText) =>
      `Briefly explain what happens in the body during the "${phase}" (${dayText}) and what to pay attention to.`,
  },
  ru: {
    badge: 'Подсказка ассистента',
    explainBtn: 'Объяснить мою фазу',
    updateBtn: 'Отметить менструацию',
    bookBtn: 'Записаться',
    pauseTitle: 'Замечена пауза в записях',
    pauseText:
      'Прошло более 45 дней с последней записи. Обновите дату последней менструации — или запишитесь на прием при реальной задержке.',
    longBleedingTitle: 'Длительное кровотечение',
    longBleedingText:
      'Последнее отмеченное кровотечение длилось более 8 дней. Рекомендуем показать отчет гинекологу.',
    outlierCycleTitle: 'Цикл вне обычного диапазона',
    outlierCycleText:
      'Последний цикл был короче 21 или длиннее 35 дней. Если это повторяется, отправьте календарь гинекологу.',
    phasePeriodTitle: 'Менструальная фаза',
    phasePeriodText:
      'Сейчас период менструации. Больше отдыхайте и при желании отметьте симптомы нажатием на центр круга.',
    phaseOvulationTitle: 'Предполагаемая овуляция',
    phaseOvulationText: 'Сегодня предполагаемый день овуляции — пик фертильного окна.',
    phaseFertileTitle: 'Фертильные дни',
    phaseFertileText:
      'Сейчас предполагаемое фертильное окно. Прогноз носит информационный характер.',
    phaseLutealTitle: 'Лютеиновая фаза',
    phaseLutealText: 'Приближается следующий цикл — возможны легкие колебания энергии.',
    phaseFollicularTitle: 'Фолликулярная фаза',
    phaseFollicularText:
      'Организм восстанавливается, уровень энергии обычно растет. Хорошее время для планового осмотра.',
    promptExplain: (phase, dayText) =>
      `Кратко и понятно объясни, что происходит в организме во время фазы "${phase}" (${dayText}) и на что обратить внимание.`,
  },
};

export function CycleMascotInsights({
  cycles,
  activeCycle,
  avgCycleLength,
  avgPeriodLength,
  daysUntilPeriod,
  periodDays,
  fertileDays,
  ovulationDays,
  language,
  onQuickLogClick,
}: CycleMascotInsightsProps) {
  const { emit } = useEventBus();
  const cardRef = useRef<HTMLDivElement | null>(null);
  const langKey: LanguageCode = language in INSIGHT_COPY ? language : 'se-lat';
  const copy = INSIGHT_COPY[langKey];

  // Dock the floating corner mascot whenever this inline mascot card is visible on screen
  useEffect(() => {
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        emit(UserEventType.MascotDocked, { docked: entry.isIntersecting });
      },
      { threshold: 0.15 }
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      emit(UserEventType.MascotDocked, { docked: false });
    };
  }, [emit]);

  const today = useMemo(() => getTodayBelgrade(), []);
  const todayKey = toBelgradeDateKey(today);

  const analysis = useMemo(() => {
    const regular = cycles
      .filter((c) => c.type === 'regular')
      .slice()
      .sort((a, b) => diffCalendarDays(b.startDate, a.startDate));

    const latest = regular[0];
    const prev = regular[1];
    const currentDay = activeCycle ? diffCalendarDays(today, activeCycle.startDate) + 1 : null;

    // 1. Paused tracking (>45 days overdue)
    if (daysUntilPeriod !== null && daysUntilPeriod < -45) {
      return {
        mood: 'thinking' as MascotMood,
        title: copy.pauseTitle,
        text: copy.pauseText,
        tone: 'warn' as const,
        isPause: true,
        showBooking: true,
        phaseLabel: copy.pauseTitle,
        dayText: '',
      };
    }

    // 2. Prolonged bleeding (>8 days)
    if (latest?.endDate) {
      const bleedDays = diffCalendarDays(latest.endDate, latest.startDate) + 1;
      if (bleedDays > 8) {
        return {
          mood: 'thinking' as MascotMood,
          title: copy.longBleedingTitle,
          text: copy.longBleedingText,
          tone: 'alert' as const,
          isPause: false,
          showBooking: true,
          phaseLabel: copy.longBleedingTitle,
          dayText: `${bleedDays}${langKey === 'ru' ? ' д.' : langKey === 'se' ? 'д' : 'd'}`,
        };
      }
    }

    // 3. Latest completed cycle outside 21–35 days
    if (latest && prev) {
      const lastInterval = diffCalendarDays(latest.startDate, prev.startDate);
      if (lastInterval > 0 && (lastInterval < 21 || (lastInterval > 35 && lastInterval <= 60))) {
        return {
          mood: 'thinking' as MascotMood,
          title: copy.outlierCycleTitle,
          text: copy.outlierCycleText,
          tone: 'warn' as const,
          isPause: false,
          showBooking: true,
          phaseLabel: copy.outlierCycleTitle,
          dayText: `${lastInterval}${langKey === 'ru' ? ' д.' : langKey === 'se' ? 'д' : 'd'}`,
        };
      }
    }

    // 4. Current normal phase explanation
    const dayText =
      currentDay && currentDay > 0
        ? langKey === 'en'
          ? `Day ${currentDay}`
          : langKey === 'ru'
          ? `День ${currentDay}`
          : langKey === 'se'
          ? `${currentDay}. дан`
          : `${currentDay}. dan`
        : '';

    if (periodDays.has(todayKey)) {
      return {
        mood: 'idle' as MascotMood,
        title: copy.phasePeriodTitle,
        text: copy.phasePeriodText,
        tone: 'calm' as const,
        isPause: false,
        showBooking: false,
        phaseLabel: copy.phasePeriodTitle,
        dayText,
      };
    }
    if (ovulationDays.has(todayKey)) {
      return {
        mood: 'wink' as MascotMood,
        title: copy.phaseOvulationTitle,
        text: copy.phaseOvulationText,
        tone: 'calm' as const,
        isPause: false,
        showBooking: false,
        phaseLabel: copy.phaseOvulationTitle,
        dayText,
      };
    }
    if (fertileDays.has(todayKey)) {
      return {
        mood: 'idle' as MascotMood,
        title: copy.phaseFertileTitle,
        text: copy.phaseFertileText,
        tone: 'calm' as const,
        isPause: false,
        showBooking: false,
        phaseLabel: copy.phaseFertileTitle,
        dayText,
      };
    }
    if (currentDay && avgCycleLength > 7 && currentDay > avgCycleLength - 9) {
      return {
        mood: 'idle' as MascotMood,
        title: copy.phaseLutealTitle,
        text: copy.phaseLutealText,
        tone: 'calm' as const,
        isPause: false,
        showBooking: false,
        phaseLabel: copy.phaseLutealTitle,
        dayText,
      };
    }
    return {
      mood: 'idle' as MascotMood,
      title: copy.phaseFollicularTitle,
      text: copy.phaseFollicularText,
      tone: 'calm' as const,
      isPause: false,
      showBooking: false,
      phaseLabel: copy.phaseFollicularTitle,
      dayText,
    };
  }, [
    cycles,
    activeCycle,
    avgCycleLength,
    daysUntilPeriod,
    periodDays,
    fertileDays,
    ovulationDays,
    today,
    todayKey,
    copy,
    langKey,
  ]);

  const handleExplainPhase = () => {
    logAnalyticsEvent('calendar_explain_phase_clicked', {
      phase: analysis.phaseLabel,
      language: langKey,
    });
    emit(UserEventType.MascotOpenWithPrompt, {
      prompt: copy.promptExplain(analysis.phaseLabel, analysis.dayText || `${avgCycleLength}/${avgPeriodLength}`),
    });
  };

  return (
    <div ref={cardRef}>
      <Card
        className={
          analysis.tone === 'alert'
            ? 'atelier-card border-0 rounded-2xl bg-[#FFF4F4] ring-1 ring-[#C86D6D]/30'
            : analysis.tone === 'warn'
            ? 'atelier-card border-0 rounded-2xl bg-[#FDF4D7] ring-1 ring-[#F2C94C]/60'
            : 'atelier-card border-0 rounded-2xl bg-[#EAF3F8]/80'
        }
      >
        <CardContent className="p-4 sm:p-5">
          <div className="flex items-start gap-3.5">
            <button
              type="button"
              onClick={() => emit(UserEventType.MascotOpenWithPrompt, {})}
              aria-label={copy.badge}
              className="h-12 w-12 rounded-full bg-[#003561] p-0.5 ring-2 ring-[#F2C94C]/80 shrink-0 overflow-hidden shadow-sm hover:scale-105 active:scale-95 transition-transform"
            >
              <MascotAvatar mood={analysis.mood} animated alt={copy.badge} />
            </button>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#007A82]">
                {copy.badge}
              </span>
              {analysis.dayText && (
                <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10.5px] font-semibold text-[#003561]">
                  {analysis.dayText}
                </span>
              )}
            </div>
            <h3 className="font-headline text-base sm:text-lg font-normal text-[#003561] mt-0.5 leading-snug">
              {analysis.title}
            </h3>
            <p className="text-xs sm:text-sm text-[#42474f] leading-relaxed mt-1">{analysis.text}</p>

            <div className="mt-3.5 flex flex-wrap items-center gap-2">
              {analysis.isPause ? (
                <Button size="sm" onClick={onQuickLogClick} className="rounded-full text-xs h-9 px-4">
                  <Plus className="h-3.5 w-3.5 mr-1" />
                  {copy.updateBtn}
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={handleExplainPhase}
                  className="rounded-full text-xs h-9 px-4 shadow-sm"
                >
                  <Sparkles className="h-3.5 w-3.5 mr-1.5" />
                  {copy.explainBtn}
                </Button>
              )}

              {analysis.showBooking && (
                <Button
                  asChild
                  size="sm"
                  variant="outline"
                  className="rounded-full text-xs h-9 px-4 bg-white border-[#003561]/20 text-[#003561]"
                >
                  <Link href={`/${language}/appointments`}>
                    <CalendarPlus className="h-3.5 w-3.5 mr-1.5" />
                    {copy.bookBtn}
                  </Link>
                </Button>
              )}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
    </div>
  );
}
