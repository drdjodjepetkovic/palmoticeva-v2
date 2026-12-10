import 'server-only';
import nodemailer from 'nodemailer';

export type ResultsEmailLanguage = 'se-lat' | 'se' | 'en' | 'ru';

export interface ResultsEmailAttachment {
  filename: string;
  content: Buffer;
}

export interface SendResultsEmailParams {
  to: string;
  patientName?: string | null;
  language: ResultsEmailLanguage;
  attachments: ResultsEmailAttachment[];
  isPreRegistered: boolean;
}

export interface SendResultsEmailResult {
  sent: boolean;
  status: 'sent' | 'not_configured' | 'failed';
  messageId?: string;
  error?: string;
}

const DEFAULT_SMTP_USER = 'danka@palmoticeva.com';
const DEFAULT_FROM_NAME = 'Ginekološka ordinacija Palmotićeva';
const PORTAL_BASE_URL = 'https://ginekologija.palmoticeva.com';

export function getResultsSmtpUser(): string {
  return (process.env.RESULTS_SMTP_USER || DEFAULT_SMTP_USER).trim();
}

export function isResultsMailerConfigured(): boolean {
  const pass = (process.env.RESULTS_SMTP_PASS || '').replace(/\s+/g, '');
  return pass.length >= 8;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function stripHeaderBreaks(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function buildEmailCopy(params: {
  language: ResultsEmailLanguage;
  firstName: string | null;
  recipientEmail: string;
  fileNames: string[];
  portalResultsUrl: string;
  isPreRegistered: boolean;
}) {
  const { language, firstName, recipientEmail, fileNames, portalResultsUrl, isPreRegistered } = params;
  const plural = fileNames.length > 1;

  if (language === 'en') {
    const greeting = firstName ? `Dear ${firstName},` : 'Dear Patient,';
    const subject = plural
      ? 'Your medical reports are ready · Palmotićeva Clinic'
      : 'Your medical report is ready · Palmotićeva Clinic';
    const intro = plural
      ? 'Your medical reports from Palmotićeva Gynecology Clinic are attached to this email as PDF files.'
      : 'Your medical report from Palmotićeva Gynecology Clinic is attached to this email as a PDF file.';
    const portalHeading = 'All your reports in one place — Palm +';
    const portalBody = isPreRegistered
      ? `Your reports are also ready for you inside our patient portal <strong>Palm +</strong>. Sign in with your Google account using <strong>${escapeHtml(recipientEmail)}</strong> — your profile will be <strong>automatically verified</strong> as a Palmotićeva patient, and your PDF reports will appear immediately under <em>My Results</em>, alongside your menstrual calendar and quick appointment booking.`
      : 'Your reports have also been safely saved to your <strong>Palm +</strong> patient portal under <em>My Results</em>, where you can access all past reports, track your menstrual cycle, and book follow-up visits anytime.';
    const ctaLabel = 'Open My Results in Palm +';
    const attachedLabel = plural ? 'Attached documents:' : 'Attached document:';
    const closing = 'If you have any questions or would like to schedule a follow-up consultation, please call us or book directly through the Palm + portal.';
    const signOff = 'Warm regards,';
    const clinicName = 'Palmotićeva Gynecology Clinic';
    const clinicMeta = 'Palmotićeva 33, Belgrade · Tel: +381 11 322 60 40 · Mon–Fri 08–20h, Sat 08–15h';
    const privacyNote = 'This message contains confidential medical documentation intended solely for the recipient.';
    return {
      subject,
      greeting,
      intro,
      portalHeading,
      portalBody,
      ctaLabel,
      attachedLabel,
      closing,
      signOff,
      clinicName,
      clinicMeta,
      privacyNote,
      portalResultsUrl,
    };
  }

  if (language === 'ru') {
    const greeting = firstName ? `Уважаемая ${firstName},` : 'Уважаемая пациентка,';
    const subject = plural
      ? 'Ваши результаты анализов готовы · Клиника «Палмотичева»'
      : 'Ваш результат анализа готов · Клиника «Палмотичева»';
    const intro = plural
      ? 'Ваши результаты анализов из гинекологической клиники «Палмотичева» прикреплены к этому письму в формате PDF.'
      : 'Ваш результат анализа из гинекологической клиники «Палмотичева» прикреплен к этому письму в формате PDF.';
    const portalHeading = 'Все результаты всегда под рукой — Palm +';
    const portalBody = isPreRegistered
      ? `Ваши результаты также сохранены на портале для пациенток <strong>Palm +</strong>. Войдите через Google с адресом <strong>${escapeHtml(recipientEmail)}</strong> — ваш профиль будет <strong>автоматически верифицирован</strong> как пациентка клиники, а PDF-анализы сразу появятся в разделе <em>Мои анализы</em> вместе с календарем цикла и быстрой записью на прием.`
      : 'Ваши результаты также надежно сохранены в личном кабинете <strong>Palm +</strong> в разделе <em>Мои анализы</em>, где доступны архив обследований, менструальный календарь и быстрая запись на прием.';
    const ctaLabel = 'Открыть «Мои анализы» в Palm +';
    const attachedLabel = plural ? 'Прикрепленные файлы:' : 'Прикрепленный файл:';
    const closing = 'Если у вас есть вопросы или вы хотите записаться на повторный прием, позвоните нам или воспользуйтесь быстрой записью в Palm +.';
    const signOff = 'С уважением,';
    const clinicName = 'Гинекологическая клиника «Палмотичева»';
    const clinicMeta = 'Палмотичева 33, Белград · Тел: +381 11 322 60 40 · Пн–Пт 08–20, Сб 08–15';
    const privacyNote = 'Это письмо содержит конфиденциальную медицинскую документацию, предназначенную исключительно для получателя.';
    return {
      subject,
      greeting,
      intro,
      portalHeading,
      portalBody,
      ctaLabel,
      attachedLabel,
      closing,
      signOff,
      clinicName,
      clinicMeta,
      privacyNote,
      portalResultsUrl,
    };
  }

  if (language === 'se') {
    const greeting = firstName ? `Поштована ${firstName},` : 'Поштована,';
    const subject = plural
      ? 'Ваши налази су спремни · Ординација Палмотићева'
      : 'Ваш налаз је спреман · Ординација Палмотићева';
    const intro = plural
      ? 'У прилогу ове поруке шаљемо Вам Ваше налазе из гинеколошке ординације „Палмотићева“ у PDF формату.'
      : 'У прилогу ове поруке шаљемо Вам Ваш налаз из гинеколошке ординације „Палмотићева“ у PDF формату.';
    const portalHeading = 'Сви Ваши налази на једном месту — Palm +';
    const portalBody = isPreRegistered
      ? `Сви Ваши налази Вас чекају и у нашој апликацији <strong>Palm +</strong>. Када се пријавите Google налогом са адресом <strong>${escapeHtml(recipientEmail)}</strong>, Ваш профил ће бити <strong>аутоматски верификован</strong> као пацијенткиња ординације Палмотићева и налази ће Вам одмах бити доступни у секцији <em>Моји налази</em>, уз менструални календар и брзо заказивање.`
      : 'Ваши налази су такође безбедно сачувани у Вашем <strong>Palm +</strong> порталу у секцији <em>Моји налази</em>, где увек имате увид у архиву налаза, менструални календар и брзо заказивање прегледа.';
    const ctaLabel = 'Отвори Моје налазе у Palm +';
    const attachedLabel = plural ? 'Приложени налази:' : 'Приложени налаз:';
    const closing = 'Уколико имате питања или желите да закажете контролни преглед, позовите нас или закажите директно преко Palm + портала.';
    const signOff = 'Срдачан поздрав,';
    const clinicName = 'Гинеколошка ординација „Палмотићева“';
    const clinicMeta = 'Палмотићева 33, Београд · Тел: 011 322 60 40 · Пон–Пет 08–20h, Суб 08–15h';
    const privacyNote = 'Ова порука садржи поверљиву медицинску документацију намењену искључиво примаоцу.';
    return {
      subject,
      greeting,
      intro,
      portalHeading,
      portalBody,
      ctaLabel,
      attachedLabel,
      closing,
      signOff,
      clinicName,
      clinicMeta,
      privacyNote,
      portalResultsUrl,
    };
  }

  // Default: Serbian Latin (se-lat)
  const greeting = firstName ? `Poštovana ${firstName},` : 'Poštovana,';
  const subject = plural
    ? 'Vaši nalazi su spremni · Ordinacija Palmotićeva'
    : 'Vaš nalaz je spreman · Ordinacija Palmotićeva';
  const intro = plural
    ? 'U prilogu ove poruke šaljemo Vam Vaše nalaze iz ginekološke ordinacije „Palmotićeva“ u PDF formatu.'
    : 'U prilogu ove poruke šaljemo Vam Vaš nalaz iz ginekološke ordinacije „Palmotićeva“ u PDF formatu.';
  const portalHeading = 'Svi Vaši nalazi na jednom mestu — Palm +';
  const portalBody = isPreRegistered
    ? `Svi Vaši nalazi Vas čekaju i u našoj aplikaciji <strong>Palm +</strong>. Kada se prijavite Google nalogom sa adresom <strong>${escapeHtml(recipientEmail)}</strong>, Vaš profil će biti <strong>automatski verifikovan</strong> kao pacijentkinja ordinacije Palmotićeva i nalazi će Vam odmah biti dostupni u sekciji <em>Moji nalazi</em>, uz menstrualni kalendar i brzo zakazivanje.`
    : 'Vaši nalazi su takođe bezbedno sačuvani u Vašem <strong>Palm +</strong> portalu u sekciji <em>Moji nalazi</em>, gde uvek imate uvid u arhivu nalaza, menstrualni kalendar i brzo zakazivanje pregleda.';
  const ctaLabel = 'Otvori Moje nalaze u Palm +';
  const attachedLabel = plural ? 'Priloženi nalazi:' : 'Priloženi nalaz:';
  const closing = 'Ukoliko imate pitanja ili želite da zakažete kontrolni pregled, pozovite nas ili zakažite direktno preko Palm + portala.';
  const signOff = 'Srdačan pozdrav,';
  const clinicName = 'Ginekološka ordinacija „Palmotićeva“';
  const clinicMeta = 'Palmotićeva 33, Beograd · Tel: 011 322 60 40 · Pon–Pet 08–20h, Sub 08–15h';
  const privacyNote = 'Ova poruka sadrži poverljivu medicinsku dokumentaciju namenjenu isključivo primaocu.';
  return {
    subject,
    greeting,
    intro,
    portalHeading,
    portalBody,
    ctaLabel,
    attachedLabel,
    closing,
    signOff,
    clinicName,
    clinicMeta,
    privacyNote,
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
  const cleanName = params.patientName ? stripHeaderBreaks(params.patientName) : '';
  const firstName = cleanName ? cleanName.split(/\s+/)[0] : null;
  const langSegment = ['se-lat', 'se', 'en', 'ru'].includes(params.language)
    ? params.language
    : 'se-lat';
  const portalResultsUrl = `${PORTAL_BASE_URL}/${langSegment}/my-profile/results`;
  const fileNames = params.attachments.map((a) => a.filename);

  const copy = buildEmailCopy({
    language: langSegment as ResultsEmailLanguage,
    firstName,
    recipientEmail,
    fileNames,
    portalResultsUrl,
    isPreRegistered: params.isPreRegistered,
  });

  const filesHtml = fileNames
    .map(
      (name) =>
        `<li style="margin:4px 0;color:#003561;font-size:14px;font-weight:600;">&#128196; ${escapeHtml(name)}</li>`
    )
    .join('');

  const html = `<!DOCTYPE html>
<html lang="${langSegment === 'en' ? 'en' : langSegment === 'ru' ? 'ru' : 'sr'}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <title>${escapeHtml(copy.subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F2F6FA;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1F2937;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F2F6FA;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background-color:#FFFFFF;border-radius:16px;overflow:hidden;border:1px solid #DDE7F0;">
          <tr>
            <td style="background-color:#003561;padding:24px 28px;">
              <div style="font-size:19px;font-weight:700;letter-spacing:0.08em;color:#FFFFFF;">PALMOTIĆEVA <span style="color:#F2C94C;">+</span></div>
              <div style="font-size:12px;color:#CFE2F2;margin-top:4px;">${escapeHtml(copy.clinicName)}</div>
            </td>
          </tr>
          <tr>
            <td style="height:4px;background-color:#F2C94C;font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:28px 28px 20px 28px;">
              <p style="margin:0 0 14px 0;font-size:16px;font-weight:600;color:#003561;">${escapeHtml(copy.greeting)}</p>
              <p style="margin:0 0 18px 0;font-size:15px;line-height:1.6;color:#334155;">${escapeHtml(copy.intro)}</p>

              <div style="background-color:#F7FAFC;border:1px solid #E2ECF5;border-radius:12px;padding:14px 16px;margin:0 0 22px 0;">
                <div style="font-size:12px;text-transform:uppercase;letter-spacing:0.05em;color:#64748B;font-weight:600;margin-bottom:6px;">${escapeHtml(copy.attachedLabel)}</div>
                <ul style="margin:0;padding-left:18px;list-style:none;">${filesHtml}</ul>
              </div>

              <div style="background-color:#EAF3F8;border-left:4px solid #003561;border-radius:12px;padding:18px 18px 20px 18px;margin:0 0 22px 0;">
                <div style="font-size:15px;font-weight:700;color:#003561;margin-bottom:8px;">${escapeHtml(copy.portalHeading)}</div>
                <p style="margin:0 0 16px 0;font-size:14px;line-height:1.6;color:#1E3A5F;">${copy.portalBody}</p>
                <a href="${portalResultsUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#003561;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:600;padding:12px 22px;border-radius:10px;">
                  ${escapeHtml(copy.ctaLabel)} &rarr;
                </a>
              </div>

              <p style="margin:0 0 18px 0;font-size:14px;line-height:1.6;color:#475569;">${escapeHtml(copy.closing)}</p>
              <p style="margin:0;font-size:14px;line-height:1.6;color:#334155;">
                ${escapeHtml(copy.signOff)}<br />
                <strong style="color:#003561;">${escapeHtml(copy.clinicName)}</strong>
              </p>
            </td>
          </tr>
          <tr>
            <td style="background-color:#F8FAFC;border-top:1px solid #E2ECF5;padding:16px 28px;">
              <div style="font-size:12px;color:#475569;line-height:1.5;">${escapeHtml(copy.clinicMeta)}</div>
              <div style="font-size:11px;color:#94A3B8;margin-top:6px;">${escapeHtml(copy.privacyNote)}</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const plainPortalBody = copy.portalBody.replace(/<[^>]+>/g, '');
  const text = [
    copy.greeting,
    '',
    copy.intro,
    '',
    copy.attachedLabel,
    ...fileNames.map((n) => `- ${n}`),
    '',
    copy.portalHeading,
    plainPortalBody,
    `Link: ${portalResultsUrl}`,
    '',
    copy.closing,
    '',
    copy.signOff,
    copy.clinicName,
    copy.clinicMeta,
  ].join('\n');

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
      subject: stripHeaderBreaks(copy.subject),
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
