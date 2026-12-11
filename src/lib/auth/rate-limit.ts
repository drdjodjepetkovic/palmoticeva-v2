import 'server-only';

interface RateLimitBucket {
  timestamps: number[];
}

const buckets = new Map<string, RateLimitBucket>();
const MAX_TRACKED_KEYS = 5000;

function pruneBuckets(now: number, windowMs: number) {
  if (buckets.size < MAX_TRACKED_KEYS) return;
  const cutoff = now - windowMs;
  for (const [key, entry] of buckets.entries()) {
    const active = entry.timestamps.filter((t) => t > cutoff);
    if (active.length === 0) {
      buckets.delete(key);
    } else {
      entry.timestamps = active;
    }
  }
}

/**
 * Simple sliding-window in-memory rate limiter (bounded Map per server instance).
 * Returns `{ allowed: true }` if under `maxRequests` within `windowMs`, else `{ allowed: false, retryAfterSeconds }`.
 */
export function checkRateLimit(params: {
  key: string;
  maxRequests: number;
  windowMs: number;
}): { allowed: boolean; retryAfterSeconds?: number } {
  const now = Date.now();
  const cutoff = now - params.windowMs;
  pruneBuckets(now, params.windowMs);

  const existing = buckets.get(params.key);
  const active = existing ? existing.timestamps.filter((t) => t > cutoff) : [];

  if (active.length >= params.maxRequests) {
    const oldestActive = active[0] || now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldestActive + params.windowMs - now) / 1000));
    buckets.set(params.key, { timestamps: active });
    return { allowed: false, retryAfterSeconds };
  }

  active.push(now);
  buckets.set(params.key, { timestamps: active });
  return { allowed: true };
}

export function extractClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for') || '';
  const firstHop = forwarded.split(',')[0]?.trim();
  if (firstHop) return firstHop;
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'unknown';
}
