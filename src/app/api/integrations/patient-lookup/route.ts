import { NextResponse } from 'next/server';
import { verifyBridgeSecret } from '@/lib/results/bridge-auth';
import { searchCrossReferencedPatients } from '@/lib/results/patient-crossref';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = verifyBridgeSecret(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status || 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get('q') || undefined;
    const name = searchParams.get('name') || undefined;
    const email = searchParams.get('email') || undefined;
    const limitParam = Number(searchParams.get('limit') || '10');
    const limit = Number.isFinite(limitParam) ? Math.max(1, Math.min(20, limitParam)) : 10;
    const bypassCache = searchParams.get('fresh') === '1';

    const rawMatches = await searchCrossReferencedPatients({
      q,
      name,
      email,
      limit,
      bypassCache,
    });
    const matches = rawMatches.map((match) => ({
      ...match,
      medicalProfile: match.medicalProfile ?? null,
    }));
    return NextResponse.json({ success: true, matches });
  } catch (error: any) {
    console.error('[api/integrations/patient-lookup] Error:', error);
    return NextResponse.json(
      { error: `Lookup error: ${error?.message || 'Unknown error'}` },
      { status: 500 }
    );
  }
}
