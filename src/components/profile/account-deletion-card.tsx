"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signOut } from "firebase/auth";
import { AlertTriangle, FileText, Loader2, ShieldCheck, Trash2 } from "lucide-react";
import { auth } from "@/lib/firebase/client";
import { useAuth } from "@/hooks/use-auth";
import { useLanguage } from "@/context/language-context";
import { useToast } from "@/hooks/use-toast";
import { deleteOwnPalmPlusAccount } from "@/lib/actions/account-actions";
import {
  isProtectedStaffAccount,
  isValidDeletionConfirmation,
} from "@/lib/auth/account-deletion-guard";
import type { LanguageCode } from "@/types/content";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

type DeletionCopy = {
  cardTitle: string;
  cardDesc: string;
  statutoryBadge: string;
  statutoryNotice: string;
  protectedTitle: string;
  protectedDesc: string;
  openModalBtn: string;
  modalTitle: string;
  modalDesc: string;
  modalBullets: string[];
  modalStatutory: string;
  confirmPromptLabel: string;
  confirmWordExample: string;
  cancelBtn: string;
  confirmDeleteBtn: string;
  deletingBtn: string;
  deletedToastTitle: string;
  deletedToastDesc: string;
  errorTitle: string;
  privacyLinkLabel: string;
  publicPageLinkLabel: string;
};

const COPY: Record<LanguageCode, DeletionCopy> = {
  "se-lat": {
    cardTitle: "Trajno brisanje Palm + naloga",
    cardDesc:
      "Ova opcija nepovratno briše Vaš digitalni Palm + korisnički nalog, sve unete menstrualne cikluse i simptome, zdravstveni podsetnik, istoriju razgovora sa AI asistentom i sve digitalne PDF kopije nalaza sačuvane u aplikaciji Palm +.",
    statutoryBadge: "Zakonska napomena (čl. 52 Zakona)",
    statutoryNotice:
      "Brisanje digitalnog Palm + naloga NIKADA ne briše niti menja Vaš zvanični zdravstveni karton na prijemnom pultu Ginekološke ordinacije Palmotićeva, koji se čuva u skladu sa članom 52. Zakona o zdravstvenoj dokumentaciji i evidencijama u oblasti zdravstva Republike Srbije.",
    protectedTitle: "Zaštićen službeni / demo nalog ordinacije",
    protectedDesc:
      "Ovaj nalog pripada timu ordinacije Palmotićeva ili služi kao trajni demo nalog za recenziju aplikacije i zaštićen je od slučajnog brisanja. Svim regularnim nalozima pacijentkinja ovde je aktivno dugme za trenutno trajno brisanje.",
    openModalBtn: "Trajno obriši Palm + nalog",
    modalTitle: "Da li zaista želite da trajno obrišete Palm + nalog?",
    modalDesc:
      "Ova radnja je trenutna i nepovratna. Potvrdom se iz baze aplikacije Palm + trajno uklanjaju:",
    modalBullets: [
      "Vaš digitalni Palm + profil i prijava (Google / email link)",
      "Svi uneti menstrualni ciklusi, simptomi, beleške i obaveštenja",
      "Sve digitalne PDF kopije nalaza u sekciji Moji nalazi u Palm +",
      "Sva pitanja i zapisi razgovora sa AI asistentom vezani za Vaš nalog",
    ],
    modalStatutory:
      "Vaš medicinski karton u samoj Ginekološkoj ordinaciji Palmotićeva ostaje potpuno netaknut u skladu sa čl. 52 Zakona o zdravstvenoj dokumentaciji i evidencijama u oblasti zdravstva.",
    confirmPromptLabel: "Za potvrdu unesite reč OBRIŠI:",
    confirmWordExample: "OBRIŠI",
    cancelBtn: "Otkaži i zadrži nalog",
    confirmDeleteBtn: "Potvrdi trajno brisanje",
    deletingBtn: "Brišem nalog...",
    deletedToastTitle: "Palm + nalog je trajno obrisan",
    deletedToastDesc: "Svi digitalni podaci Vašeg Palm + naloga su uklonjeni.",
    errorTitle: "Brisanje nije uspelo",
    privacyLinkLabel: "Politika privatnosti",
    publicPageLinkLabel: "Uputstvo i web stranica za brisanje naloga",
  },
  se: {
    cardTitle: "Трајно брисање Palm + налога",
    cardDesc:
      "Ова опција неповратно брише Ваш дигитални Palm + кориснички налог, све унете менструалне циклусе и симптоме, здравствени подсетник, историју разговора са АИ асистентом и све дигиталне ПДФ копије налаза у апликацији Palm +.",
    statutoryBadge: "Законска напомена (чл. 52 Закона)",
    statutoryNotice:
      "Брисање дигиталног Palm + налога НИКАДА не брише нити мења Ваш званични здравствени картон на пријемном пулту Гинеколошке ординације Палмотићева, који се чува у складу са чланом 52. Закона о здравственој документацији и евиденцијама у области здравства Републике Србије.",
    protectedTitle: "Заштићен службени / демо налог ординације",
    protectedDesc:
      "Овај налог припада тиму ординације Палмотићева или служи као трајни демо налог за рецензију апликације и заштићен је од случајног брисања. Свим регуларним налозима пацијенткиња овде је активно дугме за тренутно трајно брисање.",
    openModalBtn: "Трајно обриши Palm + налог",
    modalTitle: "Да ли заиста желите да трајно обришете Palm + налог?",
    modalDesc:
      "Ова радња је тренутна и неповратна. Потврдом се из базе апликације Palm + трајно уклањају:",
    modalBullets: [
      "Ваш дигитални Palm + профил и пријава (Google / емаил линк)",
      "Сви унети менструални циклуси, симптоми, белешке и обавештења",
      "Све дигиталне ПДФ копије налаза у секцији Моји налази у Palm +",
      "Сва питања и записи разговора са АИ асистентом везани за Ваш налог",
    ],
    modalStatutory:
      "Ваш медицински картон у самој Гинеколошкој ординацији Палмотићева остаје потпуно нетакнут у складу са чл. 52 Закона о здравственој документацији и евиденцијама у области здравства.",
    confirmPromptLabel: "За потврду унесите реч ОБРИШИ:",
    confirmWordExample: "ОБРИШИ",
    cancelBtn: "Откажи и задржи налог",
    confirmDeleteBtn: "Потврди трајно брисање",
    deletingBtn: "Бришем налог...",
    deletedToastTitle: "Palm + налог је трајно обрисан",
    deletedToastDesc: "Сви дигитални подаци Вашег Palm + налога су уклоњени.",
    errorTitle: "Брисање није успело",
    privacyLinkLabel: "Политика приватности",
    publicPageLinkLabel: "Упутство и веб страница за брисање налога",
  },
  en: {
    cardTitle: "Permanently Delete Palm + Account",
    cardDesc:
      "This action irreversibly deletes your digital Palm + account, all logged menstrual cycles and symptoms, pocket medical summary, AI assistant history, and digital PDF copies stored inside Palm +.",
    statutoryBadge: "Statutory Medical Record Notice (Art. 52)",
    statutoryNotice:
      "Deleting your digital Palm + account NEVER deletes or alters your official clinic medical chart at Palmotićeva Gynecology Clinic, which is retained offline/at the clinic desk pursuant to Article 52 of the Law on Medical Documentation and Records in Healthcare of the Republic of Serbia.",
    protectedTitle: "Protected Clinic Staff / App Review Demo Account",
    protectedDesc:
      "Official clinic staff and reusable Google Play review demo accounts are safeguarded against accidental self-deletion so review credentials remain active. Standard patient accounts display the active permanent deletion button here.",
    openModalBtn: "Permanently delete Palm + account",
    modalTitle: "Permanently delete your Palm + account?",
    modalDesc:
      "This action is immediate and irreversible. Confirming permanently deletes from Palm +:",
    modalBullets: [
      "Your digital Palm + profile and sign-in credentials",
      "All logged menstrual cycles, daily symptoms, notes, and notifications",
      "All digital PDF report copies stored in My Results inside Palm +",
      "All AI assistant questions and feedback logs tied to your account",
    ],
    modalStatutory:
      "Your official medical record at Palmotićeva Gynecology Clinic remains untouched in accordance with Art. 52 of Serbian Healthcare Documentation Law.",
    confirmPromptLabel: "Type DELETE to confirm:",
    confirmWordExample: "DELETE",
    cancelBtn: "Cancel & keep account",
    confirmDeleteBtn: "Confirm permanent deletion",
    deletingBtn: "Deleting account...",
    deletedToastTitle: "Palm + account permanently deleted",
    deletedToastDesc: "All digital data associated with your Palm + account has been removed.",
    errorTitle: "Deletion failed",
    privacyLinkLabel: "Privacy Policy",
    publicPageLinkLabel: "Account deletion policy & web page",
  },
  ru: {
    cardTitle: "Безвозвратное удаление аккаунта Palm +",
    cardDesc:
      " Это действие навсегда удаляет ваш цифровой аккаунт Palm +, все записи менструального цикла и симптомов, медицинскую памятку, историю диалогов с ИИ-ассистентом и цифровые PDF-копии анализов в приложении Palm +.",
    statutoryBadge: "Законодательное уведомление (ст. 52)",
    statutoryNotice:
      "Удаление цифрового аккаунта Palm + НИКОГДА не удаляет и не изменяет вашу официальную медицинскую карту в регистратуре клиники «Палмотичева», которая хранится в соответствии со статьей 52 Закона о медицинской документации и учете Республики Сербия.",
    protectedTitle: "Защищенный служебный / демо-аккаунт клиники",
    protectedDesc:
      "Служебные аккаунты клиники «Палмотичева» и демонстрационный аккаунт для проверки приложения защищены от случайного удаления. Для всех обычных аккаунтов пациенток здесь активна кнопка мгновенного удаления.",
    openModalBtn: "Навсегда удалить аккаунт Palm +",
    modalTitle: "Навсегда удалить аккаунт Palm +?",
    modalDesc:
      "Это действие необратимо. После подтверждения из базы Palm + будут удалены:",
    modalBullets: [
      "Ваш цифровой профиль Palm + и данные для входа",
      "Все записи цикла, симптомы, заметки и уведомления",
      "Все цифровые PDF-копии результатов в разделе «Мои результаты»",
      "Все вопросы и записи диалогов с ИИ-ассистентом, связанные с аккаунтом",
    ],
    modalStatutory:
      "Ваша официальная медицинская карта в клинике «Палмотичева» остается полностью сохранной согласно ст. 52 Закона Республики Сербия.",
    confirmPromptLabel: "Для подтверждения введите слово УДАЛИТЬ (или DELETE):",
    confirmWordExample: "УДАЛИТЬ",
    cancelBtn: "Отмена (сохранить аккаунт)",
    confirmDeleteBtn: "Подтвердить удаление",
    deletingBtn: "Удаление аккаунта...",
    deletedToastTitle: "Аккаунт Palm + удален",
    deletedToastDesc: "Все цифровые данные вашего аккаунта Palm + удалены.",
    errorTitle: "Ошибка удаления",
    privacyLinkLabel: "Политика конфиденциальности",
    publicPageLinkLabel: "Страница и правила удаления аккаунта",
  },
};

export function AccountDeletionCard({ hidePublicLink = false }: { hidePublicLink?: boolean }) {
  const { user, userProfile, role } = useAuth();
  const { language } = useLanguage();
  const { toast } = useToast();
  const router = useRouter();

  const langKey: LanguageCode = language in COPY ? language : "se-lat";
  const copy = COPY[langKey];

  const [open, setOpen] = useState(false);
  const [confirmInput, setConfirmInput] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);

  const isProtected = useMemo(() => {
    const emails: Array<string | null | undefined> = [
      user?.email,
      userProfile?.email,
      ...(Array.isArray(userProfile?.linkedEmails) ? userProfile.linkedEmails : []),
    ];
    return isProtectedStaffAccount({ role, emails });
  }, [role, user?.email, userProfile?.email, userProfile?.linkedEmails]);

  const canConfirm = isValidDeletionConfirmation(confirmInput) && !isDeleting && !isProtected;

  const clearClientSessionTraces = (uid: string) => {
    try {
      localStorage.removeItem("pending_user_data");
      localStorage.removeItem("pending_verification_request");
      localStorage.removeItem("palm_last_fcm_token");
    } catch {
      // ignore
    }
    try {
      sessionStorage.removeItem(`palm_pending_claim_${uid}`);
      sessionStorage.removeItem("pwa_prompted_this_session");
    } catch {
      // ignore
    }
  };

  const handleConfirmDelete = async () => {
    if (!user || !canConfirm) return;
    setIsDeleting(true);
    setInlineError(null);
    const targetUid = user.uid;

    try {
      const idToken = await user.getIdToken(true);
      const res = await deleteOwnPalmPlusAccount(idToken, confirmInput);

      if (!res.success) {
        setInlineError(res.error || copy.errorTitle);
        setIsDeleting(false);
        return;
      }

      clearClientSessionTraces(targetUid);
      await signOut(auth).catch(() => {});
      setOpen(false);
      setConfirmInput("");
      toast({
        title: copy.deletedToastTitle,
        description: copy.deletedToastDesc,
      });
      router.replace(`/${langKey}`);
    } catch (err: any) {
      setInlineError(err?.message || copy.errorTitle);
      setIsDeleting(false);
    }
  };

  if (!user) return null;

  return (
    <Card className="border border-rose-200/80 bg-rose-50/40 rounded-2xl overflow-hidden">
      <CardHeader className="pb-3">
        <CardTitle className="font-headline text-base sm:text-lg font-bold text-rose-900 flex items-center gap-2">
          <Trash2 className="h-5 w-5 text-rose-700 shrink-0" />
          <span>{copy.cardTitle}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs sm:text-sm text-[#42474f] leading-relaxed">{copy.cardDesc}</p>

        <div className="rounded-xl bg-white border border-[#003561]/12 p-3.5 space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#003561]">
            <FileText className="h-3.5 w-3.5 text-[#00A3AD]" />
            <span>{copy.statutoryBadge}</span>
          </div>
          <p className="text-xs text-[#42474f] leading-relaxed">{copy.statutoryNotice}</p>
        </div>

        {isProtected ? (
          <div className="rounded-xl bg-[#EAF3F8] border border-[#003561]/15 p-3.5 flex items-start gap-3">
            <ShieldCheck className="h-5 w-5 text-[#007A82] shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="text-xs sm:text-sm font-bold text-[#003561]">{copy.protectedTitle}</p>
              <p className="text-xs text-[#42474f] leading-relaxed">{copy.protectedDesc}</p>
            </div>
          </div>
        ) : (
          <AlertDialog
            open={open}
            onOpenChange={(next) => {
              if (isDeleting) return;
              setOpen(next);
              if (!next) {
                setConfirmInput("");
                setInlineError(null);
              }
            }}
          >
            <AlertDialogTrigger asChild>
              <Button
                type="button"
                variant="destructive"
                className="w-full rounded-xl font-semibold min-h-[42px]"
              >
                <Trash2 className="h-4 w-4 mr-2" />
                {copy.openModalBtn}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent className="w-[calc(100vw-2rem)] max-w-lg rounded-2xl">
              <AlertDialogHeader>
                <AlertDialogTitle className="font-headline text-lg text-rose-900 flex items-center gap-2">
                  <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0" />
                  <span>{copy.modalTitle}</span>
                </AlertDialogTitle>
                <AlertDialogDescription asChild>
                  <div className="space-y-3 pt-1 text-left text-xs sm:text-sm text-[#42474f]">
                    <p>{copy.modalDesc}</p>
                    <ul className="list-disc pl-5 space-y-1 text-[#191c1f]">
                      {copy.modalBullets.map((b, idx) => (
                        <li key={idx}>{b}</li>
                      ))}
                    </ul>
                    <div className="rounded-xl bg-[#FDF4D7] border border-[#F2C94C]/50 p-3 text-xs text-[#003561] leading-relaxed">
                      {copy.modalStatutory}
                    </div>
                    <div className="space-y-1.5 pt-1">
                      <label
                        htmlFor="confirm-delete-account-input"
                        className="block text-xs font-semibold text-[#003561]"
                      >
                        {copy.confirmPromptLabel}
                      </label>
                      <Input
                        id="confirm-delete-account-input"
                        type="text"
                        value={confirmInput}
                        onChange={(e) => {
                          setConfirmInput(e.target.value);
                          if (inlineError) setInlineError(null);
                        }}
                        placeholder={copy.confirmWordExample}
                        autoComplete="off"
                        disabled={isDeleting}
                        className="font-mono uppercase"
                      />
                    </div>
                    {inlineError && (
                      <p role="alert" className="text-xs font-semibold text-rose-700">
                        {inlineError}
                      </p>
                    )}
                  </div>
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="gap-2 sm:gap-2">
                <AlertDialogCancel autoFocus disabled={isDeleting} className="rounded-xl">
                  {copy.cancelBtn}
                </AlertDialogCancel>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={!canConfirm}
                  onClick={handleConfirmDelete}
                  className="rounded-xl font-semibold"
                >
                  {isDeleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {isDeleting ? copy.deletingBtn : copy.confirmDeleteBtn}
                </Button>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs">
          <Link
            href={`/${langKey}/privacy`}
            className="font-medium text-[#003561] underline underline-offset-2 hover:text-[#007A82]"
          >
            {copy.privacyLinkLabel}
          </Link>
          {!hidePublicLink && (
            <Link
              href={`/${langKey}/delete-account`}
              className="font-medium text-[#4a5b6d] underline underline-offset-2 hover:text-[#003561]"
            >
              {copy.publicPageLinkLabel}
            </Link>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
