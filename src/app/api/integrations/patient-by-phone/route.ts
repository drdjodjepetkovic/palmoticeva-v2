import { NextResponse } from 'next/server';
import { verifyBridgeSecret } from '@/lib/results/bridge-auth';
import { normalizeCanonicalPhone } from '@/lib/results/phone-normalize';
import {
  findClinicPatientsByPhoneReadOnly,
  getClinicPatientByChartIdReadOnly,
  type ClinicPatientPublicMatch,
} from '@/lib/firebase/clinic-patients-readonly';
import {
  findUnverifiedPalmUsersByPhone,
  resolvePalmUserForChart,
  type IndexedPalmUser,
} from '@/lib/results/patient-crossref';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function buildPatientPayload(
  chart: ClinicPatientPublicMatch,
  palmUser: IndexedPalmUser | null,
  phoneAnnotation: string | null,
  hasRelativeWarning: boolean
) {
  return {
    chartId: chart.chartId,
    fullName: chart.fullName,
    firstName: chart.firstName,
    lastName: chart.lastName,
    maidenName: chart.maidenName,
    dob: chart.dob,
    firstVisit: chart.firstVisit || '',
    email: chart.email,
    phone: chart.phone,
    phone1: chart.phone1 || '',
    phone2: chart.phone2 || '',
    city: chart.city || '',
    notes: chart.notes || '',
    phoneAnnotation,
    hasRelativeWarning,
    palmUid: palmUser?.uid ?? null,
    palmRole: palmUser?.role ?? null,
    hasFcm: palmUser?.hasFcm ?? false,
    medicalProfile: palmUser?.medicalProfile ?? null,
    unreadResultsCount: palmUser?.unreadResultsCount ?? 0,
  };
}

export async function GET(request: Request) {
  const auth = verifyBridgeSecret(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status || 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const phone = (searchParams.get('phone') || '').trim();
    const chartId = (searchParams.get('chartId') || '').trim();
    const fresh = searchParams.get('fresh') === '1';

    if (!phone && !chartId) {
      return NextResponse.json(
        { error: 'Missing required phone or chartId query parameter.' },
        { status: 400 }
      );
    }

    const canonicalPhone = normalizeCanonicalPhone(phone);

    // 1. Explicit doctor-confirmed linkedChartId resolution
    if (chartId) {
      const chart = await getClinicPatientByChartIdReadOnly(chartId);
      if (chart) {
        const palmUser = await resolvePalmUserForChart({
          chartId: chart.chartId,
          email: chart.email,
          bypassCache: fresh,
        });

        return NextResponse.json({
          success: true,
          canonicalPhone,
          matchStatus: 'linked_chart' as const,
          patient: buildPatientPayload(chart, palmUser, null, false),
          candidates: [],
        });
      }

      if (!phone) {
        return NextResponse.json({
          success: true,
          canonicalPhone: '',
          matchStatus: 'none' as const,
          patient: null,
          candidates: [],
        });
      }
    }

    // 2. Canonical phone lookup across 19,976+ clinic charts (phone1 + phone2)
    const phoneLookup = await findClinicPatientsByPhoneReadOnly(phone);

    if (phoneLookup.matches.length === 1) {
      const hit = phoneLookup.matches[0];
      const palmUser = await resolvePalmUserForChart({
        chartId: hit.chart.chartId,
        email: hit.chart.email,
        bypassCache: fresh,
      });

      return NextResponse.json({
        success: true,
        canonicalPhone: phoneLookup.canonicalPhone || canonicalPhone,
        matchStatus: 'exact_chart' as const,
        patient: buildPatientPayload(
          hit.chart,
          palmUser,
          hit.annotation,
          hit.hasRelativeNote
        ),
        candidates: [],
      });
    }

    if (phoneLookup.matches.length >= 2) {
      const sorted = phoneLookup.matches
        .slice()
        .sort((a, b) => Number(b.chart.chartId || 0) - Number(a.chart.chartId || 0));

      return NextResponse.json({
        success: true,
        canonicalPhone: phoneLookup.canonicalPhone || canonicalPhone,
        matchStatus: 'ambiguous' as const,
        patient: null,
        candidates: sorted.map((m) => ({
          chartId: m.chart.chartId,
          fullName: m.chart.fullName,
          maidenName: m.chart.maidenName,
          dob: m.chart.dob,
          firstVisit: m.chart.firstVisit || '',
          email: m.chart.email,
          phone: m.chart.phone,
          phoneAnnotation: m.annotation,
          hasRelativeWarning: m.hasRelativeNote,
        })),
      });
    }

    // 3. Zero clinic chart matches -> check unverified Palm + profile phone hint
    const unverifiedCandidates = canonicalPhone
      ? await findUnverifiedPalmUsersByPhone(canonicalPhone, fresh)
      : [];

    if (unverifiedCandidates.length > 0) {
      const top = unverifiedCandidates[0];
      return NextResponse.json({
        success: true,
        canonicalPhone,
        matchStatus: 'palm_only_unverified' as const,
        patient: null,
        candidates: [],
        unverifiedPalmCandidate: {
          palmUid: top.uid,
          displayName: top.displayName,
          email: top.email,
          phone: top.phone,
          role: top.role,
        },
      });
    }

    return NextResponse.json({
      success: true,
      canonicalPhone,
      matchStatus: 'none' as const,
      patient: null,
      candidates: [],
    });
  } catch (error: any) {
    console.error('[api/integrations/patient-by-phone] Error:', error);
    return NextResponse.json(
      { error: `Patient phone lookup error: ${error?.message || 'Unknown error'}` },
      { status: 500 }
    );
  }
}
