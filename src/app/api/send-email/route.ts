import { NextResponse } from 'next/server';
import { z } from 'zod';

const EXTERNAL_API_URL = 'https://email-sender-cloud-run-921681439350.europe-central2.run.app';

const emailRequestSchema = z.object({
  type: z.enum(['appointment', 'contact']),
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().min(6).max(40),
  preferredDate: z.string().trim().max(30).optional(),
  preferredTimeSlot: z.enum(['morning', 'midday', 'afternoon']).optional(),
  message: z.string().trim().max(2000).optional(),
});

// Simple sliding-window rate limiter per IP (5 requests per 10 minutes)
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = 5;
const rateLimitStore = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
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
    const forwardedFor = request.headers.get('x-forwarded-for');
    const clientIp = forwardedFor ? forwardedFor.split(',')[0].trim() : 'unknown';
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
      name: parsed.data.name,
      email: parsed.data.email,
      phone: parsed.data.phone,
      preferredDate: parsed.data.preferredDate || '',
      preferredTimeSlot: parsed.data.preferredTimeSlot || 'morning',
      message: parsed.data.message || '',
    };

    const response = await fetch(EXTERNAL_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(sanitizedPayload),
    });

    if (!response.ok) {
      const errorData = await response.text();
      console.error('External Email API Error:', response.status, errorData);
      return NextResponse.json(
        { error: 'Failed to send email via external service' },
        { status: 502 }
      );
    }

    const responseData = await response.json();
    return NextResponse.json(responseData, { status: 200 });
  } catch (error) {
    console.error('API Route Error in /api/send-email:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
