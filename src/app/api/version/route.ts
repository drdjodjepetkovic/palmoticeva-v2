import { NextResponse } from 'next/server';
import { APP_BUILD_ID, APP_BUILT_AT, APP_VERSION } from '@/lib/generated-version';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  return NextResponse.json(
    {
      version: APP_VERSION,
      buildId: APP_BUILD_ID,
      builtAt: APP_BUILT_AT,
    },
    {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
        Pragma: 'no-cache',
        Expires: '0',
      },
    }
  );
}
