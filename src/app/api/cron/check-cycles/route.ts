import crypto from 'crypto';
import { NextResponse, type NextRequest } from 'next/server';
import {
  checkLateCyclesAndNotify,
  type CronBreakdown,
} from '@/lib/actions/cron-actions';

const EMPTY_BREAKDOWN: CronBreakdown = {
  period_upcoming: 0,
  fertile_window: 0,
  ovulation: 0,
  cycle_late: 0,
  follow_up: 0,
  papa_annual: 0,
};

/**
 * Constant-time Bearer token comparison (hashes both values to equal 32-byte digests
 * so neither secret content nor length is leaked via timing side channels).
 */
function hasValidCronSecret(request: NextRequest, secret: string): boolean {
  const authHeader = request.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return false;
  }
  const provided = authHeader.slice('Bearer '.length).trim();
  if (!provided) {
    return false;
  }
  const providedDigest = crypto.createHash('sha256').update(provided, 'utf8').digest();
  const expectedDigest = crypto.createHash('sha256').update(secret, 'utf8').digest();
  return crypto.timingSafeEqual(providedDigest, expectedDigest);
}

async function handleCronRequest(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    return NextResponse.json(
      { ok: false, error: 'Cron endpoint is disabled (CRON_SECRET not configured)' },
      { status: 503 }
    );
  }

  if (!hasValidCronSecret(request, cronSecret)) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const dryRunParam = request.nextUrl.searchParams.get('dryRun');
  const dryRun = dryRunParam === '1' || dryRunParam === 'true';

  try {
    const result = await checkLateCyclesAndNotify({ dryRun });
    if (result.success) {
      return NextResponse.json(
        {
          ok: true,
          dryRun: Boolean(result.dryRun),
          sent: result.stats?.sent ?? 0,
          skipped: result.stats?.skipped ?? 0,
          breakdown: result.stats?.breakdown ?? EMPTY_BREAKDOWN,
          failedPushCount: result.stats?.failedPushCount ?? 0,
          invalidTokensCleaned: result.stats?.invalidTokensCleaned ?? 0,
          usersChecked: result.stats?.usersWithFcmToken ?? 0,
          message: result.message,
        },
        { status: 200 }
      );
    }

    return NextResponse.json(
      { ok: false, error: result.error || 'Proactive notification check failed' },
      { status: 500 }
    );
  } catch (error: unknown) {
    console.error('API Route Error in /api/cron/check-cycles:', error);
    return NextResponse.json(
      { ok: false, error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  return handleCronRequest(request);
}

export async function POST(request: NextRequest) {
  return handleCronRequest(request);
}
