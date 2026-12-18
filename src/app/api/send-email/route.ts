import { NextResponse } from 'next/server';
import { z } from 'zod';
import { isAllowedSendEmailOrigin } from '@/lib/auth/magic-link-origin';
import { isPlayReviewerDemoSubmission } from '@/lib/auth/account-deletion-guard';

const EXTERNAL_API_URL = 'https://email-sender-cloud-run-921681439350.europe-central2.run.app';
const FETCH_TIMEOUT_MS = 10_000;
const CONFIGURED_ORIGIN =
  process.env.NEXT_PUBLIC_PORTAL_URL || process.env.NEXT_PUBLIC_SITE_URL || '';

const stripHeaderBreaks = (val: string) => val.replace(/[\r\n]+/g, ' ').trim();

const emailRequestSchema = z.object({
  type: z.enum(['appointment', 'contact']),
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().min(6).max(40),
  preferredDate: z
    .string()
    .trim()
    .max(30)
    .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Invalid date format')
    .optional(),
  preferredTimeSlot: z.enum(['morning', 'midday', 'afternoon']).optional(),
  message: z.string().trim().max(2000).optional(),
});

// Bounded sliding-window rate limiter per client IP (5 requests per 10 minutes)
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = 5;
const RATE_MAX_ENTRIES = 2000;
const rateLimitStore = new Map<string, number[]>();

function extractClientIp(request: Request): string {
  const forwardedFor = request.headers.get('x-forwarded-for');
  if (!forwardedFor) return 'unknown';
  const hops = forwardedFor
    .split(',')
    .map((h) => h.trim())
    .filter(Boolean);
  if (hops.length === 0) return 'unknown';
  // Behind Google Cloud Load Balancer / Cloud Run, the client IP is appended right before the LB hop
  return hops.length >= 2 ? hops[hops.length - 2] : hops[0];
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  if (rateLimitStore.size >= RATE_MAX_ENTRIES) {
    for (const [key, list] of rateLimitStore.entries()) {
      const fresh = list.filter((ts) => now - ts < RATE_WINDOW_MS);
      if (fresh.length === 0) {
        rateLimitStore.delete(key);
      } else {
        rateLimitStore.set(key, fresh);
      }
    }
    if (rateLimitStore.size >= RATE_MAX_ENTRIES) {
      const oldestKey = rateLimitStore.keys().next().value;
      if (oldestKey) rateLimitStore.delete(oldestKey);
    }
  }

  const timestamps = (rateLimitStore.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (timestamps.length >= RATE_MAX_REQUESTS) {
    rateLimitStore.set(ip, timestamps);
    return true;
  }
  timestamps.push(now);
  rateLimitStore.set(ip, timestamps);
  return false;
}

export async function POST(request: Request) {
  try {
    const origin = request.headers.get('origin');
    if (!isAllowedSendEmailOrigin(origin, CONFIGURED_ORIGIN)) {
      return NextResponse.json({ error: 'Forbidden origin' }, { status: 403 });
    }

    const clientIp = extractClientIp(request);
    if (isRateLimited(clientIp)) {
      return NextResponse.json(
        { error: 'Too many requests. Please try again later.' },
        { status: 429 }
      );
    }

    const rawBody = await request.json();
    const parsed = emailRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid request fields' }, { status: 400 });
    }

    const sanitizedPayload = {
      type: parsed.data.type,
      name: stripHeaderBreaks(parsed.data.name),
      email: stripHeaderBreaks(parsed.data.email),
      phone: stripHeaderBreaks(parsed.data.phone),
      preferredDate: stripHeaderBreaks(parsed.data.preferredDate || ''),
      preferredTimeSlot: parsed.data.preferredTimeSlot || 'morning',
      message: (parsed.data.message || '').replace(/\r\n/g, '\n').trim(),
    };

    if (isPlayReviewerDemoSubmission(sanitizedPayload)) {
      console.info('[api/send-email] Sandboxed Google Play reviewer demo submission (no clinic email sent).');
      return NextResponse.json({ success: true, sandbox: true }, { status: 200 });
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    let response: Response;
    try {
      response = await fetch(EXTERNAL_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(sanitizedPayload),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeoutId);
    }

    if (!response.ok) {
      const errorData = await response.text().catch(() => '');
      console.error('External Email API Error:', response.status, errorData.slice(0, 300));
      return NextResponse.json(
        { error: 'Failed to send email via external service' },
        { status: 502 }
      );
    }

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error) {
    console.error('API Route Error in /api/send-email:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
