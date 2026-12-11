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
const EMAIL_FONT_STACK =
  "'Outfit', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const GOOGLE_FONTS_OUTFIT_URL =
  'https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600;700&display=swap';
const PREHEADER_PADDING = '&zwnj;&nbsp;'.repeat(90);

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

function buildHiddenPreheaderHtml(text: string): string {
  return `<div style="display:none;font-size:1px;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;mso-hide:all;color:#EEF3F8;">${escapeHtml(text)}&nbsp;${PREHEADER_PADDING}</div>`;
}

function formatEmailNoAutoLink(email: string): string {
  return escapeHtml(email)
    .replace(/@/g, '&#8203;@&#8203;')
    .replace(/\./g, '&#8203;.');
}

function isGmailLikeEmail(email: string): boolean {
  return /@(gmail|googlemail)\.com$/i.test(String(email || '').trim());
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
      subject: 'Documentation — Palmotićeva',
      preheader: 'You have a new message from Palmotićeva Clinic. Open for details.',
      greeting: firstName ? `Dear ${firstName},` : 'Dear Patient,',
      defaultIntro: pluralFiles
        ? 'Please find the original PDF medical reports from Palmotićeva Gynecology Clinic attached.'
        : 'Please find the original PDF medical report from Palmotićeva Gynecology Clinic attached.',
      brandWordmark: 'PALMOTIĆEVA',
      headerSubtitle: 'GYNECOLOGY CLINIC · BELGRADE · SINCE 1998',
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
      portalHeadlineHtml:
        'All your reports and therapies in one place — Palm <span style="color:#F2C94C;font-weight:700;">+</span>',
      portalHeadlinePlain: 'All your reports and therapies in one place — Palm +',
      portalBodyGmail: (safeEmailHtml: string) =>
        `Your results and recommendations have been sent to your secure personal profile on <strong style="color:#FFFFFF;font-weight:600;">Palm <span style="color:#F2C94C;">+</span></strong>, where you can access them right now. Sign in with your Google account using ${safeEmailHtml} and your profile will be automatically verified as a Palmotićeva Clinic patient, with your reports immediately available under <strong style="color:#FFFFFF;font-weight:600;">My Results</strong> (along with a menstrual calendar and quick booking).`,
      portalBodyNonGmail: (safeEmailHtml: string) =>
        `Your results and recommendations have been sent to your secure personal profile on <strong style="color:#FFFFFF;font-weight:600;">Palm <span style="color:#F2C94C;">+</span></strong>, where you can access them right now. Simply sign in using an email link for ${safeEmailHtml} (or link this address with a code under <strong style="color:#FFFFFF;font-weight:600;">My Profile</strong> if you already use another Google account) — your profile is automatically verified and your reports are immediately available under <strong style="color:#FFFFFF;font-weight:600;">My Results</strong> (along with a menstrual calendar and quick booking).`,
      portalBodyExisting: (safeEmailHtml: string) =>
        `Your results and recommendations have been sent to your secure personal profile (${safeEmailHtml}) on <strong style="color:#FFFFFF;font-weight:600;">Palm <span style="color:#F2C94C;">+</span></strong>, where you can access them right now — your reports are immediately available under <strong style="color:#FFFFFF;font-weight:600;">My Results</strong> (along with a menstrual calendar and quick booking).`,
      plainPortalBodyGmail: (email: string) =>
        `Your results and recommendations have been sent to your secure personal profile on Palm +, where you can access them right now. Sign in with your Google account using ${email} and your profile will be automatically verified as a Palmotićeva Clinic patient, with your reports immediately available under My Results (along with a menstrual calendar and quick booking).`,
      plainPortalBodyNonGmail: (email: string) =>
        `Your results and recommendations have been sent to your secure personal profile on Palm +, where you can access them right now. Simply sign in using an email link for ${email} (or link this address with a code under My Profile if you already use another Google account) — your profile is automatically verified and your reports are immediately available under My Results (along with a menstrual calendar and quick booking).`,
      plainPortalBodyExisting: (email: string) =>
        `Your results and recommendations have been sent to your secure personal profile (${email}) on Palm +, where you can access them right now — your reports are immediately available under My Results (along with a menstrual calendar and quick booking).`,
      ctaLabel: 'Open My Results in Palm + in one click',
      legalFooter:
        'Palmotićeva Gynecology Clinic · Palmotićeva 33, Belgrade · This message contains confidential medical information intended solely for the recipient.',
      plainBookOnline: 'Online booking: https://www.palmoticeva.com/zakazivanje',
    };
  }

  if (language === 'ru') {
    return {
      htmlLang: 'ru',
      subject: 'Документация — Палмотичева',
      preheader: 'У вас новое сообщение из клиники «Палмотичева». Откройте для подробностей.',
      greeting: firstName ? `Уважаемая ${firstName},` : 'Уважаемая пациентка,',
      defaultIntro: pluralFiles
        ? 'Во вложении направляем оригинальные PDF-результаты анализов из гинекологической клиники «Палмотичева».'
        : 'Во вложении направляем оригинальный PDF-результат анализа из гинекологической клиники «Палмотичева».',
      brandWordmark: 'ПАЛМОТИЧЕВА',
      headerSubtitle: 'ГИНЕКОЛОГИЧЕСКАЯ КЛИНИКА · БЕЛГРАД · С 1998 Г.',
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
      portalHeadlineHtml:
        'Все Ваши анализы и назначения в одном месте — Palm <span style="color:#F2C94C;font-weight:700;">+</span>',
      portalHeadlinePlain: 'Все Ваши анализы и назначения в одном месте — Palm +',
      portalBodyGmail: (safeEmailHtml: string) =>
        `Результаты и рекомендации отправлены в Ваш защищенный личный профиль в <strong style="color:#FFFFFF;font-weight:600;">Palm <span style="color:#F2C94C;">+</span></strong>, и Вы можете открыть их уже сейчас. Войдите через Google с адресом ${safeEmailHtml} — Ваш профиль автоматически верифицируется как пациентка клиники «Палмотичева», и анализы сразу будут доступны в разделе <strong style="color:#FFFFFF;font-weight:600;">Мои анализы</strong> (вместе с менструальным календарем и быстрой записью).`,
      portalBodyNonGmail: (safeEmailHtml: string) =>
        `Результаты и рекомендации отправлены в Ваш защищенный личный профиль в <strong style="color:#FFFFFF;font-weight:600;">Palm <span style="color:#F2C94C;">+</span></strong>, и Вы можете открыть их уже сейчас. Войдите просто по ссылке из письма для адреса ${safeEmailHtml} (или привяжите этот адрес кодом в разделе <strong style="color:#FFFFFF;font-weight:600;">Мой профиль</strong>, если Вы уже используете другой аккаунт Google) — профиль автоматически верифицируется, и анализы сразу будут доступны в разделе <strong style="color:#FFFFFF;font-weight:600;">Мои анализы</strong> (вместе с менструальным календарем и быстрой записью).`,
      portalBodyExisting: (safeEmailHtml: string) =>
        `Результаты и рекомендации отправлены в Ваш защищенный личный профиль (${safeEmailHtml}) в <strong style="color:#FFFFFF;font-weight:600;">Palm <span style="color:#F2C94C;">+</span></strong>, и Вы можете открыть их уже сейчас — анализы сразу доступны в разделе <strong style="color:#FFFFFF;font-weight:600;">Мои анализы</strong> (вместе с менструальным календарем и быстрой записью).`,
      plainPortalBodyGmail: (email: string) =>
        `Результаты и рекомендации отправлены в Ваш защищенный личный профиль в Palm +, и Вы можете открыть их уже сейчас. Войдите через Google с адресом ${email} — Ваш профиль автоматически верифицируется как пациентка клиники «Палмотичева», и анализы сразу будут доступны в разделе «Мои анализы» (вместе с менструальным календарем и быстрой записью).`,
      plainPortalBodyNonGmail: (email: string) =>
        `Результаты и рекомендации отправлены в Ваш защищенный личный профиль в Palm +, и Вы можете открыть их уже сейчас. Войдите просто по ссылке из письма для адреса ${email} (или привяжите этот адрес кодом в разделе «Мой профиль», если Вы уже используете другой аккаунт Google) — профиль автоматически верифицируется, и анализы сразу будут доступны в разделе «Мои анализы» (вместе с менструальным календарем и быстрой записью).`,
      plainPortalBodyExisting: (email: string) =>
        `Результаты и рекомендации отправлены в Ваш защищенный личный профиль (${email}) в Palm +, и Вы можете открыть их уже сейчас — анализы сразу доступны в разделе «Мои анализы» (вместе с менструальным календарем и быстрой записью).`,
      ctaLabel: 'Открыть «Мои анализы» в Palm + в один клик',
      legalFooter:
        'Гинекологическая клиника «Палмотичева» · Палмотичева 33, Белград · Это письмо содержит конфиденциальные медицинские данные, предназначенные исключительно для получателя.',
      plainBookOnline: 'Онлайн-запись: https://www.palmoticeva.com/zakazivanje',
    };
  }

  if (language === 'se') {
    return {
      htmlLang: 'sr',
      subject: 'Документација — Палмотићева',
      preheader: 'Имате нову поруку из ординације Палмотићева. Отворите за детаље.',
      greeting: firstName ? `Поштована ${firstName},` : 'Поштована,',
      defaultIntro: pluralFiles
        ? 'У прилогу достављамо оригиналне PDF налазе из гинеколошке ординације Палмотићева.'
        : 'У прилогу достављамо оригинални PDF налаз из гинеколошке ординације Палмотићева.',
      brandWordmark: 'ПАЛМОТИЋЕВА',
      headerSubtitle: 'ГИНЕКОЛОШКА ОРДИНАЦИЈА · БЕОГРАД · ОД 1998.',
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
      portalHeadlineHtml:
        'Сви Ваши налази и терапије на једном месту — Palm <span style="color:#F2C94C;font-weight:700;">+</span>',
      portalHeadlinePlain: 'Сви Ваши налази и терапије на једном месту — Palm +',
      portalBodyGmail: (safeEmailHtml: string) =>
        `Резултати и препоруке су послати на Ваш сигурни лични профил на <strong style="color:#FFFFFF;font-weight:600;">Palm <span style="color:#F2C94C;">+</span></strong> којима можете приступити већ сада. Пријавом Google налогом са адресом ${safeEmailHtml} Ваш профил се аутоматски верификује као пацијенткиња ординације Палмотићева и налази су Вам одмах доступни у секцији <strong style="color:#FFFFFF;font-weight:600;">Моји налази</strong> (уз менструални календар и брзо заказивање).`,
      portalBodyNonGmail: (safeEmailHtml: string) =>
        `Резултати и препоруке су послати на Ваш сигурни лични профил на <strong style="color:#FFFFFF;font-weight:600;">Palm <span style="color:#F2C94C;">+</span></strong> којима можете приступити већ сада. Пријавите се једноставно емаил линком за адресу ${safeEmailHtml} (или повежите ову адресу кодом у секцији <strong style="color:#FFFFFF;font-weight:600;">Мој профил</strong> ако већ користите други Google налог) — профил се аутоматски верификује и налази су Вам одмах доступни у секцији <strong style="color:#FFFFFF;font-weight:600;">Моји налази</strong> (уз менструални календар и брзо заказивање).`,
      portalBodyExisting: (safeEmailHtml: string) =>
        `Резултати и препоруке су послати на Ваш сигурни лични профил (${safeEmailHtml}) на <strong style="color:#FFFFFF;font-weight:600;">Palm <span style="color:#F2C94C;">+</span></strong> којима можете приступити већ сада — налази су Вам одмах доступни у секцији <strong style="color:#FFFFFF;font-weight:600;">Моји налази</strong> (уз менструални календар и брзо заказивање).`,
      plainPortalBodyGmail: (email: string) =>
        `Резултати и препоруке су послати на Ваш сигурни лични профил на Palm + којима можете приступити већ сада. Пријавом Google налогом са адресом ${email} Ваш профил се аутоматски верификује као пацијенткиња ординације Палмотићева и налази су Вам одмах доступни у секцији Моји налази (уз менструални календар и брзо заказивање).`,
      plainPortalBodyNonGmail: (email: string) =>
        `Резултати и препоруке су послати на Ваш сигурни лични профил на Palm + којима можете приступити већ сада. Пријавите се једноставно емаил линком за адресу ${email} (или повежите ову адресу кодом у секцији Мој профил ако већ користите други Google налог) — профил се аутоматски верификује и налази су Вам одмах доступни у секцији Моји налази (уз менструални календар и брзо заказивање).`,
      plainPortalBodyExisting: (email: string) =>
        `Резултати и препоруке су послати на Ваш сигурни лични профил (${email}) на Palm + којима можете приступити већ сада — налази су Вам одмах доступни у секцији Моји налази (уз менструални календар и брзо заказивање).`,
      ctaLabel: 'Отвори Моје налазе у Palm + једним кликом',
      legalFooter:
        'Гинеколошка ординација Палмотићева · Палмотићева 33, Београд · Ова порука садржи поверљиве медицинске податке намењене искључиво примаоцу.',
      plainBookOnline: 'Онлајн заказивање: https://www.palmoticeva.com/zakazivanje',
    };
  }

  return {
    htmlLang: 'sr',
    subject: 'Dokumentacija — Palmotićeva',
    preheader: 'Imate novu poruku iz ordinacije Palmotićeva. Otvorite za detalje.',
    greeting: firstName ? `Poštovana ${firstName},` : 'Poštovana,',
    defaultIntro: pluralFiles
      ? 'U prilogu dostavljamo originalne PDF nalaze iz ginekološke ordinacije Palmotićeva.'
      : 'U prilogu dostavljamo originalni PDF nalaz iz ginekološke ordinacije Palmotićeva.',
    brandWordmark: 'PALMOTIĆEVA',
    headerSubtitle: 'GINEKOLOŠKA ORDINACIJA · BEOGRAD · OD 1998.',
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
    portalHeadlineHtml:
      'Svi Vaši nalazi i terapije na jednom mestu — Palm <span style="color:#F2C94C;font-weight:700;">+</span>',
    portalHeadlinePlain: 'Svi Vaši nalazi i terapije na jednom mestu — Palm +',
    portalBodyGmail: (safeEmailHtml: string) =>
      `Rezultati i preporuke su poslati na Vaš sigurni lični profil na <strong style="color:#FFFFFF;font-weight:600;">Palm <span style="color:#F2C94C;">+</span></strong> kojima možete pristupiti već sada. Prijavom Google nalogom sa adresom ${safeEmailHtml} Vaš profil se automatski verifikuje kao pacijentkinja ordinacije Palmotićeva i nalazi su Vam odmah dostupni u sekciji <strong style="color:#FFFFFF;font-weight:600;">Moji nalazi</strong> (uz menstrualni kalendar i brzo zakazivanje).`,
    portalBodyNonGmail: (safeEmailHtml: string) =>
      `Rezultati i preporuke su poslati na Vaš sigurni lični profil na <strong style="color:#FFFFFF;font-weight:600;">Palm <span style="color:#F2C94C;">+</span></strong> kojima možete pristupiti već sada. Prijavite se jednostavno email linkom za adresu ${safeEmailHtml} (ili povežite ovu adresu kodom u sekciji <strong style="color:#FFFFFF;font-weight:600;">Moj profil</strong> ako već koristite drugi Google nalog) — profil se automatski verifikuje i nalazi su Vam odmah dostupni u sekciji <strong style="color:#FFFFFF;font-weight:600;">Moji nalazi</strong> (uz menstrualni kalendar i brzo zakazivanje).`,
    portalBodyExisting: (safeEmailHtml: string) =>
      `Rezultati i preporuke su poslati na Vaš sigurni lični profil (${safeEmailHtml}) na <strong style="color:#FFFFFF;font-weight:600;">Palm <span style="color:#F2C94C;">+</span></strong> kojima možete pristupiti već sada — nalazi su Vam odmah dostupni u sekciji <strong style="color:#FFFFFF;font-weight:600;">Moji nalazi</strong> (uz menstrualni kalendar i brzo zakazivanje).`,
    plainPortalBodyGmail: (email: string) =>
      `Rezultati i preporuke su poslati na Vaš sigurni lični profil na Palm + kojima možete pristupiti već sada. Prijavom Google nalogom sa adresom ${email} Vaš profil se automatski verifikuje kao pacijentkinja ordinacije Palmotićeva i nalazi su Vam odmah dostupni u sekciji Moji nalazi (uz menstrualni kalendar i brzo zakazivanje).`,
    plainPortalBodyNonGmail: (email: string) =>
      `Rezultati i preporuke su poslati na Vaš sigurni lični profil na Palm + kojima možete pristupiti već sada. Prijavite se jednostavno email linkom za adresu ${email} (ili povežite ovu adresu kodom u sekciji Moj profil ako već koristite drugi Google nalog) — profil se automatski verifikuje i nalazi su Vam odmah dostupni u sekciji Moji nalazi (uz menstrualni kalendar i brzo zakazivanje).`,
    plainPortalBodyExisting: (email: string) =>
      `Rezultati i preporuke su poslati na Vaš sigurni lični profil (${email}) na Palm + kojima možete pristupiti već sada — nalazi su Vam odmah dostupni u sekciji Moji nalazi (uz menstrualni kalendar i brzo zakazivanje).`,
    ctaLabel: 'Otvori Moje nalaze u Palm + jednim klikom',
    legalFooter:
      'Ginekološka ordinacija Palmotićeva · Palmotićeva 33, Beograd · Ova poruka sadrži poverljive medicinske podatke namenjene isključivo primaocu.',
    plainBookOnline: 'Online zakazivanje: https://www.palmoticeva.com/zakazivanje',
  };
}

function buildOfficialClinicSignatureHtml(params?: {
  signOff?: string;
  doctorSignatureName?: string;
}): string {
  const signOff = (params?.signOff || 'Srdačno,').trim();
  const doctorLine = (params?.doctorSignatureName || '').trim();
  return `<div style="margin-top:24px;padding-top:20px;border-top:1px solid #E2E8F0;font-family:${EMAIL_FONT_STACK};">
  <p style="font-family:${EMAIL_FONT_STACK};color:#1A2B3C;margin:0 0 ${doctorLine ? '4px' : '14px'} 0;font-size:13.5px;line-height:1.4;">${escapeHtml(signOff)}</p>
  ${
    doctorLine
      ? `<p style="font-family:${EMAIL_FONT_STACK};color:#002C51;margin:0 0 14px 0;font-size:13.5px;font-weight:700;line-height:1.4;">${escapeHtml(doctorLine)}</p>`
      : ''
  }
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="color:#1A2B3C;border-collapse:collapse;max-width:460px;width:100%;font-family:${EMAIL_FONT_STACK};">
    <tbody>
      <tr>
        <td valign="middle" width="56" style="padding:2px 16px 2px 0;width:56px;">
          <a href="https://www.palmoticeva.com/" style="text-decoration:none;border:0;" target="_blank" rel="noopener noreferrer">
            <img src="${CLINIC_LOGO_URL}" alt="Palmotićeva" width="54" height="54" border="0" style="display:block;width:54px;height:54px;border-radius:12px;border:0;" />
          </a>
        </td>
        <td valign="top" style="border-left:3px solid #00A3AD;padding:2px 0 2px 16px;">
          <p style="margin:0;font-family:${EMAIL_FONT_STACK};font-size:16px;line-height:20px;font-weight:700;color:#002C51;">Ginekološka ordinacija Palmotićeva</p>
          <p style="margin:2px 0 7px 0;font-family:${EMAIL_FONT_STACK};font-size:11px;line-height:15px;font-weight:700;color:#007A82;letter-spacing:0.6px;text-transform:uppercase;">Beograd · Od 1998.</p>
          <p style="margin:0 0 2px 0;font-family:${EMAIL_FONT_STACK};font-size:12px;line-height:17px;color:#334155;">
            <a href="tel:+381113226040" style="color:#334155;text-decoration:none;white-space:nowrap;" target="_blank">+381 11 322 60 40</a>&nbsp;<span style="color:#94A3B8;">&nbsp;·&nbsp;</span>&nbsp;<a href="tel:+381693226040" style="color:#334155;text-decoration:none;white-space:nowrap;" target="_blank">+381 69 322 60 40</a>
          </p>
          <p style="margin:0;font-family:${EMAIL_FONT_STACK};font-size:12px;line-height:17px;color:#4A5B6D;">
            Palmotićeva 33, Beograd&nbsp;<span style="color:#94A3B8;">&nbsp;·&nbsp;</span>&nbsp;<a href="https://www.palmoticeva.com/" style="color:#002C51;font-weight:700;text-decoration:none;" target="_blank" rel="noopener noreferrer">www.palmoticeva.com</a>
          </p>
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;margin-top:8px;border-top:1px solid #E2E8F0;width:100%;max-width:300px;">
            <tbody>
              <tr>
                <td valign="middle" style="padding-top:7px;padding-right:12px;white-space:nowrap;">
                  <a href="https://www.palmoticeva.com/zakazivanje" style="font-family:${EMAIL_FONT_STACK};font-size:11.5px;font-weight:700;color:#007A82;text-decoration:none;" target="_blank" rel="noopener noreferrer">Zakažite termin online &rarr;</a>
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
        return `<p style="margin:0 0 14px 0;font-family:${EMAIL_FONT_STACK};font-size:15px;line-height:1.65;color:#1E293B;">${html}</p>`;
      }

      if (block.type === 'therapy') {
        const rows = block.items
          .map(
            (item) => `<tr>
              <td width="16" valign="top" style="width:16px;padding:4px 8px 4px 0;color:#D49B1A;font-size:10px;line-height:1.6;">&#9679;</td>
              <td valign="top" style="padding:3px 0;font-family:${EMAIL_FONT_STACK};font-size:14.5px;line-height:1.55;color:#1E293B;">${renderTherapyItemHtml(item)}</td>
            </tr>`
          )
          .join('');
        return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0;border-collapse:separate;border-spacing:0;background-color:#FFFBEB;border:1px solid #F5DF98;border-left:4px solid #F2C94C;border-radius:10px;">
          <tr>
            <td style="padding:14px 18px;font-family:${EMAIL_FONT_STACK};">
              <div style="font-family:${EMAIL_FONT_STACK};font-size:11px;font-weight:700;letter-spacing:0.9px;text-transform:uppercase;color:#003561;margin:0 0 8px 0;">${escapeHtml(labels.therapyHeading)}</div>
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
              <td valign="top" style="padding:3px 0;font-family:${EMAIL_FONT_STACK};font-size:14px;line-height:1.55;color:#1E293B;">${escapeHtml(item)}</td>
            </tr>`
          )
          .join('');
        return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0;border-collapse:separate;border-spacing:0;background-color:#F0F7FA;border:1px solid #CFE3EC;border-left:4px solid #00A3AD;border-radius:10px;">
          <tr>
            <td style="padding:14px 18px;font-family:${EMAIL_FONT_STACK};">
              <div style="font-family:${EMAIL_FONT_STACK};font-size:11px;font-weight:700;letter-spacing:0.9px;text-transform:uppercase;color:#006B73;margin:0 0 8px 0;">${escapeHtml(labels.recsHeading)}</div>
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
            <td style="padding:12px 16px;font-family:${EMAIL_FONT_STACK};">
              <div style="font-family:${EMAIL_FONT_STACK};font-size:11px;font-weight:700;letter-spacing:0.9px;text-transform:uppercase;color:#475569;margin:0 0 6px 0;">${escapeHtml(labels.noteHeading)}</div>
              <div style="font-family:${EMAIL_FONT_STACK};font-size:14px;line-height:1.6;color:#334155;">${noteHtml}</div>
            </td>
          </tr>
        </table>`;
      }

      const linesHtml = block.lines.map((l) => escapeHtml(l)).join('<br />');
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0;border-collapse:separate;border-spacing:0;background-color:#F0F7FA;border:1px solid #CFE3EC;border-radius:10px;">
        <tr>
          <td style="padding:12px 16px;font-family:${EMAIL_FONT_STACK};">
            <div style="font-family:${EMAIL_FONT_STACK};font-size:11px;font-weight:700;letter-spacing:0.9px;text-transform:uppercase;color:#003561;margin:0 0 6px 0;">${escapeHtml(labels.followUpHeading)}</div>
            ${linesHtml ? `<div style="font-family:${EMAIL_FONT_STACK};font-size:14px;line-height:1.55;color:#1E293B;">${linesHtml}</div>` : ''}
            ${
              block.eventUrl
                ? `<div style="margin-top:8px;"><a href="${escapeHtml(block.eventUrl)}" target="_blank" rel="noopener noreferrer" style="font-family:${EMAIL_FONT_STACK};font-size:13px;font-weight:700;color:#007A82;text-decoration:none;">${escapeHtml(labels.addToCalendar)}</a></div>`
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
          <span style="display:inline-block;font-family:${EMAIL_FONT_STACK};background-color:#003561;color:#F2C94C;font-size:10px;font-weight:700;letter-spacing:0.7px;padding:4px 8px;border-radius:6px;line-height:1;">PDF</span>
        </td>
        <td valign="middle" style="padding:${idx === 0 ? '0' : '7px'} 0 0 0;font-family:${EMAIL_FONT_STACK};font-size:13.5px;font-weight:600;color:#003561;word-break:break-word;line-height:1.4;">
          ${escapeHtml(name)}
        </td>
      </tr>`
    )
    .join('');

  const attachmentsCardHtml =
    params.fileNames.length > 0
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0 0 0;border-collapse:separate;border-spacing:0;background-color:#F8FAFC;border:1px solid #DCE6F0;border-radius:12px;">
          <tr>
            <td style="padding:14px 16px;font-family:${EMAIL_FONT_STACK};">
              <div style="font-family:${EMAIL_FONT_STACK};font-size:11px;font-weight:700;letter-spacing:0.9px;text-transform:uppercase;color:#64748B;margin:0 0 10px 0;">${escapeHtml(labels.attachedHeading)}</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
                ${filesRowsHtml}
              </table>
              <div style="font-family:${EMAIL_FONT_STACK};font-size:12.5px;color:#64748B;line-height:1.5;margin-top:10px;">
                ${escapeHtml(labels.attachedSubtitle)}
              </div>
            </td>
          </tr>
        </table>`
      : '';

  const isGmailLike = isGmailLikeEmail(params.recipientEmail);
  const safeEmailSpan = `<span style="color:#F2C94C;font-weight:700;text-decoration:none;">${formatEmailNoAutoLink(params.recipientEmail)}</span>`;
  const portalBodyHtml =
    params.isPreRegistered === false
      ? labels.portalBodyExisting(safeEmailSpan)
      : isGmailLike
      ? labels.portalBodyGmail(safeEmailSpan)
      : labels.portalBodyNonGmail(safeEmailSpan);

  const portalBodyPlain =
    params.isPreRegistered === false
      ? labels.plainPortalBodyExisting(params.recipientEmail)
      : isGmailLike
      ? labels.plainPortalBodyGmail(params.recipientEmail)
      : labels.plainPortalBodyNonGmail(params.recipientEmail);

  const palmCardHtml = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#003561" style="width:100%;margin:22px 0 0 0;background-color:#003561;border-radius:14px;border-collapse:separate;border-spacing:0;overflow:hidden;">
    <tr>
      <td height="3" bgcolor="#F2C94C" style="height:3px;font-size:0;line-height:0;background-color:#F2C94C;">&nbsp;</td>
    </tr>
    <tr>
      <td style="padding:22px 24px 24px 24px;color:#FFFFFF;font-family:${EMAIL_FONT_STACK};">
        <div style="font-family:${EMAIL_FONT_STACK};font-size:18px;line-height:24px;font-weight:600;color:#FFFFFF;margin:0 0 12px 0;">
          ${labels.portalHeadlineHtml}
        </div>
        <p style="margin:0 0 20px 0;font-family:${EMAIL_FONT_STACK};font-size:14px;line-height:1.62;color:#DCEAF6;">
          ${portalBodyHtml}
        </p>
        <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;">
          <tr>
            <td align="center" bgcolor="#F2C94C" style="background-color:#F2C94C;border-radius:10px;">
              <a href="${escapeHtml(portalResultsUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 22px;font-family:${EMAIL_FONT_STACK};font-size:14.5px;font-weight:700;color:#003561;text-decoration:none;border-radius:10px;line-height:1.25;">
                ${escapeHtml(labels.ctaLabel)} &rarr;
              </a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>`;

  const signatureHtml = buildOfficialClinicSignatureHtml({
    signOff: labels.signOffDefault,
    doctorSignatureName: params.signatureDoctorName || '',
  });

  const html = `<!DOCTYPE html>
<html lang="${labels.htmlLang}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <meta name="color-scheme" content="light only" />
  <meta name="supported-color-schemes" content="light only" />
  <title>${escapeHtml(labels.subject)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="${GOOGLE_FONTS_OUTFIT_URL}" rel="stylesheet" />
  <style type="text/css">
    body, table, td, p, div, a, span {
      font-family: ${EMAIL_FONT_STACK};
    }
    a[x-apple-data-detectors] {
      color: inherit !important;
      text-decoration: none !important;
      font-size: inherit !important;
      font-family: inherit !important;
      font-weight: inherit !important;
      line-height: inherit !important;
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:#EEF3F8;font-family:${EMAIL_FONT_STACK};color:#1E293B;-webkit-font-smoothing:antialiased;">
  ${buildHiddenPreheaderHtml(labels.preheader)}
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#EEF3F8" style="background-color:#EEF3F8;padding:28px 14px;font-family:${EMAIL_FONT_STACK};">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:620px;border-collapse:collapse;font-family:${EMAIL_FONT_STACK};">
          <tr>
            <td>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#FFFFFF" style="width:100%;background-color:#FFFFFF;border:1px solid #DCE6F0;border-radius:16px;border-collapse:separate;border-spacing:0;overflow:hidden;">
                <!-- LUXURY LONDON NAVY TYPOGRAPHIC HEADER -->
                <tr>
                  <td bgcolor="#003561" style="background-color:#003561;padding:24px 28px 22px 28px;border-bottom:3px solid #F2C94C;border-top-left-radius:15px;border-top-right-radius:15px;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;">
                      <tr>
                        <td valign="middle" style="padding-right:12px;">
                          <div style="font-family:${EMAIL_FONT_STACK};font-size:19px;line-height:23px;font-weight:600;color:#FFFFFF;letter-spacing:0.14em;text-transform:uppercase;">${escapeHtml(labels.brandWordmark)}</div>
                          <div style="font-family:${EMAIL_FONT_STACK};font-size:10.5px;line-height:15px;font-weight:500;color:#C8D8E6;color:rgba(255,255,255,0.78);letter-spacing:0.1em;text-transform:uppercase;margin-top:5px;">${escapeHtml(labels.headerSubtitle)}</div>
                        </td>
                        <td valign="middle" align="right" style="white-space:nowrap;">
                          <span style="display:inline-block;font-family:${EMAIL_FONT_STACK};padding:5px 12px;border-radius:999px;background-color:#0A4475;border:1px solid #F2C94C;color:#F2C94C;font-size:11px;font-weight:600;letter-spacing:0.1em;line-height:1;text-transform:uppercase;">PALM +</span>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>

                <!-- STRUCTURED CLINICAL BODY + PDF CARD + PALM + CTA CARD + OFFICIAL SIGNATURE -->
                <tr>
                  <td style="padding:28px 28px 26px 28px;font-family:${EMAIL_FONT_STACK};">
                    <p style="margin:0 0 14px 0;font-family:${EMAIL_FONT_STACK};font-size:18px;line-height:25px;font-weight:600;color:#003561;">${escapeHtml(greeting)}</p>
                    ${bodyBlocksHtml}
                    ${attachmentsCardHtml}
                    ${palmCardHtml}
                    ${signatureHtml}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- DISCREET 1-LINE LEGAL / PRIVACY FOOTER -->
          <tr>
            <td align="center" style="padding:16px 14px 4px 14px;font-family:${EMAIL_FONT_STACK};font-size:11px;line-height:1.55;color:#64748B;">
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
    '---',
    labels.portalHeadlinePlain,
    portalBodyPlain,
    `${labels.ctaLabel} → ${portalResultsUrl}`,
    '---',
    '',
    labels.signOffDefault,
    ...(params.signatureDoctorName?.trim() ? [params.signatureDoctorName.trim()] : []),
    'Ginekološka ordinacija Palmotićeva',
    'Beograd · Od 1998.',
    'Tel: +381 11 322 60 40 · +381 69 322 60 40',
    'Palmotićeva 33, Beograd · www.palmoticeva.com',
    labels.plainBookOnline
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

function normalizeEmailLanguage(lang?: string | null): ResultsEmailLanguage {
  if (lang === 'se' || lang === 'en' || lang === 'ru' || lang === 'se-lat') {
    return lang;
  }
  return 'se-lat';
}

function wrapLondonAuthEmailHtml(params: {
  htmlLang: string;
  title: string;
  brandWordmark: string;
  headerSubtitle: string;
  signOff: string;
  legalFooter: string;
  innerBodyHtml: string;
}): string {
  const signatureHtml = buildOfficialClinicSignatureHtml({
    signOff: params.signOff,
    doctorSignatureName: '',
  });
  return `<!DOCTYPE html>
<html lang="${params.htmlLang}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <meta name="color-scheme" content="light only" />
  <meta name="supported-color-schemes" content="light only" />
  <title>${escapeHtml(params.title)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="${GOOGLE_FONTS_OUTFIT_URL}" rel="stylesheet" />
  <style type="text/css">
    body, table, td, p, div, a, span {
      font-family: ${EMAIL_FONT_STACK};
    }
    a[x-apple-data-detectors] {
      color: inherit !important;
      text-decoration: none !important;
      font-size: inherit !important;
      font-family: inherit !important;
      font-weight: inherit !important;
      line-height: inherit !important;
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:#EEF3F8;font-family:${EMAIL_FONT_STACK};color:#1E293B;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#EEF3F8" style="background-color:#EEF3F8;padding:28px 14px;font-family:${EMAIL_FONT_STACK};">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:620px;border-collapse:collapse;font-family:${EMAIL_FONT_STACK};">
          <tr>
            <td>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#FFFFFF" style="width:100%;background-color:#FFFFFF;border:1px solid #DCE6F0;border-radius:16px;border-collapse:separate;border-spacing:0;overflow:hidden;">
                <tr>
                  <td bgcolor="#003561" style="background-color:#003561;padding:24px 28px 22px 28px;border-bottom:3px solid #F2C94C;border-top-left-radius:15px;border-top-right-radius:15px;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;">
                      <tr>
                        <td valign="middle" style="padding-right:12px;">
                          <div style="font-family:${EMAIL_FONT_STACK};font-size:19px;line-height:23px;font-weight:600;color:#FFFFFF;letter-spacing:0.14em;text-transform:uppercase;">${escapeHtml(params.brandWordmark)}</div>
                          <div style="font-family:${EMAIL_FONT_STACK};font-size:10.5px;line-height:15px;font-weight:500;color:#C8D8E6;color:rgba(255,255,255,0.78);letter-spacing:0.1em;text-transform:uppercase;margin-top:5px;">${escapeHtml(params.headerSubtitle)}</div>
                        </td>
                        <td valign="middle" align="right" style="white-space:nowrap;">
                          <span style="display:inline-block;font-family:${EMAIL_FONT_STACK};padding:5px 12px;border-radius:999px;background-color:#0A4475;border:1px solid #F2C94C;color:#F2C94C;font-size:11px;font-weight:600;letter-spacing:0.1em;line-height:1;text-transform:uppercase;">PALM +</span>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="padding:28px 28px 26px 28px;font-family:${EMAIL_FONT_STACK};">
                    ${params.innerBodyHtml}
                    ${signatureHtml}
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:16px 14px 4px 14px;font-family:${EMAIL_FONT_STACK};font-size:11px;line-height:1.55;color:#64748B;">
              ${escapeHtml(params.legalFooter)}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildMagicLinkEmailHtml(params: {
  email: string;
  magicLink: string;
  lang?: ResultsEmailLanguage | string;
}): { subject: string; html: string; text: string } {
  const lang = normalizeEmailLanguage(params.lang);
  const baseLabels = getLocalizedLabels(lang, null, false);
  const safeEmailHtml = `<strong style="color:#003561;font-weight:700;">${formatEmailNoAutoLink(params.email)}</strong>`;
  const safeLink = escapeHtml(params.magicLink);

  const copyByLang: Record<
    ResultsEmailLanguage,
    {
      subject: string;
      heading: string;
      introHtml: string;
      introPlain: string;
      ctaLabel: string;
      hint: string;
      ignoreNote: string;
      fallbackLabel: string;
    }
  > = {
    'se-lat': {
      subject: 'Link za prijavu na Vaš lični profil Palm + · Ordinacija Palmotićeva',
      heading: 'Prijava na Vaš lični profil na Palm +',
      introHtml: `Zatražili ste jednokratni link za sigurnu prijavu na <strong style="color:#003561;">Palm +</strong> sa adresom ${safeEmailHtml}. Kliknite na dugme ispod kako biste pristupili svojim nalazima, preporukama i menstrualnom kalendaru.`,
      introPlain: `Zatražili ste jednokratni link za sigurnu prijavu na Palm + sa adresom ${params.email}. Otvorite link ispod kako biste pristupili svojim nalazima, preporukama i menstrualnom kalendaru.`,
      ctaLabel: 'Prijavi se na Palm + jednim klikom',
      hint: 'Link je jednokratan i služi isključivo za Vaš bezbedan ulazak bez lozinke.',
      ignoreNote: 'Ukoliko niste zatražili ovu prijavu, slobodno ignorišite ovu poruku.',
      fallbackLabel: 'Ako dugme ne radi, kopirajte i otvorite sledeći link:',
    },
    se: {
      subject: 'Линк за пријаву на Ваш лични профил Palm + · Ординација Палмотићева',
      heading: 'Пријава на Ваш лични профил на Palm +',
      introHtml: `Затражили сте једнократни линк за сигурну пријаву на <strong style="color:#003561;">Palm +</strong> са адресом ${safeEmailHtml}. Кликните на дугме испод како бисте приступили својим налазима, препорукама и менструалном календару.`,
      introPlain: `Затражили сте једнократни линк за сигурну пријаву на Palm + са адресом ${params.email}. Отворите линк испод како бисте приступили својим налазима, препорукама и менструалном календару.`,
      ctaLabel: 'Пријави се на Palm + једним кликом',
      hint: 'Линк је једнократан и служи искључиво за Ваш безбедан улазак без лозинке.',
      ignoreNote: 'Уколико нисте затражили ову пријаву, слободно игноришите ову поруку.',
      fallbackLabel: 'Ако дугме не ради, копирајте и отворите следећи линк:',
    },
    en: {
      subject: 'Your one-click sign-in link for Palm + · Palmotićeva Clinic',
      heading: 'Sign in to your personal profile on Palm +',
      introHtml: `You requested a one-time link to securely sign in to <strong style="color:#003561;">Palm +</strong> using ${safeEmailHtml}. Click the button below to access your medical reports, recommendations, and menstrual calendar.`,
      introPlain: `You requested a one-time link to securely sign in to Palm + using ${params.email}. Open the link below to access your medical reports, recommendations, and menstrual calendar.`,
      ctaLabel: 'Sign in to Palm + in one click',
      hint: 'This link is single-use and lets you enter securely without a password.',
      ignoreNote: 'If you did not request this sign-in link, you can safely ignore this message.',
      fallbackLabel: 'If the button does not work, copy and open this link:',
    },
    ru: {
      subject: 'Ссылка для входа в Ваш личный профиль Palm + · Клиника «Палмотичева»',
      heading: 'Вход в Ваш личный профиль в Palm +',
      introHtml: `Вы запросили одноразовую ссылку для безопасного входа в <strong style="color:#003561;">Palm +</strong> с адресом ${safeEmailHtml}. Нажмите на кнопку ниже, чтобы открыть Ваши анализы, рекомендации и менструальный календарь.`,
      introPlain: `Вы запросили одноразовую ссылку для безопасного входа в Palm + с адресом ${params.email}. Откройте ссылку ниже, чтобы получить доступ к анализам, рекомендациям и менструальному календарю.`,
      ctaLabel: 'Войти в Palm + в один клик',
      hint: 'Ссылка одноразовая и предназначена для безопасного входа без пароля.',
      ignoreNote: 'Если Вы не запрашивали этот вход, просто проигнорируйте письмо.',
      fallbackLabel: 'Если кнопка не открывается, скопируйте и откройте ссылку:',
    },
  };

  const c = copyByLang[lang];
  const innerBodyHtml = `
    <p style="margin:0 0 14px 0;font-family:${EMAIL_FONT_STACK};font-size:19px;line-height:26px;font-weight:600;color:#003561;">${escapeHtml(c.heading)}</p>
    <p style="margin:0 0 22px 0;font-family:${EMAIL_FONT_STACK};font-size:15px;line-height:1.65;color:#1E293B;">${c.introHtml}</p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#003561" style="width:100%;margin:0 0 20px 0;background-color:#003561;border-radius:14px;border-collapse:separate;border-spacing:0;overflow:hidden;">
      <tr>
        <td height="3" bgcolor="#F2C94C" style="height:3px;font-size:0;line-height:0;background-color:#F2C94C;">&nbsp;</td>
      </tr>
      <tr>
        <td align="center" style="padding:24px 20px;font-family:${EMAIL_FONT_STACK};">
          <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;">
            <tr>
              <td align="center" bgcolor="#F2C94C" style="background-color:#F2C94C;border-radius:10px;">
                <a href="${safeLink}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:14px 26px;font-family:${EMAIL_FONT_STACK};font-size:15px;font-weight:700;color:#003561;text-decoration:none;border-radius:10px;line-height:1.25;">
                  ${escapeHtml(c.ctaLabel)} &rarr;
                </a>
              </td>
            </tr>
          </table>
          <p style="margin:14px 0 0 0;font-family:${EMAIL_FONT_STACK};font-size:12.5px;line-height:1.5;color:#DCEAF6;">${escapeHtml(c.hint)}</p>
        </td>
      </tr>
    </table>
    <p style="margin:0 0 8px 0;font-family:${EMAIL_FONT_STACK};font-size:12.5px;line-height:1.55;color:#64748B;">${escapeHtml(c.fallbackLabel)}</p>
    <p style="margin:0 0 16px 0;font-family:${EMAIL_FONT_STACK};font-size:12px;line-height:1.5;color:#007A82;word-break:break-all;">
      <a href="${safeLink}" target="_blank" rel="noopener noreferrer" style="color:#007A82;text-decoration:underline;">${safeLink}</a>
    </p>
    <p style="margin:0;font-family:${EMAIL_FONT_STACK};font-size:12.5px;line-height:1.55;color:#64748B;">${escapeHtml(c.ignoreNote)}</p>
  `;

  const html = wrapLondonAuthEmailHtml({
    htmlLang: baseLabels.htmlLang,
    title: c.subject,
    brandWordmark: baseLabels.brandWordmark,
    headerSubtitle: baseLabels.headerSubtitle,
    signOff: baseLabels.signOffDefault,
    legalFooter: baseLabels.legalFooter,
    innerBodyHtml,
  });

  const text = [
    c.heading,
    '',
    c.introPlain,
    '',
    `${c.ctaLabel} → ${params.magicLink}`,
    '',
    c.hint,
    c.ignoreNote,
    '',
    baseLabels.signOffDefault,
    'Ginekološka ordinacija Palmotićeva',
    'Palmotićeva 33, Beograd · www.palmoticeva.com',
  ].join('\n');

  return {
    subject: stripHeaderBreaks(c.subject),
    html,
    text,
  };
}

export function buildOtpLinkEmailHtml(params: {
  email: string;
  code: string;
  lang?: ResultsEmailLanguage | string;
}): { subject: string; html: string; text: string } {
  const lang = normalizeEmailLanguage(params.lang);
  const baseLabels = getLocalizedLabels(lang, null, false);
  const cleanCode = String(params.code || '').replace(/\D/g, '').slice(0, 6);
  const spacedCode =
    cleanCode.length === 6 ? `${cleanCode.slice(0, 3)} ${cleanCode.slice(3)}` : cleanCode;
  const safeEmailHtml = `<strong style="color:#003561;font-weight:700;">${formatEmailNoAutoLink(params.email)}</strong>`;

  const copyByLang: Record<
    ResultsEmailLanguage,
    {
      subject: string;
      heading: string;
      introHtml: string;
      introPlain: string;
      codeLabel: string;
      expiryNote: string;
      ignoreNote: string;
    }
  > = {
    'se-lat': {
      subject: 'Verifikacioni kod za povezivanje emaila na Palm + · Ordinacija Palmotićeva',
      heading: 'Kod za povezivanje email adrese iz kartoteke',
      introHtml: `Unesite sledeći 6-cifreni kod na svom profilu na <strong style="color:#003561;">Palm +</strong> kako biste bezbedno povezali adresu ${safeEmailHtml} sa svojim nalogom i otključali nalaze u sekciji <strong style="color:#003561;">Moji nalazi</strong>.`,
      introPlain: `Unesite sledeći 6-cifreni kod na svom profilu na Palm + kako biste bezbedno povezali adresu ${params.email} sa svojim nalogom i otključali nalaze u sekciji Moji nalazi.`,
      codeLabel: 'VAŠ VERIFIKACIONI KOD',
      expiryNote: 'Kod važi 10 minuta i namenjen je isključivo Vama — ne delite ga ni sa kim.',
      ignoreNote: 'Ukoliko niste zatražili povezivanje ove adrese, slobodno ignorišite poruku.',
    },
    se: {
      subject: 'Верификациони код за повезивање емаила на Palm + · Ординација Палмотићева',
      heading: 'Код за повезивање емаил адресе из картотеке',
      introHtml: `Унесите следећи 6-цифрени код на свом профилу на <strong style="color:#003561;">Palm +</strong> како бисте безбедно повезали адресу ${safeEmailHtml} са својим налогом и откључали налазе у секцији <strong style="color:#003561;">Моји налази</strong>.`,
      introPlain: `Унесите следећи 6-цифрени код на свом профилу на Palm + како бисте безбедно повезали адресу ${params.email} са својим налогом и откључали налазе у секцији Моји налази.`,
      codeLabel: 'ВАШ ВЕРИФИКАЦИОНИ КОД',
      expiryNote: 'Код важи 10 минута и намењен је искључиво Вама — не делите га ни са ким.',
      ignoreNote: 'Уколико нисте затражили повезивање ове адресе, слободно игноришите поруку.',
    },
    en: {
      subject: 'Verification code to link your email on Palm + · Palmotićeva Clinic',
      heading: 'Code to link your clinic chart email',
      introHtml: `Enter the following 6-digit code in your personal profile on <strong style="color:#003561;">Palm +</strong> to securely link ${safeEmailHtml} and unlock your reports under <strong style="color:#003561;">My Results</strong>.`,
      introPlain: `Enter the following 6-digit code in your personal profile on Palm + to securely link ${params.email} and unlock your reports under My Results.`,
      codeLabel: 'YOUR VERIFICATION CODE',
      expiryNote: 'This code expires in 10 minutes and is for your personal use only — never share it.',
      ignoreNote: 'If you did not request to link this email address, you can safely ignore this message.',
    },
    ru: {
      subject: 'Код подтверждения для привязки email в Palm + · Клиника «Палмотичева»',
      heading: 'Код для привязки email из карты клиники',
      introHtml: `Введите следующий 6-значный код в Вашем профиле в <strong style="color:#003561;">Palm +</strong>, чтобы безопасно привязать адрес ${safeEmailHtml} и открыть анализы в разделе <strong style="color:#003561;">Мои анализы</strong>.`,
      introPlain: `Введите следующий 6-значный код в Вашем профиле в Palm +, чтобы безопасно привязать адрес ${params.email} и открыть анализы в разделе «Мои анализы».`,
      codeLabel: 'ВАШ КОД ПОДТВЕРЖДЕНИЯ',
      expiryNote: 'Код действителен 10 минут и предназначен только для Вас — никому его не передавайте.',
      ignoreNote: 'Если Вы не запрашивали привязку этого адреса, просто проигнорируйте письмо.',
    },
  };

  const c = copyByLang[lang];
  const innerBodyHtml = `
    <p style="margin:0 0 14px 0;font-family:${EMAIL_FONT_STACK};font-size:19px;line-height:26px;font-weight:600;color:#003561;">${escapeHtml(c.heading)}</p>
    <p style="margin:0 0 22px 0;font-family:${EMAIL_FONT_STACK};font-size:15px;line-height:1.65;color:#1E293B;">${c.introHtml}</p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;margin:0 0 20px 0;border-collapse:separate;border-spacing:0;background-color:#FFFBEB;border:1px solid #F5DF98;border-left:4px solid #F2C94C;border-radius:12px;">
      <tr>
        <td align="center" style="padding:20px 18px;font-family:${EMAIL_FONT_STACK};">
          <div style="font-family:${EMAIL_FONT_STACK};font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#007A82;margin:0 0 10px 0;">${escapeHtml(c.codeLabel)}</div>
          <div style="font-family:${EMAIL_FONT_STACK};font-size:34px;line-height:40px;font-weight:700;letter-spacing:0.18em;color:#003561;">${escapeHtml(spacedCode)}</div>
          <p style="margin:12px 0 0 0;font-family:${EMAIL_FONT_STACK};font-size:12.5px;line-height:1.5;color:#475569;">${escapeHtml(c.expiryNote)}</p>
        </td>
      </tr>
    </table>
    <p style="margin:0;font-family:${EMAIL_FONT_STACK};font-size:12.5px;line-height:1.55;color:#64748B;">${escapeHtml(c.ignoreNote)}</p>
  `;

  const html = wrapLondonAuthEmailHtml({
    htmlLang: baseLabels.htmlLang,
    title: c.subject,
    brandWordmark: baseLabels.brandWordmark,
    headerSubtitle: baseLabels.headerSubtitle,
    signOff: baseLabels.signOffDefault,
    legalFooter: baseLabels.legalFooter,
    innerBodyHtml,
  });

  const text = [
    c.heading,
    '',
    c.introPlain,
    '',
    `${c.codeLabel}: ${cleanCode}`,
    c.expiryNote,
    c.ignoreNote,
    '',
    baseLabels.signOffDefault,
    'Ginekološka ordinacija Palmotićeva',
    'Palmotićeva 33, Beograd · www.palmoticeva.com',
  ].join('\n');

  return {
    subject: stripHeaderBreaks(c.subject),
    html,
    text,
  };
}

/**
 * Sends a transactional HTML email (Magic Link / 6-digit OTP) via the Medicinski Analizator
 * reverse Gmail bridge (`rawHtml`, `attachments: []`), with automatic SMTP fallback.
 */
export async function sendTransactionalHtmlEmail(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<SendResultsEmailResult> {
  const recipientEmail = stripHeaderBreaks(params.to).toLowerCase();
  const cleanSubject = stripHeaderBreaks(params.subject);

  const analyzerUrl = (process.env.ANALYZER_BRIDGE_URL || '').trim().replace(/\/+$/, '');
  const bridgeSecret = (process.env.PALM_BRIDGE_SECRET || '').trim();
  let bridgeError: string | undefined;

  if (analyzerUrl && bridgeSecret) {
    try {
      const response = await fetch(`${analyzerUrl}/api/bridge/send-email`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Palm-Bridge-Secret': bridgeSecret,
        },
        body: JSON.stringify({
          to: recipientEmail,
          subject: cleanSubject,
          rawHtml: params.html,
          text: params.text,
          attachments: [],
        }),
        signal: AbortSignal.timeout(20_000),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok && data?.success) {
        return {
          sent: true,
          status: 'sent',
          messageId: typeof data.messageId === 'string' ? data.messageId : undefined,
        };
      }
      bridgeError = data?.error || `Analyzer Gmail bridge HTTP ${response.status}`;
      console.warn('[results-mailer] Bridge transactional email failed, attempting SMTP fallback:', bridgeError);
    } catch (err: any) {
      bridgeError = err?.message || 'Analyzer Gmail bridge nedostupan.';
      console.warn('[results-mailer] Bridge transactional email error, attempting SMTP fallback:', bridgeError);
    }
  }

  // Fallback to direct SMTP if configured
  const smtpUser = getResultsSmtpUser();
  const smtpPass = (process.env.RESULTS_SMTP_PASS || '').replace(/\s+/g, '');
  if (!smtpPass || smtpPass.length < 8) {
    return {
      sent: false,
      status: bridgeError ? 'failed' : 'not_configured',
      error:
        bridgeError ||
        `Email pošiljalac (${smtpUser}) nije podešen (ni Analizator bridge ni RESULTS_SMTP_PASS).`,
    };
  }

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
      subject: cleanSubject,
      text: params.text,
      html: params.html,
    });
    return {
      sent: true,
      status: 'sent',
      messageId: info.messageId,
    };
  } catch (err: any) {
    console.error('[results-mailer] Transactional SMTP fallback error:', err?.code || '', err?.message || err);
    return {
      sent: false,
      status: 'failed',
      error: err?.message || bridgeError || 'Slanje emaila nije uspelo.',
    };
  }
}
