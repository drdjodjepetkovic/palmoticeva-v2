import { NextResponse } from 'next/server';
import { dbAdmin } from '@/lib/firebase/admin';
import { requireAuth } from '@/lib/auth/server-auth';
import { normalizeEmail } from '@/lib/results/result-utils';
import { claimPendingResultsForEmails } from '@/lib/results/claim-pending';

export const runtime = 'nodejs';

function extractBearerToken(request: Request): string | undefined {
  const authHeader = request.headers.get('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return undefined;
  return authHeader.slice(7).trim() || undefined;
}

export async function POST(request: Request) {
  try {
    const idToken = extractBearerToken(request);
    let authInfo: { uid: string; role: string; email: string | null; emailVerified: boolean };
    try {
      authInfo = await requireAuth(idToken);
    } catch {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // P0 #2: Check users/{uid} exists BEFORE touching any pending_results/ files or notes
    const userSnap = await dbAdmin.collection('users').doc(authInfo.uid).get();
    if (!userSnap.exists) {
      return NextResponse.json({ claimed: false, retry: true }, { status: 409 });
    }

    const userData = userSnap.data() || {};
    const verifiedEmails: string[] = [];

    // Strict security invariant: NEVER auto-verify or claim medical files for an unverified Auth email
    if (authInfo.email && authInfo.emailVerified) {
      verifiedEmails.push(normalizeEmail(authInfo.email));
    }

    // Also include server-only OTP-verified linkedEmails[] on users/{uid}
    if (Array.isArray(userData.linkedEmails)) {
      for (const linked of userData.linkedEmails) {
        if (typeof linked === 'string' && linked.includes('@')) {
          verifiedEmails.push(normalizeEmail(linked));
        }
      }
    }

    if (verifiedEmails.length === 0) {
      return NextResponse.json({ claimed: false, reason: 'email_not_verified' });
    }

    const result = await claimPendingResultsForEmails({
      uid: authInfo.uid,
      emails: verifiedEmails,
      checkClinicChart: true,
      sendNotifications: true,
    });

    if (result.userMissing) {
      return NextResponse.json({ claimed: false, retry: true }, { status: 409 });
    }

    return NextResponse.json({
      claimed: result.claimed,
      filesClaimed: result.filesClaimed,
      notesClaimed: result.notesClaimed,
      verified: result.verified,
      verifiedByClinicChart: result.verifiedByClinicChart,
    });
  } catch (error: any) {
    console.error('[api/auth/claim-pending-results] Error:', error);
    return NextResponse.json({ claimed: false, error: 'Claim check failed' }, { status: 500 });
  }
}
