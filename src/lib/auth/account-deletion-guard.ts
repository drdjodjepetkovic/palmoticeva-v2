export const PLAY_REVIEWER_DEMO_EMAIL = 'play-review@palmoticeva.com';
export const PLAY_REVIEWER_DEMO_PHONE_DIGITS = '381600000000';

export const PROTECTED_STAFF_EMAILS = new Set<string>([
  'djordje007@gmail.com',
  'ordinacija@palmoticeva.com',
  'danka@palmoticeva.com',
  'djordje@palmoticeva.com',
]);

export function isPlayReviewerDemoEmail(emailRaw: unknown): boolean {
  return normalizeAccountEmail(emailRaw) === PLAY_REVIEWER_DEMO_EMAIL;
}

export function isPlayReviewerDemoAccount(
  emails?: Array<string | null | undefined>
): boolean {
  if (!Array.isArray(emails)) return false;
  return emails.some((em) => isPlayReviewerDemoEmail(em));
}

/**
 * Detects booking/contact submissions triggered by Google Play human reviewers or Pre-launch test bots
 * signed into the `play-review@palmoticeva.com` ("Ana Petrović (Demo)", "+381600000000") sandbox account,
 * so the UI completes with 200 OK during store reviews without spamming real clinic reception emails.
 */
export function isPlayReviewerDemoSubmission(payload: {
  name?: unknown;
  email?: unknown;
  phone?: unknown;
}): boolean {
  if (isPlayReviewerDemoEmail(payload.email)) {
    return true;
  }
  const phoneDigits = typeof payload.phone === 'string' ? payload.phone.replace(/\D/g, '') : '';
  const rawName = typeof payload.name === 'string' ? payload.name.trim() : '';
  if (phoneDigits === PLAY_REVIEWER_DEMO_PHONE_DIGITS && /\(demo\)/i.test(rawName)) {
    return true;
  }
  return false;
}

export const ACCEPTED_DELETION_CONFIRM_TOKENS = new Set<string>([
  'obriši',
  'obrisi',
  'обриши',
  'delete',
  'удалить',
]);

export function normalizeAccountEmail(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase();
}

export function isProtectedStaffEmail(emailRaw: unknown): boolean {
  const norm = normalizeAccountEmail(emailRaw);
  if (!norm) return false;
  return PROTECTED_STAFF_EMAILS.has(norm);
}

export function isProtectedStaffAccount(params: {
  role?: string | null;
  emails?: Array<string | null | undefined>;
}): boolean {
  if ((params.role || '').trim().toLowerCase() === 'admin') {
    return true;
  }
  if (Array.isArray(params.emails)) {
    for (const em of params.emails) {
      if (isProtectedStaffEmail(em)) {
        return true;
      }
    }
  }
  return false;
}

export function isValidDeletionConfirmation(rawInput: unknown): boolean {
  if (typeof rawInput !== 'string') return false;
  const normalized = rawInput.trim().toLowerCase();
  return ACCEPTED_DELETION_CONFIRM_TOKENS.has(normalized);
}

export type DeletionEligibilityResult =
  | { allowed: true }
  | {
      allowed: false;
      code: 'MISSING_UID' | 'PROTECTED_ACCOUNT' | 'INVALID_CONFIRMATION';
    };

export function checkAccountDeletionEligibility(params: {
  uid?: string | null;
  role?: string | null;
  emails?: Array<string | null | undefined>;
  confirmationText?: unknown;
}): DeletionEligibilityResult {
  const cleanUid = typeof params.uid === 'string' ? params.uid.trim() : '';
  if (!cleanUid || cleanUid.includes('/')) {
    return { allowed: false, code: 'MISSING_UID' };
  }

  if (isProtectedStaffAccount({ role: params.role, emails: params.emails })) {
    return { allowed: false, code: 'PROTECTED_ACCOUNT' };
  }

  if (!isValidDeletionConfirmation(params.confirmationText)) {
    return { allowed: false, code: 'INVALID_CONFIRMATION' };
  }

  return { allowed: true };
}

/**
 * Collects strictly verified email addresses owned by the account being deleted
 * (verified ID-token email, verified Firebase Auth email, Google OAuth provider email,
 * and server-OTP-verified `linkedEmails` — never unverified user input or protected staff emails).
 */
export function collectVerifiedDeletionEmails(params: {
  tokenEmail?: string | null;
  tokenEmailVerified?: boolean;
  authEmail?: string | null;
  authEmailVerified?: boolean;
  providers?: Array<{ providerId?: string | null; email?: string | null }>;
  linkedEmails?: unknown;
}): string[] {
  const verified = new Set<string>();
  const addVerified = (raw: unknown) => {
    const norm = normalizeAccountEmail(raw);
    if (!norm || !norm.includes('@') || norm.includes('/') || isProtectedStaffEmail(norm)) {
      return;
    }
    verified.add(norm);
  };

  if (params.tokenEmailVerified === true) {
    addVerified(params.tokenEmail);
  }
  if (params.authEmailVerified === true) {
    addVerified(params.authEmail);
  }
  if (Array.isArray(params.providers)) {
    for (const p of params.providers) {
      if ((p?.providerId || '').trim().toLowerCase() === 'google.com') {
        addVerified(p?.email);
      }
    }
  }
  if (Array.isArray(params.linkedEmails)) {
    for (const linked of params.linkedEmails) {
      addVerified(linked);
    }
  }

  return Array.from(verified);
}

/**
 * Determines whether a `preverified_emails/{email}` staging doc can be safely purged for `ownerUid`
 * and extracts validated `pending_results/...` Storage object paths without path traversal.
 */
export function evaluatePreverifiedCleanup(
  preverifiedData: Record<string, unknown> | null | undefined,
  ownerUid: string
): { shouldDeleteDoc: boolean; pendingStoragePaths: string[] } {
  if (!preverifiedData || typeof preverifiedData !== 'object' || !ownerUid) {
    return { shouldDeleteDoc: false, pendingStoragePaths: [] };
  }

  const claimedBy =
    typeof preverifiedData.claimedByUid === 'string' ? preverifiedData.claimedByUid.trim() : '';
  const claimingBy =
    typeof preverifiedData.claimingByUid === 'string' ? preverifiedData.claimingByUid.trim() : '';

  if ((claimedBy && claimedBy !== ownerUid) || (claimingBy && claimingBy !== ownerUid)) {
    return { shouldDeleteDoc: false, pendingStoragePaths: [] };
  }

  const paths = new Set<string>();
  if (Array.isArray(preverifiedData.pendingFiles)) {
    for (const entry of preverifiedData.pendingFiles) {
      const rawPath =
        entry && typeof entry === 'object' && typeof (entry as { storagePath?: unknown }).storagePath === 'string'
          ? (entry as { storagePath: string }).storagePath.trim()
          : '';
      if (
        rawPath.startsWith('pending_results/') &&
        rawPath.length > 'pending_results/'.length &&
        !rawPath.includes('..')
      ) {
        paths.add(rawPath);
      }
    }
  }

  return { shouldDeleteDoc: true, pendingStoragePaths: Array.from(paths) };
}
