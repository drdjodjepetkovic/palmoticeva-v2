import { createHash, timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { authAdmin, dbAdmin } from '@/lib/firebase/admin';
import { requireAuth } from '@/lib/auth/server-auth';
import { normalizeEmail } from '@/lib/results/result-utils';
import { claimPendingResultsForEmails } from '@/lib/results/claim-pending';

export const runtime = 'nodejs';

const MAX_OTP_ATTEMPTS = 5;

function extractBearerToken(request: Request): string | undefined {
  const authHeader = request.headers.get('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return undefined;
  return authHeader.slice(7).trim() || undefined;
}

function hashOtpChallenge(uid: string, targetEmail: string, code: string): string {
  return createHash('sha256').update(`${uid}:${targetEmail}:${code}`).digest('hex');
}

function safeCompareHexHashes(aHex: string, bHex: string): boolean {
  if (!aHex || !bHex || aHex.length !== bHex.length) return false;
  try {
    const aBuf = Buffer.from(aHex, 'hex');
    const bBuf = Buffer.from(bHex, 'hex');
    if (aBuf.length !== bBuf.length || aBuf.length === 0) return false;
    return timingSafeEqual(aBuf, bBuf);
  } catch {
    return false;
  }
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

    const rawCode = typeof body.code === 'string' ? body.code : '';
    const cleanCode = rawCode.replace(/\s+/g, '');
    if (!/^\d{6}$/.test(cleanCode)) {
      return NextResponse.json(
        { error: 'Unesite 6-cifreni kod iz email poruke.' },
        { status: 400 }
      );
    }

    const challengeRef = dbAdmin.collection('email_link_challenges').doc(authInfo.uid);
    const challengeSnap = await challengeRef.get();
    if (!challengeSnap.exists) {
      return NextResponse.json(
        { error: 'Kod nije pronađen ili je istekao. Zatražite novi kod.' },
        { status: 400 }
      );
    }

    const challengeData = challengeSnap.data() || {};
    const targetEmail =
      typeof challengeData.targetEmail === 'string'
        ? normalizeEmail(challengeData.targetEmail)
        : '';
    const storedHash = typeof challengeData.codeHash === 'string' ? challengeData.codeHash : '';
    const attempts = typeof challengeData.attempts === 'number' ? challengeData.attempts : 0;
    const expiresAtMs =
      challengeData.expiresAt && typeof challengeData.expiresAt.toMillis === 'function'
        ? challengeData.expiresAt.toMillis()
        : 0;

    if (!targetEmail || !storedHash || Date.now() > expiresAtMs) {
      await challengeRef.delete().catch(() => {});
      return NextResponse.json(
        { error: 'Kod je istekao (važi 10 minuta). Zatražite novi kod.' },
        { status: 400 }
      );
    }

    if (attempts >= MAX_OTP_ATTEMPTS) {
      await challengeRef.delete().catch(() => {});
      return NextResponse.json(
        { error: 'Previše pogrešnih pokušaja. Zatražite novi kod.' },
        { status: 429 }
      );
    }

    // Optional cross-check if client passed email
    if (typeof body.email === 'string' && body.email.trim()) {
      const providedEmail = normalizeEmail(body.email);
      if (providedEmail !== targetEmail) {
        return NextResponse.json(
          { error: 'Kod je poslat na drugu email adresu. Zatražite novi kod.' },
          { status: 400 }
        );
      }
    }

    const computedHash = hashOtpChallenge(authInfo.uid, targetEmail, cleanCode);
    const matches = safeCompareHexHashes(computedHash, storedHash);

    if (!matches) {
      const nextAttempts = attempts + 1;
      if (nextAttempts >= MAX_OTP_ATTEMPTS) {
        await challengeRef.delete().catch(() => {});
        return NextResponse.json(
          { error: 'Previše pogrešnih pokušaja. Zatražite novi kod.' },
          { status: 429 }
        );
      }
      await challengeRef.update({ attempts: FieldValue.increment(1) });
      return NextResponse.json(
        {
          error: 'Pogrešan 6-cifreni kod. Proverite email i pokušajte ponovo.',
          remainingAttempts: MAX_OTP_ATTEMPTS - nextAttempts,
        },
        { status: 400 }
      );
    }

    // 1. Delete the single-use challenge immediately on success
    await challengeRef.delete().catch(() => {});

    // 2. Ensure targetEmail is NOT already bound to another users/{otherUid} account
    const existingLinkedSnap = await dbAdmin
      .collection('users')
      .where('linkedEmails', 'array-contains', targetEmail)
      .limit(2)
      .get();
    const boundToOtherLinked = existingLinkedSnap.docs.some((d) => d.id !== authInfo.uid);
    if (boundToOtherLinked) {
      return NextResponse.json(
        { error: 'Ova email adresa je već povezana sa drugim Palm + nalogom.' },
        { status: 409 }
      );
    }

    try {
      const existingAuthUser = await authAdmin.getUserByEmail(targetEmail);
      if (existingAuthUser?.uid && existingAuthUser.uid !== authInfo.uid) {
        const otherProfileSnap = await dbAdmin.collection('users').doc(existingAuthUser.uid).get();
        if (otherProfileSnap.exists) {
          return NextResponse.json(
            {
              error:
                'Ova email adresa već ima zaseban Palm + profil. Prijavite se direktno tom adresom putem email linka.',
            },
            { status: 409 }
          );
        }
      }
    } catch {
      // auth/user-not-found is expected and safe
    }

    // Ensure caller's users/{uid} document exists
    const userDocRef = dbAdmin.collection('users').doc(authInfo.uid);
    const userSnap = await userDocRef.get();
    if (!userSnap.exists) {
      return NextResponse.json(
        { error: 'Profil se još učitava — pokušajte ponovo za sekundu.' },
        { status: 409 }
      );
    }

    // 3. Atomically add targetEmail to server-only users/{uid}.linkedEmails[]
    await userDocRef.update({
      linkedEmails: FieldValue.arrayUnion(targetEmail),
    });

    // 4. Immediately claim preverified_emails/{targetEmail} (PDFs + resultNotes)
    //    and check the 19.976 live clinic charts -> auto-verify + clinicChartId
    const claimRes = await claimPendingResultsForEmails({
      uid: authInfo.uid,
      emails: [targetEmail],
      checkClinicChart: true,
      sendNotifications: true,
    });

    return NextResponse.json({
      ok: true,
      linkedEmail: targetEmail,
      claimed: claimRes.claimed,
      filesClaimed: claimRes.filesClaimed,
      notesClaimed: claimRes.notesClaimed,
      verified: claimRes.verified,
      verifiedByClinicChart: claimRes.verifiedByClinicChart,
      clinicChartId: claimRes.clinicChartId,
    });
  } catch (error: any) {
    console.error('[api/auth/link-email/verify] Unexpected error:', error);
    return NextResponse.json(
      { error: 'Došlo je do greške pri potvrdi koda. Pokušajte ponovo.' },
      { status: 500 }
    );
  }
}
