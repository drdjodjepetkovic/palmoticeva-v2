"use client";

import React from "react";
import Link from "next/link";
import { FileText, Lock, Mail, Phone, ShieldCheck, Trash2 } from "lucide-react";
import { useLanguage } from "@/context/language-context";
import { CLINIC_TRUTH } from "@/lib/data/clinic-truth";
import type { LanguageCode } from "@/types/content";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type PrivacySection = {
  title: string;
  paragraphs: string[];
  bullets?: string[];
};

type PrivacyCopy = {
  eyebrow: string;
  heroTitle: string;
  updatedLabel: string;
  intro: string;
  controllerTitle: string;
  controllerLines: string[];
  sections: PrivacySection[];
  deleteCtaTitle: string;
  deleteCtaDesc: string;
  deleteCtaBtn: string;
};

const COPY: Record<LanguageCode, PrivacyCopy> = {
  "se-lat": {
    eyebrow: "Palm +: Ordinacija Palmotićeva · Politika privatnosti",
    heroTitle: "Politika privatnosti aplikacije Palm +",
    updatedLabel: "Poslednje ažuriranje: 18.04.2026.",
    intro:
      "Ova Politika privatnosti objašnjava kako mobilna i web aplikacija „Palm +: Ordinacija Palmotićeva“ prikuplja, čuva, štiti i obrađuje podatke korisnica u skladu sa Zakonom o zaštiti podataka o ličnosti Republike Srbije (ZZPL), Opštom uredbom o zaštiti podataka (GDPR) i pravilima Google Play prodavnice za zdravstvene aplikacije.",
    controllerTitle: "1. Rukovalac podacima o ličnosti",
    controllerLines: [
      "Ginekološka ordinacija Palmotićeva",
      "Adresa: Palmotićeva 33, 11000 Beograd, Republika Srbija",
      "PIB: 100060535 · Matični broj: 54949576",
      `Telefon: ${CLINIC_TRUTH.phones.primaryDisplay} · Email: ${CLINIC_TRUTH.email}`,
    ],
    sections: [
      {
        title: "2. Koje podatke aplikacija Palm + obrađuje i zašto",
        paragraphs: [
          "Palm + obrađuje isključivo podatke koji su neophodni za rad ličnog portala pacijentkinje, praćenje menstrualnog ciklusa, dostavu PDF nalaza i brže zakazivanje pregleda:",
        ],
        bullets: [
          "Podaci o nalogu i prijavi: ime i prezime, email adresa (putem Google prijave ili jednokratnog email linka), opciono povezana email adresa iz kartoteke ordinacije (potvrđena 6-cifrenim kodom) i opciono broj telefona za brže zakazivanje.",
          "Menstrualni kalendar i reproduktivno zdravlje (unosite dobrovoljno): datumi ciklusa, plodni dani, režim trudnoće ili menopauze, dnevni simptomi i datum poslednjeg PAPA testa za godišnji podsetnik.",
          "Zdravstveni karton u džepu (unosite dobrovoljno): krvna grupa, poznate alergije na lekove/materijale i beleške o stalnoj terapiji.",
          "Digitalne kopije PDF nalaza i preporuke lekara: isključivo za verifikovane pacijentkinje ordinacije Palmotićeva, u zaštićenom skladištu vezanom za Vaš jedinstveni korisnički identifikator.",
          "Pitanja AI asistentu: tekst pitanja koji uputite informativnom AI asistentu obrađuje se putem servisa Google Gemini API isključivo radi davanja informativnog odgovora o uslugama ordinacije i opštoj edukaciji. Svaki odgovor asistenta ima dugme „Prijavi odgovor“ za prijavu netačnog ili neprikladnog sadržaja.",
          "Tehnički i dijagnostički podaci: token za push obaveštenja (Firebase Cloud Messaging — samo ako izričito odobrite notifikacije na telefonu), tehnički izveštaji o greškama (Sentry) i agregirana analitika korišćenja (Firebase Analytics).",
        ],
      },
      {
        title: "3. Stroga garancija bez reklama i bez prodaje zdravstvenih podataka",
        paragraphs: [
          "Aplikacija Palm + je 100% besplatna i NE sadrži reklame trećih strana.",
          "Vaši podaci o menstrualnom ciklusu, simptomima, alergijama i PDF medicinskim nalazima NIKADA se ne prodaju, ne iznajmljuju i ne dele sa oglašivačkim mrežama, brokerima podataka niti trećim licima u marketinške svrhe.",
        ],
      },
      {
        title: "4. Bezbednost, šifrovanje i izolacija baze podataka",
        paragraphs: [
          "Sva komunikacija između Vašeg telefona/pregledača i servera zaštićena je HTTPS/TLS šifrovanjem u prenosu, a podaci i PDF dokumenti su šifrovani u mirovanju (encryption at rest) na Google Cloud / Firebase infrastrukturi u Evropskoj uniji i ovlašćenim Google regionima.",
          "Baza aplikacije Palm + je tehnički odvojena od interne ambulantne kartoteke na prijemnom pultu ordinacije, uz strogu proveru identiteta (Firebase Authentication) za pristup sopstvenim podacima.",
        ],
      },
      {
        title: "5. Vaša prava, resetovanje kalendara i trajno brisanje naloga",
        paragraphs: [
          "U svakom trenutku imate potpunu kontrolu nad svojim podacima direktno u aplikaciji (sekcija „Moj profil“):",
        ],
        bullets: [
          "„Resetuj kalendar“ — briše samo unete menstrualne cikluse i dnevne simptome iz kalendara, dok Vaš Palm + nalog i PDF nalazi ostaju sačuvani.",
          "„Trajno obriši Palm + nalog“ — odmah i nepovratno briše Vaš digitalni Palm + profil, sve cikluse i simptome, digitalne PDF kopije nalaza u aplikaciji, istoriju razgovora sa AI asistentom i podatke za prijavu.",
          "Zakonska napomena (čl. 52 Zakona): Brisanje digitalnog Palm + naloga nikada ne briše Vaš zvanični zdravstveni karton u samoj Ginekološkoj ordinaciji Palmotićeva, koji je ustanova zakonski dužna da čuva u skladu sa članom 52. Zakona o zdravstvenoj dokumentaciji i evidencijama u oblasti zdravstva Republike Srbije.",
        ],
      },
      {
        title: "6. Medicinsko ograničenje odgovornosti",
        paragraphs: [
          " Menstrualni kalendar, proračun plodnih dana i informativni AI asistent u aplikaciji Palm + služe isključivo kao informativna i organizaciona podrška i ne predstavljaju medicinsku dijagnozu, sredstvo kontracepcije niti zamenu za ginekološki pregled. U slučaju hitnih zdravstvenih tegoba odmah se obratite lekaru ili pozovite Hitnu pomoć (194).",
        ],
      },
    ],
    deleteCtaTitle: "Upravljanje i brisanje Palm + naloga",
    deleteCtaDesc:
      "Detaljno uputstvo i mogućnost trenutnog brisanja digitalnog Palm + naloga dostupni su u Moj profil i na posebnoj javnoj stranici:",
    deleteCtaBtn: "Otvori stranicu za brisanje naloga",
  },
  se: {
    eyebrow: "Palm +: Ординација Палмотићева · Политика приватности",
    heroTitle: "Политика приватности апликације Palm +",
    updatedLabel: "Последње ажурирање: 18.04.2026.",
    intro:
      "Ова Политика приватности објашњава како мобилна и веб апликација „Palm +: Ординација Палмотићева“ прикупља, чува, штити и обрађује податке корисница у складу са Законом о заштити података о личности Републике Србије (ЗЗПЛ), GDPR уредбом и правилима Google Play продавнице за здравствене апликације.",
    controllerTitle: "1. Руковалац подацима о личности",
    controllerLines: [
      "Гинеколошка ординација Палмотићева",
      "Адреса: Палмотићева 33, 11000 Београд, Република Србија",
      "ПИБ: 100060535 · Матични број: 54949576",
      `Телефон: ${CLINIC_TRUTH.phones.primaryDisplay} · Емаил: ${CLINIC_TRUTH.email}`,
    ],
    sections: [
      {
        title: "2. Које податке апликација Palm + обрађује и зашто",
        paragraphs: [
          "Palm + обрађује искључиво податке неопходне за рад личног портала пацијенткиње, праћење менструалног циклуса, доставу ПДФ налаза и брже заказивање прегледа:",
        ],
        bullets: [
          "Подаци о налогу и пријави: име и презиме, емаил адреса (Google пријава или једнократни емаил линк), опционо повезана емаил адреса из картотеке ординације (потврђена 6-цифреним кодом) и број телефона.",
          "Менструални календар и репродуктивно здравље (добровољан унос): датуми циклуса, плодни дани, режим трудноће или менопаузе, дневни симптоми и датум последњег ПАПА теста.",
          "Здравствени картон у џепу (добровољан унос): крвна група, алергије на лекове и белешке о сталној терапији.",
          "Дигиталне копије ПДФ налаза и препоруке лекара: искључиво за верификоване пацијенткиње ординације Палмотићева.",
          "Питања АИ асистенту: обрађују се путем Google Gemini API сервиса искључиво ради информативног одговора, уз уграђено дугме „Пријави одговор“.",
          "Технички подаци: токен за push нотификације (уз Вашу сагласност), извештаји о техничким грешкама (Sentry) и основна аналитика (Firebase Analytics).",
        ],
      },
      {
        title: "3. Без реклама и без продаје здравствених података",
        paragraphs: [
          "Апликација Palm + је 100% бесплатна и НЕ садржи рекламе трећих страна.",
          "Ваши здравствени подаци, подаци о циклусу и ПДФ налази НИКАДА се не продају нити деле са оглашивачким мрежама.",
        ],
      },
      {
        title: "4. Безбедност и шифровање података",
        paragraphs: [
          "Сви подаци се преносе преко шифроване HTTPS/TLS везе и чувају шифровани у мировању на Google Cloud / Firebase инфраструктури уз строгу контролу приступа.",
        ],
      },
      {
        title: "5. Ваша права, ресетовање календара и трајно брисање налога",
        paragraphs: [
          "У сваком тренутку у секцији „Мој профил“ имате две јасно одвојене опције:",
        ],
        bullets: [
          "„Ресетуј календар“ — брише само унете менструалне циклусе и симптоме, док налог и ПДФ налази остају сачувани.",
          "„Трајно обриши Palm + налог“ — одмах и неповратно брише дигитални налог, циклусе, дигиталне ПДФ копије у апликацији и разговоре са АИ асистентом.",
          "Законска напомена (чл. 52 Закона): Брисање дигиталног Palm + налога никада не брише званични медицински картон у самој Гинеколошкој ординацији Палмотићева, који се чува у складу са чл. 52 Закона о здравственој документацији и евиденцијама у области здравства Републике Србије.",
        ],
      },
      {
        title: "6. Медицинско ограничење одговорности",
        paragraphs: [
          "Менструални календар и информативни АИ асистент не представљају медицинску дијагнозу нити замену за лекарски преглед. За хитна стања одмах позовите Хитну помоћ (194).",
        ],
      },
    ],
    deleteCtaTitle: "Управљање и брисање Palm + налога",
    deleteCtaDesc:
      "Детаљно упутство и могућност тренутног брисања дигиталног Palm + налога доступни су на следећој страници:",
    deleteCtaBtn: "Отвори страницу за брисање налога",
  },
  en: {
    eyebrow: "Palm +: Ordinacija Palmotićeva · Privacy Policy",
    heroTitle: "Palm + Privacy Policy",
    updatedLabel: "Last updated: April 18, 2026",
    intro:
      "This Privacy Policy describes how the 'Palm +: Ordinacija Palmotićeva' mobile and web application collects, stores, protects, and processes personal and health-related data in accordance with the Serbian Law on Personal Data Protection (ZZPL), the EU GDPR principles, and Google Play Health & Sensitive Data Policies.",
    controllerTitle: "1. Data Controller",
    controllerLines: [
      "Ginekološka ordinacija Palmotićeva (Palmotićeva Gynecology Clinic)",
      "Address: Palmotićeva 33, 11000 Belgrade, Republic of Serbia",
      "Tax ID (PIB): 100060535 · Registration No. (MB): 54949576",
      `Phone: ${CLINIC_TRUTH.phones.primaryDisplay} · Email: ${CLINIC_TRUTH.email}`,
    ],
    sections: [
      {
        title: "2. Categories of Data Processed & Purpose",
        paragraphs: [
          "Palm + processes only the data strictly required to provide your personal clinic portal, menstrual cycle calendar, digital PDF report access, and appointment booking:",
        ],
        bullets: [
          "Account & Authentication Data: Display name, email address (via Google Sign-In or one-time Magic Link), optionally linked clinic email verified via 6-digit OTP code, and optional phone number for appointment booking.",
          "Menstrual Cycle & Reproductive Health Data (voluntarily entered): Period start/end dates, fertile window predictions, pregnancy or menopause tracking mode, daily symptoms, and last PAPA test date for annual checkup reminders.",
          "Pocket Medical Summary (voluntarily entered): Blood type, medication/material allergies, and ongoing therapy notes.",
          "Digital PDF Medical Reports & Doctor Notes: Delivered exclusively to verified clinic patients inside encrypted Firebase Storage scoped to your user UID.",
          "AI Assistant Interactions: Questions submitted to the informational clinic AI assistant are processed via the Google Gemini API solely to generate helpful informational responses, with an in-app 'Report response' flag on every AI reply.",
          "Device & Diagnostic Data: FCM push notification tokens (only when you explicitly grant notification permission), crash diagnostics (Sentry), and aggregate app analytics (Firebase Analytics).",
        ],
      },
      {
        title: "3. Zero Advertising & No Sale of Health Data",
        paragraphs: [
          "Palm + is 100% free and contains ZERO third-party advertisements.",
          "Your menstrual cycle data, symptoms, allergies, and medical PDF reports are NEVER sold, rented, or shared with advertising networks, data brokers, or third-party marketers.",
        ],
      },
      {
        title: "4. Security, Encryption & Database Isolation",
        paragraphs: [
          "All traffic is encrypted in transit via HTTPS/TLS, and all Firestore records and Storage PDF files are encrypted at rest on Google Cloud / Firebase infrastructure.",
          "The Palm + portal database is strictly isolated from the clinic reception desk's medical record registry.",
        ],
      },
      {
        title: "5. Your Rights, Calendar Reset & Permanent Account Deletion",
        paragraphs: [
          "You have full self-service control over your data inside 'My Profile' at any time:",
        ],
        bullets: [
          "'Reset Calendar' — deletes only your logged menstrual cycles and daily calendar symptoms while keeping your Palm + account and PDF reports intact.",
          "'Permanently delete Palm + account' — immediately and irreversibly deletes your digital Palm + profile, cycle logs, digital PDF copies in Palm +, AI chat logs, and Firebase Auth credentials.",
          "Statutory Medical Record Notice (Art. 52): Deleting your digital Palm + account never deletes or alters your official medical chart at Palmotićeva Gynecology Clinic, which the clinic is legally required to retain pursuant to Article 52 of the Law on Medical Documentation and Records in Healthcare of the Republic of Serbia.",
        ],
      },
      {
        title: "6. Medical Disclaimer",
        paragraphs: [
          "The menstrual cycle tracker and informational AI assistant provide educational and organizational information only and do not constitute medical diagnosis, contraception, or a substitute for a physician's examination. In case of medical emergency, call emergency services immediately (194 in Serbia).",
        ],
      },
    ],
    deleteCtaTitle: "Account & Data Deletion Portal",
    deleteCtaDesc:
      "You can delete your digital Palm + account at any time in My Profile or directly via our dedicated web page:",
    deleteCtaBtn: "Open Account Deletion Page",
  },
  ru: {
    eyebrow: "Palm +: Клиника «Палмотичева» · Политика конфиденциальности",
    heroTitle: "Политика конфиденциальности приложения Palm +",
    updatedLabel: "Последнее обновление: 18.04.2026.",
    intro:
      "Настоящая Политика конфиденциальности объясняет, как мобильное и веб-приложение «Palm +: Ordinacija Palmotićeva» собирает, хранит, защищает и обрабатывает данные пользователей в соответствии с Законом о защите персональных данных Республики Сербия (ZZPL), принципами GDPR и правилами Google Play для медицинских приложений.",
    controllerTitle: "1. Оператор персональных данных",
    controllerLines: [
      "Гинекологическая клиника «Палмотичева» (Ginekološka ordinacija Palmotićeva)",
      "Адрес: Палмотичева 33, 11000 Белград, Республика Сербия",
      "ПИБ (ИНН): 100060535 · Регистрационный номер (МБ): 54949576",
      `Телефон: ${CLINIC_TRUTH.phones.primaryDisplay} · Email: ${CLINIC_TRUTH.email}`,
    ],
    sections: [
      {
        title: "2. Какие данные обрабатывает Palm + и с какой целью",
        paragraphs: [
          "Palm + обрабатывает только те данные, которые необходимы для работы личного кабинета пациентки, календаря цикла, доставки PDF-анализов и записи на прием:",
        ],
        bullets: [
          "Данные аккаунта и входа: имя, email (через Google или одноразовую ссылку), привязанный email из карты клиники (подтвержденный 6-значным кодом) и номер телефона.",
          "Календарь цикла и репродуктивное здоровье (вводятся добровольно): даты менструаций, фертильные дни, режим беременности или менопаузы, симптомы и дата последнего ПАП-теста.",
          "Медицинская памятка в кармане (вводится добровольно): группа крови, аллергии на лекарства и заметки о постоянной терапии.",
          "Цифровые PDF-копии результатов анализов и рекомендации врача: доступны исключительно верифицированным пациенткам клиники «Палмотичева».",
          "Диалоги с ИИ-ассистентом: вопросы обрабатываются через Google Gemini API исключительно для предоставления справочной информации, с кнопкой «Пожаловаться на ответ» под каждым сообщением ИИ.",
          "Технические данные: push-токены уведомлений (только с вашего разрешения), диагностика ошибок (Sentry) и агрегированная аналитика (Firebase Analytics).",
        ],
      },
      {
        title: "3. Отсутствие рекламы и запрет на продажу медицинских данных",
        paragraphs: [
          "Приложение Palm + полностью бесплатное и НЕ содержит сторонней рекламы.",
          "Ваши данные о цикле, симптомах, аллергиях и PDF-анализы НИКОГДА не продаются и не передаются рекламным сетям или брокерам данных.",
        ],
      },
      {
        title: "4. Безопасность и шифрование",
        paragraphs: [
          "Все данные передаются по защищенному протоколу HTTPS/TLS и хранятся в зашифрованном виде на инфраструктуре Google Cloud / Firebase со строгой изоляцией от внутренней картотеки регистратуры клиники.",
        ],
      },
      {
        title: "5. Ваши права, сброс календаря и удаление аккаунта",
        paragraphs: [
          "В разделе «Мой профиль» вам всегда доступны два отдельных действия:",
        ],
        bullets: [
          "«Сбросить календарь» — удаляет только записи цикла и симптомов, сохраняя аккаунт и PDF-анализы.",
          "«Навсегда удалить аккаунт Palm +» — мгновенно и безвозвратно удаляет цифровой аккаунт, записи цикла, цифровые PDF-копии в приложении и историю диалогов с ИИ-ассистентом.",
          "Законодательное уведомление (ст. 52): Удаление цифрового аккаунта Palm + никогда не удаляет вашу официальную медицинскую карту в самой клинике «Палмотичева», хранение которой обязательно согласно ст. 52 Закона о медицинской документации Республики Сербия.",
        ],
      },
      {
        title: "6. Медицинское уведомление",
        paragraphs: [
          "Календарь цикла и справочный ИИ-ассистент носят исключительно информационный характер и не заменяют консультацию врача. В экстренных случаях звоните в скорую помощь (194).",
        ],
      },
    ],
    deleteCtaTitle: "Управление и удаление аккаунта Palm +",
    deleteCtaDesc:
      "Вы можете удалить свой цифровой аккаунт Palm + в разделе «Мой профиль» или на специальной странице:",
    deleteCtaBtn: "Открыть страницу удаления аккаунта",
  },
};

export default function PrivacyPolicyPage() {
  const { language } = useLanguage();
  const langKey: LanguageCode = language in COPY ? language : "se-lat";
  const copy = COPY[langKey];

  return (
    <div className="min-h-screen pb-24">
      <section className="atelier-hero py-8 md:py-10">
        <div className="container mx-auto px-4 max-w-3xl relative z-10">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#F2C94C]">
            <ShieldCheck className="h-3.5 w-3.5" />
            {copy.eyebrow}
          </span>
          <h1 className="font-headline text-[clamp(1.6rem,3.6vw,2.4rem)] font-normal text-white tracking-tight leading-tight mt-1.5">
            {copy.heroTitle}
          </h1>
          <p className="text-xs text-white/75 mt-2">{copy.updatedLabel}</p>
        </div>
      </section>

      <div className="container mx-auto px-4 max-w-3xl py-8 space-y-5">
        <Card className="atelier-card border-0 bg-[#FDF4D7]">
          <CardContent className="p-5 sm:p-6">
            <p className="text-xs sm:text-sm text-[#003561] leading-relaxed font-medium">
              {copy.intro}
            </p>
          </CardContent>
        </Card>

        <Card className="atelier-card border-0">
          <CardHeader className="pb-2">
            <CardTitle className="font-headline text-base sm:text-lg font-bold text-[#003561] flex items-center gap-2">
              <Lock className="h-4 w-4 text-[#00A3AD] shrink-0" />
              <span>{copy.controllerTitle}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5 text-xs sm:text-sm text-[#42474f]">
            {copy.controllerLines.map((line, i) => (
              <p key={i} className={i === 0 ? "font-bold text-[#003561]" : ""}>
                {line}
              </p>
            ))}
            <div className="flex flex-wrap gap-4 pt-2 text-xs">
              <a
                href={`tel:${CLINIC_TRUTH.phones.primaryRaw}`}
                className="inline-flex items-center gap-1.5 font-semibold text-[#003561] no-underline hover:text-[#007A82]"
              >
                <Phone className="h-3.5 w-3.5 text-[#00A3AD]" />
                {CLINIC_TRUTH.phones.primaryDisplay}
              </a>
              <a
                href={`mailto:${CLINIC_TRUTH.email}`}
                className="inline-flex items-center gap-1.5 font-semibold text-[#003561] no-underline hover:text-[#007A82]"
              >
                <Mail className="h-3.5 w-3.5 text-[#00A3AD]" />
                {CLINIC_TRUTH.email}
              </a>
            </div>
          </CardContent>
        </Card>

        {copy.sections.map((section, idx) => (
          <Card key={idx} className="atelier-card border-0">
            <CardHeader className="pb-2">
              <CardTitle className="font-headline text-base sm:text-lg font-bold text-[#003561] flex items-center gap-2">
                <FileText className="h-4 w-4 text-[#00A3AD] shrink-0" />
                <span>{section.title}</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs sm:text-sm text-[#42474f] leading-relaxed">
              {section.paragraphs.map((p, pIdx) => (
                <p key={pIdx}>{p}</p>
              ))}
              {section.bullets && (
                <ul className="list-disc pl-5 space-y-1.5 text-[#191c1f]">
                  {section.bullets.map((b, bIdx) => (
                    <li key={bIdx}>{b}</li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        ))}

        <Card className="atelier-card border border-rose-200/70 bg-rose-50/40">
          <CardContent className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-headline text-base font-bold text-rose-900 flex items-center gap-2">
                <Trash2 className="h-4 w-4 text-rose-700 shrink-0" />
                <span>{copy.deleteCtaTitle}</span>
              </h2>
              <p className="text-xs sm:text-sm text-[#42474f] leading-relaxed">
                {copy.deleteCtaDesc}
              </p>
            </div>
            <Link
              href={`/${langKey}/delete-account`}
              className="inline-flex items-center justify-center shrink-0 rounded-xl bg-[#003561] text-white hover:bg-[#004980] px-4 py-2.5 text-xs sm:text-sm font-semibold no-underline transition-colors"
            >
              {copy.deleteCtaBtn}
            </Link>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
