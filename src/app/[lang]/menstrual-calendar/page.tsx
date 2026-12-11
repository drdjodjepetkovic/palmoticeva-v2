"use client";

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useLanguage } from '@/context/language-context';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { Cycle, DailyEvent, TrackingMode } from '@/types/user';
import { useAuth } from '@/hooks/use-auth';
import { doc, getDoc, setDoc, deleteDoc, collection, getDocs, writeBatch } from 'firebase/firestore';
import { db, logAnalyticsEvent } from '@/lib/firebase/client';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from "@/hooks/use-toast";
import { Info, Pencil } from 'lucide-react';
import { useContent } from '@/hooks/use-content';
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from '@/components/ui/dialog';

import { UnauthenticatedCalendarPrompt } from '@/components/menstrual-calendar/views/unauthenticated-prompt';
import { MenopauseModeView } from '@/components/menstrual-calendar/views/menopause-mode-view';
import { PregnancyModeView } from '@/components/menstrual-calendar/views/pregnancy-mode-view';
import { InitialSetupDialog } from '@/components/menstrual-calendar/initial-setup-dialog';
import { LogEntryDialog } from '@/components/menstrual-calendar/log-entry-dialog';
import { DailyTipCard } from '@/components/menstrual-calendar/daily-tip-card';
import { CycleHistory } from '@/components/menstrual-calendar/cycle-history';
import { CycleStats } from '@/components/menstrual-calendar/cycle-stats';
import { CycleLegend } from '@/components/menstrual-calendar/cycle-legend';
import { CycleWheel } from '@/components/menstrual-calendar/cycle-wheel';
import { CycleMascotInsights } from '@/components/menstrual-calendar/cycle-mascot-insights';
import { GynecologistReportDialog } from '@/components/menstrual-calendar/gynecologist-report-dialog';
import { EditCyclesSheet } from '@/components/moj-ciklus/edit-cycles-sheet';
import { TrackingModeDialog, ReminderDialog, ExportDialog } from '@/components/menstrual-calendar/settings-dialogs';
import { MonthlyCalendarView } from '@/components/menstrual-calendar/monthly-calendar-view';
import { useEventBus } from '@/context/event-bus-context';
import { UserEventType } from '@/lib/events';
import {
  addCalendarDays,
  diffCalendarDays,
  getEffectiveAveragePeriodLength,
  getTodayBelgrade,
  isSameCalendarDay,
  parseCyclesSafe,
  recalculateAverages,
  safeToDate,
  toBelgradeDateKey,
  toCalendarDate,
} from '@/lib/cycle-utils';

const contentIds = [
  'calendarTitle', 'calendar_usage_instructions', 'logPeriodStart', 'removePeriodLog', 'logPeriodEnd',
  'periodLogged', 'yourPeriod', 'predictedPeriod', 'fertileWindow', 'ovulationDay', 'loggedEvent',
  'currentCycle', 'calendarStartPrompt', 'calendarEndPrompt', 'legendPeriodStart', 'legendFertileStart',
  'legendOvulation', 'legendFertileEnd', 'myCycles', 'averagePeriod',
  'averageCycle', 'days', 'history', 'irregular', 'dangerZone', 'deleteAllData', 'deleteAllDataConfirmTitle',
  'deleteAllDataConfirmDesc', 'cancel', 'continue', 'initialSetupTitle', 'initialSetupDesc',
  'cycleLengthLabel', 'periodLengthLabel', 'first_day_of_last_period_label', 'saveAndContinue', 'logForDate', 'logSymptoms',
  'symptomIntercourse', 'symptomPain', 'symptomSpotting', 'symptomMood', 'clearLog', 'save',
  'firstDayOfPeriod', 'lastDayOfPeriod', 'fertileWindowStarts', 'fertileWindowEnds', 'daysUntilNextPeriod',
  'calendarLearnsTitle', 'calendarLearnsDesc', 'dataDeletedTitle', 'dataDeletedDesc', 'dataDeletedError', 'loading',
  'unauth_calendar_cta_button', 'fertile', 'settings', 'trackingMode', 'modeCycle', 'modeMenopause', 'modePregnancy',
  'symptomHotFlashes', 'symptomInsomnia', 'lastPeriodDate', 'saveChanges', 'modeUpdated',
  'appointments_date_placeholder', 'lmp_prompt_title', 'lmp_prompt_desc', 'pregnancy_week',
  'pregnancy_trimester', 'pregnancy_progress_title', 'pregnancy_baby_title', 'pregnancy_mom_title',
  'trimester_1_baby', 'trimester_1_mom', 'trimester_2_baby', 'trimester_2_mom', 'trimester_3_baby', 'trimester_3_mom',
  'gestational_week', 'estimated_due_date', 'days_left', 'symptomRoutineCheckup', 'symptomProblemCheckup', 'history_empty_placeholder',
  'log_new_cycle_title', 'period_start_date_label',
  'daily_tip_title', 'tip_period_1', 'tip_period_2', 'tip_fertile_1', 'tip_fertile_2', 'tip_pms_1', 'tip_pms_2', 'tip_default',
  'calendar_export_title', 'calendar_export_subtitle',
  'irregular_cycles_label', 'irregular_cycles_info',
  'changePeriodEnd', 'short_cycle_warning_title', 'short_cycle_warning_desc', 'short_cycle_warning_confirm',
  'edit_cycles_button_text', 'tab_current_cycle', 'tab_monthly_view', 'edit_cycles_sheet_title', 'edit_cycles_sheet_desc',
  'reminders_title', 'reminders_period_label', 'reminders_fertile_label', 'reminders_ovulation_label',
  'reminders_notify_me', 'reminders_days_before',
];

type CycleData = {
  cycles: Cycle[];
  avgCycleLength: number;
  avgPeriodLength: number;
};

const CALENDAR_TOAST_COPY: Record<
  string,
  {
    updatedTitle: string;
    updatedDesc: string;
    removedTitle: string;
    invalidDateTitle: string;
    futureStartDesc: string;
    futureEndDesc: string;
    endBeforeStartDesc: string;
    overlapTitle: string;
    overlapDesc: string;
    saveErrorTitle: string;
    saveErrorDesc: string;
    irregularSavedTitle: string;
    irregularSavedDesc: string;
    menopauseLmpTitle: string;
    menopauseLmpDesc: string;
  }
> = {
  'se-lat': {
    updatedTitle: 'Kalendar ažuriran',
    updatedDesc: 'Novi podaci su učitani.',
    removedTitle: 'Unos uklonjen',
    invalidDateTitle: 'Nevažeći datum',
    futureStartDesc: 'Početak menstruacije ne može biti u budućnosti.',
    futureEndDesc: 'Kraj menstruacije ne može biti u budućnosti.',
    endBeforeStartDesc: 'Kraj menstruacije ne može biti pre datuma početka.',
    overlapTitle: 'Preklapanje datuma',
    overlapDesc: 'Izabrani datumi se preklapaju sa postojećim ciklusom.',
    saveErrorTitle: 'Greška pri čuvanju',
    saveErrorDesc: 'Podaci nisu sačuvani. Proverite internet vezu i pokušajte ponovo.',
    irregularSavedTitle: 'Zabeleženo',
    irregularSavedDesc: 'Neregularan ciklus je zabeležen.',
    menopauseLmpTitle: 'Praćenje menopauze',
    menopauseLmpDesc: 'Unesite datum poslednje menstruacije u podešavanjima režima praćenja ispod.',
  },
  se: {
    updatedTitle: 'Календар ажуриран',
    updatedDesc: 'Нови подаци су учитани.',
    removedTitle: 'Унос уклоњен',
    invalidDateTitle: 'Неважећи датум',
    futureStartDesc: 'Почетак менструације не може бити у будућности.',
    futureEndDesc: 'Крај менструације не може бити у будућности.',
    endBeforeStartDesc: 'Крај менструације не може бити пре датума почетка.',
    overlapTitle: 'Преклапање датума',
    overlapDesc: 'Изабрани датуми се преклапају са постојећим циклусом.',
    saveErrorTitle: 'Грешка при чувању',
    saveErrorDesc: 'Подаци нису сачувани. Проверите интернет везу и покушајте поново.',
    irregularSavedTitle: 'Забележено',
    irregularSavedDesc: 'Нерегуларан циклус је забележен.',
    menopauseLmpTitle: 'Праћење менопаузе',
    menopauseLmpDesc: 'Унесите датум последње менструације у подешавањима режима праћења испод.',
  },
  en: {
    updatedTitle: 'Calendar updated',
    updatedDesc: 'Your latest data has been loaded.',
    removedTitle: 'Entry removed',
    invalidDateTitle: 'Invalid date',
    futureStartDesc: 'Period start date cannot be in the future.',
    futureEndDesc: 'Period end date cannot be in the future.',
    endBeforeStartDesc: 'Period end date cannot be before the start date.',
    overlapTitle: 'Overlapping dates',
    overlapDesc: 'The selected dates overlap with an existing cycle.',
    saveErrorTitle: 'Could not save',
    saveErrorDesc: 'Changes were not saved. Check your connection and try again.',
    irregularSavedTitle: 'Saved',
    irregularSavedDesc: 'Irregular cycle gap has been recorded.',
    menopauseLmpTitle: 'Menopause tracking',
    menopauseLmpDesc: 'Please enter the date of your last period in Tracking Mode settings below.',
  },
  ru: {
    updatedTitle: 'Календарь обновлен',
    updatedDesc: 'Новые данные загружены.',
    removedTitle: 'Запись удалена',
    invalidDateTitle: 'Недопустимая дата',
    futureStartDesc: 'Дата начала менструации не может быть в будущем.',
    futureEndDesc: 'Дата окончания менструации не может быть в будущем.',
    endBeforeStartDesc: 'Дата окончания не может быть раньше даты начала.',
    overlapTitle: 'Пересечение дат',
    overlapDesc: 'Выбранные даты пересекаются с существующим циклом.',
    saveErrorTitle: 'Ошибка сохранения',
    saveErrorDesc: 'Изменения не сохранены. Проверьте подключение и попробуйте снова.',
    irregularSavedTitle: 'Сохранено',
    irregularSavedDesc: 'Нерегулярный цикл отмечен.',
    menopauseLmpTitle: 'Отслеживание менопаузы',
    menopauseLmpDesc: 'Укажите дату последней менструации в настройках режима отслеживания ниже.',
  },
};

function rangesOverlap(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean {
  return diffCalendarDays(aStart, bEnd) <= 0 && diffCalendarDays(bStart, aEnd) <= 0;
}

function getEffectiveCycleEnd(cycle: Cycle, avgPeriodLength: number): Date {
  if (cycle.endDate) return toCalendarDate(cycle.endDate);
  const safeSpan = Math.max(1, Math.min(15, avgPeriodLength || 5)) - 1;
  return addCalendarDays(toCalendarDate(cycle.startDate), safeSpan);
}

function MenstrualCalendarClient() {
  const { language } = useLanguage();
  const router = useRouter();
  const { user, userProfile } = useAuth();
  const { toast } = useToast();
  const { content, loading: contentLoading } = useContent(contentIds);
  const { emit, on } = useEventBus();

  const t = useCallback((id: string, fallback?: string) => content[id] || fallback || id, [content]);
  const msg = CALENDAR_TOAST_COPY[language] || CALENDAR_TOAST_COPY['se-lat'];

  const [cycles, setCycles] = useState<Cycle[]>([]);
  const [avgCycleLength, setAvgCycleLength] = useState(0);
  const [avgPeriodLength, setAvgPeriodLength] = useState(0);
  const [isIrregular, setIsIrregular] = useState(false);
  const [dailyEvents, setDailyEvents] = useState<Record<string, DailyEvent>>({});
  const [dataLoaded, setDataLoaded] = useState(false);

  const [isLogDialogOpen, setIsLogDialogOpen] = useState(false);
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);
  const [suggestedNewCycleDate, setSuggestedNewCycleDate] = useState<Date | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);

  const [shortCycleWarningOpen, setShortCycleWarningOpen] = useState(false);
  const [pendingCycleStart, setPendingCycleStart] = useState<Date | null>(null);
  const [pendingCycleEnd, setPendingCycleEnd] = useState<Date | null | undefined>(null);
  const [activeTab, setActiveTab] = useState('cycle-view');

  const [today, setToday] = useState<Date>(() => getTodayBelgrade());

  const syncToday = useCallback(() => {
    const next = getTodayBelgrade();
    setToday((prev) => (toBelgradeDateKey(prev) === toBelgradeDateKey(next) ? prev : next));
    return next;
  }, []);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncToday();
      }
    };

    window.addEventListener('focus', syncToday);
    window.addEventListener('pageshow', syncToday);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        syncToday();
      }
    }, 60_000);

    return () => {
      window.removeEventListener('focus', syncToday);
      window.removeEventListener('pageshow', syncToday);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.clearInterval(intervalId);
    };
  }, [syncToday]);

  const userId = user?.uid ?? null;
  const hasUserProfile = Boolean(userProfile?.uid);

  const fetchData = useCallback(async () => {
    if (!userId || !hasUserProfile) return;

    try {
      const dataRef = doc(db, 'users', userId, 'cycleData', 'main');
      const dataSnap = await getDoc(dataRef);
      if (dataSnap.exists()) {
        const data = dataSnap.data();
        const fetchedCycles = parseCyclesSafe(data.cycles);
        setCycles(fetchedCycles);
        setAvgCycleLength(data.avgCycleLength || 0);
        setAvgPeriodLength(data.avgPeriodLength || 0);
        setIsIrregular(Boolean(data.isIrregular));
      } else {
        setCycles([]);
        setAvgCycleLength(0);
        setAvgPeriodLength(0);
        setIsIrregular(false);
      }

      const eventsSnapshot = await getDocs(collection(db, 'users', userId, 'dailyEvents'));
      const eventsData: Record<string, DailyEvent> = {};
      eventsSnapshot.forEach((docSnap) => {
        eventsData[docSnap.id] = docSnap.data() as DailyEvent;
      });
      setDailyEvents(eventsData);
    } catch (err) {
      console.error('Error fetching menstrual calendar data:', err);
    } finally {
      setDataLoaded(true);
    }
  }, [userId, hasUserProfile]);

  useEffect(() => {
    if (userId && hasUserProfile) {
      fetchData();
    }
  }, [userId, hasUserProfile, fetchData]);

  useEffect(() => {
    const unsubscribe = on(UserEventType.CycleLogged, () => {
      fetchData();
      toast({ title: msg.updatedTitle, description: msg.updatedDesc });
    });
    return unsubscribe;
  }, [on, fetchData, toast, msg.updatedTitle, msg.updatedDesc]);

  const saveCycleData = useCallback(
    async (data: Partial<CycleData>) => {
      if (!userId) return;
      const docRef = doc(db, 'users', userId, 'cycleData', 'main');
      await setDoc(docRef, data, { merge: true });
    },
    [userId]
  );

  const saveEventData = useCallback(
    async (event: DailyEvent) => {
      if (!userId || !event.date) return;
      const dateKey = event.date;
      const activeSymptomCount = Object.entries(event).filter(([k, val]) => {
        if (k === 'id' || k === 'date') return false;
        if (typeof val === 'string') return val.trim().length > 0;
        return Boolean(val);
      }).length;

      const hadExistingDoc = Boolean(dailyEvents[dateKey]);

      // Never create an empty dailyEvents document when no symptom/note is active
      if (activeSymptomCount === 0) {
        if (!hadExistingDoc) return;
        const prevEvents = dailyEvents;
        const nextEvents = { ...dailyEvents };
        delete nextEvents[dateKey];
        setDailyEvents(nextEvents);
        try {
          const eventDocRef = doc(db, 'users', userId, 'dailyEvents', dateKey);
          await deleteDoc(eventDocRef);
        } catch (err) {
          console.error('Failed to clear empty daily event:', err);
          setDailyEvents(prevEvents);
          toast({
            variant: 'destructive',
            title: msg.saveErrorTitle,
            description: msg.saveErrorDesc,
          });
        }
        return;
      }

      const prevEvents = dailyEvents;
      const newEvents = { ...dailyEvents, [dateKey]: event };
      setDailyEvents(newEvents);
      try {
        logAnalyticsEvent('symptom_logged', { symptom_count: activeSymptomCount });
        const eventDocRef = doc(db, 'users', userId, 'dailyEvents', dateKey);
        await setDoc(eventDocRef, event, { merge: true });
      } catch (err) {
        console.error('Failed to save daily event:', err);
        setDailyEvents(prevEvents);
        toast({
          variant: 'destructive',
          title: msg.saveErrorTitle,
          description: msg.saveErrorDesc,
        });
      }
    },
    [userId, dailyEvents, toast, msg.saveErrorTitle, msg.saveErrorDesc]
  );

  const handleInitialSetupSubmit = async (
    cycleLength: number,
    periodLength: number,
    lastPeriodStartDate: Date,
    isIrregular: boolean
  ) => {
    if (!user || !userProfile) return;

    const finalCycleLength = isIrregular ? 28 : cycleLength;

    try {
      const firstCycle: Cycle = {
        id: doc(collection(db, 'users')).id,
        startDate: toCalendarDate(lastPeriodStartDate),
        endDate: null,
        type: 'regular',
      };

      const userDocRef = doc(db, 'users', user.uid);
      const cycleDataDocRef = doc(db, 'users', user.uid, 'cycleData', 'main');

      // Defensive check: preserve any pre-existing cycles if a legacy user lacked hasCompletedOnboarding
      const existingSnap = await getDoc(cycleDataDocRef);
      const existingCycles = existingSnap.exists() ? parseCyclesSafe(existingSnap.data()?.cycles) : [];
      const mergedCycles =
        existingCycles.length > 0
          ? [...existingCycles, firstCycle].sort((a, b) => diffCalendarDays(a.startDate, b.startDate))
          : [firstCycle];

      const batch = writeBatch(db);
      batch.update(userDocRef, { hasCompletedOnboarding: true, trackingMode: 'cycling' });
      batch.set(
        cycleDataDocRef,
        {
          cycles: mergedCycles,
          avgCycleLength: finalCycleLength,
          avgPeriodLength: periodLength,
          isIrregular,
        },
        { merge: true }
      );

      await batch.commit();

      setAvgCycleLength(finalCycleLength);
      setAvgPeriodLength(periodLength);
      setCycles(mergedCycles);
      emit(UserEventType.FirstCycleLogged);
      sessionStorage.setItem('cycle_logged', 'true');
      fetchData();
    } catch (err) {
      console.error('Initial setup save failed:', err);
      toast({
        variant: 'destructive',
        title: msg.saveErrorTitle,
        description: msg.saveErrorDesc,
      });
    }
  };

  const handleInitialSpecialMode = async (mode: 'pregnancy' | 'menopause', lmpDate: Date) => {
    if (!user) return;
    try {
      const userDocRef = doc(db, 'users', user.uid);
      await setDoc(
        userDocRef,
        {
          trackingMode: mode,
          lastPeriodDate: toCalendarDate(lmpDate),
          hasCompletedOnboarding: true,
        },
        { merge: true }
      );
      toast({ title: t('modeUpdated') });
      fetchData();
    } catch (err) {
      console.error('Special tracking mode setup failed:', err);
      toast({
        variant: 'destructive',
        title: msg.saveErrorTitle,
        description: msg.saveErrorDesc,
      });
    }
  };

  const proceedWithPeriodLog = async (startDate: Date, endDate?: Date | null) => {
    if (!user || !userProfile) return;

    const prevCycles = cycles;
    const prevAvgCycle = avgCycleLength;
    const prevAvgPeriod = avgPeriodLength;

    const hadCyclesBefore = cycles.length > 0;
    const normalizedStart = toCalendarDate(startDate);
    const normalizedEnd = endDate ? toCalendarDate(endDate) : null;

    const newCycle: Cycle = {
      id: doc(collection(db, 'users')).id,
      startDate: normalizedStart,
      endDate: normalizedEnd,
      type: 'regular',
    };

    const newCycles = [...cycles, newCycle].sort((a, b) =>
      diffCalendarDays(a.startDate, b.startDate)
    );

    const { newAvgCycleLength, newAvgPeriodLength } = recalculateAverages(
      newCycles,
      avgCycleLength,
      avgPeriodLength
    );

    setCycles(newCycles);
    setAvgCycleLength(newAvgCycleLength);
    setAvgPeriodLength(newAvgPeriodLength);

    try {
      logAnalyticsEvent('cycle_logged');
      await saveCycleData({
        cycles: newCycles,
        avgCycleLength: newAvgCycleLength,
        avgPeriodLength: newAvgPeriodLength,
      });

      if (newAvgCycleLength !== prevAvgCycle || newAvgPeriodLength !== prevAvgPeriod) {
        if (newCycles.filter((c) => c.type === 'regular' && c.endDate).length > 1) {
          toast({ title: t('calendarLearnsTitle'), description: t('calendarLearnsDesc') });
        }
      }

      setIsLogDialogOpen(false);

      if (!hadCyclesBefore && newCycles.length > 0) {
        emit(UserEventType.FirstCycleLogged);
        sessionStorage.setItem('cycle_logged', 'true');
      } else {
        emit(UserEventType.MascotReact, { mood: 'wink', durationMs: 3800 });
      }
    } catch (err) {
      console.error('Failed to save cycle:', err);
      setCycles(prevCycles);
      setAvgCycleLength(prevAvgCycle);
      setAvgPeriodLength(prevAvgPeriod);
      toast({
        variant: 'destructive',
        title: msg.saveErrorTitle,
        description: msg.saveErrorDesc,
      });
    }
  };

  const handlePeriodLog = async (startDate: Date, endDate?: Date | null) => {
    if (!user || !userProfile) return;
    const dayStart = toCalendarDate(startDate);
    const dayEnd = endDate ? toCalendarDate(endDate) : null;

    const existingCycle = cycles.find(
      (c) => c.type === 'regular' && c.id !== 'predicted' && isSameCalendarDay(c.startDate, dayStart)
    );
    if (existingCycle && !dayEnd) {
      const prevCycles = cycles;
      const prevAvgCycle = avgCycleLength;
      const prevAvgPeriod = avgPeriodLength;
      const newCycles = cycles.filter((c) => c.id !== existingCycle.id);
      const { newAvgCycleLength, newAvgPeriodLength } = recalculateAverages(
        newCycles,
        avgCycleLength,
        avgPeriodLength
      );
      setCycles(newCycles);
      setAvgCycleLength(newAvgCycleLength);
      setAvgPeriodLength(newAvgPeriodLength);
      try {
        await saveCycleData({
          cycles: newCycles,
          avgCycleLength: newAvgCycleLength,
          avgPeriodLength: newAvgPeriodLength,
        });
        setIsLogDialogOpen(false);
        toast({ title: msg.removedTitle });
      } catch (err) {
        console.error('Failed to remove cycle:', err);
        setCycles(prevCycles);
        setAvgCycleLength(prevAvgCycle);
        setAvgPeriodLength(prevAvgPeriod);
        toast({
          variant: 'destructive',
          title: msg.saveErrorTitle,
          description: msg.saveErrorDesc,
        });
      }
      return;
    }

    const currentToday = syncToday();

    if (diffCalendarDays(dayStart, currentToday) > 0) {
      toast({
        variant: 'destructive',
        title: msg.invalidDateTitle,
        description: msg.futureStartDesc,
      });
      return;
    }

    if (dayEnd) {
      if (diffCalendarDays(dayEnd, currentToday) > 0) {
        toast({
          variant: 'destructive',
          title: msg.invalidDateTitle,
          description: msg.futureEndDesc,
        });
        return;
      }
      if (diffCalendarDays(dayEnd, dayStart) < 0) {
        toast({
          variant: 'destructive',
          title: msg.invalidDateTitle,
          description: msg.endBeforeStartDesc,
        });
        return;
      }
    }

    const candidateEnd = dayEnd ?? dayStart;
    const hasOverlap = cycles
      .filter((c) => c.type === 'regular')
      .some((c) => {
        const existingStart = toCalendarDate(c.startDate);
        const existingEnd = getEffectiveCycleEnd(c, avgPeriodLength);
        return rangesOverlap(dayStart, candidateEnd, existingStart, existingEnd);
      });

    if (hasOverlap) {
      toast({
        variant: 'destructive',
        title: msg.overlapTitle,
        description: msg.overlapDesc,
      });
      return;
    }

    const hasNearbyCycle = cycles.some(
      (c) =>
        c.type === 'regular' &&
        !isSameCalendarDay(dayStart, c.startDate) &&
        Math.abs(diffCalendarDays(dayStart, c.startDate)) < 21
    );

    if (hasNearbyCycle) {
      setPendingCycleStart(dayStart);
      setPendingCycleEnd(dayEnd);
      setShortCycleWarningOpen(true);
      return;
    }

    await proceedWithPeriodLog(dayStart, dayEnd);
  };

  const handlePeriodEndToggle = async (date: Date, cycleIdToUpdate: string) => {
    const dayEnd = toCalendarDate(date);
    const targetCycle = cycles.find((c) => c.id === cycleIdToUpdate);
    if (!targetCycle) return;

    const isClearing = Boolean(targetCycle.endDate && isSameCalendarDay(targetCycle.endDate, dayEnd));
    const nextEnd = isClearing ? null : dayEnd;
    await handleUpdateCycleEnd(cycleIdToUpdate, nextEnd);
  };

  const handleUpdateCycleEnd = async (cycleIdToUpdate: string, nextEnd: Date | null) => {
    const targetCycle = cycles.find((c) => c.id === cycleIdToUpdate);
    if (!targetCycle) return;

    const currentToday = syncToday();
    const normalizedEnd = nextEnd ? toCalendarDate(nextEnd) : null;
    if (normalizedEnd) {
      if (diffCalendarDays(normalizedEnd, currentToday) > 0) {
        toast({
          variant: 'destructive',
          title: msg.invalidDateTitle,
          description: msg.futureEndDesc,
        });
        return;
      }
      if (diffCalendarDays(normalizedEnd, targetCycle.startDate) < 0) {
        toast({
          variant: 'destructive',
          title: msg.invalidDateTitle,
          description: msg.endBeforeStartDesc,
        });
        return;
      }
      const overlapsAnother = cycles
        .filter((c) => c.type === 'regular' && c.id !== cycleIdToUpdate)
        .some((c) => {
          const otherStart = toCalendarDate(c.startDate);
          const otherEnd = getEffectiveCycleEnd(c, avgPeriodLength);
          return rangesOverlap(toCalendarDate(targetCycle.startDate), normalizedEnd, otherStart, otherEnd);
        });
      if (overlapsAnother) {
        toast({
          variant: 'destructive',
          title: msg.overlapTitle,
          description: msg.overlapDesc,
        });
        return;
      }
    }

    const prevCycles = cycles;
    const prevAvgCycle = avgCycleLength;
    const prevAvgPeriod = avgPeriodLength;

    const newCycles = cycles.map((c) =>
      c.id === cycleIdToUpdate ? { ...c, endDate: normalizedEnd } : c
    );

    const { newAvgCycleLength, newAvgPeriodLength } = recalculateAverages(
      newCycles,
      avgCycleLength,
      avgPeriodLength
    );

    setCycles(newCycles);
    setAvgCycleLength(newAvgCycleLength);
    setAvgPeriodLength(newAvgPeriodLength);

    try {
      await saveCycleData({
        cycles: newCycles,
        avgCycleLength: newAvgCycleLength,
        avgPeriodLength: newAvgPeriodLength,
      });
      if (newAvgCycleLength !== prevAvgCycle || newAvgPeriodLength !== prevAvgPeriod) {
        toast({ title: t('calendarLearnsTitle'), description: t('calendarLearnsDesc') });
      }
      setIsLogDialogOpen(false);
      emit(UserEventType.MascotReact, { mood: 'wink', durationMs: 3500 });
    } catch (err) {
      console.error('Failed to update cycle end:', err);
      setCycles(prevCycles);
      setAvgCycleLength(prevAvgCycle);
      setAvgPeriodLength(prevAvgPeriod);
      toast({
        variant: 'destructive',
        title: msg.saveErrorTitle,
        description: msg.saveErrorDesc,
      });
    }
  };

  const effectiveAvgPeriod = useMemo(
    () => getEffectiveAveragePeriodLength(avgPeriodLength),
    [avgPeriodLength]
  );

  const { periodDays, ongoingPredictedPeriodDays } = useMemo(() => {
    const confirmed = new Set<string>();
    const ongoingExpected = new Set<string>();
    if (avgPeriodLength === 0 && cycles.length === 0) {
      return { periodDays: confirmed, ongoingPredictedPeriodDays: ongoingExpected };
    }
    const regularSorted = cycles
      .filter((c) => c.type === 'regular')
      .slice()
      .sort((a, b) => diffCalendarDays(a.startDate, b.startDate));

    regularSorted.forEach((cycle, idx) => {
      const nextCycle = regularSorted[idx + 1];
      if (cycle.endDate) {
        const span = Math.max(0, Math.min(30, diffCalendarDays(cycle.endDate, cycle.startDate)));
        for (let offset = 0; offset <= span; offset++) {
          confirmed.add(toBelgradeDateKey(addCalendarDays(cycle.startDate, offset)));
        }
      } else {
        // Unclosed period: estimate up to physiological effectiveAvgPeriod (2–8d),
        // clamped before the next cycle start; never paint future days as confirmed red bleeding.
        let estEnd = addCalendarDays(cycle.startDate, effectiveAvgPeriod - 1);
        if (nextCycle) {
          const dayBeforeNext = addCalendarDays(nextCycle.startDate, -1);
          if (diffCalendarDays(estEnd, dayBeforeNext) > 0) {
            estEnd = diffCalendarDays(dayBeforeNext, cycle.startDate) >= 0 ? dayBeforeNext : cycle.startDate;
          }
        }
        const span = Math.max(0, Math.min(effectiveAvgPeriod - 1, diffCalendarDays(estEnd, cycle.startDate)));
        for (let offset = 0; offset <= span; offset++) {
          const d = addCalendarDays(cycle.startDate, offset);
          const key = toBelgradeDateKey(d);
          if (diffCalendarDays(d, today) <= 0) {
            confirmed.add(key);
          } else {
            ongoingExpected.add(key);
          }
        }
      }
    });
    return { periodDays: confirmed, ongoingPredictedPeriodDays: ongoingExpected };
  }, [cycles, avgPeriodLength, effectiveAvgPeriod, today]);

  const predictions = useMemo(() => {
    const predictedPeriodDays = new Set<string>(ongoingPredictedPeriodDays);
    const ovulationDays = new Set<string>();
    const fertileDays = new Set<string>();

    const regularCycles = cycles.filter((c) => c.type === 'regular');
    if (regularCycles.length === 0 || !avgCycleLength || avgCycleLength === 0) {
      return { predictedPeriodDays, ovulationDays, fertileDays };
    }

    const lastActualCycle = regularCycles
      .slice()
      .sort((a, b) => diffCalendarDays(b.startDate, a.startDate))[0];
    if (!lastActualCycle) return { predictedPeriodDays, ovulationDays, fertileDays };

    const safeAvgCycle = Math.max(15, Math.min(60, avgCycleLength || 28));
    const safeAvgPeriod = effectiveAvgPeriod;

    for (let i = 1; i <= 6; i++) {
      const nextCycleStartDate = addCalendarDays(lastActualCycle.startDate, safeAvgCycle * i);

      for (let j = 0; j < safeAvgPeriod; j++) {
        const dayKey = toBelgradeDateKey(addCalendarDays(nextCycleStartDate, j));
        if (!periodDays.has(dayKey)) {
          predictedPeriodDays.add(dayKey);
        }
      }

      const ovulationDate = addCalendarDays(nextCycleStartDate, -14);
      const ovulationKey = toBelgradeDateKey(ovulationDate);
      if (!periodDays.has(ovulationKey)) {
        ovulationDays.add(ovulationKey);
      }

      for (let j = -4; j <= 1; j++) {
        const fertileKey = toBelgradeDateKey(addCalendarDays(ovulationDate, j));
        if (!periodDays.has(fertileKey)) {
          fertileDays.add(fertileKey);
        }
      }
    }
    return { predictedPeriodDays, ovulationDays, fertileDays };
  }, [cycles, avgCycleLength, effectiveAvgPeriod, periodDays, ongoingPredictedPeriodDays]);

  const { predictedPeriodDays, ovulationDays, fertileDays } = predictions;

  const daysUntilNextPeriod = useMemo(() => {
    if (!dataLoaded || !avgCycleLength) return null;
    const lastCycle = cycles
      .filter((c) => c.type === 'regular')
      .slice()
      .sort((a, b) => diffCalendarDays(b.startDate, a.startDate))[0];
    if (!lastCycle) return null;

    const safeAvgCycle = Math.max(15, Math.min(60, avgCycleLength || 28));
    const expectedNext = addCalendarDays(lastCycle.startDate, safeAvgCycle);
    return diffCalendarDays(expectedNext, today);
  }, [cycles, avgCycleLength, today, dataLoaded]);

  const handleDayClick = useCallback((day: Date) => {
    setSuggestedNewCycleDate(null);
    setSelectedDay(toCalendarDate(day));
    setIsLogDialogOpen(true);
  }, []);

  const handleWheelCenterClick = useCallback(() => {
    const currentToday = syncToday();
    logAnalyticsEvent('calendar_wheel_center_clicked', { language });
    setSuggestedNewCycleDate(null);
    setSelectedDay(currentToday);
    setIsLogDialogOpen(true);
  }, [syncToday, language]);

  const handleLogMissedPeriod = useCallback((date: Date) => {
    setSelectedDay(null);
    setSuggestedNewCycleDate(toCalendarDate(date));
    setIsLogDialogOpen(true);
  }, []);

  const handleLogIrregularPeriod = useCallback(
    async (date: Date) => {
      const normalized = toCalendarDate(date);
      const alreadyExists = cycles.some(
        (c) => c.type === 'irregular' && isSameCalendarDay(c.startDate, normalized)
      );
      if (alreadyExists) return;

      const prevCycles = cycles;
      const irregularEntry: Cycle = {
        id: doc(collection(db, 'users')).id,
        startDate: normalized,
        endDate: null,
        type: 'irregular',
      };
      const newCycles: Cycle[] = [...cycles, irregularEntry].sort((a, b) =>
        diffCalendarDays(a.startDate, b.startDate)
      );
      setCycles(newCycles);
      try {
        await saveCycleData({ cycles: newCycles, avgCycleLength, avgPeriodLength });
        toast({ title: msg.irregularSavedTitle, description: msg.irregularSavedDesc });
      } catch (err) {
        console.error('Failed to log irregular period:', err);
        setCycles(prevCycles);
        toast({
          variant: 'destructive',
          title: msg.saveErrorTitle,
          description: msg.saveErrorDesc,
        });
      }
    },
    [
      cycles,
      avgCycleLength,
      avgPeriodLength,
      saveCycleData,
      toast,
      msg.irregularSavedTitle,
      msg.irregularSavedDesc,
      msg.saveErrorTitle,
      msg.saveErrorDesc,
    ]
  );

  const handleManualCyclesUpdate = useCallback(
    async (updatedCycles: Cycle[]) => {
      const prevCycles = cycles;
      const prevAvgCycle = avgCycleLength;
      const prevAvgPeriod = avgPeriodLength;

      const sortedAsc = [...updatedCycles].sort((a, b) =>
        diffCalendarDays(a.startDate, b.startDate)
      );
      const { newAvgCycleLength, newAvgPeriodLength } = recalculateAverages(
        sortedAsc,
        avgCycleLength,
        avgPeriodLength
      );
      setCycles(sortedAsc);
      setAvgCycleLength(newAvgCycleLength);
      setAvgPeriodLength(newAvgPeriodLength);
      try {
        await saveCycleData({
          cycles: sortedAsc,
          avgCycleLength: newAvgCycleLength,
          avgPeriodLength: newAvgPeriodLength,
        });
      } catch (err) {
        console.error('Failed to update cycles:', err);
        setCycles(prevCycles);
        setAvgCycleLength(prevAvgCycle);
        setAvgPeriodLength(prevAvgPeriod);
        toast({
          variant: 'destructive',
          title: msg.saveErrorTitle,
          description: msg.saveErrorDesc,
        });
      }
    },
    [cycles, avgCycleLength, avgPeriodLength, saveCycleData, toast, msg.saveErrorTitle, msg.saveErrorDesc]
  );

  if (contentLoading || !dataLoaded) {
    return (
      <div className="container mx-auto px-4 md:px-6 max-w-4xl pb-24">
        <header className="text-center mb-12 flex flex-col items-center gap-4 pt-12">
          <div>
            <Skeleton className="h-10 w-64" />
          </div>
        </header>
        <div className="w-full space-y-8">
          <Skeleton className="w-full h-96" />
          <div className="grid grid-cols-2 gap-4">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
          <Skeleton className="w-full h-48" />
        </div>
      </div>
    );
  }

  const isSpecialTrackingMode =
    userProfile?.trackingMode === 'pregnancy' || userProfile?.trackingMode === 'menopause';

  if (!isSpecialTrackingMode && dataLoaded && cycles.length === 0) {
    return (
      <InitialSetupDialog
        isOpen={true}
        onSubmit={handleInitialSetupSubmit}
        onSelectSpecialMode={handleInitialSpecialMode}
        onDismiss={() => router.push(`/${language}`)}
        t={t}
        language={language}
      />
    );
  }

  const activeCycle = cycles
    .filter((c) => c.type === 'regular')
    .slice()
    .sort((a, b) => diffCalendarDays(b.startDate, a.startDate))[0];

  const trackingMode = userProfile?.trackingMode || 'cycling';
  const lmpDate = safeToDate(userProfile?.lastPeriodDate);

  const mainContentElement =
    trackingMode === 'pregnancy' ? (
      !lmpDate ? (
        <Card className="text-center p-8">
          <Info className="mx-auto h-12 w-12 text-primary mb-4" />
          <CardTitle>{t('lmp_prompt_title')}</CardTitle>
          <CardDescription>{t('lmp_prompt_desc')}</CardDescription>
        </Card>
      ) : (
        <PregnancyModeView lmp={toCalendarDate(lmpDate)} t={t} language={language} />
      )
    ) : trackingMode === 'menopause' ? (
      !lmpDate ? (
        <Card className="text-center p-8">
          <Info className="mx-auto h-12 w-12 text-primary mb-4" />
          <CardTitle>{msg.menopauseLmpTitle}</CardTitle>
          <CardDescription>{msg.menopauseLmpDesc}</CardDescription>
        </Card>
      ) : (
        <MenopauseModeView lmp={toCalendarDate(lmpDate)} t={t} language={language} />
      )
    ) : (
      <div className="space-y-5 sm:space-y-6">
        <Card className="atelier-card border-0 rounded-2xl">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <TabsList className="bg-[#EAF3F8] p-1 rounded-xl">
                  <TabsTrigger
                    value="cycle-view"
                    className="rounded-lg text-xs sm:text-sm data-[state=active]:bg-[#003561] data-[state=active]:text-white"
                  >
                    {t('tab_current_cycle', 'Trenutni Ciklus')}
                  </TabsTrigger>
                  <TabsTrigger
                    value="month-view"
                    className="rounded-lg text-xs sm:text-sm data-[state=active]:bg-[#003561] data-[state=active]:text-white"
                  >
                    {t('tab_monthly_view', 'Mesečni Pregled')}
                  </TabsTrigger>
                </TabsList>
                <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
                  <DialogTrigger asChild>
                    <Button variant="ghost" size="sm" className="text-[#003561] hover:bg-[#EAF3F8] gap-1.5 h-9 px-3 rounded-xl text-xs font-semibold">
                      <Pencil className="h-3.5 w-3.5" />
                      {t('edit_cycles_button_text', 'Uredi cikluse')}
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="max-w-md w-[calc(100vw-1.5rem)] rounded-2xl">
                    <DialogHeader>
                      <DialogTitle>{t('edit_cycles_sheet_title', 'Izmena Ciklusa')}</DialogTitle>
                      <DialogDescription>
                        {t(
                          'edit_cycles_sheet_desc',
                          'Ovde možete ručno dodati, izmeniti ili obrisati cikluse. Promene će automatski ažurirati predikcije.'
                        )}
                      </DialogDescription>
                    </DialogHeader>
                    <EditCyclesSheet
                      cycles={cycles}
                      avgPeriodLength={avgPeriodLength}
                      onCyclesUpdate={handleManualCyclesUpdate}
                      t={t}
                      language={language}
                    />
                  </DialogContent>
                </Dialog>
              </div>
            </CardHeader>
            <CardContent>
              <TabsContent value="cycle-view" className="mt-0">
                {cycles.length > 0 || avgCycleLength > 0 ? (
                  <>
                    <CycleWheel
                      avgCycleLength={avgCycleLength}
                      daysUntilPeriod={daysUntilNextPeriod}
                      activeCycle={activeCycle}
                      periodDays={periodDays}
                      predictedPeriodDays={predictedPeriodDays}
                      fertileDays={fertileDays}
                      ovulationDays={ovulationDays}
                      t={t}
                      onCenterClick={handleWheelCenterClick}
                    />
                    <CycleLegend
                      cycles={cycles}
                      avgCycleLength={avgCycleLength}
                      periodDays={periodDays}
                      isIrregular={isIrregular}
                      language={language}
                      t={t}
                    />
                  </>
                ) : (
                  <div className="text-center text-muted-foreground p-4 h-[300px] flex flex-col justify-center items-center">
                    <Info className="mx-auto h-8 w-8 mb-2" />
                    <div>{!activeCycle ? t('calendarStartPrompt') : t('calendarEndPrompt')}</div>
                  </div>
                )}
              </TabsContent>
              <TabsContent value="month-view" className="mt-0">
                <MonthlyCalendarView
                  periodDays={periodDays}
                  predictedPeriodDays={predictedPeriodDays}
                  fertileDays={fertileDays}
                  ovulationDays={ovulationDays}
                  dailyEvents={dailyEvents}
                  onDayClick={handleDayClick}
                  language={language}
                />
              </TabsContent>
            </CardContent>
          </Tabs>
        </Card>

        <GynecologistReportDialog
          cycles={cycles}
          dailyEvents={dailyEvents}
          avgCycleLength={avgCycleLength}
          avgPeriodLength={avgPeriodLength}
          isIrregular={isIrregular}
          language={language}
        />

        <CycleMascotInsights
          cycles={cycles}
          activeCycle={activeCycle}
          avgCycleLength={avgCycleLength}
          avgPeriodLength={avgPeriodLength}
          daysUntilPeriod={daysUntilNextPeriod}
          periodDays={periodDays}
          fertileDays={fertileDays}
          ovulationDays={ovulationDays}
          language={language}
          onQuickLogClick={handleWheelCenterClick}
        />

        <CycleStats
          avgPeriodLength={effectiveAvgPeriod}
          avgCycleLength={avgCycleLength}
          cycles={cycles}
          localeLang={language}
          t={t}
        />

        <DailyTipCard
          periodDays={periodDays}
          fertileDays={fertileDays}
          avgCycleLength={avgCycleLength}
          activeCycle={activeCycle}
          t={t}
        />

        <CycleHistory
          cycles={cycles}
          avgPeriodLength={avgPeriodLength}
          avgCycleLength={avgCycleLength}
          t={t}
          language={language}
          onLogMissedPeriod={handleLogMissedPeriod}
          onLogIrregularPeriod={handleLogIrregularPeriod}
        />
      </div>
    );

  return (
    <>
      <AlertDialog open={shortCycleWarningOpen} onOpenChange={setShortCycleWarningOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('short_cycle_warning_title')}</AlertDialogTitle>
            <AlertDialogDescription>{t('short_cycle_warning_desc')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              onClick={() => {
                setPendingCycleStart(null);
                setPendingCycleEnd(null);
              }}
            >
              {t('cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingCycleStart) {
                  proceedWithPeriodLog(pendingCycleStart, pendingCycleEnd);
                }
                setPendingCycleStart(null);
                setPendingCycleEnd(null);
              }}
            >
              {t('short_cycle_warning_confirm', 'Da, sigurna sam')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <LogEntryDialog
        isOpen={isLogDialogOpen}
        onOpenChange={setIsLogDialogOpen}
        day={selectedDay}
        suggestedDate={suggestedNewCycleDate}
        cycles={cycles}
        avgPeriodLength={avgPeriodLength}
        event={selectedDay ? dailyEvents[toBelgradeDateKey(selectedDay)] : undefined}
        onSaveEvent={saveEventData}
        onPeriodLog={handlePeriodLog}
        onPeriodEndToggle={handlePeriodEndToggle}
        onUpdateCycleEnd={handleUpdateCycleEnd}
        t={t}
        language={language}
        trackingMode={userProfile?.trackingMode || 'cycling'}
      />
      <section className="atelier-hero py-6 md:py-8">
        <div className="container mx-auto px-4 md:px-6 max-w-4xl text-center relative z-10">
          <h1 className="text-[clamp(1.6rem,3.5vw,2.4rem)] font-headline font-normal text-white tracking-tight leading-[1.15]">
            {t('calendarTitle', 'Menstrualni kalendar')}
          </h1>
          <p className="text-white/80 text-xs sm:text-sm mt-2 max-w-xl mx-auto">
            {language === 'en'
              ? 'Track your cycle, fertile window, and symptoms in one private place.'
              : language === 'ru'
              ? 'Отслеживайте цикл, фертильные дни и симптомы в одном приватном месте.'
              : language === 'se'
              ? 'Пратите свој циклус, плодне дане и симптоме на једном приватном месту.'
              : 'Pratite svoj ciklus, plodne dane i simptome na jednom privatnom mestu.'}
          </p>
        </div>
      </section>
      <div className="container mx-auto px-4 md:px-6 max-w-4xl py-6 sm:py-8 pb-24">
        <div className="w-full space-y-8">
          {mainContentElement}
          <div className="space-y-2">
            <TrackingModeDialog t={t} language={language} onUpdate={fetchData} />
            {!isSpecialTrackingMode && (
              <>
                <ReminderDialog t={t} />
                <ExportDialog
                  t={t}
                  cycles={cycles}
                  avgCycleLength={avgCycleLength}
                  avgPeriodLength={avgPeriodLength}
                />
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

export default function MenstrualCalendarPage() {
  const { userProfile, loading } = useAuth();

  if (loading) {
    return (
      <div className="container mx-auto px-4 md:px-6 py-12">
        <div className="flex justify-center items-center h-96">
          <Skeleton className="w-full h-64" />
        </div>
      </div>
    );
  }

  if (!userProfile) {
    return <UnauthenticatedCalendarPrompt />;
  }

  return <MenstrualCalendarClient />;
}
