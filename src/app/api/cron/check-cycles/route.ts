
import { NextResponse, type NextRequest } from 'next/server';
import { checkLateCyclesAndNotify } from '@/lib/actions/cron-actions';

export async function GET(request: NextRequest) {
  const isAppHostingCron = request.headers.get('X-App-Hosting-Cron') === 'true';
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get('authorization');
  const hasValidBearer = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);

  if (process.env.NODE_ENV === 'production' && !isAppHostingCron && !hasValidBearer) {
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
      return NextResponse.json({ error: result.error }, { status: 500 });
    }
  } catch (error: any) {
    console.error('API Route Error in /api/cron/check-cycles:', error);
    return NextResponse.json(
      { error: 'Internal Server Error', details: error.message },
      { status: 500 }
    );
  }
}
