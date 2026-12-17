import { createHash, randomInt } from 'crypto';
import { NextResponse } from 'next/server';
import { Timestamp } from 'firebase-admin/firestore';
import { dbAdmin } from '@/lib/firebase/admin';
import { requireAuth } from '@/lib/auth/server-auth';
import {
  buildOtpLinkEmailHtml,
  sendTransactionalHtmlEmail,
  type ResultsEmailLanguage,
} from '@/lib/email/results-mailer';
import { normalizeEmail } from '@/lib/results/result-utils';
import { checkRateLimit } from '@/lib/auth/rate-limit';

export const runtime = 'nodejs';

const SINGLE_EMAIL_REGEX = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/;
const ALLOWED_LANGUAGES = new Set<ResultsEmailLanguage>(['se-lat', 'se', 'en', 'ru']);
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const RATE_LIMIT_MAX_REQUESTS = 5;
const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes

function extractBearerToken(request: Request): string | undefined {
  const authHeader = request.headers.get('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return undefined;
  return authHeader.slice(7).trim() || undefined;
}

function hashOtpChallenge(uid: string, targetEmail: string, code: string): string {
  return createHash('sha256').update(`${uid}:${targetEmail}:${code}`).digest('hex');
}

export async function POST(request: Request) {
  try {
    const idToken = extractBearerToken(request);
    let authInfo: { uid: string; role: string; email: string | null; emailVerified: boolean };
    try {
      authInfo = await requireAuth(idToken);
    } catch {
      return NextResponse.json({ error: 'Potrebna je prijava.' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Neispravan zahtev.' }, { status: 400 });
    }

    const rawEmail = typeof body.email === 'string' ? body.email : '';
    const targetEmail = normalizeEmail(rawEmail);
    if (!targetEmail || targetEmail.length > 200 || !SINGLE_EMAIL_REGEX.test(targetEmail)) {
      return NextResponse.json(
        { error: 'Unesite ispravnu email adresu.' },
        { status: 400 }
      );
    }

    const primaryEmailLower = authInfo.email ? normalizeEmail(authInfo.email) : '';
    if (primaryEmailLower && primaryEmailLower === targetEmail) {
      return NextResponse.json(
        { error: 'Ova adresa je već primarni email Vašeg naloga.' },
        { status: 400 }
      );
    }

    const userSnap = await dbAdmin.collection('users').doc(authInfo.uid).get();
    const userData = userSnap.exists ? userSnap.data() || {} : {};
    const existingLinked = Array.isArray(userData.linkedEmails)
      ? userData.linkedEmails
          .filter((e): e is string => typeof e === 'string')
          .map((e) => normalizeEmail(e))
      : [];

    if (existingLinked.includes(targetEmail)) {
      return NextResponse.json(
        { error: 'Ova email adresa je već povezana sa Vašim profilom.' },
        { status: 400 }
      );
    }

    // Rate limit: max 5 per 15 min per uid AND per target email
    const uidLimit = checkRateLimit({
      key: `link-otp:uid:${authInfo.uid}`,
      maxRequests: RATE_LIMIT_MAX_REQUESTS,
      windowMs: RATE_LIMIT_WINDOW_MS,
    });
    const emailLimit = checkRateLimit({
      key: `link-otp:email:${targetEmail}`,
      maxRequests: RATE_LIMIT_MAX_REQUESTS,
      windowMs: RATE_LIMIT_WINDOW_MS,
    });

    if (!uidLimit.allowed || !emailLimit.allowed) {
      return NextResponse.json(
        { error: 'Previše zahteva za kod. Sačekajte 15 minuta i pokušajte ponovo.' },
        { status: 429 }
      );
    }

    const langFromBody =
      typeof body.lang === 'string' ? (body.lang.trim() as ResultsEmailLanguage) : undefined;
    const langFromProfile =
      typeof userData.preferredLanguage === 'string'
        ? (userData.preferredLanguage as ResultsEmailLanguage)
        : undefined;
    const rawLang: ResultsEmailLanguage =
      langFromBody && ALLOWED_LANGUAGES.has(langFromBody)
        ? langFromBody
        : langFromProfile && ALLOWED_LANGUAGES.has(langFromProfile)
        ? langFromProfile
        : 'se-lat';
    const lang: ResultsEmailLanguage = rawLang === 'se' ? 'se-lat' : rawLang;

    // Cryptographically secure 6-digit OTP
    const code = String(randomInt(100000, 1000000));
    const codeHash = hashOtpChallenge(authInfo.uid, targetEmail, code);
    const challengeRef = dbAdmin.collection('email_link_challenges').doc(authInfo.uid);

    await challengeRef.set({
      uid: authInfo.uid,
      targetEmail,
      codeHash,
      attempts: 0,
      createdAt: Timestamp.now(),
      expiresAt: Timestamp.fromMillis(Date.now() + OTP_TTL_MS),
    });

    const emailPayload = buildOtpLinkEmailHtml({
      email: targetEmail,
      code,
      lang,
    });

    const mailRes = await sendTransactionalHtmlEmail({
      to: targetEmail,
      subject: emailPayload.subject,
      html: emailPayload.html,
      text: emailPayload.text,
    });

    if (!mailRes.sent) {
      await challengeRef.delete().catch(() => {});
      console.error('[api/auth/link-email/request] OTP email delivery failed:', mailRes.error);
      return NextResponse.json(
        { error: 'Slanje verifikacionog koda trenutno nije uspelo. Pokušajte ponovo za minut.' },
        { status: 503 }
      );
    }

    return NextResponse.json({
      ok: true,
      expiresInSeconds: Math.round(OTP_TTL_MS / 1000),
    });
  } catch (error: any) {
    console.error('[api/auth/link-email/request] Unexpected error:', error);
    return NextResponse.json(
      { error: 'Došlo je do greške pri slanju koda. Pokušajte ponovo.' },
      { status: 500 }
    );
  }
}
