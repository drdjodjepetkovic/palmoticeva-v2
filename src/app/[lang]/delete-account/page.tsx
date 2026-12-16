"use client";

import React from "react";
import Link from "next/link";
import { CheckCircle2, FileText, LogIn, Mail, ShieldCheck, Trash2 } from "lucide-react";
import { useLanguage } from "@/context/language-context";
import { useAuth } from "@/hooks/use-auth";
import { isConfigured, signInWithGoogle } from "@/lib/firebase/client";
import { EmailLinkSignIn } from "@/components/auth/email-link-signin";
import { AccountDeletionCard } from "@/components/profile/account-deletion-card";
import { CLINIC_TRUTH } from "@/lib/data/clinic-truth";
import type { LanguageCode } from "@/types/content";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

type DeletePageCopy = {
  eyebrow: string;
  heroTitle: string;
  heroSubtitle: string;
  signInTitle: string;
  signInDesc: string;
  signInBtn: string;
  stepsTitle: string;
  steps: string[];
  deletedTitle: string;
  deletedItems: string[];
  retainedTitle: string;
  retainedDesc: string;
  emailFallbackTitle: string;
  emailFallbackDesc: string;
  privacyBtn: string;
};

const COPY: Record<LanguageCode, DeletePageCopy> = {
  "se-lat": {
    eyebrow: "Palm +: Ordinacija Palmotićeva · Podaci i privatnost",
    heroTitle: "Brisanje Palm + korisničkog naloga",
    heroSubtitle:
      "Samostalno upravljanje digitalnim nalogom i podacima u aplikaciji Palm + Ginekološke ordinacije Palmotićeva (PIB 100060535, MB 54949576).",
    signInTitle: "Prijavite se da biste odmah obrisali svoj Palm + nalog",
    signInDesc:
      "Radi zaštite Vaših podataka, samostalno brisanje naloga zahteva potvrdu identiteta prijavom na nalog koji želite da uklonite.",
    signInBtn: "Prijavi se Google nalogom",
    stepsTitle: "Kako da obrišete nalog u aplikaciji ili na webu",
    steps: [
      "Otvorite aplikaciju Palm + (ili ovu web stranicu) i prijavite se svojim Google nalogom ili jednokratnim email linkom.",
      "Idite u sekciju „Moj profil“ (ili ostanite na ovoj stranici odmah nakon prijave).",
      "Kliknite na dugme „Trajno obriši Palm + nalog“, unesite reč OBRIŠI i potvrdite — nalog i svi digitalni podaci u aplikaciji brišu se odmah.",
    ],
    deletedTitle: "Podaci koji se trajno i odmah brišu iz Palm +",
    deletedItems: [
      "Digitalni korisnički profil u aplikaciji Palm + (ime, email, povezani emailovi, broj telefona, push tokeni)",
      "Kompletna evidencija menstrualnih ciklusa, plodnih dana, trudnoće/menopauze i dnevnih simptoma",
      "Zdravstveni karton u džepu (krvna grupa, alergije i beleške koje ste sami uneli u aplikaciju)",
      "Sve digitalne PDF kopije nalaza i beleške sačuvane u sekciji Moji nalazi unutar Palm +",
      "Sva Vaša pitanja, razgovori i prijave vezani za AI asistenta u aplikaciji",
    ],
    retainedTitle: "Podaci koji se NE brišu (zakonska obaveza zdravstvene ustanove)",
    retainedDesc:
      "Brisanje digitalnog Palm + naloga NIKADA ne briše niti menja Vaš zvanični medicinski karton u samoj Ginekološkoj ordinaciji Palmotićeva (Palmotićeva 33, Beograd). Zdravstvena ustanova je zakonski obavezna da čuva osnovnu medicinsku dokumentaciju pacijenata u skladu sa članom 52. Zakona o zdravstvenoj dokumentaciji i evidencijama u oblasti zdravstva Republike Srbije.",
    emailFallbackTitle: "Nemate više pristup Google nalogu?",
    emailFallbackDesc:
      "Ako ne možete da se prijavite u aplikaciju, zahtev za brisanje digitalnog Palm + naloga možete poslati sa svoje registrovane email adrese na:",
    privacyBtn: "Pročitajte Politiku privatnosti za Palm +",
  },
  se: {
    eyebrow: "Palm +: Ординација Палмотићева · Подаци и приватност",
    heroTitle: "Брисање Palm + корисничког налога",
    heroSubtitle:
      "Самостално управљање дигиталним налогом и подацима у апликацији Palm + Гинеколошке ординације Палмотићева (ПИБ 100060535, МБ 54949576).",
    signInTitle: "Пријавите се да бисте одмах обрисали свој Palm + налог",
    signInDesc:
      "Ради заштите Ваших података, самостално брисање налога захтева потврду идентитета пријавом на налог који желите да уклоните.",
    signInBtn: "Пријави се Google налогом",
    stepsTitle: "Како да обришете налог у апликацији или на вебу",
    steps: [
      "Отворите апликацију Palm + (или ову веб страницу) и пријавите се својим Google налогом или једнократним емаил линком.",
      "Идите у секцију „Мој профил“ (или останите на овој страници одмах након пријаве).",
      "Кликните на дугме „Трајно обриши Palm + налог“, унесите реч ОБРИШИ и потврдите — налог и сви дигитални подаци у апликацији бришу се одмах.",
    ],
    deletedTitle: "Подаци који се трајно и одмах бришу из Palm +",
    deletedItems: [
      "Дигитални кориснички профил у апликацији Palm + (име, емаил, повезани емаилови, телефон, push токени)",
      "Комплетна евиденција менструалних циклуса, плодних дана и дневних симптома",
      "Здравствени картон у џепу (крвна група, алергије и белешке које сте сами унели у апликацију)",
      "Све дигиталне ПДФ копије налаза и белешке у секцији Моји налази унутар Palm +",
      "Сва Ваша питања и разговори са АИ асистентом у апликацији",
    ],
    retainedTitle: "Подаци који се НЕ бришу (законска обавеза здравствене установе)",
    retainedDesc:
      "Брисање дигиталног Palm + налога НИКАДА не брише нити мења Ваш званични медицински картон у самој Гинеколошкој ординацији Палмотићева (Палмотићева 33, Београд). Здравствена установа је законски обавезна да чува медицинску документацију у складу са чланом 52. Закона о здравственој документацији и евиденцијама у области здравства Републике Србије.",
    emailFallbackTitle: "Немате више приступ Google налогу?",
    emailFallbackDesc:
      "Ако не можете да се пријавите у апликацију, захтев за брисање дигиталног Palm + налога можете послати са своје регистроване емаил адресе на:",
    privacyBtn: "Прочитајте Политику приватности за Palm +",
  },
  en: {
    eyebrow: "Palm +: Ordinacija Palmotićeva · Data & Privacy",
    heroTitle: "Delete Your Palm + Account",
    heroSubtitle:
      "Self-service digital account and data deletion for Palm + operated by Palmotićeva Gynecology Clinic, Belgrade (Tax ID / PIB 100060535, Reg. No. / MB 54949576).",
    signInTitle: "Sign in to delete your Palm + account immediately",
    signInDesc:
      "To protect your privacy, self-service deletion requires authenticating into the Palm + account you wish to permanently remove.",
    signInBtn: "Sign in with Google",
    stepsTitle: "How to delete your account in-app or on the web",
    steps: [
      "Open the Palm + app (or this web page) and sign in with your Google account or one-time email link.",
      "Navigate to 'My Profile' (or remain on this page immediately after signing in).",
      "Select 'Permanently delete Palm + account', type DELETE, and confirm — your digital account and app data are erased immediately.",
    ],
    deletedTitle: "Data permanently & immediately deleted from Palm +",
    deletedItems: [
      "Digital Palm + user profile (name, primary & linked emails, phone number, FCM push tokens)",
      "All logged menstrual cycles, fertile window history, pregnancy/menopause logs, and daily symptoms",
      "Pocket medical summary entered in the app (blood type, allergies, ongoing therapy notes)",
      "All digital PDF report copies and notes stored inside My Results in Palm +",
      "All AI assistant conversation logs and user-submitted feedback tied to your account",
    ],
    retainedTitle: "Data NOT deleted (statutory healthcare record retention)",
    retainedDesc:
      "Deleting your digital Palm + mobile/web account NEVER deletes or alters your official medical chart maintained at Palmotićeva Gynecology Clinic (Palmotićeva 33, Belgrade). As a licensed healthcare institution in Serbia, the clinic is legally required to retain official medical records pursuant to Article 52 of the Law on Medical Documentation and Records in Healthcare of the Republic of Serbia.",
    emailFallbackTitle: "No longer have access to your sign-in method?",
    emailFallbackDesc:
      "If you cannot sign in to the app, you may request deletion of your digital Palm + account by emailing us from your registered email address at:",
    privacyBtn: "Read the Palm + Privacy Policy",
  },
  ru: {
    eyebrow: "Palm +: Клиника «Палмотичева» · Данные и конфиденциальность",
    heroTitle: "Удаление аккаунта Palm +",
    heroSubtitle:
      "Самостоятельное удаление цифрового аккаунта и данных в приложении Palm + гинекологической клиники «Палмотичева», Белград (ПИБ 100060535, МБ 54949576).",
    signInTitle: "Войдите, чтобы сразу удалить свой аккаунт Palm +",
    signInDesc:
      "Для защиты ваших данных самостоятельное удаление требует входа в аккаунт Palm +, который вы хотите удалить.",
    signInBtn: "Войти через Google",
    stepsTitle: "Как удалить аккаунт в приложении или на сайте",
    steps: [
      "Откройте приложение Palm + (или эту страницу) и войдите через Google или по одноразовой ссылке на email.",
      "Перейдите в раздел «Мой профиль» (или оставайтесь на этой странице после входа).",
      "Нажмите «Навсегда удалить аккаунт Palm +», введите слово УДАЛИТЬ (или DELETE) и подтвердите — цифровые данные удаляются мгновенно.",
    ],
    deletedTitle: "Данные, которые удаляются из Palm + сразу и навсегда",
    deletedItems: [
      "Цифровой профиль пользователя Palm + (имя, основной и привязанные email, телефон, push-токены)",
      "Все записи менструального цикла, фертильных дней и ежедневных симптомов",
      "Медицинская памятка в приложении (группа крови, аллергии, заметки о терапии)",
      "Все цифровые PDF-копии анализов и заметки в разделе «Мои результаты» внутри Palm +",
      "Все вопросы и диалоги с ИИ-ассистентом, связанные с вашим аккаунтом",
    ],
    retainedTitle: "Данные, которые НЕ удаляются (законодательное требование к клинике)",
    retainedDesc:
      "Удаление цифрового аккаунта Palm + НИКОГДА не удаляет и не изменяет вашу официальную медицинскую карту в регистратуре клиники «Палмотичева» (Палмотичева 33, Белград). Клиника обязана хранить медицинскую документацию пациентов согласно статье 52 Закона о медицинской документации и учете Республики Сербия.",
    emailFallbackTitle: "Нет доступа к способу входа?",
    emailFallbackDesc:
      "Если вы не можете войти в приложение, отправьте запрос на удаление цифрового аккаунта Palm + с вашего зарегистрированного email на адрес:",
    privacyBtn: "Читать Политику конфиденциальности Palm +",
  },
};

export default function DeleteAccountPublicPage() {
  const { language } = useLanguage();
  const { user, loading } = useAuth();

  const langKey: LanguageCode = language in COPY ? language : "se-lat";
  const copy = COPY[langKey];

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
    } catch (err: any) {
      if (err?.code !== "auth/popup-closed-by-user" && err?.code !== "auth/cancelled-popup-request") {
        console.error("Sign-in error on delete-account page:", err);
      }
    }
  };

  return (
    <div className="min-h-screen pb-24">
      <section className="atelier-hero py-8 md:py-10">
        <div className="container mx-auto px-4 max-w-3xl relative z-10">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#F2C94C]">
            {copy.eyebrow}
          </span>
          <h1 className="font-headline text-[clamp(1.6rem,3.6vw,2.35rem)] font-normal text-white tracking-tight leading-tight mt-1.5">
            {copy.heroTitle}
          </h1>
          <p className="text-xs sm:text-sm text-white/80 mt-2 leading-relaxed max-w-2xl">
            {copy.heroSubtitle}
          </p>
        </div>
      </section>

      <div className="container mx-auto px-4 max-w-3xl py-8 space-y-6">
        {!loading && user ? (
          <AccountDeletionCard hidePublicLink />
        ) : (
          <Card className="atelier-card border-0 bg-[#FDF4D7]">
            <CardContent className="p-6 space-y-3.5">
              <h2 className="font-headline text-lg font-bold text-[#003561]">{copy.signInTitle}</h2>
              <p className="text-xs sm:text-sm text-[#42474f] leading-relaxed">{copy.signInDesc}</p>
              <Button
                type="button"
                onClick={handleSignIn}
                disabled={!isConfigured()}
                className="w-full sm:w-auto min-h-[44px] rounded-xl font-semibold"
              >
                <LogIn className="h-4 w-4 mr-2" />
                {copy.signInBtn}
              </Button>
              <EmailLinkSignIn returnTo={`/${langKey}/delete-account`} />
            </CardContent>
          </Card>
        )}

        <Card className="atelier-card border-0">
          <CardHeader className="pb-2">
            <CardTitle className="font-headline text-base sm:text-lg font-bold text-[#003561]">
              {copy.stepsTitle}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="list-decimal pl-5 space-y-2 text-xs sm:text-sm text-[#42474f] leading-relaxed">
              {copy.steps.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
          </CardContent>
        </Card>

        <Card className="atelier-card border-0">
          <CardHeader className="pb-2">
            <CardTitle className="font-headline text-base sm:text-lg font-bold text-rose-900 flex items-center gap-2">
              <Trash2 className="h-4 w-4 text-rose-700 shrink-0" />
              <span>{copy.deletedTitle}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-xs sm:text-sm text-[#42474f]">
              {copy.deletedItems.map((item, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-[#007A82] shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card className="atelier-card border border-[#003561]/15 bg-[#F6FAFD]">
          <CardHeader className="pb-2">
            <CardTitle className="font-headline text-base sm:text-lg font-bold text-[#003561] flex items-center gap-2">
              <FileText className="h-4 w-4 text-[#00A3AD] shrink-0" />
              <span>{copy.retainedTitle}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs sm:text-sm text-[#42474f] leading-relaxed">{copy.retainedDesc}</p>
          </CardContent>
        </Card>

        <Card className="atelier-card border-0">
          <CardContent className="p-5 sm:p-6 space-y-3">
            <div className="flex items-start gap-3">
              <Mail className="h-5 w-5 text-[#007A82] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h2 className="font-headline text-sm sm:text-base font-bold text-[#003561]">
                  {copy.emailFallbackTitle}
                </h2>
                <p className="text-xs sm:text-sm text-[#42474f] leading-relaxed">
                  {copy.emailFallbackDesc}{" "}
                  <a
                    href={`mailto:${CLINIC_TRUTH.email}?subject=${encodeURIComponent(
                      "Zahtev za brisanje Palm + naloga"
                    )}`}
                    className="font-semibold text-[#003561] underline"
                  >
                    {CLINIC_TRUTH.email}
                  </a>
                </p>
              </div>
            </div>

            <div className="pt-2 border-t border-[#003561]/10 flex items-center gap-2 text-xs">
              <ShieldCheck className="h-4 w-4 text-[#00A3AD] shrink-0" />
              <Link
                href={`/${langKey}/privacy`}
                className="font-semibold text-[#003561] underline underline-offset-2 hover:text-[#007A82]"
              >
                {copy.privacyBtn}
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
