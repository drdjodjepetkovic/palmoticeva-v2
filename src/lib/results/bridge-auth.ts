import 'server-only';
import { timingSafeEqual } from 'crypto';

/**
 * Verifies the shared bridge secret sent via `X-Palm-Bridge-Secret` header
 * between `Medicinski Analizator` and `Palm +` using constant-time comparison.
 */
export function verifyBridgeSecret(request: Request): { ok: boolean; error?: string; status?: number } {
  const configured = (process.env.PALM_BRIDGE_SECRET || '').trim();
  if (!configured || configured.length < 16) {
    return {
      ok: false,
      status: 503,
      error: 'Bridge secret is not configured on Palm + server.',
    };
  }

  const provided = (request.headers.get('x-palm-bridge-secret') || '').trim();
  if (!provided) {
    return { ok: false, status: 401, error: 'Missing X-Palm-Bridge-Secret header.' };
  }

  const a = Buffer.from(configured, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, status: 403, error: 'Invalid bridge secret.' };
  }

  return { ok: true };
}
