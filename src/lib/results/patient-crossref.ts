import 'server-only';
import { dbAdmin } from '@/lib/firebase/admin';
import {
  normalizeSerbianText,
  searchClinicPatientsReadOnly,
} from '@/lib/firebase/clinic-patients-readonly';

export interface CrossRefPatientMatch {
  key: string;
  fullName: string;
  email: string;
  phone: string;
  dob: string;
  chartId: number | string | null;
  palmUid: string | null;
  palmRole: 'admin' | 'verified' | 'authenticated' | null;
  preferredLanguage: string | null;
  source: 'both' | 'palm_plus' | 'clinic_chart';
}

/**
 * Cross-references `Palm +` registered users (`palm-plus`/`dev-cloned` -> `users`)
 * with the 19.976-chart live clinic registry (`(default)` -> `patients`, strictly READ-ONLY).
 */
export async function searchCrossReferencedPatients(params: {
  q?: string;
  name?: string;
  email?: string;
  limit?: number;
}): Promise<CrossRefPatientMatch[]> {
  const limit = Math.max(1, Math.min(25, params.limit || 12));
  const rawQuery = (params.q || params.name || params.email || '').trim();
  const rawEmail = (params.email || '').trim().toLowerCase();
  if (!rawQuery || rawQuery.length < 2) return [];

  const normQuery = normalizeSerbianText(rawQuery);
  const queryTokens = normQuery.split(' ').filter((t) => t.length >= 2);
  const queryDigits = rawQuery.replace(/[^0-9]/g, '');

  const [clinicMatches, palmSnap] = await Promise.all([
    searchClinicPatientsReadOnly({
      q: params.q,
      name: params.name,
      email: params.email,
      limit: limit * 2,
    }),
    dbAdmin.collection('users').limit(2000).get(),
  ]);

  // Index Palm+ users by lowercase email for fast cross-reference
  const palmByEmail = new Map<
    string,
    {
      uid: string;
      displayName: string;
      email: string;
      phone: string;
      role: 'admin' | 'verified' | 'authenticated';
      preferredLanguage: string | null;
    }
  >();

  const matchedPalmUsers: Array<{
    score: number;
    uid: string;
    displayName: string;
    email: string;
    phone: string;
    role: 'admin' | 'verified' | 'authenticated';
    preferredLanguage: string | null;
  }> = [];

  palmSnap.forEach((docSnap) => {
    const d = docSnap.data() as Record<string, unknown>;
    const email = String(d.email || '').trim().toLowerCase();
    const displayName = String(d.displayName || '').trim();
    const phone = String(d.phone || '').trim();
    const role = (
      d.role === 'admin' || d.role === 'verified' ? d.role : 'authenticated'
    ) as 'admin' | 'verified' | 'authenticated';
    const preferredLanguage =
      typeof d.preferredLanguage === 'string' ? d.preferredLanguage : null;

    const entry = {
      uid: docSnap.id,
      displayName,
      email,
      phone,
      role,
      preferredLanguage,
    };

    if (email) {
      palmByEmail.set(email, entry);
    }

    let score = 0;
    if (rawEmail && email === rawEmail) score += 200;
    else if (email && email.includes(rawQuery.toLowerCase())) score += 130;

    const normName = normalizeSerbianText(displayName);
    const nameTokens = normName.split(' ').filter((t) => t.length >= 2);
    if (queryTokens.length > 0 && nameTokens.length > 0) {
      let exact = 0;
      let prefix = 0;
      for (const qt of queryTokens) {
        if (nameTokens.includes(qt)) exact += 1;
        else if (nameTokens.some((nt) => nt.startsWith(qt) || qt.startsWith(nt))) prefix += 1;
      }
      if (queryTokens.length >= 2) {
        if (exact === queryTokens.length) score += 160;
        else if (exact + prefix >= 2) score += 95 + exact * 20;
      } else if (exact === 1) {
        score += 80;
      } else if (prefix === 1 && queryTokens[0].length >= 3) {
        score += 50;
      }
    }

    const phoneDigits = phone.replace(/[^0-9]/g, '');
    if (queryDigits.length >= 5 && phoneDigits.includes(queryDigits)) {
      score += 120;
    }

    if (score > 0) {
      matchedPalmUsers.push({ score, ...entry });
    }
  });

  // Merge clinic chart matches + Palm+ matches cleanly without duplicates
  const merged = new Map<string, { score: number; match: CrossRefPatientMatch }>();

  for (const pm of matchedPalmUsers) {
    const key = pm.email ? `email:${pm.email}` : `uid:${pm.uid}`;
    merged.set(key, {
      score: pm.score + 25, // prioritize active Palm+ users slightly on ties
      match: {
        key,
        fullName: pm.displayName || pm.email || 'Palm + korisnica',
        email: pm.email,
        phone: pm.phone,
        dob: '',
        chartId: null,
        palmUid: pm.uid,
        palmRole: pm.role,
        preferredLanguage: pm.preferredLanguage,
        source: 'palm_plus',
      },
    });
  }

  for (let i = 0; i < clinicMatches.length; i++) {
    const cm = clinicMatches[i];
    const baseScore = 150 - i * 4 + (cm.email ? 20 : 0);
    const key = cm.email ? `email:${cm.email}` : `chart:${cm.chartId}`;
    const linkedPalm = cm.email ? palmByEmail.get(cm.email) : undefined;
    const existing = merged.get(key);

    if (existing) {
      existing.score = Math.max(existing.score, baseScore) + 30;
      existing.match.chartId = cm.chartId;
      existing.match.dob = cm.dob || existing.match.dob;
      if (!existing.match.phone && cm.phone) existing.match.phone = cm.phone;
      if (existing.match.palmUid) existing.match.source = 'both';
    } else if (linkedPalm) {
      merged.set(key, {
        score: baseScore + 40,
        match: {
          key,
          fullName: cm.fullName || linkedPalm.displayName,
          email: cm.email,
          phone: linkedPalm.phone || cm.phone,
          dob: cm.dob,
          chartId: cm.chartId,
          palmUid: linkedPalm.uid,
          palmRole: linkedPalm.role,
          preferredLanguage: linkedPalm.preferredLanguage,
          source: 'both',
        },
      });
    } else {
      merged.set(key, {
        score: baseScore,
        match: {
          key,
          fullName: cm.fullName,
          email: cm.email,
          phone: cm.phone,
          dob: cm.dob,
          chartId: cm.chartId,
          palmUid: null,
          palmRole: null,
          preferredLanguage: null,
          source: 'clinic_chart',
        },
      });
    }
  }

  return Array.from(merged.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.match);
}
