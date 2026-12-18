import { NextResponse } from 'next/server';
import { authAdmin } from '@/lib/firebase/admin';
import {
  buildMagicLinkEmailHtml,
  sendTransactionalHtmlEmail,
  type ResultsEmailLanguage,
} from '@/lib/email/results-mailer';
import { normalizeEmail } from '@/lib/results/result-utils';
import { checkRateLimit, extractClientIp } from '@/lib/auth/rate-limit';
import { resolveAllowedMagicLinkOrigin } from '@/lib/auth/magic-link-origin';
import { isPlayReviewerDemoEmail } from '@/lib/auth/account-deletion-guard';

export const runtime = 'nodejs';

const SINGLE_EMAIL_REGEX = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/;
const ALLOWED_LANGUAGES = new Set<ResultsEmailLanguage>(['se-lat', 'se', 'en', 'ru']);
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const RATE_LIMIT_MAX_REQUESTS = 5;

const DEFAULT_ORIGIN = (
  process.env.NEXT_PUBLIC_PORTAL_URL ||
  process.env.NEXT_PUBLIC_SITE_URL ||
  'https://ginekologija.palmoticeva.com'
)
  .trim()
  .replace(/\/+$/, '');

function resolveAllowedOrigin(request: Request): string {
  return resolveAllowedMagicLinkOrigin({
    originHeader: request.headers.get('origin'),
    forwardedHost: request.headers.get('x-forwarded-host') || request.headers.get('host'),
    forwardedProto: request.headers.get('x-forwarded-proto'),
    requestUrl: request.url,
    defaultOrigin: DEFAULT_ORIGIN,
  });
}

function sanitizeReturnTo(raw: unknown, lang: ResultsEmailLanguage): string {
  const fallback = `/${lang}/my-profile/results`;
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.length > 200) {
    return fallback;
  }
  return trimmed;
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Neispravan zahtev.' }, { status: 400 });
    }

    const rawEmail = typeof body.email === 'string' ? body.email : '';
    const emailLower = normalizeEmail(rawEmail);
    if (!emailLower || emailLower.length > 200 || !SINGLE_EMAIL_REGEX.test(emailLower)) {
      return NextResponse.json(
        { error: 'Unesite ispravnu email adresu.' },
        { status: 400 }
      );
    }

    if (isPlayReviewerDemoEmail(emailLower)) {
      return NextResponse.json({ ok: true });
    }

    const langCandidate =
      typeof body.lang === 'string' ? (body.lang.trim() as ResultsEmailLanguage) : 'se-lat';
    const rawLang: ResultsEmailLanguage = ALLOWED_LANGUAGES.has(langCandidate)
      ? langCandidate
      : 'se-lat';
    const lang: ResultsEmailLanguage = rawLang === 'se' ? 'se-lat' : rawLang;
    const returnTo = sanitizeReturnTo(body.returnTo, lang).replace(/^\/se(?=\/|$)/, '/se-lat');

    // Rate limit: max 5 per 15 min per email AND per IP
    const clientIp = extractClientIp(request);
    const emailLimit = checkRateLimit({
      key: `magic-link:email:${emailLower}`,
      maxRequests: RATE_LIMIT_MAX_REQUESTS,
      windowMs: RATE_LIMIT_WINDOW_MS,
    });
    const ipLimit =
      clientIp !== 'unknown'
        ? checkRateLimit({
            key: `magic-link:ip:${clientIp}`,
            maxRequests: RATE_LIMIT_MAX_REQUESTS * 2,
            windowMs: RATE_LIMIT_WINDOW_MS,
          })
        : { allowed: true };

    if (!emailLimit.allowed || !ipLimit.allowed) {
      return NextResponse.json(
        { error: 'Previše zahteva za prijavu. Sačekajte nekoliko minuta i pokušajte ponovo.' },
        { status: 429 }
      );
    }

    const origin = resolveAllowedOrigin(request);
    const continueUrl = `${origin}/${lang}/auth/email-link?email=${encodeURIComponent(
      emailLower
    )}&next=${encodeURIComponent(returnTo)}`;

    try {
      const magicLink = await authAdmin.generateSignInWithEmailLink(emailLower, {
        url: continueUrl,
        handleCodeInApp: true,
      });

      const emailPayload = buildMagicLinkEmailHtml({
        email: emailLower,
        magicLink,
        lang,
      });

      const mailRes = await sendTransactionalHtmlEmail({
        to: emailLower,
        subject: emailPayload.subject,
        html: emailPayload.html,
        text: emailPayload.text,
      });

      if (!mailRes.sent) {
        console.error('[api/auth/send-magic-link] Mail delivery failed:', mailRes.error);
      }
    } catch (authErr: any) {
      // Never leak whether an account exists or is disabled
      console.error(
        '[api/auth/send-magic-link] Link generation/send warning:',
        authErr?.code || '',
        authErr?.message || authErr
      );
    }

    // Always return generic 200 { ok: true } to prevent account enumeration
    return NextResponse.json({ ok: true });
  } catch (error: any) {
    console.error('[api/auth/send-magic-link] Unexpected error:', error);
    return NextResponse.json({ ok: true });
  }
}
