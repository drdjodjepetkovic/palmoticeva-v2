
import crypto from 'crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { checkLateCyclesAndNotify } from '@/lib/actions/cron-actions';

function hasValidCronSecret(request: NextRequest, secret: string): boolean {
  const authHeader = request.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return false;
  }
  const provided = Buffer.from(authHeader.slice('Bearer '.length));
  const expected = Buffer.from(secret);
  if (provided.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(provided, expected);
}

export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    return NextResponse.json(
      { error: 'Cron endpoint is disabled (CRON_SECRET not configured)' },
      { status: 503 }
    );
  }

  if (!hasValidCronSecret(request, cronSecret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const result = await checkLateCyclesAndNotify();
    if (result.success) {
      return NextResponse.json(
        { message: result.message, stats: result.stats },
        { status: 200 }
      );
    } else {
      return NextResponse.json({ error: 'Cycle check failed' }, { status: 500 });
    }
  } catch (error: any) {
    console.error('API Route Error in /api/cron/check-cycles:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
