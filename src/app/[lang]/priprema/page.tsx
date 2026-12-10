"use client";

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { doc, updateDoc } from 'firebase/firestore';
import {
  CheckCircle2,
  Circle,
  ClipboardCheck,
  CalendarPlus,
  RotateCcw,
  Phone,
  Info,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/context/language-context';
import { useAuth } from '@/hooks/use-auth';
import { db, logAnalyticsEvent } from '@/lib/firebase/client';
import { PREP_CHECKLISTS } from '@/lib/data/prep-checklists';
import { CLINIC_TRUTH } from '@/lib/data/clinic-truth';
import type { LanguageCode } from '@/types/content';

const STORAGE_KEY_PREFIX = 'palm_prep_checklists_v1';

const PAGE_COPY: Record<
  LanguageCode,
  {
    eyebrow: string;
    title: string;
    subtitle: string;
    readyLabel: (done: number, total: number) => string;
    allReady: string;
    resetBtn: string;
    bookBtn: string;
    clinicNoteTitle: string;
    clinicNoteBody: string;
  }
> = {
  'se-lat': {
    eyebrow: 'Vodič za pacijentkinje · Palm +',
    title: 'Priprema za pregled',
    subtitle: 'Označite stavke dok se pripremate — Vaš napredak se automatski čuva.',
    readyLabel: (d, t) => `${d} od ${t} spremno`,
    allReady: 'Sve je spremno za pregled!',
    resetBtn: 'Resetuj listu',
    bookBtn: 'Zakaži ovaj pregled',
    clinicNoteTitle: 'Korisna podsetnica pred dolazak',
    clinicNoteBody: `Adresa: Palmotićeva 33 (dođite 10 min ranije). Plaćanje u ordinaciji je isključivo gotovinom (RSD). Za sva pitanja pozovite ${CLINIC_TRUTH.phones.primaryDisplay}.`,
  },
  se: {
    eyebrow: 'Водич за пацијенткиње · Palm +',
    title: 'Припрема за преглед',
    subtitle: 'Означите ставке док се припремате — Ваш напредак се аутоматски чува.',
    readyLabel: (d, t) => `${d} од ${t} спремно`,
    allReady: 'Све је спремно за преглед!',
    resetBtn: 'Ресетуј листу',
    bookBtn: 'Закажи овај преглед',
    clinicNoteTitle: 'Корисна подсетница пред долазак',
    clinicNoteBody: `Адреса: Палмотићева 33 (дођите 10 мин раније). Плаћање у ординацији је искључиво готовином (РСД). За сва питања позовите ${CLINIC_TRUTH.phones.primaryDisplay}.`,
  },
  en: {
    eyebrow: 'Patient Guide · Palm +',
    title: 'Exam Preparation',
    subtitle: 'Check off each item as you prepare — your progress is saved automatically.',
    readyLabel: (d, t) => `${d} of ${t} ready`,
    allReady: 'All set for your visit!',
    resetBtn: 'Reset checklist',
    bookBtn: 'Book this exam',
    clinicNoteTitle: 'Helpful clinic reminder',
    clinicNoteBody: `Address: Palmotićeva 33 (arrive 10 min early). Payment at the clinic is cash only (RSD). Questions? Call ${CLINIC_TRUTH.phones.primaryDisplay}.`,
  },
  ru: {
    eyebrow: 'Гид для пациенток · Palm +',
    title: 'Подготовка к приему',
    subtitle: 'Отмечайте пункты по мере подготовки — прогресс сохраняется автоматически.',
    readyLabel: (d, t) => `Готово ${d} из ${t}`,
    allReady: 'Все готово к приему!',
    resetBtn: 'Сбросить список',
    bookBtn: 'Записаться на прием',
    clinicNoteTitle: 'Напоминание перед визитом',
    clinicNoteBody: `Адрес: Палмотичева 33 (приходите за 10 минут). Оплата в клинике только наличными (RSD). Вопросы по телефону ${CLINIC_TRUTH.phones.primaryDisplay}.`,
  },
};

export default function PrepChecklistsPage() {
  const { language } = useLanguage();
  const { user, userProfile } = useAuth();
  const langKey: LanguageCode = language in PAGE_COPY ? language : 'se-lat';
  const copy = PAGE_COPY[langKey];

  const [activeId, setActiveId] = useState<string>(PREP_CHECKLISTS[0].id);
  const [checkedMap, setCheckedMap] = useState<Record<string, string[]>>({});
  const pendingWritesRef = useRef(0);
  const storageKey = `${STORAGE_KEY_PREFIX}_${user?.uid || 'guest'}`;

  // Hydrate from Firestore (if logged in) or user-scoped localStorage
  useEffect(() => {
    if (pendingWritesRef.current > 0) return;
    if (user && userProfile?.prepChecklists && typeof userProfile.prepChecklists === 'object') {
      setCheckedMap(userProfile.prepChecklists);
      return;
    }
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        setCheckedMap(JSON.parse(saved));
      } else {
        setCheckedMap({});
      }
    } catch {
      setCheckedMap({});
    }
  }, [user, userProfile?.prepChecklists, storageKey]);

  useEffect(() => {
    logAnalyticsEvent('prep_checklist_opened', { language: langKey });
  }, [langKey]);

  const persistMap = async (nextMap: Record<string, string[]>) => {
    setCheckedMap(nextMap);
    try {
      localStorage.setItem(storageKey, JSON.stringify(nextMap));
    } catch {
      // Ignore storage errors
    }
    if (user) {
      pendingWritesRef.current += 1;
      try {
        await updateDoc(doc(db, 'users', user.uid), { prepChecklists: nextMap });
      } catch (err) {
        console.error('Failed to sync prepChecklists to Firestore:', err);
      } finally {
        pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
      }
    }
  };

  const activeChecklist =
    PREP_CHECKLISTS.find((c) => c.id === activeId) || PREP_CHECKLISTS[0];
  const checkedItems = checkedMap[activeChecklist.id] || [];
  const totalCount = activeChecklist.items.length;
  const doneCount = checkedItems.filter((id) =>
    activeChecklist.items.some((i) => i.id === id)
  ).length;
  const progressPct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  const toggleItem = (itemId: string) => {
    const exists = checkedItems.includes(itemId);
    const nextList = exists
      ? checkedItems.filter((id) => id !== itemId)
      : [...checkedItems, itemId];
    persistMap({ ...checkedMap, [activeChecklist.id]: nextList });
  };

  const resetActive = () => {
    persistMap({ ...checkedMap, [activeChecklist.id]: [] });
  };

  return (
    <div className="min-h-screen pb-24">
      <section className="atelier-hero py-6 md:py-8">
        <div className="container mx-auto px-4 md:px-6 max-w-3xl text-center relative z-10">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 backdrop-blur-sm px-3 py-1 text-[11px] font-medium tracking-wider uppercase text-[#F2C94C] mb-2.5">
            <ClipboardCheck className="h-3.5 w-3.5" />
            {copy.eyebrow}
          </span>
          <h1 className="text-[clamp(1.6rem,3.6vw,2.35rem)] font-headline font-normal text-white tracking-tight leading-[1.15]">
            {copy.title}
          </h1>
          <p className="text-white/80 text-xs sm:text-sm mt-2 max-w-xl mx-auto">
            {copy.subtitle}
          </p>
        </div>
      </section>

      <div className="container mx-auto px-4 md:px-6 max-w-3xl py-6 space-y-5">
        {/* Procedure selector pills */}
        <div className="flex gap-2 overflow-x-auto sm:overflow-visible sm:flex-wrap pb-1 -mx-1 px-1">
          {PREP_CHECKLISTS.map((list) => {
            const isActive = list.id === activeChecklist.id;
            const listDone = (checkedMap[list.id] || []).filter((id) =>
              list.items.some((i) => i.id === id)
            ).length;
            const isComplete = listDone === list.items.length && list.items.length > 0;
            return (
              <button
                key={list.id}
                type="button"
                onClick={() => setActiveId(list.id)}
                className={`shrink-0 px-3.5 py-2 rounded-full text-xs font-semibold transition-all border flex items-center gap-1.5 ${
                  isActive
                    ? 'bg-[#003561] text-white border-[#003561] shadow-sm'
                    : 'bg-white text-[#003561] border-[#003561]/12 hover:bg-[#EAF3F8]'
                }`}
              >
                {isComplete && (
                  <CheckCircle2
                    className={`h-3.5 w-3.5 ${isActive ? 'text-[#F2C94C]' : 'text-[#00A3AD]'}`}
                  />
                )}
                <span>{list.title[langKey]}</span>
              </button>
            );
          })}
        </div>

        {/* Active Checklist Card */}
        <Card className="atelier-card border-0 rounded-2xl overflow-hidden">
          <CardContent className="p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <span className="inline-block rounded-full bg-[#FDF4D7] text-[#003561] px-2.5 py-0.5 text-[11px] font-semibold">
                  {activeChecklist.badge[langKey]}
                </span>
                <h2 className="font-headline text-xl sm:text-2xl font-normal text-[#003561] mt-1.5">
                  {activeChecklist.title[langKey]}
                </h2>
                <p className="text-xs sm:text-sm text-[#42474f] mt-0.5">
                  {activeChecklist.subtitle[langKey]}
                </p>
              </div>
              {doneCount > 0 && (
                <button
                  type="button"
                  onClick={resetActive}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#42474f] hover:text-[#003561]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {copy.resetBtn}
                </button>
              )}
            </div>

            {/* Progress bar */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className={doneCount === totalCount ? 'text-[#007A82]' : 'text-[#003561]'}>
                  {doneCount === totalCount
                    ? copy.allReady
                    : copy.readyLabel(doneCount, totalCount)}
                </span>
                <span className="text-[#42474f]">{progressPct}%</span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-[#EAF3F8] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${progressPct}%`,
                    backgroundColor: doneCount === totalCount ? '#00A3AD' : '#F2C94C',
                  }}
                />
              </div>
            </div>

            {/* Checkable steps */}
            <div className="space-y-2.5">
              {activeChecklist.items.map((item) => {
                const checked = checkedItems.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleItem(item.id)}
                    className={`w-full text-left rounded-xl p-3.5 flex items-start gap-3 transition-all border ${
                      checked
                        ? 'bg-[#FDF4D7]/70 border-[#F2C94C] text-[#003561]'
                        : 'bg-[#F2F6FA] border-transparent text-[#191c1f] hover:bg-[#EAF3F8]'
                    }`}
                  >
                    {checked ? (
                      <CheckCircle2 className="h-5 w-5 text-[#00A3AD] shrink-0 mt-0.5" />
                    ) : (
                      <Circle className="h-5 w-5 text-[#003561]/35 shrink-0 mt-0.5" />
                    )}
                    <span
                      className={`text-xs sm:text-sm leading-relaxed ${
                        checked ? 'line-through opacity-75' : 'font-medium'
                      }`}
                    >
                      {item.text[langKey]}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="pt-2 flex flex-col sm:flex-row gap-2.5">
              <Button asChild className="flex-1 h-11 rounded-xl">
                <Link
                  href={`/${language}/appointments?usluga=${encodeURIComponent(
                    activeChecklist.bookingService[langKey]
                  )}`}
                  className="no-underline"
                >
                  <CalendarPlus className="h-4 w-4 mr-2" />
                  {copy.bookBtn}
                </Link>
              </Button>
              <Button asChild variant="outline" className="h-11 rounded-xl border-[#003561]/20">
                <a href={`tel:${CLINIC_TRUTH.phones.primaryRaw}`} className="no-underline">
                  <Phone className="h-4 w-4 mr-2 text-[#007A82]" />
                  {CLINIC_TRUTH.phones.primaryDisplay}
                </a>
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Clinic note */}
        <Card className="atelier-card border-0 bg-[#EAF3F8]/80 rounded-2xl">
          <CardContent className="p-4 sm:p-5 flex items-start gap-3">
            <Info className="h-5 w-5 text-[#007A82] shrink-0 mt-0.5" />
            <div>
              <p className="text-xs sm:text-sm font-semibold text-[#003561]">
                {copy.clinicNoteTitle}
              </p>
              <p className="text-xs text-[#42474f] mt-0.5 leading-relaxed">
                {copy.clinicNoteBody}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
