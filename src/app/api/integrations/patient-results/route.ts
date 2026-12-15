import { NextResponse } from 'next/server';
import { dbAdmin, storageAdmin } from '@/lib/firebase/admin';
import { verifyBridgeSecret } from '@/lib/results/bridge-auth';
import {
  findClinicPatientsByPhoneReadOnly,
  getClinicPatientByChartIdReadOnly,
  type ClinicPatientPublicMatch,
} from '@/lib/firebase/clinic-patients-readonly';
import { resolvePalmUserForChart } from '@/lib/results/patient-crossref';
import {
  RESULT_STORAGE_BUCKET,
  detectResultCategory,
  normalizeEmail,
  sanitizePdfFileName,
  type ResultCategoryKey,
} from '@/lib/results/result-utils';
import type { ResultNoteMedication } from '@/types/user';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DAY_MS = 24 * 60 * 60 * 1000;

const CATEGORY_PRIORITY: Record<ResultCategoryKey, number> = {
  hp: 4,
  papa: 3,
  brisevi: 2,
  ultrazvuk: 1,
  ostalo: 0,
};

const CATEGORY_LABELS: Record<ResultCategoryKey, string> = {
  hp: 'Histopatološki (HP) nalaz',
  papa: 'PAPA test',
  brisevi: 'Mikrobiološki / PCR brisevi',
  ultrazvuk: 'Ultrazvučni nalaz',
  ostalo: 'Medicinski nalaz',
};

export interface PatientResultFileRef {
  fileName: string;
  downloadSource: 'palm' | 'analyzer';
  storagePath: string | null;
  analyzerReportId: string | null;
}

export interface PatientResultUnifiedItem {
  id: string;
  source: 'palm_plus' | 'preverified_pending' | 'analizator';
  title: string;
  category: ResultCategoryKey;
  date: string;
  readStatus: 'opened' | 'unopened' | 'unclaimed' | 'analyzer_only';
  daysWaiting: number;
  summary: string | null;
  doctorNote: string | null;
  recommendations: string[];
  medications: ResultNoteMedication[];
  followUpDate: string | null;
  doctorName: string | null;
  files: PatientResultFileRef[];
}

interface InternalTrackedItem {
  item: PatientResultUnifiedItem;
  normalizedFileStems: Set<string>;
  noteOriginSource: string | null;
  pairedWithAnalyzer: boolean;
}

function toValidIso(raw: unknown): string | null {
  if (!raw) return null;
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? null : raw.toISOString();
  }
  if (typeof raw === 'object' && raw !== null) {
    const obj = raw as { toDate?: unknown; toMillis?: unknown; seconds?: unknown; _seconds?: unknown };
    if (typeof obj.toDate === 'function') {
      try {
        const d = (obj.toDate as () => Date)();
        return Number.isNaN(d.getTime()) ? null : d.toISOString();
      } catch {
        return null;
      }
    }
    if (typeof obj.toMillis === 'function') {
      try {
        const ms = (obj.toMillis as () => number)();
        return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
      } catch {
        return null;
      }
    }
    const secs =
      typeof obj.seconds === 'number'
        ? obj.seconds
        : typeof obj._seconds === 'number'
        ? obj._seconds
        : null;
    if (secs !== null) {
      return new Date(secs * 1000).toISOString();
    }
  }
  if (typeof raw === 'string' || typeof raw === 'number') {
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return null;
}

function inferIsoFromFileName(fileName: string): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})[_-]/.exec(fileName);
  if (!m) return null;
  const d = new Date(`${m[1]}T12:00:00.000Z`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function normalizeFileStemForDedup(rawName: string): string {
  const safe = sanitizePdfFileName(rawName).toLowerCase().replace(/\.pdf$/i, '');
  // Strip leading YYYY-MM-DD_ date prefix or pending batchStamp_idx_ prefix and trailing _2/_3 suffix
  return safe
    .replace(/^\d{10,14}_\d+_/, '')
    .replace(/^\d{4}-\d{2}-\d{2}[_-]/, '')
    .replace(/_\d+$/, '')
    .trim();
}

function computeDaysWaiting(isoDate: string, nowMs: number): number {
  const ms = Date.parse(isoDate);
  if (Number.isNaN(ms)) return 0;
  return Math.max(0, Math.floor((nowMs - ms) / DAY_MS));
}

function pickPrimaryCategory(categories: ResultCategoryKey[]): ResultCategoryKey {
  if (categories.length === 0) return 'ostalo';
  const sorted = categories.slice().sort((a, b) => CATEGORY_PRIORITY[b] - CATEGORY_PRIORITY[a]);
  return sorted[0];
}

function normalizeStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => (typeof entry === 'string' ? entry.trim() : ''))
    .filter(Boolean);
}

function normalizeMedications(raw: unknown): ResultNoteMedication[] {
  if (!Array.isArray(raw)) return [];
  const result: ResultNoteMedication[] = [];
  for (const m of raw) {
    if (typeof m === 'string' && m.trim()) {
      result.push({ name: m.trim() });
    } else if (m && typeof m === 'object' && typeof (m as { name?: unknown }).name === 'string') {
      const name = String((m as { name: string }).name).trim();
      if (!name) continue;
      const rawDosage = (m as { dosage?: unknown }).dosage;
      const dosage = typeof rawDosage === 'string' && rawDosage.trim() ? rawDosage.trim() : undefined;
      result.push(dosage ? { name, dosage } : { name });
    }
  }
  return result;
}

function buildResultTitle(
  category: ResultCategoryKey,
  fileNames: string[],
  explicitTitle?: unknown
): string {
  if (typeof explicitTitle === 'string' && explicitTitle.trim()) {
    return explicitTitle.trim().slice(0, 140);
  }
  const baseLabel = CATEGORY_LABELS[category] || CATEGORY_LABELS.ostalo;
  if (fileNames.length === 0) return baseLabel;
  if (fileNames.length > 1) return `${baseLabel} (${fileNames.length} PDF)`;

  const cleanedFile = fileNames[0]
    .replace(/^\d{10,14}_\d+_/, '')
    .replace(/^\d{4}-\d{2}-\d{2}[_-]/, '')
    .replace(/\.pdf$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();

  if (!cleanedFile || cleanedFile.toLowerCase() === 'nalaz') {
    return baseLabel;
  }
  return `${baseLabel} · ${cleanedFile}`.slice(0, 140);
}

async function resolveAuthorizedChart(
  chartIdParam: string,
  phoneParam: string
): Promise<
  | { ok: true; chart: ClinicPatientPublicMatch }
  | { ok: false; status: number; error: string }
> {
  if (chartIdParam) {
    const chart = await getClinicPatientByChartIdReadOnly(chartIdParam);
    if (!chart) {
      return { ok: false, status: 404, error: 'Patient chart not found.' };
    }
    return { ok: true, chart };
  }

  if (phoneParam) {
    const phoneLookup = await findClinicPatientsByPhoneReadOnly(phoneParam);
    if (phoneLookup.matches.length === 0) {
      return {
        ok: false,
        status: 400,
        error: 'Phone does not match any verified clinic chart; explicit chartId required.',
      };
    }
    if (phoneLookup.matches.length > 1) {
      return {
        ok: false,
        status: 400,
        error: 'Ambiguous phone matches multiple clinic charts; explicit chartId required.',
      };
    }
    if (phoneLookup.matches[0].hasRelativeNote) {
      return {
        ok: false,
        status: 400,
        error: 'Phone carries a relative/family annotation; explicit chartId confirmation required.',
      };
    }
    return { ok: true, chart: phoneLookup.matches[0].chart };
  }

  return { ok: false, status: 400, error: 'Missing required chartId or phone query parameter.' };
}

function getAnalyzerBaseUrl(): string {
  return (process.env.ANALYZER_BRIDGE_URL || 'https://nalazi.palmoticeva.com')
    .trim()
    .replace(/\/+$/, '');
}

async function handlePdfDownloadStream(
  searchParams: URLSearchParams,
  chart: ClinicPatientPublicMatch,
  fresh: boolean
): Promise<Response> {
  const source = (searchParams.get('source') || '').trim();
  const storagePath = (searchParams.get('storagePath') || '').trim();
  const reportId = (searchParams.get('reportId') || '').trim();

  const palmUser = await resolvePalmUserForChart({
    chartId: chart.chartId,
    email: chart.email,
    bypassCache: fresh,
  });

  if (source === 'palm') {
    if (
      !storagePath ||
      storagePath.includes('..') ||
      storagePath.startsWith('/') ||
      storagePath.includes('\0')
    ) {
      return NextResponse.json({ error: 'Invalid storagePath parameter.' }, { status: 400 });
    }

    let authorized = false;

    // Rule 1: Strictly belongs to files/${palmUser.uid}/<singleFileName>
    if (palmUser?.uid) {
      const expectedPrefix = `files/${palmUser.uid}/`;
      if (storagePath.startsWith(expectedPrefix)) {
        const relativePart = storagePath.slice(expectedPrefix.length);
        if (relativePart.length > 0 && !relativePart.includes('/')) {
          authorized = true;
        }
      }
    }

    // Rule 2: Strictly listed in preverified_emails/{normalizeEmail(chart.email)}.pendingFiles[].storagePath
    if (!authorized && chart.email) {
      const chartEmailLower = normalizeEmail(chart.email);
      if (chartEmailLower && chartEmailLower.includes('@')) {
        const preSnap = await dbAdmin.collection('preverified_emails').doc(chartEmailLower).get();
        if (preSnap.exists) {
          const pd = preSnap.data() || {};
          const pendingFiles = Array.isArray(pd.pendingFiles) ? pd.pendingFiles : [];
          authorized = pendingFiles.some(
            (pf) =>
              pf &&
              typeof pf === 'object' &&
              typeof (pf as { storagePath?: unknown }).storagePath === 'string' &&
              (pf as { storagePath: string }).storagePath === storagePath
          );
        }
      }
    }

    if (!authorized) {
      return NextResponse.json(
        { error: 'Forbidden: storagePath does not belong to this patient chart.' },
        { status: 403 }
      );
    }

    const gcsFile = storageAdmin.bucket(RESULT_STORAGE_BUCKET).file(storagePath);
    const [exists] = await gcsFile.exists();
    if (!exists) {
      return NextResponse.json({ error: 'PDF file not found in storage.' }, { status: 404 });
    }

    const [buf] = await gcsFile.download();
    const downloadFileName = sanitizePdfFileName(storagePath.split('/').pop() || 'nalaz.pdf');

    return new Response(new Uint8Array(buf), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${downloadFileName}"`,
        'Content-Length': String(buf.length),
        'Cache-Control': 'private, no-store',
      },
    });
  }

  if (source === 'analyzer') {
    if (!reportId || reportId.includes('/') || reportId.includes('..')) {
      return NextResponse.json({ error: 'Missing or invalid reportId parameter.' }, { status: 400 });
    }

    const bridgeSecret = (process.env.PALM_BRIDGE_SECRET || '').trim();
    const analyzerBase = getAnalyzerBaseUrl();
    const upstreamUrl = `${analyzerBase}/api/bridge/report-pdf/${encodeURIComponent(reportId)}`;

    try {
      const upstream = await fetch(upstreamUrl, {
        method: 'GET',
        headers: {
          'X-Palm-Bridge-Secret': bridgeSecret,
        },
        signal: AbortSignal.timeout(15_000),
      });

      if (!upstream.ok) {
        return NextResponse.json(
          { error: `Analyzer PDF endpoint returned HTTP ${upstream.status}.` },
          { status: upstream.status }
        );
      }

      const pdfBytes = await upstream.arrayBuffer();
      const upstreamDisposition = upstream.headers.get('content-disposition');
      const fallbackName = sanitizePdfFileName(`nalaz_${reportId}.pdf`);

      return new Response(pdfBytes, {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': upstreamDisposition || `inline; filename="${fallbackName}"`,
          'Content-Length': String(pdfBytes.byteLength),
          'Cache-Control': 'private, no-store',
        },
      });
    } catch (err: any) {
      console.error('[api/integrations/patient-results] Analyzer PDF proxy error:', err);
      return NextResponse.json(
        { error: `Could not stream PDF from Analyzer: ${err?.message || 'Timeout/unreachable'}` },
        { status: 502 }
      );
    }
  }

  return NextResponse.json(
    { error: "Invalid download parameters: expected source='palm' or source='analyzer'." },
    { status: 400 }
  );
}

export async function GET(request: Request) {
  const auth = verifyBridgeSecret(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status || 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const chartIdParam = (searchParams.get('chartId') || '').trim();
    const phoneParam = (searchParams.get('phone') || '').trim();
    const isDownload = searchParams.get('download') === '1';
    const fresh = searchParams.get('fresh') === '1';

    const resolvedChart = await resolveAuthorizedChart(chartIdParam, phoneParam);
    if (!resolvedChart.ok) {
      return NextResponse.json(
        { success: false, error: resolvedChart.error, items: [] },
        { status: resolvedChart.status }
      );
    }

    const { chart } = resolvedChart;

    if (isDownload) {
      return await handlePdfDownloadStream(searchParams, chart, fresh);
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const palmUser = await resolvePalmUserForChart({
      chartId: chart.chartId,
      email: chart.email,
      bypassCache: fresh,
    });

    const trackedItems: InternalTrackedItem[] = [];

    // 1. Collect delivered results & standalone files for active Palm + account (`files/{uid}/` + `resultNotes`)
    if (palmUser?.uid) {
      const uid = palmUser.uid;
      const prefix = `files/${uid}/`;

      const [userSnap, notesSnap, storageFilesTuple] = await Promise.all([
        dbAdmin.collection('users').doc(uid).get(),
        dbAdmin.collection('users').doc(uid).collection('resultNotes').get(),
        storageAdmin
          .bucket(RESULT_STORAGE_BUCKET)
          .getFiles({ prefix })
          .catch((err) => {
            console.warn('[patient-results] Storage list warning:', err);
            return [[]] as const;
          }),
      ]);

      const userData = userSnap.exists ? userSnap.data() || {} : {};
      const seenSet = new Set<string>(
        Array.isArray(userData.seenResults)
          ? userData.seenResults.filter((s): s is string => typeof s === 'string')
          : []
      );

      interface StorageFileMeta {
        fileName: string;
        storagePath: string;
        originalName: string;
        category: ResultCategoryKey;
        createdIso: string;
      }

      const storageByName = new Map<string, StorageFileMeta>();
      for (const f of storageFilesTuple[0]) {
        if (!f.name || f.name.endsWith('/')) continue;
        const fileName = f.name.slice(prefix.length);
        if (!fileName || fileName.includes('/')) continue;

        const meta = (f.metadata || {}) as Record<string, unknown>;
        const customMeta =
          meta.metadata && typeof meta.metadata === 'object'
            ? (meta.metadata as Record<string, unknown>)
            : {};
        const originalName =
          typeof customMeta.originalName === 'string' && customMeta.originalName.trim()
            ? customMeta.originalName.trim()
            : fileName;
        const metaCat = typeof customMeta.category === 'string' ? customMeta.category : null;
        const category = detectResultCategory(originalName || fileName, metaCat);
        const createdIso =
          toValidIso(meta.timeCreated) ||
          toValidIso(meta.updated) ||
          inferIsoFromFileName(fileName) ||
          nowIso;

        storageByName.set(fileName, {
          fileName,
          storagePath: f.name,
          originalName,
          category,
          createdIso,
        });
      }

      const claimedFileNames = new Set<string>();

      for (const noteDoc of notesSnap.docs) {
        const nd = (noteDoc.data() || {}) as Record<string, unknown>;
        const noteFileNames = Array.isArray(nd.fileNames)
          ? nd.fileNames
              .filter((fn): fn is string => typeof fn === 'string' && fn.trim().length > 0)
              .map((fn) => fn.trim())
          : [];

        const stemSet = new Set<string>();
        const fileCategories: ResultCategoryKey[] = [];
        let earliestFileIso: string | null = null;

        const files: PatientResultFileRef[] = noteFileNames.map((fn) => {
          claimedFileNames.add(fn);
          stemSet.add(normalizeFileStemForDedup(fn));
          const sf = storageByName.get(fn);
          if (sf) {
            stemSet.add(normalizeFileStemForDedup(sf.originalName));
            fileCategories.push(sf.category);
            if (!earliestFileIso) earliestFileIso = sf.createdIso;
          } else {
            fileCategories.push(detectResultCategory(fn));
          }
          return {
            fileName: fn,
            downloadSource: 'palm',
            storagePath: sf ? sf.storagePath : `files/${uid}/${fn}`,
            analyzerReportId: null,
          };
        });

        const category = pickPrimaryCategory(fileCategories);
        const isOpened =
          noteFileNames.length > 0 ? noteFileNames.some((fn) => seenSet.has(fn)) : true;
        const readStatus = isOpened ? 'opened' : 'unopened';
        const dateIso =
          toValidIso(nd.approvedAt) ||
          earliestFileIso ||
          (noteFileNames[0] ? inferIsoFromFileName(noteFileNames[0]) : null) ||
          nowIso;

        const summary =
          typeof nd.approvedSummary === 'string' && nd.approvedSummary.trim()
            ? nd.approvedSummary.trim()
            : null;
        const doctorNote =
          typeof nd.doctorNote === 'string' && nd.doctorNote.trim() ? nd.doctorNote.trim() : null;
        const followUpDate =
          typeof nd.followUpDate === 'string' && nd.followUpDate.trim()
            ? nd.followUpDate.trim()
            : null;
        const doctorName =
          typeof nd.doctorName === 'string' && nd.doctorName.trim() ? nd.doctorName.trim() : null;

        trackedItems.push({
          normalizedFileStems: stemSet,
          noteOriginSource: typeof nd.source === 'string' ? nd.source : null,
          pairedWithAnalyzer: false,
          item: {
            id: `palm_note:${noteDoc.id}`,
            source: 'palm_plus',
            title: buildResultTitle(category, noteFileNames),
            category,
            date: dateIso,
            readStatus,
            daysWaiting: isOpened ? 0 : computeDaysWaiting(dateIso, nowMs),
            summary,
            doctorNote,
            recommendations: normalizeStringArray(nd.recommendations),
            medications: normalizeMedications(nd.medications),
            followUpDate,
            doctorName,
            files,
          },
        });
      }

      // Standalone uploaded PDFs in files/{uid}/ that do not have an associated resultNote
      for (const [fn, sf] of storageByName.entries()) {
        if (claimedFileNames.has(fn)) continue;
        const isOpened = seenSet.has(fn);
        const stemSet = new Set<string>([
          normalizeFileStemForDedup(fn),
          normalizeFileStemForDedup(sf.originalName),
        ]);

        trackedItems.push({
          normalizedFileStems: stemSet,
          noteOriginSource: null,
          pairedWithAnalyzer: false,
          item: {
            id: `palm_file:${fn}`,
            source: 'palm_plus',
            title: buildResultTitle(sf.category, [sf.originalName || fn]),
            category: sf.category,
            date: sf.createdIso,
            readStatus: isOpened ? 'opened' : 'unopened',
            daysWaiting: isOpened ? 0 : computeDaysWaiting(sf.createdIso, nowMs),
            summary: null,
            doctorNote: null,
            recommendations: [],
            medications: [],
            followUpDate: null,
            doctorName: null,
            files: [
              {
                fileName: fn,
                downloadSource: 'palm',
                storagePath: sf.storagePath,
                analyzerReportId: null,
              },
            ],
          },
        });
      }
    }

    // 2. Collect unclaimed Option B results from `preverified_emails/{normalizeEmail(chart.email)}`
    if (chart.email) {
      const chartEmailLower = normalizeEmail(chart.email);
      if (chartEmailLower && chartEmailLower.includes('@')) {
        const preSnap = await dbAdmin.collection('preverified_emails').doc(chartEmailLower).get();
        if (preSnap.exists) {
          const pd = (preSnap.data() || {}) as Record<string, unknown>;
          const rawPendingFiles = Array.isArray(pd.pendingFiles) ? pd.pendingFiles : [];
          const rawPendingNotes = Array.isArray(pd.pendingNotes) ? pd.pendingNotes : [];

          interface CleanPendingFile {
            storagePath: string;
            fileName: string;
            originalName: string;
            category: ResultCategoryKey;
            uploadedAtIso: string;
          }

          const pendingFiles: CleanPendingFile[] = [];
          const pendingByPath = new Map<string, CleanPendingFile>();

          for (const entry of rawPendingFiles) {
            if (!entry || typeof entry !== 'object') continue;
            const e = entry as Record<string, unknown>;
            const storagePath = typeof e.storagePath === 'string' ? e.storagePath.trim() : '';
            if (!storagePath) continue;
            const fileName =
              typeof e.fileName === 'string' && e.fileName.trim()
                ? e.fileName.trim()
                : storagePath.split('/').pop() || 'nalaz.pdf';
            const originalName =
              typeof e.originalName === 'string' && e.originalName.trim()
                ? e.originalName.trim()
                : fileName;
            const category = detectResultCategory(
              originalName || fileName,
              typeof e.category === 'string' ? e.category : null
            );
            const uploadedAtIso =
              toValidIso(e.uploadedAt) ||
              toValidIso(pd.updatedAt) ||
              inferIsoFromFileName(fileName) ||
              nowIso;

            const clean: CleanPendingFile = {
              storagePath,
              fileName,
              originalName,
              category,
              uploadedAtIso,
            };
            pendingFiles.push(clean);
            pendingByPath.set(storagePath, clean);
          }

          const hasUnclaimedItems =
            pd.claimed !== true || pendingFiles.length > 0 || rawPendingNotes.length > 0;

          if (hasUnclaimedItems) {
            const consumedPendingPaths = new Set<string>();

            rawPendingNotes.forEach((rawNote, idx) => {
              if (!rawNote || typeof rawNote !== 'object') return;
              const pn = rawNote as Record<string, unknown>;
              const noteStoragePaths = Array.isArray(pn.fileStoragePaths)
                ? pn.fileStoragePaths.filter((p): p is string => typeof p === 'string' && p.length > 0)
                : [];
              const noteFileNames = Array.isArray(pn.fileNames)
                ? pn.fileNames.filter((f): f is string => typeof f === 'string' && f.length > 0)
                : [];

              const matchedFiles: CleanPendingFile[] = [];
              if (noteStoragePaths.length > 0) {
                for (const sp of noteStoragePaths) {
                  const found = pendingByPath.get(sp);
                  if (found) {
                    matchedFiles.push(found);
                    consumedPendingPaths.add(sp);
                  }
                }
              } else if (noteFileNames.length > 0) {
                for (const fn of noteFileNames) {
                  const found = pendingFiles.find(
                    (pf) => pf.fileName === fn && !consumedPendingPaths.has(pf.storagePath)
                  );
                  if (found) {
                    matchedFiles.push(found);
                    consumedPendingPaths.add(found.storagePath);
                  }
                }
              }

              const stemSet = new Set<string>();
              for (const fn of noteFileNames) stemSet.add(normalizeFileStemForDedup(fn));
              for (const mf of matchedFiles) {
                stemSet.add(normalizeFileStemForDedup(mf.fileName));
                stemSet.add(normalizeFileStemForDedup(mf.originalName));
              }

              const category = pickPrimaryCategory(
                matchedFiles.length > 0
                  ? matchedFiles.map((mf) => mf.category)
                  : noteFileNames.map((fn) => detectResultCategory(fn))
              );
              const dateIso =
                toValidIso(pn.approvedAt) ||
                matchedFiles[0]?.uploadedAtIso ||
                toValidIso(pd.updatedAt) ||
                nowIso;

              const noteId =
                typeof pn.pendingNoteId === 'string' && pn.pendingNoteId
                  ? pn.pendingNoteId
                  : String(idx);

              trackedItems.push({
                normalizedFileStems: stemSet,
                noteOriginSource: typeof pn.source === 'string' ? pn.source : null,
                pairedWithAnalyzer: false,
                item: {
                  id: `pending_note:${noteId}`,
                  source: 'preverified_pending',
                  title: buildResultTitle(
                    category,
                    matchedFiles.length > 0 ? matchedFiles.map((m) => m.fileName) : noteFileNames
                  ),
                  category,
                  date: dateIso,
                  readStatus: 'unclaimed',
                  daysWaiting: computeDaysWaiting(dateIso, nowMs),
                  summary:
                    typeof pn.approvedSummary === 'string' && pn.approvedSummary.trim()
                      ? pn.approvedSummary.trim()
                      : null,
                  doctorNote:
                    typeof pn.doctorNote === 'string' && pn.doctorNote.trim()
                      ? pn.doctorNote.trim()
                      : null,
                  recommendations: normalizeStringArray(pn.recommendations),
                  medications: normalizeMedications(pn.medications),
                  followUpDate:
                    typeof pn.followUpDate === 'string' && pn.followUpDate.trim()
                      ? pn.followUpDate.trim()
                      : null,
                  doctorName:
                    typeof pn.doctorName === 'string' && pn.doctorName.trim()
                      ? pn.doctorName.trim()
                      : null,
                  files: matchedFiles.map((mf) => ({
                    fileName: mf.fileName,
                    downloadSource: 'palm',
                    storagePath: mf.storagePath,
                    analyzerReportId: null,
                  })),
                },
              });
            });

            for (const pf of pendingFiles) {
              if (consumedPendingPaths.has(pf.storagePath)) continue;
              const stemSet = new Set<string>([
                normalizeFileStemForDedup(pf.fileName),
                normalizeFileStemForDedup(pf.originalName),
              ]);

              trackedItems.push({
                normalizedFileStems: stemSet,
                noteOriginSource: null,
                pairedWithAnalyzer: false,
                item: {
                  id: `pending_file:${pf.storagePath}`,
                  source: 'preverified_pending',
                  title: buildResultTitle(pf.category, [pf.originalName || pf.fileName]),
                  category: pf.category,
                  date: pf.uploadedAtIso,
                  readStatus: 'unclaimed',
                  daysWaiting: computeDaysWaiting(pf.uploadedAtIso, nowMs),
                  summary: null,
                  doctorNote: null,
                  recommendations: [],
                  medications: [],
                  followUpDate: null,
                  doctorName: null,
                  files: [
                    {
                      fileName: pf.fileName,
                      downloadSource: 'palm',
                      storagePath: pf.storagePath,
                      analyzerReportId: null,
                    },
                  ],
                },
              });
            }
          }
        }
      }
    }

    // 3. Query Medicinski Analizator bridge for unsent / analyzer-only reports (6s timeout, graceful catch)
    const bridgeSecret = (process.env.PALM_BRIDGE_SECRET || '').trim();
    const analyzerBase = getAnalyzerBaseUrl();
    const patientQueryName = [chart.firstName, chart.lastName].filter(Boolean).join(' ');
    const analyzerReportsUrl = `${analyzerBase}/api/bridge/reports?chartId=${encodeURIComponent(
      String(chart.chartId)
    )}&phone=${encodeURIComponent(chart.phone || phoneParam || '')}&email=${encodeURIComponent(
      chart.email || ''
    )}&name=${encodeURIComponent(patientQueryName)}`;

    try {
      const analyzerRes = await fetch(analyzerReportsUrl, {
        method: 'GET',
        headers: {
          'X-Palm-Bridge-Secret': bridgeSecret,
        },
        signal: AbortSignal.timeout(6000),
      });

      if (analyzerRes.ok) {
        const rawJson = await analyzerRes.json().catch(() => null);
        const rawReports: unknown[] = Array.isArray(rawJson)
          ? rawJson
          : Array.isArray(rawJson?.reports)
          ? rawJson.reports
          : Array.isArray(rawJson?.items)
          ? rawJson.items
          : Array.isArray(rawJson?.data)
          ? rawJson.data
          : [];

        for (const entry of rawReports) {
          if (!entry || typeof entry !== 'object') continue;
          const rep = entry as Record<string, unknown>;
          const reportId = String(rep.id ?? rep.reportId ?? rep._id ?? '').trim();
          if (!reportId) continue;

          const repFileNames: string[] = [];
          for (const candidate of [rep.originalFileName, rep.fileName, rep.pdfFileName]) {
            if (typeof candidate === 'string' && candidate.trim()) {
              repFileNames.push(candidate.trim());
            }
          }
          if (Array.isArray(rep.fileNames)) {
            for (const fn of rep.fileNames) {
              if (typeof fn === 'string' && fn.trim()) repFileNames.push(fn.trim());
            }
          }

          const repStems = Array.from(
            new Set(repFileNames.map((fn) => normalizeFileStemForDedup(fn)).filter(Boolean))
          );

          const rawSummary = rep.approvedSummary ?? rep.summary ?? rep.patientSummary;
          const repSummary =
            typeof rawSummary === 'string' && rawSummary.trim() ? rawSummary.trim() : null;
          const rawDoctorNote = rep.doctorNote ?? rep.note;
          const repDoctorNote =
            typeof rawDoctorNote === 'string' && rawDoctorNote.trim()
              ? rawDoctorNote.trim()
              : null;
          const repRecommendations = normalizeStringArray(rep.recommendations);
          const repMedications = normalizeMedications(rep.medications);
          const rawFollowUp = rep.followUpDate ?? rep.controlDate;
          const repFollowUpDate =
            typeof rawFollowUp === 'string' && rawFollowUp.trim() ? rawFollowUp.trim() : null;
          const rawDoctorName = rep.doctorName ?? rep.approvedBy;
          const repDoctorName =
            typeof rawDoctorName === 'string' && rawDoctorName.trim()
              ? rawDoctorName.trim()
              : null;

          const repDateIso =
            toValidIso(rep.date) ||
            toValidIso(rep.sentAt) ||
            toValidIso(rep.approvedAt) ||
            toValidIso(rep.createdAt) ||
            toValidIso(rep.uploadedAt) ||
            nowIso;

          const explicitTitle = rep.title ?? rep.testType ?? rep.reportType;
          const repCategory = detectResultCategory(
            [
              typeof explicitTitle === 'string' ? explicitTitle : '',
              ...repFileNames,
            ]
              .filter(Boolean)
              .join(' '),
            typeof rep.category === 'string' ? rep.category : null
          );

          // Deduplicate against already-synced Palm + / preverified_pending items
          const matchedExisting = trackedItems.find((t) => {
            if (t.pairedWithAnalyzer) return false;
            if (repStems.some((stem) => stem.length >= 3 && t.normalizedFileStems.has(stem))) {
              return true;
            }
            if (
              repSummary &&
              repSummary.length >= 20 &&
              t.item.summary &&
              t.item.summary.toLowerCase() === repSummary.toLowerCase()
            ) {
              return true;
            }
            if (
              t.noteOriginSource === 'medicinski-analizator' &&
              t.item.category === repCategory &&
              t.item.date.slice(0, 10) === repDateIso.slice(0, 10)
            ) {
              return true;
            }
            return false;
          });

          if (matchedExisting) {
            matchedExisting.pairedWithAnalyzer = true;
            for (const f of matchedExisting.item.files) {
              if (!f.analyzerReportId) {
                f.analyzerReportId = reportId;
              }
            }
            if (!matchedExisting.item.summary && repSummary) {
              matchedExisting.item.summary = repSummary;
            }
            if (!matchedExisting.item.doctorNote && repDoctorNote) {
              matchedExisting.item.doctorNote = repDoctorNote;
            }
            if (matchedExisting.item.recommendations.length === 0 && repRecommendations.length > 0) {
              matchedExisting.item.recommendations = repRecommendations;
            }
            if (matchedExisting.item.medications.length === 0 && repMedications.length > 0) {
              matchedExisting.item.medications = repMedications;
            }
            if (!matchedExisting.item.followUpDate && repFollowUpDate) {
              matchedExisting.item.followUpDate = repFollowUpDate;
            }
            if (!matchedExisting.item.doctorName && repDoctorName) {
              matchedExisting.item.doctorName = repDoctorName;
            }
            continue;
          }

          const hasPdf = rep.hasPdf !== false;
          const displayPdfName = sanitizePdfFileName(repFileNames[0] || `nalaz_${reportId}.pdf`);

          trackedItems.push({
            normalizedFileStems: new Set(repStems),
            noteOriginSource: 'analizator',
            pairedWithAnalyzer: true,
            item: {
              id: `analyzer:${reportId}`,
              source: 'analizator',
              title: buildResultTitle(repCategory, repFileNames, explicitTitle),
              category: repCategory,
              date: repDateIso,
              readStatus: 'analyzer_only',
              daysWaiting: computeDaysWaiting(repDateIso, nowMs),
              summary: repSummary,
              doctorNote: repDoctorNote,
              recommendations: repRecommendations,
              medications: repMedications,
              followUpDate: repFollowUpDate,
              doctorName: repDoctorName,
              files: hasPdf
                ? [
                    {
                      fileName: displayPdfName,
                      downloadSource: 'analyzer',
                      storagePath: null,
                      analyzerReportId: reportId,
                    },
                  ]
                : [],
            },
          });
        }
      }
    } catch (analyzerErr) {
      // Graceful fallback when Analyzer bridge endpoint is unreachable or not yet deployed
      console.warn('[api/integrations/patient-results] Analyzer bridge skipped:', analyzerErr);
    }

    const items = trackedItems
      .map((t) => t.item)
      .sort((a, b) => {
        const msA = Date.parse(a.date) || 0;
        const msB = Date.parse(b.date) || 0;
        return msB - msA;
      });

    return NextResponse.json({
      success: true,
      chartId: chart.chartId,
      patientName: chart.fullName,
      palmUid: palmUser?.uid || null,
      items,
    });
  } catch (error: any) {
    console.error('[api/integrations/patient-results] Error:', error);
    return NextResponse.json(
      { error: `Patient results error: ${error?.message || 'Unknown error'}` },
      { status: 500 }
    );
  }
}
