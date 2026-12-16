
"use client";

import { reportAiResponse, runConversationalAgentV2 } from '@/app/actions/ai-actions';
import type { ConversationalAgentInput, ConversationalAgentOutput, HistoryItem } from '@/types/ai-types';
import type { AiReportCategory } from '@/lib/ai/report-validation';
import { useAuth } from '@/hooks/use-auth';
import { useLanguage } from '@/context/language-context';
import { cn } from '@/lib/utils';
import { Check, Flag, Loader2, Send, User } from 'lucide-react';
import { useRouter } from 'next/navigation';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../ui/button';
import { Card, CardContent } from '../ui/card';
import { Input } from '../ui/input';
import { ScrollArea } from '../ui/scroll-area';
import { VoiceInput } from './voice-input';
import { Badge } from '../ui/badge';
import { useContent } from '@/hooks/use-content';
import { Avatar, AvatarFallback, AvatarImage } from '../ui/avatar';
import { MascotAvatar } from './mascot-avatar';
import { v4 as uuidv4 } from 'uuid';
import { doc, getDoc, collection, getDocs, query, orderBy, limit } from 'firebase/firestore';
import { db, logAnalyticsEvent } from '@/lib/firebase/client';
import { type Cycle, type DailyEvent } from '@/types/user';
import {
  addCalendarDays,
  diffCalendarDays,
  getTodayBelgrade,
  isSameCalendarDay,
  parseCyclesSafe,
  toBelgradeDateKey,
} from '@/lib/cycle-utils';


interface Message {
  role: 'user' | 'model';
  text: string;
  followUpQuestions?: string[];
  navigation?: string;
  recommendations?: {
    title: string;
    slug: string;
    reason: string;
  }[];
}

type MenstrualData = NonNullable<ConversationalAgentInput['menstrualData']>;

import { UserEventType } from '@/lib/events';
import { useEventBus } from '@/context/event-bus-context';

const contentIds = [
  'aiGreeting',
  'aiGreetingGeneric',
  'aiFollowUpCycle1',
  'aiFollowUpCycle2',
  'aiFollowUpGeneral1',
  'aiError',
  'aiPlaceholder'
];

// This function is now part of the component to fetch menstrual data when needed.
const getMenstrualDataForAgent = async (userId: string): Promise<MenstrualData> => {
  try {
    const cycleDocRef = doc(db, 'users', userId, 'cycleData', 'main');
    const cycleDocSnap = await getDoc(cycleDocRef);

    if (!cycleDocSnap.exists()) {
      return { error: "Korisnica još nije podesila kalendar.", isPeriod: false, isFertile: false, isOvulation: false };
    }

    const cycleData = cycleDocSnap.data();
    const cycles: Cycle[] = parseCyclesSafe(cycleData.cycles);

    const avgCycleLength = Math.max(15, Math.min(60, cycleData.avgCycleLength || 28));
    const avgPeriodLength = Math.max(1, Math.min(15, cycleData.avgPeriodLength || 5));

    if (cycles.length === 0) {
      return { error: "Korisnica još nije unela nijedan ciklus.", isPeriod: false, isFertile: false, isOvulation: false };
    }

    const today = getTodayBelgrade();
    const lastCycle = cycles
      .filter(c => c.type === 'regular')
      .slice()
      .sort((a, b) => diffCalendarDays(b.startDate, a.startDate))[0];

    if (!lastCycle) {
      return { error: "Nema unetih regularnih ciklusa.", isPeriod: false, isFertile: false, isOvulation: false };
    }

    let isPeriod = false;
    if (lastCycle && !lastCycle.endDate) {
      const daysIn = diffCalendarDays(today, lastCycle.startDate);
      if (daysIn >= 0 && daysIn < avgPeriodLength) {
        isPeriod = true;
      }
    } else if (lastCycle && lastCycle.endDate) {
      if (diffCalendarDays(today, lastCycle.startDate) >= 0 && diffCalendarDays(lastCycle.endDate, today) >= 0) {
        isPeriod = true;
      }
    }

    const nextPredictedPeriodStart = addCalendarDays(lastCycle.startDate, avgCycleLength);
    const ovulationDate = addCalendarDays(nextPredictedPeriodStart, -14);
    const fertileWindowStartDate = addCalendarDays(ovulationDate, -4);
    const fertileWindowEndDate = addCalendarDays(ovulationDate, 1);

    const isOvulation = isSameCalendarDay(today, ovulationDate);
    const isFertile =
      diffCalendarDays(today, fertileWindowStartDate) >= 0 &&
      diffCalendarDays(fertileWindowEndDate, today) >= 0;
    const daysUntilNextPeriod = diffCalendarDays(nextPredictedPeriodStart, today);

    const currentActiveCycle = cycles
      .filter(c => c.type === 'regular')
      .slice()
      .sort((a, b) => diffCalendarDays(b.startDate, a.startDate))
      .find(c => diffCalendarDays(today, c.startDate) >= 0);
    const currentCycleDay = currentActiveCycle ? diffCalendarDays(today, currentActiveCycle.startDate) + 1 : undefined;

    const eventsRef = collection(db, 'users', userId, 'dailyEvents');
    const eventsQuery = query(eventsRef, orderBy('date', 'desc'), limit(10));
    const eventsSnapshot = await getDocs(eventsQuery);
    const loggedEvents = eventsSnapshot.docs.map(doc => {
      const data = doc.data() as DailyEvent;
      const eventEntries = Object.entries(data).filter(([key, value]) => key !== 'date' && key !== 'id' && value === true);
      return eventEntries.map(([type]) => ({ date: data.date, type: type as any }));
    }).flat();

    const completedCycles = cycles
      .filter(c => c.endDate && c.type === 'regular')
      .slice()
      .sort((a, b) => diffCalendarDays(b.startDate, a.startDate));
    const pastCycles = completedCycles.slice(0, 5).map((cycle, index) => {
      const previousCycle = completedCycles[index + 1];
      const cycleLength = previousCycle ? diffCalendarDays(cycle.startDate, previousCycle.startDate) : avgCycleLength;
      const periodLength = cycle.endDate ? diffCalendarDays(cycle.endDate, cycle.startDate) + 1 : avgPeriodLength;
      return {
        startDate: toBelgradeDateKey(cycle.startDate),
        endDate: toBelgradeDateKey(cycle.endDate!),
        periodLength,
        cycleLength
      };
    });

    return {
      isPeriod,
      isFertile,
      isOvulation,
      currentCycleDay,
      daysUntilNextPeriod: daysUntilNextPeriod >= 0 ? daysUntilNextPeriod : undefined,
      lastPeriodStartDate: lastCycle?.startDate ? toBelgradeDateKey(lastCycle.startDate) : undefined,
      fertileWindowStartDate: toBelgradeDateKey(fertileWindowStartDate),
      fertileWindowEndDate: toBelgradeDateKey(fertileWindowEndDate),
      ovulationDate: toBelgradeDateKey(ovulationDate),
      nextPredictedPeriodStartDate: toBelgradeDateKey(nextPredictedPeriodStart),
      avgCycleLength,
      avgPeriodLength,
      loggedEvents,
      pastCycles,
    };

  } catch (e: any) {
    console.error("Error fetching menstrual data for agent:", e);
    return { error: `Internal server error: ${e.message}`, isPeriod: false, isFertile: false, isOvulation: false };
  }
}


interface AiAssistantProps {
  embedded?: boolean;
  onNavigate?: () => void;
  onLoadingChange?: (loading: boolean) => void;
  initialPrompt?: string | null;
  onPromptConsumed?: () => void;
}

export default function AiAssistant({
  embedded = false,
  onNavigate,
  onLoadingChange,
  initialPrompt,
  onPromptConsumed,
}: AiAssistantProps = {}) {
  const { language } = useLanguage();
  const { content, loading: contentLoading } = useContent(contentIds);
  const { user, userProfile, role } = useAuth();
  const { emit } = useEventBus();
  const router = useRouter();

  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [conversationId, setConversationId] = useState<string>('');
  const [activeReportIndex, setActiveReportIndex] = useState<number | null>(null);
  const [reportCategory, setReportCategory] = useState<AiReportCategory>('inaccurate');
  const [reportComment, setReportComment] = useState<string>('');
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);
  const [reportedIndices, setReportedIndices] = useState<Record<number, boolean>>({});
  const scrollAreaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setConversationId(uuidv4());
  }, []);

  const T = useCallback((id: string, fallback?: string) => content[id] || fallback || id, [content]);

  useEffect(() => {
    onLoadingChange?.(isLoading);
  }, [isLoading, onLoadingChange]);

  const scrollToBottom = useCallback(() => {
    if (scrollAreaRef.current) {
      scrollAreaRef.current.scrollTo({
        top: scrollAreaRef.current.scrollHeight,
        behavior: 'smooth'
      });
    }
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  const getInitials = (name?: string | null) => {
    if (!name) return 'P';
    return name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map(n => n[0])
      .join('')
      .toUpperCase();
  };

  const isSignedIn = Boolean(user || userProfile);
  const userAvatarUrl = userProfile?.photoURL || user?.photoURL || '';
  const userDisplayName = userProfile?.displayName || user?.displayName || '';

  const handleSend = useCallback(async (prompt: string) => {
    if (!prompt.trim()) return;

    const userMessage: Message = { role: 'user', text: prompt };
    const currentMessages = [...messages, userMessage];
    setMessages(currentMessages);
    setIsLoading(true);
    setInput('');

    if (messages.length === 0) { // First message of the session
      logAnalyticsEvent('ai_conversation_started', { language });
    }

    // Emit event for PWA install trigger
    emit(UserEventType.AiQuestionAsked, {});

    try {
      const isLoggedIn = role !== 'unauthenticated' && !!user;
      let menstrualData: MenstrualData | undefined = undefined;

      // Fetch menstrual data & Firebase ID token only if the user is logged in
      let idToken: string | undefined = undefined;
      if (isLoggedIn && user) {
        [menstrualData, idToken] = await Promise.all([
          getMenstrualDataForAgent(user.uid),
          user.getIdToken(),
        ]);
      }

      // Prepare history from the state for the API call
      const history: HistoryItem[] = messages.map(m => ({ role: m.role, text: m.text }));

      const response: ConversationalAgentOutput = await runConversationalAgentV2({
        question: prompt,
        history: history,
        userId: user?.uid,
        idToken,
        isLoggedIn: isLoggedIn,
        language: language,
        conversationId: conversationId,
        menstrualData: menstrualData,
      });

      // Handle structured actions only (LOG_PERIOD & PREFILL_BOOKING)
      if (response.action) {
        if (response.action.type === 'LOG_PERIOD') {
          // Trigger a refresh of the calendar data
          emit(UserEventType.CycleLogged, { date: response.action.date });
        } else if (response.action.type === 'PREFILL_BOOKING') {
          const params = new URLSearchParams();
          if (response.action.date) params.set('date', response.action.date);
          if (response.action.timeSlot) params.set('timeSlot', response.action.timeSlot);
          if (response.action.message) params.set('message', response.action.message);

          // Redirect to appointments page with pre-filled data
          onNavigate?.();
          router.push(`/${language}/appointments?${params.toString()}`);
          // We can return here if we want to skip adding the message, but usually it's nice to show the AI's confirmation first.
          // However, the redirect happens fast, so maybe we just let it redirect.
          // Let's add the message so the user sees "Redirecting..." if the transition is slow.
        }
      }

      const modelMessage: Message = {
        role: 'model',
        text: response.answer,
        followUpQuestions: response.followUpQuestions,
        recommendations: response.recommendations,
      };
      setMessages([...currentMessages, modelMessage]);

    } catch (error) {
      console.error("Agent failed:", error);
      const errorMessage: Message = {
        role: 'model',
        text: T('aiError')
      };
      setMessages([...currentMessages, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  }, [messages, language, user, role, T, conversationId, router, emit, onNavigate]);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    handleSend(input);
  }

  const handleFollowUpClick = (question: string) => {
    handleSend(question);
  };

  const consumedPromptRef = useRef<string | null>(null);
  useEffect(() => {
    if (initialPrompt && initialPrompt.trim() && consumedPromptRef.current !== initialPrompt && !isLoading) {
      consumedPromptRef.current = initialPrompt;
      onPromptConsumed?.();
      handleSend(initialPrompt);
    }
  }, [initialPrompt, isLoading, handleSend, onPromptConsumed]);

  const handleBookingClick = (e: React.MouseEvent<HTMLElement>) => {
    const anchor = (e.target as HTMLElement).closest('a');
    if (!anchor) return;
    const rawHref = anchor.getAttribute('href') || '';
    if (rawHref.startsWith('/')) {
      e.preventDefault();
      onNavigate?.();
      router.push(rawHref);
    }
  };

  const extractGreetingName = (displayName: string) => {
    const tokens = displayName.trim().split(/\s+/);
    if (tokens.length === 0) return '';
    const firstLower = tokens[0].toLowerCase().replace(/\.$/, '');
    const titlePrefixes = new Set(['dr', 'prof', 'mr', 'prim', 'spec']);
    if (titlePrefixes.has(firstLower) && tokens.length > 1) {
      return `${tokens[0]} ${tokens[1]}`;
    }
    return tokens[0];
  };

  const getPersonalizedGreeting = () => {
    if (contentLoading) return "";

    if (userProfile?.displayName) {
      const greetingName = extractGreetingName(userProfile.displayName);
      if (greetingName) {
        return T('aiGreeting').replace('{name}', greetingName);
      }
    }
    return T('aiGreetingGeneric');
  }

  const initialFollowUps = [content.aiFollowUpCycle1, content.aiFollowUpCycle2, content.aiFollowUpGeneral1].filter(Boolean);

  const escapeHtml = (unsafe: string) =>
    unsafe
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const convertMarkdownToHtml = (text: string) => {
    // Escape raw HTML first to prevent XSS
    let html = escapeHtml(text);

    // Convert markdown links with strict URL scheme allowlist
    html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_match, linkText, rawUrl) => {
      const url = String(rawUrl).trim();
      if (url.startsWith('https://') || url.startsWith('http://') || url.startsWith('tel:')) {
        return `<a href="${url}" class="text-primary hover:underline" target="_blank" rel="noopener noreferrer">${linkText}</a>`;
      }
      if (url.startsWith('/')) {
        const hasLangPrefix = /^\/(en|se|ru|se-lat)(\/|$)/.test(url);
        const fullUrl = hasLangPrefix ? url : `/${language}${url}`;
        return `<a href="${fullUrl}" class="text-primary hover:underline">${linkText}</a>`;
      }
      return linkText;
    });

    // Convert bullet points (unordered lists)
    html = html.replace(/^\s*-\s+(.*)/gm, '<li>$1</li>');
    html = html.replace(/(<li>.*<\/li>)/gs, '<ul>$1</ul>');
    html = html.replace(/<\/li>\n<ul><li>/g, '</li><li>');
    html = html.replace(/<\/ul>\n<ul>/g, '');

    return html;
  };

  const medicalDisclaimerText: Record<string, string> = {
    'se-lat': 'Informativni asistent — ne zamenjuje lekarski pregled niti hitnu pomoć (194).',
    se: 'Информативни асистент — не замењује лекарски преглед нити хитну помоћ (194).',
    en: 'Informational assistant only — does not replace a medical exam or emergency care (194).',
    ru: 'Информационный ассистент — не заменяет осмотр врача или экстренную помощь (194).',
  };

  const assistantHeaderLabel: Record<string, string> = {
    'se-lat': 'Palmotićeva AI asistent',
    se: 'Палмотићева АИ асистент',
    en: 'Palmotićeva AI Assistant',
    ru: 'ИИ-ассистент «Палмотичева»',
  };

  const recommendedLabel: Record<string, string> = {
    'se-lat': 'Preporučeno za čitanje:',
    se: 'Препоручено за читање:',
    en: 'Recommended reading:',
    ru: 'Рекомендуем прочитать:',
  };

  const sendAriaLabel: Record<string, string> = {
    'se-lat': 'Pošalji pitanje',
    se: 'Пошаљи питање',
    en: 'Send question',
    ru: 'Отправить вопрос',
  };

  const reportCopy: Record<
    string,
    {
      flagBtn: string;
      flaggedDone: string;
      inaccurate: string;
      inappropriate: string;
      other: string;
      commentPlaceholder: string;
      submitBtn: string;
      cancelBtn: string;
      toastThanks: string;
      toastError: string;
    }
  > = {
    'se-lat': {
      flagBtn: 'Prijavi odgovor',
      flaggedDone: 'Prijavljeno · Hvala',
      inaccurate: 'Netačna informacija',
      inappropriate: 'Neprikladan sadržaj',
      other: 'Drugo',
      commentPlaceholder: 'Kratka napomena za lekare (opciono)...',
      submitBtn: 'Pošalji prijavu',
      cancelBtn: 'Otkaži',
      toastThanks: 'Hvala! Odgovor je prosleđen timu ordinacije na proveru.',
      toastError: 'Slanje prijave nije uspelo.',
    },
    se: {
      flagBtn: 'Пријави одговор',
      flaggedDone: 'Пријављено · Хвала',
      inaccurate: 'Нетачна информација',
      inappropriate: 'Неприкладан садржај',
      other: 'Друго',
      commentPlaceholder: 'Кратка напомена за лекаре (опционо)...',
      submitBtn: 'Пошаљи пријаву',
      cancelBtn: 'Откажи',
      toastThanks: 'Хвала! Одговор је прослеђен тиму ординације на проверу.',
      toastError: 'Слање пријаве није успело.',
    },
    en: {
      flagBtn: 'Report response',
      flaggedDone: 'Reported · Thank you',
      inaccurate: 'Inaccurate info',
      inappropriate: 'Inappropriate',
      other: 'Other',
      commentPlaceholder: 'Optional short note for clinic doctors...',
      submitBtn: 'Submit report',
      cancelBtn: 'Cancel',
      toastThanks: 'Thank you! This response has been flagged for clinic review.',
      toastError: 'Could not submit report.',
    },
    ru: {
      flagBtn: 'Пожаловаться на ответ',
      flaggedDone: 'Отправлено · Спасибо',
      inaccurate: 'Неточная информация',
      inappropriate: 'Неприемлемо',
      other: 'Другое',
      commentPlaceholder: 'Короткий комментарий (необязательно)...',
      submitBtn: 'Отправить',
      cancelBtn: 'Отмена',
      toastThanks: 'Спасибо! Ответ отправлен врачам клиники на проверку.',
      toastError: 'Не удалось отправить жалобу.',
    },
  };

  const rCopy = reportCopy[language] || reportCopy['se-lat'];

  const handleReportSubmit = async (messageIndex: number) => {
    const targetMsg = messages[messageIndex];
    if (!targetMsg || targetMsg.role !== 'model' || isSubmittingReport) return;

    let precedingQuestion = '';
    for (let i = messageIndex - 1; i >= 0; i--) {
      if (messages[i]?.role === 'user') {
        precedingQuestion = messages[i].text;
        break;
      }
    }

    setIsSubmittingReport(true);
    try {
      const idToken = user ? await user.getIdToken().catch(() => undefined) : undefined;
      const res = await reportAiResponse({
        question: precedingQuestion,
        aiResponse: targetMsg.text,
        language,
        category: reportCategory,
        comment: reportComment.trim() || undefined,
        conversationId: conversationId || undefined,
        idToken,
      });

      if (res.success) {
        setReportedIndices((prev) => ({ ...prev, [messageIndex]: true }));
        setActiveReportIndex(null);
        setReportComment('');
        setReportCategory('inaccurate');
        logAnalyticsEvent('ai_response_reported', { language, category: reportCategory });
        emit(UserEventType.ToastShow, { title: rCopy.toastThanks });
      } else {
        emit(UserEventType.ToastShow, {
          title: res.error || rCopy.toastError,
          variant: 'destructive',
        });
      }
    } catch {
      emit(UserEventType.ToastShow, {
        title: rCopy.toastError,
        variant: 'destructive',
      });
    } finally {
      setIsSubmittingReport(false);
    }
  };

  const renderMascotAvatar = () => (
    <div className="w-8 h-8 rounded-full bg-[#003561] p-0.5 flex items-center justify-center flex-shrink-0 ring-1 ring-[#F2C94C]/70 overflow-hidden shadow-sm">
      <img
        src="/images/mascot-idle.webp"
        alt={assistantHeaderLabel[language] || assistantHeaderLabel['se-lat']}
        className="w-full h-full rounded-full object-cover"
      />
    </div>
  );

  const renderUserAvatar = () => {
    if (isSignedIn) {
      return (
        <Avatar className="w-8 h-8 flex-shrink-0 ring-1 ring-[#003561]/15 shadow-sm">
          <AvatarImage
            src={userAvatarUrl}
            alt={userDisplayName || 'Profil'}
            referrerPolicy="no-referrer"
          />
          <AvatarFallback className="bg-[#003561] text-white text-xs font-semibold">
            {getInitials(userDisplayName)}
          </AvatarFallback>
        </Avatar>
      );
    }
    return (
      <div className="w-8 h-8 rounded-full bg-[#EAF3F8] flex items-center justify-center flex-shrink-0">
        <User className="w-4 h-4 text-[#003561]" />
      </div>
    );
  };

  return (
    <Card
      className={cn(
        "h-full flex flex-col border-0 overflow-hidden",
        embedded ? "bg-white rounded-none shadow-none" : "atelier-card"
      )}
    >
      {!embedded && (
        <div className="px-5 py-3 bg-[#EAF3F8]/80 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#00A3AD]" aria-hidden="true" />
            <span className="font-headline text-sm font-semibold text-[#003561]">
              {assistantHeaderLabel[language] || assistantHeaderLabel['se-lat']}
            </span>
          </div>
          <span className="text-[11px] font-medium text-[#42474f] hidden sm:inline">
            24/7
          </span>
        </div>
      )}
      <CardContent className="p-3.5 sm:p-5 flex-1 flex flex-col min-h-0 min-w-0 max-w-full overflow-hidden">
        <ScrollArea className="flex-1 min-w-0 max-w-full pr-2 -mr-2 [&_[data-radix-scroll-area-viewport]>div]:!block [&_[data-radix-scroll-area-viewport]>div]:w-full" ref={scrollAreaRef as any}>
          <div className="space-y-4 min-w-0 max-w-full">
            {messages.map((message, index) => (
              <div
                key={index}
                className={cn(
                  "flex items-start gap-2 sm:gap-2.5 min-w-0 max-w-full",
                  message.role === 'user' && "justify-end"
                )}
              >
                {message.role === 'model' && !embedded && renderMascotAvatar()}

                <div className={cn(
                  "rounded-2xl px-3.5 sm:px-4 py-3 min-w-0 overflow-hidden",
                  embedded && message.role === 'model' ? "max-w-[94%]" : "max-w-[85%]",
                  message.role === 'user'
                    ? "bg-[#003561] text-white rounded-tr-sm"
                    : "bg-[#EAF3F8]/80 text-[#191c1f] rounded-tl-sm"
                )}
                >
                  <div
                    className={cn(
                      "text-sm prose max-w-none break-words [overflow-wrap:anywhere] prose-p:my-0 prose-ul:my-2 prose-li:my-0",
                      message.role === 'user' && "prose-invert text-white"
                    )}
                    dangerouslySetInnerHTML={{ __html: convertMarkdownToHtml(message.text) }}
                    onClick={handleBookingClick}
                  />
                  {message.role === 'model' && message.recommendations && message.recommendations.length > 0 && (
                    <div className="mt-4 space-y-2 min-w-0">
                      <p className="text-[11px] font-semibold text-[#42474f] uppercase tracking-wider">
                        {recommendedLabel[language] || recommendedLabel['se-lat']}
                      </p>
                      <div className="grid gap-2">
                        {message.recommendations.map((rec, i) => (
                          <div
                            key={i}
                            className="bg-white rounded-xl p-3 cursor-pointer shadow-sm hover:shadow-md transition-all group min-w-0"
                            onClick={() => {
                              onNavigate?.();
                              router.push(`/${language}/articles/${rec.slug}`);
                            }}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <h4 className="font-headline font-semibold text-sm text-[#003561] group-hover:text-[#007A82] transition-colors break-words">{rec.title}</h4>
                              <Send className="w-3 h-3 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity text-[#007A82] -rotate-45" />
                            </div>
                            <p className="text-xs text-[#42474f] mt-1 break-words">{rec.reason}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {message.role === 'model' && message.followUpQuestions && message.followUpQuestions.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2 max-w-full">
                      {message.followUpQuestions?.map((q, i) => (
                        q && (
                          <Badge
                            key={i}
                            variant="secondary"
                            className="cursor-pointer bg-white text-[#003561] hover:bg-[#003561] hover:text-white border border-[#003561]/10 shadow-sm font-medium px-3 py-1.5 rounded-2xl transition-colors whitespace-normal text-left leading-snug max-w-full break-words"
                            onClick={() => handleFollowUpClick(q)}
                          >
                            {q}
                          </Badge>
                        )
                      ))}
                    </div>
                  )}
                  {message.role === 'model' && (
                    <div className="mt-2.5 pt-2 border-t border-[#003561]/[0.08]">
                      {reportedIndices[index] ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#007A82]">
                          <Check className="h-3 w-3" />
                          {rCopy.flaggedDone}
                        </span>
                      ) : activeReportIndex === index ? (
                        <div className="space-y-2 rounded-xl bg-white p-2.5 border border-[#003561]/12">
                          <div className="flex flex-wrap gap-1.5">
                            {(
                              [
                                ['inaccurate', rCopy.inaccurate],
                                ['inappropriate', rCopy.inappropriate],
                                ['other', rCopy.other],
                              ] as Array<[AiReportCategory, string]>
                            ).map(([catKey, catLabel]) => (
                              <button
                                key={catKey}
                                type="button"
                                onClick={() => setReportCategory(catKey)}
                                className={cn(
                                  'px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors',
                                  reportCategory === catKey
                                    ? 'bg-[#003561] text-white border-[#003561]'
                                    : 'bg-[#F8FAFC] text-[#003561] border-[#003561]/15 hover:bg-[#EAF3F8]'
                                )}
                              >
                                {catLabel}
                              </button>
                            ))}
                          </div>
                          <Input
                            type="text"
                            maxLength={500}
                            value={reportComment}
                            onChange={(e) => setReportComment(e.target.value)}
                            placeholder={rCopy.commentPlaceholder}
                            disabled={isSubmittingReport}
                            className="h-8 text-xs bg-[#F8FAFC]"
                          />
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={isSubmittingReport}
                              onClick={() => {
                                setActiveReportIndex(null);
                                setReportComment('');
                              }}
                              className="h-7 px-2.5 text-xs text-[#42474f]"
                            >
                              {rCopy.cancelBtn}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              disabled={isSubmittingReport}
                              onClick={() => handleReportSubmit(index)}
                              className="h-7 px-3 text-xs bg-[#003561] text-white hover:bg-[#004980]"
                            >
                              {isSubmittingReport && (
                                <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                              )}
                              {rCopy.submitBtn}
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveReportIndex(index);
                              setReportCategory('inaccurate');
                              setReportComment('');
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#4a5b6d]/85 hover:text-rose-700 transition-colors py-0.5 px-1.5 rounded-md touch-manipulation"
                          >
                            <Flag className="h-3 w-3" />
                            <span>{rCopy.flagBtn}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {message.role === 'user' && renderUserAvatar()}
              </div>
            ))}
            {isLoading && (
              <div className="flex items-start gap-2.5">
                {!embedded && (
                  <div className="w-8 h-8 rounded-full bg-[#003561] p-0.5 flex items-center justify-center flex-shrink-0 ring-1 ring-[#F2C94C]/70 overflow-hidden shadow-sm">
                    <MascotAvatar mood="thinking" animated alt={assistantHeaderLabel[language] || assistantHeaderLabel['se-lat']} />
                  </div>
                )}
                <div className="rounded-2xl rounded-tl-sm px-4 py-3 max-w-[85%] bg-[#EAF3F8]/80">
                  <div className="flex items-center space-x-1">
                    <span className="h-2 w-2 bg-[#003561]/50 rounded-full animate-bounce [animation-delay:-0.3s]"></span>
                    <span className="h-2 w-2 bg-[#003561]/50 rounded-full animate-bounce [animation-delay:-0.15s]"></span>
                    <span className="h-2 w-2 bg-[#003561]/50 rounded-full animate-bounce"></span>
                  </div>
                </div>
              </div>
            )}
            {messages.length === 0 && !isLoading && (
              <div className="flex items-start gap-2.5 min-w-0 max-w-full">
                {!embedded && renderMascotAvatar()}
                <div className={cn(
                  "rounded-2xl rounded-tl-sm px-3.5 sm:px-4 py-3.5 bg-[#EAF3F8]/80 min-w-0 overflow-hidden",
                  embedded ? "max-w-[96%]" : "max-w-[88%]"
                )}>
                  <p className="text-sm text-[#191c1f] leading-relaxed break-words">{getPersonalizedGreeting()}</p>
                  <div className="mt-3 flex flex-wrap gap-2 max-w-full">
                    {initialFollowUps.map((q, i) => (
                      q && (
                        <Badge
                          key={i}
                          variant="secondary"
                          className="cursor-pointer bg-white text-[#003561] hover:bg-[#003561] hover:text-white border border-[#003561]/10 shadow-sm font-medium px-3 py-1.5 rounded-2xl transition-colors whitespace-normal text-left leading-snug max-w-full break-words"
                          onClick={() => handleFollowUpClick(q)}
                        >
                          {q}
                        </Badge>
                      )
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </ScrollArea>
        <form onSubmit={handleSubmit} className="mt-3 sm:mt-4 flex items-center gap-2 min-w-0">
          <VoiceInput onTranscript={(t) => handleSend(t)} disabled={isLoading} />
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={T('aiPlaceholder', language === 'en' ? 'Ask a question...' : language === 'ru' ? 'Задайте вопрос...' : language === 'se' ? 'Поставите питање...' : 'Postavite pitanje...')}
            disabled={isLoading}
            className="flex-1 min-w-0 bg-[#F2F6FA] border border-[#003561]/10 rounded-xl h-11 focus-visible:ring-[#00A3AD]"
          />
          <Button
            type="submit"
            size="icon"
            className="h-11 w-11 shrink-0"
            disabled={isLoading || !input.trim()}
            aria-label={sendAriaLabel[language] || sendAriaLabel['se-lat']}
          >
            <Send className="h-4 w-4" />
          </Button>
        </form>
        <p className="mt-2.5 text-[11px] text-[#42474f] text-center">
          {medicalDisclaimerText[language] || medicalDisclaimerText['se-lat']}
        </p>
      </CardContent>
    </Card>
  );
}
