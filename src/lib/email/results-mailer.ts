import 'server-only';
import nodemailer from 'nodemailer';

export type ResultsEmailLanguage = 'se-lat' | 'se' | 'en' | 'ru';

export interface ResultsEmailAttachment {
  filename: string;
  content: Buffer;
}

export interface ResultsEmailApprovedNote {
  approvedSummary?: string;
  recommendations?: string[];
  medications?: Array<{ name: string; dosage?: string } | string>;
  doctorNote?: string | null;
  followUpDate?: string | null;
  doctorName?: string;
}

export interface SendResultsEmailParams {
  to: string;
  patientName?: string | null;
  language: ResultsEmailLanguage;
  attachments: ResultsEmailAttachment[];
  isPreRegistered: boolean;
  approvedNote?: ResultsEmailApprovedNote | null;
  plainBody?: string;
  signatureDoctorName?: string;
}

export interface SendResultsEmailResult {
  sent: boolean;
  status: 'sent' | 'not_configured' | 'failed';
  messageId?: string;
  error?: string;
}

type ClinicalSectionBlock =
  | { type: 'paragraph'; text: string }
  | { type: 'therapy'; items: string[] }
  | { type: 'recommendations'; items: string[] }
  | { type: 'note'; lines: string[] }
  | { type: 'followup'; lines: string[]; eventUrl?: string };

const DEFAULT_SMTP_USER = 'danka@palmoticeva.com';
const DEFAULT_FROM_NAME = 'Ginekološka ordinacija Palmotićeva';
const PORTAL_BASE_URL = (
  process.env.NEXT_PUBLIC_PORTAL_URL ||
  process.env.NEXT_PUBLIC_SITE_URL ||
  'https://ginekologija.palmoticeva.com'
)
  .trim()
  .replace(/\/+$/, '');

const CLINIC_LOGO_URL = 'https://www.palmoticeva.com/GmailSignature/london/imgs/logo-london-mark.png';
const ICON_IG_URL = 'https://www.palmoticeva.com/GmailSignature/london/imgs/icon-ig.png';
const ICON_FB_URL = 'https://www.palmoticeva.com/GmailSignature/london/imgs/icon-fb.png';
const ICON_YT_URL = 'https://www.palmoticeva.com/GmailSignature/london/imgs/icon-yt.png';

const SIGN_OFF_LINE_RE =
  /^(srdačan\s+pozdrav|srdačno|srdačni\s+pozdravi|s\s+poštovanjem|lep\s+pozdrav|topli\s+pozdravi|pozdrav|срдачан\s+поздрав|срдачно|с\s+поштовањем|warm\s+regards|best\s+regards|kind\s+regards|с\s+уважением)[,!.\s]*$/i;

const GREETING_LINE_RE =
  /^(poštovan[ai]?|поштован[аи]?|dear|уважаемая|draga|драга)\b/i;

const ATTACHMENT_BOILERPLATE_RE =
  /^(u\s+prilogu(\s+ove\s+poruke)?\s+(vam\s+)?(dostavljamo|šaljemo)\s+.*pdf.*|у\s+прилогу(\s+ове\s+поруке)?\s+(вам\s+)?(достављамо|шаљемо)\s+.*pdf.*)\.?$/i;

export function getResultsSmtpUser(): string {
  return (process.env.RESULTS_SMTP_USER || DEFAULT_SMTP_USER).trim();
}

export function isResultsMailerConfigured(): boolean {
  const pass = (process.env.RESULTS_SMTP_PASS || '').replace(/\s+/g, '');
  return pass.length >= 8;
}

function escapeHtml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function stripHeaderBreaks(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function formatEmailNoAutoLink(email: string): string {
  return escapeHtml(email)
    .replace(/@/g, '&#8203;@&#8203;')
    .replace(/\./g, '&#8203;.');
}

function stripTrailingSignature(rawText: string): string {
  const normalized = String(rawText || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return '';
  const lines = normalized.split('\n');
  const searchStart = Math.max(0, lines.length - 10);
  for (let i = lines.length - 1; i >= searchStart; i--) {
    const trimmed = lines[i].trim();
    if (SIGN_OFF_LINE_RE.test(trimmed)) {
      const tailLines = lines
        .slice(i + 1)
        .map((l) => l.trim())
        .filter(Boolean);
      if (tailLines.length <= 5 && tailLines.every((l) => l.length <= 95)) {
        return lines.slice(0, i).join('\n').trim();
      }
    }
  }
  return normalized;
}

function stripBulletPrefix(line: string): string {
  return line.replace(/^[•·\-–—*]\s+/, '').trim();
}

function classifySectionHeading(
  line: string
): 'therapy' | 'recommendations' | 'note' | 'opinion' | null {
  const cleaned = line.trim().replace(/:$/, '').toLowerCase();
  if (
    cleaned === 'propisana terapija' ||
    cleaned === 'terapija' ||
    cleaned === 'прописана терапија' ||
    cleaned === 'prescribed therapy' ||
    cleaned === 'назначенная терапия'
  ) {
    return 'therapy';
  }
  if (
    cleaned === 'preporuke' ||
    cleaned === 'opšte preporuke' ||
    cleaned === 'препоруке' ||
    cleaned === 'опште препоруке' ||
    cleaned === 'recommendations' ||
    cleaned === 'general recommendations' ||
    cleaned === 'рекомендации' ||
    cleaned === 'общие рекомендации'
  ) {
    return 'recommendations';
  }
  if (
    cleaned === 'dodatna napomena' ||
    cleaned === 'dodatna napomena lekara' ||
    cleaned === 'napomena' ||
    cleaned === 'додатна напомена' ||
    cleaned === 'additional note' ||
    cleaned === 'дополнительная заметка'
  ) {
    return 'note';
  }
  if (
    cleaned === 'mišljenje i preporuka lekara' ||
    cleaned === 'мишљење и препорука лекара'
  ) {
    return 'opinion';
  }
  return null;
}

function parseClinicalEmailBody(
  rawBody: string,
  hasAttachments: boolean
): { greeting: string | null; blocks: ClinicalSectionBlock[] } {
  let normalized = String(rawBody || '').replace(/\r\n/g, '\n').trim();

  let followUpBlock: { lines: string[]; eventUrl?: string } | null = null;
  const calMatch = normalized.match(/\n*-{3,}\n(Zakazan je kontrolni pregled:[\s\S]*)$/i);
  if (calMatch && typeof calMatch.index === 'number') {
    const calLines = calMatch[1]
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    let eventUrl: string | undefined;
    const displayLines: string[] = [];
    for (const cl of calLines.slice(1)) {
      const urlMatch = cl.match(/https?:\/\/\S+/);
      if (urlMatch) {
        eventUrl = urlMatch[0];
      } else {
        displayLines.push(cl);
      }
    }
    if (displayLines.length > 0 || eventUrl) {
      followUpBlock = { lines: displayLines, eventUrl };
    }
    normalized = normalized.slice(0, calMatch.index).trim();
  }

  const strippedMain = stripTrailingSignature(normalized);
  const lines = strippedMain.split('\n');
  let idx = 0;
  let greeting: string | null = null;

  while (idx < lines.length && !lines[idx].trim()) idx++;
  if (idx < lines.length) {
    const first = lines[idx].trim();
    if (GREETING_LINE_RE.test(first) && first.length <= 70) {
      greeting = first;
      idx++;
    }
  }

  const blocks: ClinicalSectionBlock[] = [];
  let activeSection: 'therapy' | 'recommendations' | 'note' | null = null;
  let sectionBuffer: string[] = [];
  let paragraphBuffer: string[] = [];

  const flushParagraph = () => {
    if (paragraphBuffer.length === 0) return;
    const text = paragraphBuffer.join('\n').trim();
    paragraphBuffer = [];
    if (!text) return;
    if (hasAttachments && ATTACHMENT_BOILERPLATE_RE.test(text)) {
      return;
    }
    blocks.push({ type: 'paragraph', text });
  };

  const flushSection = () => {
    if (!activeSection) return;
    const cleanedItems = sectionBuffer.map((l) => l.trim()).filter(Boolean);
    if (cleanedItems.length > 0) {
      if (activeSection === 'therapy') {
        blocks.push({ type: 'therapy', items: cleanedItems.map(stripBulletPrefix) });
      } else if (activeSection === 'recommendations') {
        blocks.push({ type: 'recommendations', items: cleanedItems.map(stripBulletPrefix) });
      } else {
        blocks.push({ type: 'note', lines: cleanedItems });
      }
    }
    activeSection = null;
    sectionBuffer = [];
  };

  for (; idx < lines.length; idx++) {
    const trimmed = lines[idx].trim();
    if (!trimmed) {
      flushParagraph();
      flushSection();
      continue;
    }

    const headingKind = classifySectionHeading(trimmed);
    if (headingKind) {
      flushParagraph();
      flushSection();
      if (headingKind !== 'opinion') {
        activeSection = headingKind;
      }
      continue;
    }

    if (activeSection) {
      sectionBuffer.push(trimmed);
    } else {
      paragraphBuffer.push(trimmed);
    }
  }

  flushParagraph();
  flushSection();

  if (followUpBlock) {
    blocks.push({
      type: 'followup',
      lines: followUpBlock.lines,
      eventUrl: followUpBlock.eventUrl,
    });
  }

  return { greeting, blocks };
}

function getLocalizedLabels(
  language: ResultsEmailLanguage,
  firstName: string | null,
  pluralFiles: boolean
) {
  if (language === 'en') {
    return {
      htmlLang: 'en',
      subject: pluralFiles
        ? 'Your medical reports are ready · Palmotićeva Clinic'
        : 'Your medical report is ready · Palmotićeva Clinic',
      greeting: firstName ? `Dear ${firstName},` : 'Dear Patient,',
      defaultIntro: pluralFiles
        ? 'Please find the original PDF medical reports from Palmotićeva Gynecology Clinic attached.'
        : 'Please find the original PDF medical report from Palmotićeva Gynecology Clinic attached.',
      clinicTitle: 'Palmotićeva Gynecology Clinic',
      headerSubtitle: 'BELGRADE · SINCE 1998 · MEDICAL REPORT',
      therapyHeading: 'PRESCRIBED THERAPY',
      recsHeading: 'RECOMMENDATIONS',
      noteHeading: 'ADDITIONAL NOTE',
      followUpHeading: 'SCHEDULED FOLLOW-UP',
      addToCalendar: 'Add to calendar →',
      attachedHeading: pluralFiles ? 'ATTACHED DOCUMENTS' : 'ATTACHED DOCUMENT',
      attachedSubtitle: pluralFiles
        ? 'The original PDF medical reports are attached to this email.'
        : 'The original PDF medical report is attached to this email.',
      signOffDefault: 'Warm regards,',
      portalSubtitle: 'Your personal gynecology portal',
      portalHeadline: 'All your reports, therapies, and cycle calendar in one place',
      bullet1Title: 'PDF archive & therapies',
      bullet1Desc: 'all clinic reports and recommendations always at hand',
      bullet2Title: 'Menstrual calendar & PAP reminder',
      bullet2Desc: 'smart cycle tracking and annual checkup alerts',
      bullet3Title: 'Quick appointment booking',
      bullet3Desc: 'schedule your visit in one click, without waiting',
      verifyPre: (safeEmailHtml: string) =>
        `Sign in with your Google account using ${safeEmailHtml} and your profile will be automatically verified.`,
      verifyExisting: (safeEmailHtml: string) =>
        `Your reports and recommendations are saved to your profile (${safeEmailHtml}) under My Results.`,
      ctaLabel: 'Open My Results in Palm +',
      legalFooter:
        'Palmotićeva Gynecology Clinic · Palmotićeva 33, Belgrade · This message contains confidential medical information intended solely for the recipient.',
      plainBookOnline: 'Online booking: https://www.palmoticeva.com/zakazivanje',
      plainPalmTitle: 'Palm + · Your personal gynecology portal',
      plainVerify: (email: string) =>
        `Sign in with Google using ${email} for automatic profile verification.`,
    };
  }

  if (language === 'ru') {
    return {
      htmlLang: 'ru',
      subject: pluralFiles
        ? 'Медицинские анализы готовы · Клиника «Палмотичева»'
        : 'Медицинский анализ готов · Клиника «Палмотичева»',
      greeting: firstName ? `Уважаемая ${firstName},` : 'Уважаемая пациентка,',
      defaultIntro: pluralFiles
        ? 'Во вложении направляем оригинальные PDF-результаты анализов из гинекологической клиники «Палмотичева».'
        : 'Во вложении направляем оригинальный PDF-результат анализа из гинекологической клиники «Палмотичева».',
      clinicTitle: 'Гинекологическая клиника «Палмотичева»',
      headerSubtitle: 'БЕЛГРАД · С 1998 Г. · МЕДИЦИНСКОЕ ЗАКЛЮЧЕНИЕ',
      therapyHeading: 'НАЗНАЧЕННАЯ ТЕРАПИЯ',
      recsHeading: 'РЕКОМЕНДАЦИИ',
      noteHeading: 'ДОПОЛНИТЕЛЬНАЯ ЗАМЕТКА',
      followUpHeading: 'КОНТРОЛЬНЫЙ ПРИЕМ',
      addToCalendar: 'Добавить в календарь →',
      attachedHeading: pluralFiles ? 'ПРИКРЕПЛЕННЫЕ ДОКУМЕНТЫ' : 'ПРИКРЕПЛЕННЫЙ ДОКУМЕНТ',
      attachedSubtitle: pluralFiles
        ? 'Оригинальные PDF-результаты прикреплены к этому письму.'
        : 'Оригинальный PDF-результат прикреплен к этому письму.',
      signOffDefault: 'С уважением,',
      portalSubtitle: 'Ваш личный гинекологический портал',
      portalHeadline: 'Все анализы, назначения и календарь цикла в одном месте',
      bullet1Title: 'Архив PDF и назначения',
      bullet1Desc: 'все результаты и рекомендации клиники всегда под рукой',
      bullet2Title: 'Менструальный календарь и ПАП-напоминание',
      bullet2Desc: 'удобный контроль цикла и плановых осмотров',
      bullet3Title: 'Быстрая запись',
      bullet3Desc: 'запись на прием в один клик без ожидания',
      verifyPre: (safeEmailHtml: string) =>
        `Войдите через Google с адресом ${safeEmailHtml}, и профиль будет автоматически верифицирован.`,
      verifyExisting: (safeEmailHtml: string) =>
        `Результаты и рекомендации сохранены в вашем профиле (${safeEmailHtml}) в разделе «Мои анализы».`,
      ctaLabel: 'Открыть «Мои анализы» в Palm +',
      legalFooter:
        'Гинекологическая клиника «Палмотичева» · Палмотичева 33, Белград · Это письмо содержит конфиденциальные медицинские данные, предназначенные исключительно для получателя.',
      plainBookOnline: 'Онлайн-запись: https://www.palmoticeva.com/zakazivanje',
      plainPalmTitle: 'Palm + · Ваш личный гинекологический портал',
      plainVerify: (email: string) =>
        `Войдите через Google с адресом ${email} — профиль верифицируется автоматически.`,
    };
  }

  if (language === 'se') {
    return {
      htmlLang: 'sr',
      subject: pluralFiles
        ? 'Медицински налази су спремни · Ординација Палмотићева'
        : 'Медицински налаз је спреман · Ординација Палмотићева',
      greeting: firstName ? `Поштована ${firstName},` : 'Поштована,',
      defaultIntro: pluralFiles
        ? 'У прилогу достављамо оригиналне PDF налазе из гинеколошке ординације Палмотићева.'
        : 'У прилогу достављамо оригинални PDF налаз из гинеколошке ординације Палмотићева.',
      clinicTitle: 'Гинеколошка ординација Палмотићева',
      headerSubtitle: 'БЕОГРАД · ОД 1998. · МЕДИЦИНСКИ НАЛАЗ',
      therapyHeading: 'ПРОПИСАНА ТЕРАПИЈА',
      recsHeading: 'ПРЕПОРУКЕ',
      noteHeading: 'ДОДАТНА НАПОМЕНА',
      followUpHeading: 'ЗАКАЗАНА КОНТРОЛА',
      addToCalendar: 'Додајте у свој календар →',
      attachedHeading: 'ПРИЛОЖЕНА ДОКУМЕНТАЦИЈА',
      attachedSubtitle: pluralFiles
        ? 'У прилогу достављамо оригиналне PDF налазе.'
        : 'У прилогу достављамо оригинални PDF налаз.',
      signOffDefault: 'Срдачно,',
      portalSubtitle: 'Ваш лични гинеколошки портал',
      portalHeadline: 'Сви Ваши налази, терапије и календар на једном месту',
      bullet1Title: 'PDF архива и терапије',
      bullet1Desc: 'сви налази и препоруке ординације увек при руци',
      bullet2Title: 'Менструални календар и ПАПА подсетник',
      bullet2Desc: 'паметно праћење циклуса и контрола',
      bullet3Title: 'Брзо заказивање',
      bullet3Desc: 'термин без чекања, једним кликом',
      verifyPre: (safeEmailHtml: string) =>
        `Пријавите се Google налогом са адресом ${safeEmailHtml} и профил се аутоматски верификује.`,
      verifyExisting: (safeEmailHtml: string) =>
        `Налаз и препоруке су сачувани на Вашем профилу (${safeEmailHtml}) у секцији Моји налази.`,
      ctaLabel: 'Отвори Моје налазе у Palm +',
      legalFooter:
        'Гинеколошка ординација Палмотићева · Палмотићева 33, Београд · Ова порука садржи поверљиве медицинске податке намењене искључиво примаоцу.',
      plainBookOnline: 'Онлајн заказивање: https://www.palmoticeva.com/zakazivanje',
      plainPalmTitle: 'Palm + · Ваш лични гинеколошки портал',
      plainVerify: (email: string) =>
        `Пријавите се Google налогом са адресом ${email} и профил се аутоматски верификује.`,
    };
  }

  return {
    htmlLang: 'sr',
    subject: pluralFiles
      ? 'Medicinski nalazi su spremni · Ordinacija Palmotićeva'
      : 'Medicinski nalaz je spreman · Ordinacija Palmotićeva',
    greeting: firstName ? `Poštovana ${firstName},` : 'Poštovana,',
    defaultIntro: pluralFiles
      ? 'U prilogu dostavljamo originalne PDF nalaze iz ginekološke ordinacije Palmotićeva.'
      : 'U prilogu dostavljamo originalni PDF nalaz iz ginekološke ordinacije Palmotićeva.',
    clinicTitle: 'Ginekološka ordinacija Palmotićeva',
    headerSubtitle: 'BEOGRAD · OD 1998. · MEDICINSKI NALAZ',
    therapyHeading: 'PROPISANA TERAPIJA',
    recsHeading: 'PREPORUKE',
    noteHeading: 'DODATNA NAPOMENA',
    followUpHeading: 'ZAKAZANA KONTROLA',
    addToCalendar: 'Dodajte u svoj kalendar →',
    attachedHeading: 'PRILOŽENA DOKUMENTACIJA',
    attachedSubtitle: pluralFiles
      ? 'U prilogu dostavljamo originalne PDF nalaze.'
      : 'U prilogu dostavljamo originalni PDF nalaz.',
    signOffDefault: 'Srdačno,',
    portalSubtitle: 'Vaš lični ginekološki portal',
    portalHeadline: 'Svi Vaši nalazi, terapije i kalendar na jednom mestu',
    bullet1Title: 'PDF arhiva i terapije',
    bullet1Desc: 'svi nalazi i preporuke ordinacije uvek pri ruci',
    bullet2Title: 'Menstrualni kalendar i PAPA podsetnik',
    bullet2Desc: 'pametno praćenje ciklusa i kontrola',
    bullet3Title: 'Brzo zakazivanje',
    bullet3Desc: 'termin bez čekanja, jednim klikom',
    verifyPre: (safeEmailHtml: string) =>
      `Prijavite se Google nalogom sa adresom ${safeEmailHtml} i profil se automatski verifikuje.`,
    verifyExisting: (safeEmailHtml: string) =>
      `Nalaz i preporuke su sačuvani na Vašem profilu (${safeEmailHtml}) u sekciji Moji nalazi.`,
    ctaLabel: 'Otvori Moje nalaze u Palm +',
    legalFooter:
      'Ginekološka ordinacija Palmotićeva · Palmotićeva 33, Beograd · Ova poruka sadrži poverljive medicinske podatke namenjene isključivo primaocu.',
    plainBookOnline: 'Online zakazivanje: https://www.palmoticeva.com/zakazivanje',
    plainPalmTitle: 'Palm + · Vaš lični ginekološki portal',
    plainVerify: (email: string) =>
      `Prijavite se Google nalogom sa adresom ${email} i profil se automatski verifikuje.`,
  };
}

function buildOfficialClinicSignatureHtml(params?: {
  signOff?: string;
  doctorSignatureName?: string;
}): string {
  const signOff = (params?.signOff || 'Srdačno,').trim();
  const doctorLine = (params?.doctorSignatureName || '').trim();
  return `<div style="margin-top:24px;padding-top:20px;border-top:1px solid #E2E8F0;">
  <p style="color:#1A2B3C;margin:0 0 ${doctorLine ? '4px' : '14px'} 0;font-size:13.5px;line-height:1.4;">${escapeHtml(signOff)}</p>
  ${
    doctorLine
      ? `<p style="color:#002C51;margin:0 0 14px 0;font-size:13.5px;font-weight:700;line-height:1.4;">${escapeHtml(doctorLine)}</p>`
      : ''
  }
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="color:#1A2B3C;border-collapse:collapse;max-width:460px;width:100%;">
    <tbody>
      <tr>
        <td valign="middle" width="56" style="padding:2px 16px 2px 0;width:56px;">
          <a href="https://www.palmoticeva.com/" style="text-decoration:none;border:0;" target="_blank" rel="noopener noreferrer">
            <img src="${CLINIC_LOGO_URL}" alt="Palmotićeva" width="54" height="54" border="0" style="display:block;width:54px;height:54px;border-radius:12px;border:0;" />
          </a>
        </td>
        <td valign="top" style="border-left:3px solid #00A3AD;padding:2px 0 2px 16px;">
          <p style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:16px;line-height:20px;font-weight:700;color:#002C51;">Ginekološka ordinacija Palmotićeva</p>
          <p style="margin:2px 0 7px 0;font-size:11px;line-height:15px;font-weight:700;color:#007A82;letter-spacing:0.6px;text-transform:uppercase;">Beograd · Od 1998.</p>
          <p style="margin:0 0 2px 0;font-size:12px;line-height:17px;color:#334155;">
            <a href="tel:+381113226040" style="color:#334155;text-decoration:none;white-space:nowrap;" target="_blank">+381 11 322 60 40</a>&nbsp;<span style="color:#94A3B8;">&nbsp;·&nbsp;</span>&nbsp;<a href="tel:+381693226040" style="color:#334155;text-decoration:none;white-space:nowrap;" target="_blank">+381 69 322 60 40</a>
          </p>
          <p style="margin:0;font-size:12px;line-height:17px;color:#4A5B6D;">
            Palmotićeva 33, Beograd&nbsp;<span style="color:#94A3B8;">&nbsp;·&nbsp;</span>&nbsp;<a href="https://www.palmoticeva.com/" style="color:#002C51;font-weight:700;text-decoration:none;" target="_blank" rel="noopener noreferrer">www.palmoticeva.com</a>
          </p>
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;margin-top:8px;border-top:1px solid #E2E8F0;width:100%;max-width:300px;">
            <tbody>
              <tr>
                <td valign="middle" style="padding-top:7px;padding-right:12px;white-space:nowrap;">
                  <a href="https://www.palmoticeva.com/zakazivanje" style="font-size:11.5px;font-weight:700;color:#007A82;text-decoration:none;" target="_blank" rel="noopener noreferrer">Zakažite termin online &rarr;</a>
                </td>
                <td valign="middle" align="right" style="padding-top:7px;white-space:nowrap;">
                  <a href="https://www.instagram.com/palmoticeva/" style="text-decoration:none;margin-right:4px;" target="_blank" rel="noopener noreferrer"><img src="${ICON_IG_URL}" alt="Instagram" width="20" height="20" border="0" style="display:inline-block;vertical-align:middle;width:20px;height:20px;border:0;" /></a><a href="https://www.facebook.com/palmoticeva" style="text-decoration:none;margin-right:4px;" target="_blank" rel="noopener noreferrer"><img src="${ICON_FB_URL}" alt="Facebook" width="20" height="20" border="0" style="display:inline-block;vertical-align:middle;width:20px;height:20px;border:0;" /></a><a href="https://www.youtube.com/channel/UCiuvxD_5dSyrkCIZlvpN2iQ" style="text-decoration:none;" target="_blank" rel="noopener noreferrer"><img src="${ICON_YT_URL}" alt="YouTube" width="20" height="20" border="0" style="display:inline-block;vertical-align:middle;width:20px;height:20px;border:0;" /></a>
                </td>
              </tr>
            </tbody>
          </table>
        </td>
      </tr>
    </tbody>
  </table>
</div>`;
}

function renderTherapyItemHtml(item: string): string {
  const dashIdx = item.indexOf(' — ');
  if (dashIdx > 0) {
    const medName = item.slice(0, dashIdx).trim();
    const dosage = item.slice(dashIdx + 3).trim();
    return `<strong style="color:#003561;font-weight:700;">${escapeHtml(medName)}</strong><span style="color:#334155;"> — ${escapeHtml(dosage)}</span>`;
  }
  return `<strong style="color:#003561;font-weight:600;">${escapeHtml(item)}</strong>`;
}

function renderClinicalBlocksHtml(
  blocks: ClinicalSectionBlock[],
  labels: ReturnType<typeof getLocalizedLabels>
): string {
  return blocks
    .map((block) => {
      if (block.type === 'paragraph') {
        const html = escapeHtml(block.text).replace(/\n/g, '<br />');
        return `<p style="margin:0 0 14px 0;font-size:15px;line-height:1.65;color:#1E293B;">${html}</p>`;
      }

      if (block.type === 'therapy') {
        const rows = block.items
          .map(
            (item) => `<tr>
              <td width="16" valign="top" style="width:16px;padding:4px 8px 4px 0;color:#D49B1A;font-size:10px;line-height:1.6;">&#9679;</td>
              <td valign="top" style="padding:3px 0;font-size:14.5px;line-height:1.55;color:#1E293B;">${renderTherapyItemHtml(item)}</td>
            </tr>`
          )
          .join('');
        return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0;border-collapse:separate;border-spacing:0;background-color:#FFFBEB;border:1px solid #F5DF98;border-left:4px solid #F2C94C;border-radius:10px;">
          <tr>
            <td style="padding:14px 18px;">
              <div style="font-size:11px;font-weight:700;letter-spacing:0.9px;text-transform:uppercase;color:#003561;margin:0 0 8px 0;">${escapeHtml(labels.therapyHeading)}</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
                ${rows}
              </table>
            </td>
          </tr>
        </table>`;
      }

      if (block.type === 'recommendations') {
        const rows = block.items
          .map(
            (item) => `<tr>
              <td width="18" valign="top" style="width:18px;padding:3px 8px 3px 0;color:#00A3AD;font-size:13px;font-weight:700;line-height:1.55;">&#10003;</td>
              <td valign="top" style="padding:3px 0;font-size:14px;line-height:1.55;color:#1E293B;">${escapeHtml(item)}</td>
            </tr>`
          )
          .join('');
        return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0;border-collapse:separate;border-spacing:0;background-color:#F0F7FA;border:1px solid #CFE3EC;border-left:4px solid #00A3AD;border-radius:10px;">
          <tr>
            <td style="padding:14px 18px;">
              <div style="font-size:11px;font-weight:700;letter-spacing:0.9px;text-transform:uppercase;color:#006B73;margin:0 0 8px 0;">${escapeHtml(labels.recsHeading)}</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
                ${rows}
              </table>
            </td>
          </tr>
        </table>`;
      }

      if (block.type === 'note') {
        const noteHtml = block.lines.map((l) => escapeHtml(l)).join('<br />');
        return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0;border-collapse:separate;border-spacing:0;background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;">
          <tr>
            <td style="padding:12px 16px;">
              <div style="font-size:11px;font-weight:700;letter-spacing:0.9px;text-transform:uppercase;color:#475569;margin:0 0 6px 0;">${escapeHtml(labels.noteHeading)}</div>
              <div style="font-size:14px;line-height:1.6;color:#334155;">${noteHtml}</div>
            </td>
          </tr>
        </table>`;
      }

      const linesHtml = block.lines.map((l) => escapeHtml(l)).join('<br />');
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0;border-collapse:separate;border-spacing:0;background-color:#F0F7FA;border:1px solid #CFE3EC;border-radius:10px;">
        <tr>
          <td style="padding:12px 16px;">
            <div style="font-size:11px;font-weight:700;letter-spacing:0.9px;text-transform:uppercase;color:#003561;margin:0 0 6px 0;">${escapeHtml(labels.followUpHeading)}</div>
            ${linesHtml ? `<div style="font-size:14px;line-height:1.55;color:#1E293B;">${linesHtml}</div>` : ''}
            ${
              block.eventUrl
                ? `<div style="margin-top:8px;"><a href="${escapeHtml(block.eventUrl)}" target="_blank" rel="noopener noreferrer" style="font-size:13px;font-weight:700;color:#007A82;text-decoration:none;">${escapeHtml(labels.addToCalendar)}</a></div>`
                : ''
            }
          </td>
        </tr>
      </table>`;
    })
    .join('');
}

export function buildResultsEmailContent(params: {
  recipientEmail: string;
  patientName?: string | null;
  language: ResultsEmailLanguage;
  fileNames: string[];
  isPreRegistered: boolean;
  approvedNote?: ResultsEmailApprovedNote | null;
  plainBody?: string;
  signatureDoctorName?: string;
}): { subject: string; html: string; text: string; portalResultsUrl: string } {
  const langSegment: ResultsEmailLanguage = ['se-lat', 'se', 'en', 'ru'].includes(params.language)
    ? params.language
    : 'se-lat';
  const cleanName = params.patientName ? stripHeaderBreaks(params.patientName) : '';
  const firstName = cleanName ? cleanName.split(/\s+/)[0] : null;
  const portalResultsUrl = `${PORTAL_BASE_URL}/${langSegment}/my-profile/results`;
  const pluralFiles = params.fileNames.length > 1;
  const labels = getLocalizedLabels(langSegment, firstName, pluralFiles);

  let greeting: string = labels.greeting;
  let blocks: ClinicalSectionBlock[] = [];

  if (params.plainBody && params.plainBody.trim()) {
    const parsed = parseClinicalEmailBody(params.plainBody, params.fileNames.length > 0);
    if (parsed.greeting) greeting = parsed.greeting;
    blocks = parsed.blocks;
  } else {
    const note = params.approvedNote || null;
    if (note?.approvedSummary && note.approvedSummary.trim()) {
      const cleanedSummary = stripTrailingSignature(note.approvedSummary);
      for (const para of cleanedSummary.split(/\n{2,}/)) {
        const trimmed = para.trim();
        if (trimmed) blocks.push({ type: 'paragraph', text: trimmed });
      }
    } else {
      blocks.push({ type: 'paragraph', text: labels.defaultIntro });
    }

    if (Array.isArray(note?.medications) && note.medications.length > 0) {
      const medItems = note.medications
        .map((m) => {
          if (typeof m === 'string') return m.trim();
          if (m && typeof m === 'object' && m.name) {
            return m.dosage ? `${m.name.trim()} — ${m.dosage.trim()}` : m.name.trim();
          }
          return '';
        })
        .filter(Boolean);
      if (medItems.length > 0) {
        blocks.push({ type: 'therapy', items: medItems });
      }
    }

    if (Array.isArray(note?.recommendations) && note.recommendations.length > 0) {
      const recItems = note.recommendations.map((r) => String(r || '').trim()).filter(Boolean);
      if (recItems.length > 0) {
        blocks.push({ type: 'recommendations', items: recItems });
      }
    }

    if (note?.doctorNote && note.doctorNote.trim()) {
      const noteLines = note.doctorNote
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      if (noteLines.length > 0) {
        blocks.push({ type: 'note', lines: noteLines });
      }
    }

    if (note?.followUpDate && note.followUpDate.trim()) {
      blocks.push({ type: 'followup', lines: [note.followUpDate.trim()] });
    }
  }

  const bodyBlocksHtml = renderClinicalBlocksHtml(blocks, labels);

  const filesRowsHtml = params.fileNames
    .map(
      (name, idx) => `<tr>
        <td width="44" valign="middle" style="width:44px;padding:${idx === 0 ? '0' : '7px'} 10px 0 0;">
          <span style="display:inline-block;background-color:#003561;color:#F2C94C;font-size:10px;font-weight:700;letter-spacing:0.7px;padding:4px 8px;border-radius:6px;line-height:1;">PDF</span>
        </td>
        <td valign="middle" style="padding:${idx === 0 ? '0' : '7px'} 0 0 0;font-size:13.5px;font-weight:600;color:#003561;word-break:break-word;line-height:1.4;">
          ${escapeHtml(name)}
        </td>
      </tr>`
    )
    .join('');

  const attachmentsCardHtml =
    params.fileNames.length > 0
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0 0 0;border-collapse:separate;border-spacing:0;background-color:#F8FAFC;border:1px solid #DCE6F0;border-radius:12px;">
          <tr>
            <td style="padding:14px 16px;">
              <div style="font-size:11px;font-weight:700;letter-spacing:0.9px;text-transform:uppercase;color:#64748B;margin:0 0 10px 0;">${escapeHtml(labels.attachedHeading)}</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
                ${filesRowsHtml}
              </table>
              <div style="font-size:12.5px;color:#64748B;line-height:1.5;margin-top:10px;">
                ${escapeHtml(labels.attachedSubtitle)}
              </div>
            </td>
          </tr>
        </table>`
      : '';

  const signatureHtml = buildOfficialClinicSignatureHtml({
    signOff: labels.signOffDefault,
    doctorSignatureName: params.signatureDoctorName || '',
  });

  const safeEmailSpan = `<span style="color:#F2C94C;font-weight:700;text-decoration:none;">${formatEmailNoAutoLink(params.recipientEmail)}</span>`;
  const verifyCopyHtml = params.isPreRegistered
    ? labels.verifyPre(safeEmailSpan)
    : labels.verifyExisting(safeEmailSpan);

  const html = `<!DOCTYPE html>
<html lang="${labels.htmlLang}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <meta name="color-scheme" content="light only" />
  <title>${escapeHtml(labels.subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#EEF3F8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1E293B;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#EEF3F8" style="background-color:#EEF3F8;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:620px;border-collapse:collapse;">
          <tr>
            <td>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#FFFFFF" style="width:100%;background-color:#FFFFFF;border:1px solid #DCE6F0;border-radius:16px;border-collapse:separate;border-spacing:0;overflow:hidden;">
                <!-- LUXURY LONDON NAVY HEADER -->
                <tr>
                  <td bgcolor="#003561" style="background-color:#003561;padding:22px 28px;border-bottom:3px solid #F2C94C;border-top-left-radius:15px;border-top-right-radius:15px;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;">
                      <tr>
                        <td width="46" valign="middle" style="width:46px;padding-right:14px;">
                          <img src="${CLINIC_LOGO_URL}" alt="Palmotićeva" width="44" height="44" border="0" style="display:block;width:44px;height:44px;border-radius:10px;border:1px solid rgba(255,255,255,0.22);" />
                        </td>
                        <td valign="middle" style="padding-right:10px;">
                          <div style="font-family:Georgia,'Times New Roman',serif;font-size:18px;line-height:22px;font-weight:700;color:#FFFFFF;letter-spacing:0.1px;">${escapeHtml(labels.clinicTitle)}</div>
                          <div style="font-size:10.5px;line-height:15px;font-weight:700;color:#F2C94C;letter-spacing:1.1px;text-transform:uppercase;margin-top:4px;">${escapeHtml(labels.headerSubtitle)}</div>
                        </td>
                        <td valign="middle" align="right" style="white-space:nowrap;">
                          <span style="display:inline-block;padding:5px 11px;border-radius:999px;background-color:#0F4574;border:1px solid #F2C94C;color:#F2C94C;font-size:11px;font-weight:700;letter-spacing:0.9px;line-height:1;">PALM +</span>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>

                <!-- STRUCTURED CLINICAL BODY + PDF CARD + OFFICIAL SIGNATURE -->
                <tr>
                  <td style="padding:28px 28px 24px 28px;">
                    <p style="margin:0 0 14px 0;font-family:Georgia,'Times New Roman',serif;font-size:18px;line-height:24px;font-weight:700;color:#003561;">${escapeHtml(greeting)}</p>
                    ${bodyBlocksHtml}
                    ${attachmentsCardHtml}
                    ${signatureHtml}
                  </td>
                </tr>

                <!-- REDESIGNED LONDON NAVY PALM + CTA CARD -->
                <tr>
                  <td style="padding:0 28px 28px 28px;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#003561" style="width:100%;background-color:#003561;border-radius:14px;border-collapse:separate;border-spacing:0;overflow:hidden;">
                      <tr>
                        <td height="3" bgcolor="#00A3AD" style="height:3px;font-size:0;line-height:0;background-color:#00A3AD;background-image:linear-gradient(90deg,#00A3AD 0%,#F2C94C 100%);">&nbsp;</td>
                      </tr>
                      <tr>
                        <td style="padding:24px;color:#FFFFFF;">
                          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;margin-bottom:14px;">
                            <tr>
                              <td width="38" valign="middle" style="width:38px;padding-right:12px;">
                                <img src="${CLINIC_LOGO_URL}" alt="Palm +" width="36" height="36" border="0" style="display:block;width:36px;height:36px;border-radius:9px;border:1px solid rgba(255,255,255,0.22);" />
                              </td>
                              <td valign="middle">
                                <div style="font-family:Georgia,'Times New Roman',serif;font-size:19px;line-height:22px;font-weight:700;color:#FFFFFF;">Palm <span style="color:#F2C94C;">+</span></div>
                                <div style="font-size:11.5px;line-height:15px;color:#A9C7E0;margin-top:2px;">${escapeHtml(labels.portalSubtitle)}</div>
                              </td>
                            </tr>
                          </table>

                          <div style="font-family:Georgia,'Times New Roman',serif;font-size:17px;line-height:23px;font-weight:700;color:#FFFFFF;margin:0 0 14px 0;">
                            ${escapeHtml(labels.portalHeadline)}
                          </div>

                          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;margin:0 0 16px 0;">
                            <tr>
                              <td width="16" valign="top" style="width:16px;padding:4px 8px 5px 0;color:#F2C94C;font-size:10px;line-height:1.5;">&#9679;</td>
                              <td valign="top" style="padding:2px 0 6px 0;font-size:13.5px;line-height:1.5;color:#DCEAF6;">
                                <strong style="color:#FFFFFF;">${escapeHtml(labels.bullet1Title)}</strong> — ${escapeHtml(labels.bullet1Desc)}
                              </td>
                            </tr>
                            <tr>
                              <td width="16" valign="top" style="width:16px;padding:4px 8px 5px 0;color:#00A3AD;font-size:10px;line-height:1.5;">&#9679;</td>
                              <td valign="top" style="padding:2px 0 6px 0;font-size:13.5px;line-height:1.5;color:#DCEAF6;">
                                <strong style="color:#FFFFFF;">${escapeHtml(labels.bullet2Title)}</strong> — ${escapeHtml(labels.bullet2Desc)}
                              </td>
                            </tr>
                            <tr>
                              <td width="16" valign="top" style="width:16px;padding:4px 8px 0 0;color:#F2C94C;font-size:10px;line-height:1.5;">&#9679;</td>
                              <td valign="top" style="padding:2px 0 0 0;font-size:13.5px;line-height:1.5;color:#DCEAF6;">
                                <strong style="color:#FFFFFF;">${escapeHtml(labels.bullet3Title)}</strong> — ${escapeHtml(labels.bullet3Desc)}
                              </td>
                            </tr>
                          </table>

                          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:separate;border-spacing:0;margin:0 0 18px 0;background-color:#0D4573;background-color:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.16);border-radius:8px;">
                            <tr>
                              <td style="padding:10px 14px;font-size:13px;line-height:1.55;color:#E6F0F9;">
                                ${verifyCopyHtml}
                              </td>
                            </tr>
                          </table>

                          <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;">
                            <tr>
                              <td align="center" bgcolor="#F2C94C" style="background-color:#F2C94C;border-radius:10px;">
                                <a href="${escapeHtml(portalResultsUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 24px;font-size:14.5px;font-weight:700;color:#003561;text-decoration:none;border-radius:10px;line-height:1.2;">
                                  ${escapeHtml(labels.ctaLabel)} &rarr;
                                </a>
                              </td>
                            </tr>
                          </table>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- DISCREET 1-LINE LEGAL / PRIVACY FOOTER -->
          <tr>
            <td align="center" style="padding:16px 14px 4px 14px;font-size:11px;line-height:1.55;color:#64748B;">
              ${escapeHtml(labels.legalFooter)}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const plainLines: string[] = [greeting, ''];
  for (const b of blocks) {
    if (b.type === 'paragraph') {
      plainLines.push(b.text, '');
    } else if (b.type === 'therapy') {
      plainLines.push(`${labels.therapyHeading}:`, ...b.items.map((i) => `• ${i}`), '');
    } else if (b.type === 'recommendations') {
      plainLines.push(`${labels.recsHeading}:`, ...b.items.map((i) => `• ${i}`), '');
    } else if (b.type === 'note') {
      plainLines.push(`${labels.noteHeading}:`, ...b.lines, '');
    } else if (b.type === 'followup') {
      plainLines.push(`${labels.followUpHeading}:`, ...b.lines, ...(b.eventUrl ? [b.eventUrl] : []), '');
    }
  }
  if (params.fileNames.length > 0) {
    plainLines.push(labels.attachedHeading, ...params.fileNames.map((n) => `- ${n}`), '');
  }
  plainLines.push(
    labels.signOffDefault,
    ...(params.signatureDoctorName?.trim() ? [params.signatureDoctorName.trim()] : []),
    'Ginekološka ordinacija Palmotićeva',
    'Beograd · Od 1998.',
    'Tel: +381 11 322 60 40 · +381 69 322 60 40',
    'Palmotićeva 33, Beograd · www.palmoticeva.com',
    labels.plainBookOnline,
    '',
    '---',
    labels.plainPalmTitle,
    `${labels.ctaLabel}: ${portalResultsUrl}`,
    labels.plainVerify(params.recipientEmail)
  );

  return {
    subject: stripHeaderBreaks(labels.subject),
    html,
    text: plainLines.join('\n').trim(),
    portalResultsUrl,
  };
}

export async function sendResultsEmail(
  params: SendResultsEmailParams
): Promise<SendResultsEmailResult> {
  const smtpUser = getResultsSmtpUser();
  const smtpPass = (process.env.RESULTS_SMTP_PASS || '').replace(/\s+/g, '');

  if (!smtpPass || smtpPass.length < 8) {
    return {
      sent: false,
      status: 'not_configured',
      error: `Email pošiljalac (${smtpUser}) još nije povezan — nedostaje RESULTS_SMTP_PASS u Secret Manager-u.`,
    };
  }

  const recipientEmail = stripHeaderBreaks(params.to).toLowerCase();
  const fileNames = params.attachments.map((a) => a.filename);
  const { subject, html, text } = buildResultsEmailContent({
    recipientEmail,
    patientName: params.patientName,
    language: params.language,
    fileNames,
    isPreRegistered: params.isPreRegistered,
    approvedNote: params.approvedNote,
    plainBody: params.plainBody,
    signatureDoctorName: params.signatureDoctorName,
  });

  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: {
      user: smtpUser,
      pass: smtpPass,
    },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });

  try {
    const info = await transporter.sendMail({
      from: `"${process.env.RESULTS_SMTP_FROM_NAME || DEFAULT_FROM_NAME}" <${smtpUser}>`,
      to: recipientEmail,
      replyTo: smtpUser,
      subject,
      text,
      html,
      attachments: params.attachments.map((att) => ({
        filename: att.filename,
        content: att.content,
        contentType: 'application/pdf',
      })),
    });

    return {
      sent: true,
      status: 'sent',
      messageId: info.messageId,
    };
  } catch (err: any) {
    console.error('[results-mailer] SMTP send error:', err?.code || '', err?.message || err);
    return {
      sent: false,
      status: 'failed',
      error: err?.message || 'Slanje emaila preko Google Workspace SMTP servera nije uspelo.',
    };
  }
}
