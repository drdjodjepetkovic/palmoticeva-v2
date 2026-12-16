"use client";

import React, { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { doc, getDoc } from "firebase/firestore";
import {
  ArrowRight,
  BookOpen,
  CalendarHeart,
  CalendarPlus,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  HelpCircle,
  Hospital,
  Loader2,
  Lock,
  MapPin,
  MessageCircle,
  Phone,
  Share2,
  Sparkles,
  Star,
} from "lucide-react";
import { PapaReminderCard } from "@/components/profile/papa-reminder-card";
import { EmailLinkSignIn } from "@/components/auth/email-link-signin";
import { SmartAppInstallBanner } from "@/components/pwa/smart-app-install-banner";
import {
  buildCanonicalSharePayload,
  DEFAULT_SHARE_IMAGE_FILENAME,
  DEFAULT_SHARE_IMAGE_PATH,
  isGooglePlayStoreLive,
  shouldShareWithImageFile,
} from "@/lib/pwa/share-config";
import { useLanguage } from "@/context/language-context";
import { useAuth } from "@/context/auth-context";
import { db, isConfigured, logAnalyticsEvent, signInWithGoogle } from "@/lib/firebase/client";
import { requestVerification } from "@/lib/actions/admin-actions";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CLINIC_TRUTH, getYearsOfExperience } from "@/lib/data/clinic-truth";
import {
  addCalendarDays,
  diffCalendarDays,
  getTodayBelgrade,
  parseCyclesSafe,
  safeToDate,
  toCalendarDate,
} from "@/lib/cycle-utils";
import type { Cycle } from "@/types/user";
import type { LanguageCode } from "@/types/content";
import { useEventBus } from "@/context/event-bus-context";
import { UserEventType } from "@/lib/events";

type HomeCopy = {
  morning: string;
  day: string;
  evening: string;
  eyebrow: string;
  verifiedBadge: string;
  subGuest: string;
  subAuth: string;
  subVerified: string;
  guestCardTag: string;
  guestCardTitle: string;
  guestCardDesc: string;
  guestSignInBtn: string;
  guestGuideBtn: string;
  guestPrivacyNote: string;
  cardBecomePatient: string;
  cardBecomePatientDesc: string;
  cardCalendar: string;
  cardCalendarGuestDesc: string;
  cardAbout: string;
  cardAboutDesc: string;
  cardPricelist: string;
  cardPricelistDesc: string;
  cardPromotions: string;
  cardPromotionsDesc: string;
  cardFaq: string;
  cardFaqDesc: string;
  cardBook: string;
  cardBookDesc: string;
  cardResults: string;
  cardResultsDesc: string;
  cardResultsLockedDesc: string;
  newResultsBannerTitle: (count: number) => string;
  newResultsBannerCta: string;
  newResultsBadge: (count: number) => string;
  cardPrep: string;
  cardPrepDesc: string;
  waVerifyBtn: string;
  waVerifyDisclaimer: string;
  calTag: string;
  calEnterBtn: string;
  calEmptyTitle: string;
  calEmptyDesc: string;
  calDayLabel: (day: number) => string;
  calNextIn: (days: number) => string;
  calOverduePrompt: string;
  calOverdueDesc: string;
  calPregnancyTitle: (weeks: number, days: number) => string;
  calPregnancyDefaultTitle: string;
  calPregnancyDesc: string;
  calMenopauseTitle: string;
  calMenopauseDesc: string;
  calOpenBtn: string;
  verifyTag: string;
  verifyTitle: string;
  verifyDesc: string;
  verifyBtn: string;
  verifyPendingTitle: string;
  verifyPendingDesc: string;
  verifySentToast: string;
  privilegesTitle: string;
  shareBtn: string;
  shareText: string;
  sharePlayLabel: string;
  shareWebLabel: string;
  shareCopied: string;
  errorTitle: string;
  tryAgainDesc: string;
  waVerifyMessage: (name: string, phone: string, email: string) => string;
  rateBtn: string;
  openUntil: (time: string) => string;
  closedNow: string;
  navBtn: string;
  callBtn: string;
};

const COPY: Record<LanguageCode, HomeCopy> = {
  "se-lat": {
    morning: "Dobro jutro",
    day: "Dobar dan",
    evening: "Dobro veče",
    eyebrow: `Palmotićeva 33 · Od ${CLINIC_TRUTH.foundedYear}.`,
    verifiedBadge: "Verifikovana pacijentkinja",
    subGuest: "Dobrodošli u Ginekološku ordinaciju Palmotićeva.",
    subAuth: "Vaš ginekološki portal — kalendar i brzo zakazivanje.",
    subVerified: "Vaš ginekološki portal — kalendar, nalazi i pregledi.",
    guestCardTag: "Besplatan lični portal",
    guestCardTitle: "Vaš pametni kalendar, nalazi i brzo zakazivanje u jednoj aplikaciji",
    guestCardDesc:
      "Prijavite se Google nalogom da biste pratili ciklus bez reklama, brže zakazivali preglede i pristupali PDF nalazima ordinacije.",
    guestSignInBtn: "Prijavi se Google nalogom",
    guestGuideBtn: "Šta dobijam prijavom? (Vizuelni vodič)",
    guestPrivacyNote: "Politika privatnosti i zaštita podataka",
    cardBecomePatient: "Postanite naš pacijent",
    cardBecomePatientDesc: "Zakažite prvi pregled",
    cardCalendar: "Pametni kalendar",
    cardCalendarGuestDesc: "100% besplatan, bez reklama",
    cardAbout: "Upoznajte Palmotićevu",
    cardAboutDesc: `Tim i ${getYearsOfExperience()}+ god. tradicije`,
    cardPricelist: "Cenovnik",
    cardPricelistDesc: "Transparentne cene",
    cardPromotions: "Akcije i popusti",
    cardPromotionsDesc: "Specijalne ponude",
    cardFaq: "Česta pitanja (FAQ)",
    cardFaqDesc: "Odgovori o pregledima i aplikaciji",
    cardBook: "Brzo zakazivanje",
    cardBookDesc: "Sačuvani podaci",
    cardResults: "Moji nalazi",
    cardResultsDesc: "PDF rezultati",
    cardResultsLockedDesc: "Za verifikovane pacijentkinje",
    newResultsBannerTitle: (n) =>
      n === 1 ? "Stigao je novi nalaz (1)" : `Stigli su novi nalazi (${n})`,
    newResultsBannerCta: "Pogledaj u Moji nalazi",
    newResultsBadge: (n) => {
      const m10 = n % 10;
      const m100 = n % 100;
      if (m10 === 1 && m100 !== 11) return `${n} NOVO`;
      if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return `${n} NOVA`;
      return `${n} NOVIH`;
    },
    cardPrep: "Priprema za pregled",
    cardPrepDesc: "Ček-liste korak po korak",
    waVerifyBtn: "Brza provera broja na WhatsApp",
    waVerifyDisclaimer: "WhatsApp služi samo za verifikaciju pacijentkinja — ne za zakazivanje.",
    calTag: "Pametni kalendar",
    calEnterBtn: "+ Unesi",
    calEmptyTitle: "Započnite praćenje",
    calEmptyDesc: "Unesite prvi dan poslednje menstruacije za tačne procene.",
    calDayLabel: (d) => `${d}. dan ciklusa`,
    calNextIn: (d) => (d > 0 ? `Sledeća menstruacija za ${d} dana` : "Očekivani početak ciklusa"),
    calOverduePrompt: "Ažurirajte svoj ciklus",
    calOverdueDesc: "Prošlo je više vremena od poslednjeg unosa — dodirnite da unesete novi datum.",
    calPregnancyTitle: (w, d) => `${w}. nedelja trudnoće (+${d} d)`,
    calPregnancyDefaultTitle: "Praćenje trudnoće",
    calPregnancyDesc: "Otvorite kalendar za pregled trimestra i termina porođaja.",
    calMenopauseTitle: "Režim menopauze",
    calMenopauseDesc: "Pratite simptome, tegobe i beleške za kontrolni pregled.",
    calOpenBtn: "Otvori",
    verifyTag: "Već ste naša pacijentkinja?",
    verifyTitle: "Otključajte Moje nalaze",
    verifyDesc: "Pošaljite zahtev za verifikaciju kako bismo povezali Vaš profil sa kartotekom ordinacije.",
    verifyBtn: "Zatraži verifikaciju profila",
    verifyPendingTitle: "Zahtev za verifikaciju je poslat",
    verifyPendingDesc: "Naš tim će proveriti Vaše podatke i uskoro aktivirati pristup PDF nalazima.",
    verifySentToast: "Zahtev za verifikaciju je uspešno poslat!",
    privilegesTitle: "Privilegije korisnica",
    shareBtn: "Preporuči prijateljici",
    shareText: "Preporučujem ti Palm + aplikaciju Ginekološke ordinacije Palmotićeva — besplatan pametni kalendar ciklusa bez reklama, cenovnik i brzo zakazivanje.",
    sharePlayLabel: "Android (Google Play):",
    shareWebLabel: "iPhone i web:",
    shareCopied: "Link za Palm + aplikaciju je kopiran!",
    errorTitle: "Greška",
    tryAgainDesc: "Pokušajte ponovo.",
    waVerifyMessage: (name, phone, email) =>
      `Poštovani, molim za verifikaciju mog Palm + profila.\nIme: ${name}\nTelefon: ${phone || "—"}\nEmail: ${email}`,
    rateBtn: "Oceni ordinaciju",
    openUntil: (t) => `Otvoreno danas do ${t}`,
    closedNow: "Pon–Pet 08–20h · Sub 08–15h",
    navBtn: "Navigacija",
    callBtn: "011 322 60 40",
  },
  se: {
    morning: "Добро јутро",
    day: "Добар дан",
    evening: "Добро вече",
    eyebrow: `Палмотићева 33 · Од ${CLINIC_TRUTH.foundedYear}.`,
    verifiedBadge: "Верификована пацијенткиња",
    subGuest: "Добродошли у Гинеколошку ординацију Палмотићева.",
    subAuth: "Ваш гинеколошки портал — календар и брзо заказивање.",
    subVerified: "Ваш гинеколошки портал — календар, налази и прегледи.",
    guestCardTag: "Бесплатан лични портал",
    guestCardTitle: "Ваш паметни календар, налази и брзо заказивање у једној апликацији",
    guestCardDesc:
      "Пријавите се Google налогом да бисте пратили циклус без реклама, брже заказивали прегледе и приступали ПДФ налазима.",
    guestSignInBtn: "Пријави се Google налогом",
    guestGuideBtn: "Шта добијам пријавом? (Визуелни водич)",
    guestPrivacyNote: "Политика приватности и заштита података",
    cardBecomePatient: "Постаните наш пацијент",
    cardBecomePatientDesc: "Закажите први преглед",
    cardCalendar: "Паметни календар",
    cardCalendarGuestDesc: "100% бесплатан, без реклама",
    cardAbout: "Упознајте Палмотићеву",
    cardAboutDesc: `Тим и ${getYearsOfExperience()}+ год. традиције`,
    cardPricelist: "Ценовник",
    cardPricelistDesc: "Транспарентне цене",
    cardPromotions: "Акције и попусти",
    cardPromotionsDesc: "Специјалне понуде",
    cardFaq: "Честа питања (FAQ)",
    cardFaqDesc: "Одговори о прегледима и апликацији",
    cardBook: "Брзо заказивање",
    cardBookDesc: "Сачувани подаци",
    cardResults: "Моји налази",
    cardResultsDesc: "ПДФ резултати",
    cardResultsLockedDesc: "За верификоване пацијенткиње",
    newResultsBannerTitle: (n) =>
      n === 1 ? "Стигао је нови налаз (1)" : `Стигли су нови налази (${n})`,
    newResultsBannerCta: "Погледај у Моји налази",
    newResultsBadge: (n) => {
      const m10 = n % 10;
      const m100 = n % 100;
      if (m10 === 1 && m100 !== 11) return `${n} НОВО`;
      if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return `${n} НОВА`;
      return `${n} НОВИХ`;
    },
    cardPrep: "Припрема за преглед",
    cardPrepDesc: "Чек-листе корак по корак",
    waVerifyBtn: "Брза провера броја на WhatsApp",
    waVerifyDisclaimer: "WhatsApp служи само за верификацију — не за заказивање.",
    calTag: "Паметни календар",
    calEnterBtn: "+ Унеси",
    calEmptyTitle: "Започните праћење",
    calEmptyDesc: "Унесите први дан последње менструације за тачне процене.",
    calDayLabel: (d) => `${d}. дан циклуса`,
    calNextIn: (d) => (d > 0 ? `Следећа менструација за ${d} дана` : "Очекивани почетак циклуса"),
    calOverduePrompt: "Ажурирајте свој циклус",
    calOverdueDesc: "Прошло је више времена од последњег уноса — додирните да унесете нови датум.",
    calPregnancyTitle: (w, d) => `${w}. недеља трудноће (+${d} д)`,
    calPregnancyDefaultTitle: "Праћење трудноће",
    calPregnancyDesc: "Отворите календар за преглед триместра и термина порођаја.",
    calMenopauseTitle: "Режим менопаузе",
    calMenopauseDesc: "Пратите симптоме, тегобе и белешке за контролни преглед.",
    calOpenBtn: "Отвори",
    verifyTag: "Већ сте наша пацијенткиња?",
    verifyTitle: "Откључајте Моје налазе",
    verifyDesc: "Пошаљите захтев за верификацију како бисмо повезали Ваш профил са картотеком ординације.",
    verifyBtn: "Затражи верификацију профила",
    verifyPendingTitle: "Захтев за верификацију је послат",
    verifyPendingDesc: "Наш тим ће проверити Ваше податке и ускоро активирати приступ ПДФ налазима.",
    verifySentToast: "Захтев за верификацију је успешно послат!",
    privilegesTitle: "Привилегије корисница",
    shareBtn: "Препоручи пријатељици",
    shareText: "Препоручујем ти Palm + апликацију Гинеколошке ординације Палмотићева — бесплатан паметни календар циклуса без реклама, ценовник и брзо заказивање.",
    sharePlayLabel: "Android (Google Play):",
    shareWebLabel: "iPhone и веб:",
    shareCopied: "Линк за Palm + апликацију је копиран!",
    errorTitle: "Грешка",
    tryAgainDesc: "Покушајте поново.",
    waVerifyMessage: (name, phone, email) =>
      `Поштовани, молим за верификацију мог Palm + профила.\nИме: ${name}\nТелефон: ${phone || "—"}\nЕмаил: ${email}`,
    rateBtn: "Оцени ординацију",
    openUntil: (t) => `Отворено данас до ${t}`,
    closedNow: "Пон–Пет 08–20ч · Суб 08–15ч",
    navBtn: "Навигација",
    callBtn: "011 322 60 40",
  },
  en: {
    morning: "Good morning",
    day: "Good afternoon",
    evening: "Good evening",
    eyebrow: `Palmotićeva 33 · Since ${CLINIC_TRUTH.foundedYear}`,
    verifiedBadge: "Verified Patient",
    subGuest: "Welcome to Palmotićeva Gynecology Clinic.",
    subAuth: "Your gynecology portal — cycle calendar and fast booking.",
    subVerified: "Your gynecology portal — calendar, results, and visits.",
    guestCardTag: "Free patient portal",
    guestCardTitle: "Your smart calendar, PDF results, and fast booking in one app",
    guestCardDesc:
      "Sign in with Google to track your cycle ad-free, book visits faster, and view your clinic PDF reports.",
    guestSignInBtn: "Sign in with Google",
    guestGuideBtn: "What signing in unlocks (Visual guide)",
    guestPrivacyNote: "Privacy Policy & Data Protection",
    cardBecomePatient: "Become Our Patient",
    cardBecomePatientDesc: "Schedule your first visit",
    cardCalendar: "Smart Calendar",
    cardCalendarGuestDesc: "100% free & ad-free",
    cardAbout: "Meet Palmotićeva",
    cardAboutDesc: `Team & ${getYearsOfExperience()}+ yrs experience`,
    cardPricelist: "Price List",
    cardPricelistDesc: "Transparent pricing",
    cardPromotions: "Promotions",
    cardPromotionsDesc: "Special offers",
    cardFaq: "FAQ",
    cardFaqDesc: "Answers about visits & app",
    cardBook: "Quick Booking",
    cardBookDesc: "Saved details",
    cardResults: "My Results",
    cardResultsDesc: "PDF reports",
    cardResultsLockedDesc: "Verified patients only",
    newResultsBannerTitle: (n) =>
      n === 1 ? "New medical report ready (1)" : `New medical reports ready (${n})`,
    newResultsBannerCta: "View in My Results",
    newResultsBadge: (n) => `${n} NEW`,
    cardPrep: "Exam Preparation",
    cardPrepDesc: "Interactive checklists",
    waVerifyBtn: "Quick phone check via WhatsApp",
    waVerifyDisclaimer: "WhatsApp is strictly for patient verification — not for booking.",
    calTag: "Smart Calendar",
    calEnterBtn: "+ Log",
    calEmptyTitle: "Start tracking",
    calEmptyDesc: "Log the first day of your last period for personalized predictions.",
    calDayLabel: (d) => `Cycle day ${d}`,
    calNextIn: (d) => (d > 0 ? `Next period expected in ${d} days` : "Period expected around now"),
    calOverduePrompt: "Update your cycle",
    calOverdueDesc: "It has been a while since your last log — tap to enter your latest date.",
    calPregnancyTitle: (w, d) => `Week ${w} (+${d}d) of pregnancy`,
    calPregnancyDefaultTitle: "Pregnancy tracking",
    calPregnancyDesc: "Open your calendar for trimester progress and due date.",
    calMenopauseTitle: "Menopause mode",
    calMenopauseDesc: "Track symptoms and notes for your gynecology checkup.",
    calOpenBtn: "Open",
    verifyTag: "Already our patient?",
    verifyTitle: "Unlock My Results",
    verifyDesc: "Request profile verification so our clinic can connect your PDF findings.",
    verifyBtn: "Request Verification",
    verifyPendingTitle: "Verification Pending",
    verifyPendingDesc: "Our clinic team will review your request and unlock PDF access shortly.",
    verifySentToast: "Verification request sent!",
    privilegesTitle: "Patient Privileges",
    shareBtn: "Share with a Friend",
    shareText: "I recommend the Palm + app from Palmotićeva Gynecology Clinic — 100% free ad-free cycle calendar, transparent pricing, and quick booking.",
    sharePlayLabel: "Android (Google Play):",
    shareWebLabel: "iPhone & Web:",
    shareCopied: "Palm + link copied to clipboard!",
    errorTitle: "Error",
    tryAgainDesc: "Please try again.",
    waVerifyMessage: (name, phone, email) =>
      `Hello, please verify my Palm + profile.\nName: ${name}\nPhone: ${phone || "—"}\nEmail: ${email}`,
    rateBtn: "Rate Our Clinic",
    openUntil: (t) => `Open today until ${t}`,
    closedNow: "Mon–Fri 08–20h · Sat 08–15h",
    navBtn: "Directions",
    callBtn: "011 322 60 40",
  },
  ru: {
    morning: "Доброе утро",
    day: "Добрый день",
    evening: "Добрый вечер",
    eyebrow: `Палмотичева 33 · С ${CLINIC_TRUTH.foundedYear} года`,
    verifiedBadge: "Верифицированная пациентка",
    subGuest: "Добро пожаловать в гинекологическую клинику «Палмотичева».",
    subAuth: "Ваш гинекологический портал — календарь цикла и быстрая запись.",
    subVerified: "Ваш гинекологический портал — календарь, анализы и приемы.",
    guestCardTag: "Бесплатный личный портал",
    guestCardTitle: "Умный календарь, результаты анализов и быстрая запись в одном приложении",
    guestCardDesc:
      "Войдите через Google, чтобы отслеживать цикл без рекламы, быстрее записываться и получать PDF-результаты.",
    guestSignInBtn: "Войти через Google",
    guestGuideBtn: "Что открывает вход? (Визуальный гид)",
    guestPrivacyNote: "Политика конфиденциальности",
    cardBecomePatient: "Стать пациентом",
    cardBecomePatientDesc: "Запишитесь на первый прием",
    cardCalendar: "Умный календарь",
    cardCalendarGuestDesc: "Бесплатно и без рекламы",
    cardAbout: "О клинике",
    cardAboutDesc: `Команда и ${getYearsOfExperience()}+ лет опыта`,
    cardPricelist: "Прайс-лист",
    cardPricelistDesc: "Прозрачные цены",
    cardPromotions: "Акции и скидки",
    cardPromotionsDesc: "Спецпредложения",
    cardFaq: "Частые вопросы",
    cardFaqDesc: "Ответы о приемах и портале",
    cardBook: "Быстрая запись",
    cardBookDesc: "Сохраненные данные",
    cardResults: "Мои анализы",
    cardResultsDesc: "PDF-результаты",
    cardResultsLockedDesc: "Для верифицированных",
    newResultsBannerTitle: (n) =>
      n === 1 ? "Готов новый анализ (1)" : `Готовы новые анализы (${n})`,
    newResultsBannerCta: "Открыть в «Мои результаты»",
    newResultsBadge: (n) => (n % 10 === 1 && n % 100 !== 11 ? `${n} НОВОЕ` : `${n} НОВЫХ`),
    cardPrep: "Подготовка к приему",
    cardPrepDesc: "Интерактивные чек-листы",
    waVerifyBtn: "Быстрая проверка в WhatsApp",
    waVerifyDisclaimer: "WhatsApp только для верификации — не для записи.",
    calTag: "Умный календарь",
    calEnterBtn: "+ Внести",
    calEmptyTitle: "Начните отслеживание",
    calEmptyDesc: "Укажите первый день последней менструации для прогноза.",
    calDayLabel: (d) => `${d}-й день цикла`,
    calNextIn: (d) => (d > 0 ? `Следующая менструация через ${d} дн.` : "Ожидается начало цикла"),
    calOverduePrompt: "Обновите данные цикла",
    calOverdueDesc: "Прошло много времени с последней записи — нажмите, чтобы обновить дату.",
    calPregnancyTitle: (w, d) => `${w}-я неделя беременности (+${d} дн.)`,
    calPregnancyDefaultTitle: "Ведение беременности",
    calPregnancyDesc: "Откройте календарь для обзора триместра и срока родов.",
    calMenopauseTitle: "Режим менопаузы",
    calMenopauseDesc: "Отмечайте симптомы и заметки для визита к врачу.",
    calOpenBtn: "Открыть",
    verifyTag: "Уже были в нашей клинике?",
    verifyTitle: "Откройте «Мои анализы»",
    verifyDesc: "Отправьте запрос на верификацию, чтобы видеть ваши PDF-результаты.",
    verifyBtn: "Запросить верификацию",
    verifyPendingTitle: "Запрос отправлен",
    verifyPendingDesc: "Наша команда скоро подтвердит ваш профиль и откроет доступ к анализам.",
    verifySentToast: "Запрос на верификацию отправлен!",
    privilegesTitle: "Привилегии приложения",
    shareBtn: "Поделиться с подругой",
    shareText: "Рекомендую приложение Palm + гинекологической клиники «Палмотичева» — бесплатный календарь цикла без рекламы, прайс-лист и быстрая запись.",
    sharePlayLabel: "Android (Google Play):",
    shareWebLabel: "iPhone и веб:",
    shareCopied: "Ссылка на Palm + скопирована!",
    errorTitle: "Ошибка",
    tryAgainDesc: "Попробуйте снова.",
    waVerifyMessage: (name, phone, email) =>
      `Здравствуйте, прошу подтвердить мой профиль Palm +.\nИмя: ${name}\nТелефон: ${phone || "—"}\nEmail: ${email}`,
    rateBtn: "Оценить клинику",
    openUntil: (t) => `Открыто сегодня до ${t}`,
    closedNow: "Пн–Пт 08–20 · Сб 08–15",
    navBtn: "Маршрут",
    callBtn: "011 322 60 40",
  },
};

let cachedShareImageFile: File | null = null;
let shareImagePreloadPromise: Promise<File | null> | null = null;

function preloadShareImageFile(): Promise<File | null> {
  if (cachedShareImageFile) return Promise.resolve(cachedShareImageFile);
  if (shareImagePreloadPromise) return shareImagePreloadPromise;
  if (typeof window === "undefined" || typeof fetch !== "function" || typeof File === "undefined") {
    return Promise.resolve(null);
  }
  shareImagePreloadPromise = fetch(DEFAULT_SHARE_IMAGE_PATH, { cache: "force-cache" })
    .then(async (res) => {
      if (!res.ok) return null;
      const blob = await res.blob();
      if (!blob || blob.size === 0) return null;
      const file = new File([blob], DEFAULT_SHARE_IMAGE_FILENAME, {
        type: blob.type || "image/jpeg",
      });
      cachedShareImageFile = file;
      return file;
    })
    .catch(() => null)
    .finally(() => {
      if (!cachedShareImageFile) {
        shareImagePreloadPromise = null;
      }
    });
  return shareImagePreloadPromise;
}

function getBelgradeTimeInfo(): { hour: number; dayOfWeek: number } {
  try {
    const now = new Date();
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Belgrade",
      hour: "2-digit",
      weekday: "short",
      hour12: false,
    }).formatToParts(now);
    const hour = Number(parts.find((p) => p.type === "hour")?.value ?? now.getHours());
    const wd = parts.find((p) => p.type === "weekday")?.value ?? "Mon";
    const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    return { hour, dayOfWeek: map[wd] ?? now.getDay() };
  } catch {
    const now = new Date();
    return { hour: now.getHours(), dayOfWeek: now.getDay() };
  }
}

function getFirstName(displayName?: string | null): string {
  if (!displayName) return "";
  const parts = displayName.trim().split(/\s+/);
  if (parts.length >= 2 && /^(dr|dr\.|mr|prof|prof\.)$/i.test(parts[0])) {
    return `${parts[0]} ${parts[1]}`;
  }
  return parts[0] || "";
}

function ClinicQuickCard({ copy }: { copy: HomeCopy }) {
  const { hour, dayOfWeek } = getBelgradeTimeInfo();
  const isWeekdayOpen = dayOfWeek >= 1 && dayOfWeek <= 5 && hour >= 8 && hour < 20;
  const isSatOpen = dayOfWeek === 6 && hour >= 8 && hour < 15;
  const isOpen = isWeekdayOpen || isSatOpen;
  const openLabel = isWeekdayOpen
    ? copy.openUntil("20:00")
    : isSatOpen
    ? copy.openUntil("15:00")
    : copy.closedNow;

  const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    "Palmotićeva 33, 11000 Beograd, Srbija"
  )}`;

  return (
    <Card className="atelier-card border-0 bg-[#003561] text-white overflow-hidden">
      <CardContent className="p-5 space-y-3.5">
        <div className="flex items-center justify-between text-xs">
          <span className="inline-flex items-center gap-2 font-medium text-[#F2C94C]">
            <span
              className={`h-2 w-2 rounded-full ${isOpen ? "bg-emerald-400" : "bg-white/40"}`}
              aria-hidden="true"
            />
            {openLabel}
          </span>
          <span className="text-white/75">Palmotićeva 33</span>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Button asChild variant="secondary" className="w-full h-11 text-xs sm:text-sm">
            <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="no-underline">
              <MapPin className="h-4 w-4 mr-1.5" />
              {copy.navBtn}
            </a>
          </Button>
          <a
            href={`tel:${CLINIC_TRUTH.phones.primaryRaw}`}
            className="inline-flex items-center justify-center h-11 px-4 rounded-xl bg-white/12 hover:bg-white/20 text-white text-xs sm:text-sm font-semibold transition-colors no-underline"
          >
            <Phone className="h-4 w-4 mr-1.5 text-[#F2C94C]" />
            {copy.callBtn}
          </a>
        </div>
      </CardContent>
    </Card>
  );
}

function HomePageInternal() {
  const { language } = useLanguage();
  const { user, userProfile, role } = useAuth();
  const { emit } = useEventBus();

  const lang = (language in COPY ? language : "se-lat") as LanguageCode;
  const copy = COPY[lang];

  const [cycleSummary, setCycleSummary] = useState<{
    hasCycles: boolean;
    currentDay: number | null;
    daysUntilNext: number | null;
    isLongPause: boolean;
  }>({ hasCycles: false, currentDay: null, daysUntilNext: null, isLongPause: false });
  const [isVerifying, setIsVerifying] = useState(false);
  const [localVerifyRequested, setLocalVerifyRequested] = useState(false);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const fetchCycleData = async () => {
      try {
        const snap = await getDoc(doc(db, "users", user.uid, "cycleData", "main"));
        if (!snap.exists() || cancelled) return;
        const data = snap.data();
        const regularCycles: Cycle[] = parseCyclesSafe(data.cycles).filter(
          (c) => c.type === "regular"
        );
        if (regularCycles.length === 0) {
          setCycleSummary({ hasCycles: false, currentDay: null, daysUntilNext: null, isLongPause: false });
          return;
        }
        const avgCycleLength = Math.max(15, Math.min(60, data.avgCycleLength || 28));
        const today = getTodayBelgrade();
        const latestCycle = regularCycles
          .slice()
          .sort((a, b) => diffCalendarDays(b.startDate, a.startDate))[0];
        const currentCycleDay = diffCalendarDays(today, latestCycle.startDate) + 1;
        const nextPeriodDate = addCalendarDays(latestCycle.startDate, avgCycleLength);
        const daysUntilNextPeriod = diffCalendarDays(nextPeriodDate, today);
        const daysLate = daysUntilNextPeriod < 0 ? Math.abs(daysUntilNextPeriod) : 0;
        setCycleSummary({
          hasCycles: true,
          currentDay: currentCycleDay > 0 ? currentCycleDay : 1,
          daysUntilNext: daysUntilNextPeriod,
          isLongPause: daysLate > 45,
        });
      } catch (err) {
        console.error("Failed to fetch cycle summary:", err);
      }
    };
    fetchCycleData();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const { hour } = getBelgradeTimeInfo();
  const baseGreeting =
    hour >= 5 && hour < 12 ? copy.morning : hour >= 12 && hour < 18 ? copy.day : copy.evening;
  const firstName = getFirstName(userProfile?.displayName || user?.displayName);

  const isGuest = !user || role === "unauthenticated";
  const isVerified = role === "verified" || role === "admin";
  const isAuthUnverified = !isGuest && !isVerified;
  const verificationPending = Boolean(userProfile?.verificationRequested || localVerifyRequested);

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
    } catch (error: any) {
      if (error.code !== "auth/popup-closed-by-user" && error.code !== "auth/cancelled-popup-request") {
        console.error("Error signing in:", error);
      }
    }
  };

  const handleRequestVerification = async () => {
    if (!user || verificationPending) return;
    setIsVerifying(true);
    try {
      const idToken = await user.getIdToken();
      const res = await requestVerification(idToken);
      setIsVerifying(false);
      if (res.success) {
        setLocalVerifyRequested(true);
        logAnalyticsEvent("verification_requested", { source: "homepage" });
        emit(UserEventType.ToastShow, { title: copy.verifySentToast });
      } else {
        emit(UserEventType.ToastShow, {
          title: copy.errorTitle,
          description: res.error || copy.tryAgainDesc,
          variant: "destructive",
        });
      }
    } catch (err: any) {
      setIsVerifying(false);
      emit(UserEventType.ToastShow, {
        title: copy.errorTitle,
        description: err?.message || copy.tryAgainDesc,
        variant: "destructive",
      });
    }
  };

  useEffect(() => {
    if (typeof navigator === "undefined" || !shouldShareWithImageFile(navigator.userAgent)) {
      return;
    }
    const timer = window.setTimeout(() => {
      void preloadShareImageFile();
    }, 800);
    return () => window.clearTimeout(timer);
  }, []);

  const handleShareApp = async () => {
    emit(UserEventType.BadgeUnlocked, { badgeKey: "ambassador" });
    const payload = buildCanonicalSharePayload({
      title: "Palm +: Ordinacija Palmotićeva",
      baseText: copy.shareText,
      playStoreLabel: copy.sharePlayLabel,
      webLabel: copy.shareWebLabel,
    });
    logAnalyticsEvent("app_shared", { language: lang });

    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      // Hybrid Android share: attach the 1080x1080 square Google Play card + caption with links
      if (shouldShareWithImageFile(navigator.userAgent) && typeof navigator.canShare === "function") {
        let imageFile = cachedShareImageFile;
        if (!imageFile) {
          imageFile = await Promise.race<File | null>([
            preloadShareImageFile(),
            new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 1200)),
          ]);
        }
        if (imageFile) {
          const fileShareData: ShareData = {
            files: [imageFile],
            title: payload.title,
            text: payload.fileCaptionText,
          };
          let canShareWithFile = false;
          try {
            canShareWithFile = navigator.canShare(fileShareData);
          } catch {
            canShareWithFile = false;
          }
          if (canShareWithFile) {
            try {
              await navigator.share(fileShareData);
              return;
            } catch (err: any) {
              if (err?.name === "AbortError") return;
              // Fall through to smart link share if file+text share was rejected
            }
          }
        }
      }

      // iPhone / non-file fallback: /preuzmi is the first URL so WhatsApp renders our 1200x630 Google Play OG card
      try {
        if (isGooglePlayStoreLive()) {
          await navigator.share({
            title: payload.title,
            text: payload.smartLinkShareText,
          });
        } else {
          await navigator.share({
            title: payload.title,
            text: payload.text,
            url: payload.url,
          });
        }
        return;
      } catch (err: any) {
        if (err?.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(payload.clipboardText);
    } catch {
      // ignore clipboard errors
    }
    emit(UserEventType.ToastShow, { title: copy.shareCopied });
  };

  const trackingMode = userProfile?.trackingMode || "cycling";
  const pregnancyStats = (() => {
    if (trackingMode !== "pregnancy") return null;
    const lmp = safeToDate(userProfile?.lastPeriodDate);
    if (!lmp) return null;
    const days = diffCalendarDays(getTodayBelgrade(), toCalendarDate(lmp));
    if (days < 0) return null;
    return { weeks: Math.floor(days / 7), remDays: days % 7 };
  })();

  const unseenResultsCount = isVerified ? Math.max(0, userProfile?.unreadResultsCount || 0) : 0;

  return (
    <div className="min-h-screen pb-24">
      {/* Dynamic Time-of-Day London Hero (Option 1 — no "Moj zdravstveni kabinet") */}
      <section className="atelier-hero pt-5 pb-9 md:pt-7 md:pb-11">
        <div className="container mx-auto px-4 md:px-6 max-w-2xl relative z-10">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-white/80 font-medium">{copy.eyebrow}</span>
            {isVerified && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#F2C94C]/25 border border-[#F2C94C]/40 px-2.5 py-0.5 text-[11px] font-semibold text-[#F2C94C]">
                <CheckCircle2 className="h-3 w-3" />
                {role === "admin" ? "Admin" : copy.verifiedBadge}
              </span>
            )}
          </div>
          <h1
            suppressHydrationWarning
            className="font-headline text-[clamp(1.65rem,5vw,2.35rem)] font-normal text-white tracking-tight leading-snug mt-2"
          >
            {isGuest || !firstName ? `${baseGreeting}!` : `${baseGreeting}, ${firstName}`}
          </h1>
          <p className="text-white/80 text-xs sm:text-sm mt-1">
            {isGuest ? copy.subGuest : isVerified ? copy.subVerified : copy.subAuth}
          </p>
        </div>
      </section>

      <div className="container mx-auto px-4 md:px-6 max-w-2xl -mt-5 relative z-20 space-y-4">
        {/* ═══ TIER 1: GUEST (NEULOGOVANA) ═══ */}
        {isGuest && (
          <>
            <Card className="atelier-card border-0 bg-[#FDF4D7]">
              <CardContent className="p-5 space-y-3">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#007A82]">
                  {copy.guestCardTag}
                </span>
                <h2 className="font-headline text-lg sm:text-xl font-bold text-[#003561] leading-snug">
                  {copy.guestCardTitle}
                </h2>
                <p className="text-xs sm:text-sm text-[#42474f] leading-relaxed">
                  {copy.guestCardDesc}
                </p>
                <Button onClick={handleSignIn} disabled={!isConfigured()} className="w-full h-11">
                  {copy.guestSignInBtn}
                  <ArrowRight className="h-4 w-4 ml-2" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => emit(UserEventType.WalkthroughStart)}
                  className="w-full h-10 bg-white/80 border-[#003561]/20 text-[#003561] hover:bg-white text-xs sm:text-sm font-semibold"
                >
                  <Sparkles className="h-4 w-4 mr-1.5 text-[#00A3AD]" />
                  {copy.guestGuideBtn}
                </Button>
                <EmailLinkSignIn returnTo={`/${lang}/my-profile/results`} />
                <div className="pt-1 text-center">
                  <Link
                    href={`/${language}/privacy`}
                    className="text-[11px] font-medium text-[#4a5b6d] underline underline-offset-2 hover:text-[#003561]"
                  >
                    {copy.guestPrivacyNote}
                  </Link>
                </div>
              </CardContent>
            </Card>

            <div className="grid grid-cols-2 gap-3.5">
              <Link href={`/${language}/appointments`} className="block no-underline group">
                <Card className="h-full atelier-card border-0 hover:-translate-y-0.5 transition-all">
                  <CardContent className="p-4 sm:p-5">
                    <div className="w-10 h-10 rounded-xl bg-[#003561] text-[#F2C94C] flex items-center justify-center mb-3">
                      <CalendarPlus className="h-5 w-5" />
                    </div>
                    <h3 className="font-headline text-sm sm:text-base font-bold text-[#003561] leading-snug">
                      {copy.cardBecomePatient}
                    </h3>
                    <p className="text-xs text-[#4a5b6d] mt-0.5">{copy.cardBecomePatientDesc}</p>
                  </CardContent>
                </Card>
              </Link>

              <Link href={`/${language}/menstrual-calendar`} className="block no-underline group">
                <Card className="h-full atelier-card border-0 hover:-translate-y-0.5 transition-all">
                  <CardContent className="p-4 sm:p-5">
                    <div className="w-10 h-10 rounded-xl bg-[#F2C94C] text-[#003561] flex items-center justify-center mb-3">
                      <CalendarHeart className="h-5 w-5" />
                    </div>
                    <h3 className="font-headline text-sm sm:text-base font-bold text-[#003561] leading-snug">
                      {copy.cardCalendar}
                    </h3>
                    <p className="text-xs text-[#4a5b6d] mt-0.5">{copy.cardCalendarGuestDesc}</p>
                  </CardContent>
                </Card>
              </Link>

              <Link href={`/${language}/about`} className="block no-underline group">
                <Card className="h-full atelier-card border-0 hover:-translate-y-0.5 transition-all">
                  <CardContent className="p-4 sm:p-5">
                    <div className="w-10 h-10 rounded-xl bg-[#EAF3F8] text-[#003561] flex items-center justify-center mb-3">
                      <Hospital className="h-5 w-5" />
                    </div>
                    <h3 className="font-headline text-sm sm:text-base font-bold text-[#003561] leading-snug">
                      {copy.cardAbout}
                    </h3>
                    <p className="text-xs text-[#4a5b6d] mt-0.5">{copy.cardAboutDesc}</p>
                  </CardContent>
                </Card>
              </Link>

              <Link href={`/${language}/pricelist`} className="block no-underline group">
                <Card className="h-full atelier-card border-0 hover:-translate-y-0.5 transition-all">
                  <CardContent className="p-4 sm:p-5">
                    <div className="w-10 h-10 rounded-xl bg-[#F2C94C] text-[#003561] flex items-center justify-center mb-3">
                      <BookOpen className="h-5 w-5" />
                    </div>
                    <h3 className="font-headline text-sm sm:text-base font-bold text-[#003561] leading-snug">
                      {copy.cardPricelist}
                    </h3>
                    <p className="text-xs text-[#4a5b6d] mt-0.5">{copy.cardPricelistDesc}</p>
                  </CardContent>
                </Card>
              </Link>
            </div>

            <div className="grid grid-cols-2 gap-3.5">
              <Link href={`/${language}/promotions`} className="block no-underline">
                <Card className="h-full atelier-card border-0 hover:-translate-y-0.5 transition-all">
                  <CardContent className="p-4 flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-[#FDF4D7] text-[#003561] flex items-center justify-center shrink-0">
                      <Sparkles className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-headline text-xs sm:text-sm font-bold text-[#003561]">
                        {copy.cardPromotions}
                      </div>
                      <div className="text-[11px] text-[#4a5b6d] leading-snug">{copy.cardPromotionsDesc}</div>
                    </div>
                  </CardContent>
                </Card>
              </Link>

              <Link href={`/${language}/faq`} className="block no-underline">
                <Card className="h-full atelier-card border-0 hover:-translate-y-0.5 transition-all">
                  <CardContent className="p-4 flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-[#EAF3F8] text-[#007A82] flex items-center justify-center shrink-0">
                      <HelpCircle className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-headline text-xs sm:text-sm font-bold text-[#003561]">
                        {copy.cardFaq}
                      </div>
                      <div className="text-[11px] text-[#4a5b6d] leading-snug">{copy.cardFaqDesc}</div>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            </div>
          </>
        )}

        {/* ═══ TIER 2 & 3: LOGGED-IN MEMBER (AUTHENTICATED OR VERIFIED) ═══ */}
        {!isGuest && (
          <>
            {/* Discreet Unseen PDF Results Top Strip (immediately below hero) */}
            {unseenResultsCount > 0 && (
              <Link href={`/${language}/my-profile/results`} className="block no-underline group">
                <Card className="atelier-card border border-white/25 bg-gradient-to-r from-[#007A82] to-[#00969F] text-white overflow-hidden hover:-translate-y-0.5 transition-all shadow-md">
                  <CardContent className="p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="relative w-10 h-10 rounded-xl bg-[#F2C94C] text-[#003561] flex items-center justify-center shrink-0 shadow-xs">
                        <FileText className="h-5 w-5" />
                        <span className="absolute -top-1.5 -right-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#003561] px-1 text-[10px] font-bold leading-none text-[#F2C94C] ring-2 ring-[#007A82]">
                          {unseenResultsCount > 99 ? "99+" : unseenResultsCount}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <p className="font-headline text-sm sm:text-base font-bold text-white leading-snug">
                          {copy.newResultsBannerTitle(unseenResultsCount)}
                        </p>
                        <p className="text-xs text-white/90 mt-0.5">
                          {copy.newResultsBannerCta}
                        </p>
                      </div>
                    </div>
                    <div className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center shrink-0 text-[#F2C94C] transition-transform group-hover:translate-x-0.5">
                      <ArrowRight className="h-4 w-4" />
                    </div>
                  </CardContent>
                </Card>
              </Link>
            )}

            {/* Signature Warm Yellow Soft (#FDF4D7) Smart Calendar Card */}
            <Card className="atelier-card border-0 bg-[#FDF4D7]">
              <CardContent className="p-5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#007A82]">
                    {copy.calTag}
                  </span>
                  {trackingMode === "pregnancy" ? (
                    <>
                      <h2 className="font-headline text-xl font-bold text-[#003561] mt-0.5">
                        {pregnancyStats
                          ? copy.calPregnancyTitle(pregnancyStats.weeks, pregnancyStats.remDays)
                          : copy.calPregnancyDefaultTitle}
                      </h2>
                      <p className="text-xs text-[#4a5b6d] mt-0.5 leading-relaxed">
                        {copy.calPregnancyDesc}
                      </p>
                    </>
                  ) : trackingMode === "menopause" ? (
                    <>
                      <h2 className="font-headline text-xl font-bold text-[#003561] mt-0.5">
                        {copy.calMenopauseTitle}
                      </h2>
                      <p className="text-xs text-[#4a5b6d] mt-0.5 leading-relaxed">
                        {copy.calMenopauseDesc}
                      </p>
                    </>
                  ) : !cycleSummary.hasCycles ? (
                    <>
                      <h2 className="font-headline text-xl font-bold text-[#003561] mt-0.5">
                        {copy.calEmptyTitle}
                      </h2>
                      <p className="text-xs text-[#4a5b6d] mt-0.5 leading-relaxed">
                        {copy.calEmptyDesc}
                      </p>
                    </>
                  ) : cycleSummary.isLongPause ? (
                    <>
                      <h2 className="font-headline text-xl font-bold text-[#003561] mt-0.5">
                        {copy.calOverduePrompt}
                      </h2>
                      <p className="text-xs text-[#4a5b6d] mt-0.5 leading-relaxed">
                        {copy.calOverdueDesc}
                      </p>
                    </>
                  ) : (
                    <>
                      <h2 className="font-headline text-xl font-bold text-[#003561] mt-0.5">
                        {cycleSummary.currentDay ? copy.calDayLabel(cycleSummary.currentDay) : copy.calTag}
                      </h2>
                      <p className="text-xs text-[#4a5b6d] mt-0.5">
                        {cycleSummary.daysUntilNext !== null
                          ? copy.calNextIn(cycleSummary.daysUntilNext)
                          : copy.calEmptyDesc}
                      </p>
                    </>
                  )}
                </div>
                <Button asChild size="sm" className="shrink-0 h-10 px-4 rounded-xl">
                  <Link href={`/${language}/menstrual-calendar`} className="no-underline">
                    {trackingMode === "pregnancy" || trackingMode === "menopause"
                      ? copy.calOpenBtn
                      : copy.calEnterBtn}
                  </Link>
                </Button>
              </CardContent>
            </Card>

            {/* Tier 2 ONLY: Verification Request Banner */}
            {isAuthUnverified && (
              <Card className="atelier-card border-0 bg-white overflow-hidden">
                <CardContent className="p-5 border-l-4 border-[#00A3AD] space-y-3">
                  <div>
                    <span className="text-xs font-semibold text-[#007A82]">{copy.verifyTag}</span>
                    <h2 className="font-headline text-base font-bold text-[#003561] mt-0.5">
                      {verificationPending ? copy.verifyPendingTitle : copy.verifyTitle}
                    </h2>
                    <p className="text-xs text-[#4a5b6d] mt-1 leading-relaxed">
                      {verificationPending ? copy.verifyPendingDesc : copy.verifyDesc}
                    </p>
                  </div>
                  {!verificationPending && (
                    <Button
                      onClick={handleRequestVerification}
                      disabled={isVerifying}
                      variant="secondary"
                      className="w-full h-10 text-xs sm:text-sm"
                    >
                      {isVerifying && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                      {copy.verifyBtn}
                      <ArrowRight className="h-4 w-4 ml-1.5" />
                    </Button>
                  )}
                  <div className="space-y-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full h-9 text-xs border-[#003561]/20 text-[#003561]"
                      onClick={() => {
                        const msg = copy.waVerifyMessage(
                          userProfile?.displayName || user?.displayName || "",
                          userProfile?.phone || "",
                          userProfile?.email || user?.email || ""
                        );
                        logAnalyticsEvent("verification_whatsapp_opened", { source: "homepage" });
                        window.open(
                          `https://wa.me/381693226040?text=${encodeURIComponent(msg)}`,
                          "_blank",
                          "noopener,noreferrer"
                        );
                      }}
                    >
                      <MessageCircle className="h-3.5 w-3.5 mr-1.5 text-[#00A3AD]" />
                      {copy.waVerifyBtn}
                    </Button>
                    <p className="text-[10.5px] text-[#5a6b7c] text-center">
                      {copy.waVerifyDisclaimer}
                    </p>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* 2x2 Core Mobile Actions */}
            <div className="grid grid-cols-2 gap-3.5">
              <Link href={`/${language}/appointments`} className="block no-underline">
                <Card className="h-full atelier-card border-0 hover:-translate-y-0.5 transition-all">
                  <CardContent className="p-4 sm:p-5">
                    <div className="w-10 h-10 rounded-xl bg-[#003561] text-white flex items-center justify-center mb-3">
                      <CalendarPlus className="h-5 w-5" />
                    </div>
                    <h3 className="font-headline text-sm sm:text-base font-bold text-[#003561]">
                      {copy.cardBook}
                    </h3>
                    <p className="text-xs text-[#4a5b6d] mt-0.5">{copy.cardBookDesc}</p>
                  </CardContent>
                </Card>
              </Link>

              {isVerified ? (
                <Link href={`/${language}/my-profile/results`} className="block no-underline">
                  <Card className="h-full atelier-card border-0 hover:-translate-y-0.5 transition-all relative">
                    {unseenResultsCount > 0 && (
                      <span className="absolute top-3.5 right-3.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#00A3AD] text-white shadow-xs">
                        {copy.newResultsBadge(unseenResultsCount)}
                      </span>
                    )}
                    <CardContent className="p-4 sm:p-5">
                      <div className="w-10 h-10 rounded-xl bg-[#F2C94C] text-[#003561] flex items-center justify-center mb-3">
                        <FileText className="h-5 w-5" />
                      </div>
                      <h3 className="font-headline text-sm sm:text-base font-bold text-[#003561]">
                        {copy.cardResults}
                      </h3>
                      <p className="text-xs text-[#4a5b6d] mt-0.5">{copy.cardResultsDesc}</p>
                    </CardContent>
                  </Card>
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={handleRequestVerification}
                  className="text-left block w-full"
                >
                  <Card className="h-full atelier-card border-0 bg-white/75 opacity-75 relative">
                    <Lock className="h-4 w-4 text-[#5a6b7c] absolute top-4 right-4" />
                    <CardContent className="p-4 sm:p-5">
                      <div className="w-10 h-10 rounded-xl bg-[#EAF3F8] text-[#5a6b7c] flex items-center justify-center mb-3">
                        <FileText className="h-5 w-5" />
                      </div>
                      <h3 className="font-headline text-sm sm:text-base font-bold text-[#4a5b6d]">
                        {copy.cardResults}
                      </h3>
                      <p className="text-xs text-[#6c7d8e] mt-0.5">{copy.cardResultsLockedDesc}</p>
                    </CardContent>
                  </Card>
                </button>
              )}

              <Link href={`/${language}/priprema`} className="block no-underline">
                <Card className="h-full atelier-card border-0 hover:-translate-y-0.5 transition-all">
                  <CardContent className="p-4 sm:p-5">
                    <div className="w-10 h-10 rounded-xl bg-[#EAF3F8] text-[#007A82] flex items-center justify-center mb-3">
                      <ClipboardCheck className="h-5 w-5" />
                    </div>
                    <h3 className="font-headline text-sm sm:text-base font-bold text-[#003561]">
                      {copy.cardPrep}
                    </h3>
                    <p className="text-xs text-[#4a5b6d] mt-0.5">{copy.cardPrepDesc}</p>
                  </CardContent>
                </Card>
              </Link>

              <Link href={`/${language}/pricelist`} className="block no-underline">
                <Card className="h-full atelier-card border-0 hover:-translate-y-0.5 transition-all">
                  <CardContent className="p-4 sm:p-5">
                    <div className="w-10 h-10 rounded-xl bg-[#F2C94C] text-[#003561] flex items-center justify-center mb-3">
                      <BookOpen className="h-5 w-5" />
                    </div>
                    <h3 className="font-headline text-sm sm:text-base font-bold text-[#003561]">
                      {copy.cardPricelist}
                    </h3>
                    <p className="text-xs text-[#4a5b6d] mt-0.5">{copy.cardPricelistDesc}</p>
                  </CardContent>
                </Card>
              </Link>
            </div>

            <Link href={`/${language}/promotions`} className="block no-underline">
              <Card className="atelier-card border-0 bg-white hover:-translate-y-0.5 transition-all">
                <CardContent className="p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#FDF4D7] text-[#003561] flex items-center justify-center shrink-0">
                      <Sparkles className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-headline text-sm sm:text-base font-bold text-[#003561]">
                        {copy.cardPromotions}
                      </h3>
                      <p className="text-xs text-[#4a5b6d]">{copy.cardPromotionsDesc}</p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-[#003561]/50 shrink-0" />
                </CardContent>
              </Card>
            </Link>

            {/* Tier 3: Annual PAPA Reminder Card */}
            {isVerified && <PapaReminderCard />}

            {/* One-time dismissible install benefits card (clicking X hides it forever) */}
            <SmartAppInstallBanner mode="once" />

            {/* Privileges (Share & Rate) */}
            <Card className="atelier-card border-0 bg-white">
              <CardContent className="p-4 sm:p-5 space-y-3">
                <h2 className="font-headline text-sm font-bold text-[#003561] section-title">
                  {copy.privilegesTitle}
                </h2>
                <div className="grid grid-cols-2 gap-2.5">
                  <Button variant="outline" size="sm" onClick={handleShareApp} className="h-10 text-xs">
                    <Share2 className="h-3.5 w-3.5 mr-1.5 text-[#007A82]" />
                    {copy.shareBtn}
                  </Button>
                  <Button asChild variant="outline" size="sm" className="h-10 text-xs">
                    <a
                      href="https://g.page/Ordinacija_Palmoticeva/review?gm"
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() =>
                        emit(UserEventType.BadgeUnlocked, { badgeKey: "golden_recommendation" })
                      }
                      className="no-underline"
                    >
                      <Star className="h-3.5 w-3.5 mr-1.5 text-[#F2C94C] fill-[#F2C94C]" />
                      {copy.rateBtn}
                    </a>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </>
        )}

        {/* Clinic Quick Navigation & Call Card (All 3 Tiers, NO WhatsApp) */}
        <ClinicQuickCard copy={copy} />

        {/* Permanent quiet install card below Navigation/Open card (disappears automatically once installed) */}
        <SmartAppInstallBanner mode="home_footer" />
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense>
      <HomePageInternal />
    </Suspense>
  );
}
