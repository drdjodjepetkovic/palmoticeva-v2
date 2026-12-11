"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/hooks/use-auth';
import { useLanguage } from '@/context/language-context';
import { useToast } from '@/hooks/use-toast';
import { MyProfileSidebarNav } from '@/components/layout/my-profile-sidebar-nav';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  searchAllPatientsForAdmin,
  getSendResultDashboardMeta,
  type SendResultDashboardMeta,
  type SentResultLogEntry,
} from '@/lib/actions/admin-actions';
import type { CrossRefPatientMatch } from '@/lib/results/patient-crossref';
import { format } from 'date-fns';
import {
  AlertTriangle,
  BadgeCheck,
  Bell,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  FileUp,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';

type UploadCategory = 'auto' | 'papa' | 'ultrazvuk' | 'brisevi' | 'hp' | 'ostalo';
type EmailLang = 'se-lat' | 'se' | 'en' | 'ru';

type SendApiResponse = {
  success?: boolean;
  error?: string;
  logId?: string;
  deliveryMode?: 'portal_and_email' | 'preupload_and_email';
  targetUid?: string | null;
  recipientEmail?: string;
  recipientName?: string | null;
  fileNames?: string[];
  categories?: string[];
  autoVerified?: boolean;
  papaDateUpdated?: boolean;
  pushSentCount?: number;
  emailStatus?: 'sent' | 'skipped' | 'not_configured' | 'failed';
  emailError?: string | null;
};

const MAX_FILES = 5;
const MAX_SINGLE_BYTES = 15 * 1024 * 1024;
const MAX_TOTAL_BYTES = 18 * 1024 * 1024;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const CATEGORY_OPTIONS: Array<{ value: UploadCategory; label: string }> = [
  { value: 'auto', label: 'Automatski' },
  { value: 'papa', label: 'PAPA test' },
  { value: 'ultrazvuk', label: 'Ultrazvuk' },
  { value: 'brisevi', label: 'Brisevi / PCR' },
  { value: 'hp', label: 'HP nalaz' },
  { value: 'ostalo', label: 'Opšti nalaz' },
];

const CATEGORY_BADGE_LABELS: Record<string, string> = {
  papa: 'PAPA',
  ultrazvuk: 'Ultrazvuk',
  brisevi: 'Brisevi / PCR',
  hp: 'HP nalaz',
  ostalo: 'Opšti',
};

const LANG_OPTIONS: Array<{ value: EmailLang; label: string }> = [
  { value: 'se-lat', label: 'Srpski' },
  { value: 'se', label: 'Српски (ћир.)' },
  { value: 'en', label: 'English' },
  { value: 'ru', label: 'Русский' },
];

function previewDetectCategory(fileName: string): Exclude<UploadCategory, 'auto'> {
  const lower = fileName.toLowerCase();
  if (/bris|pcr|mikro|hlamid|chlam|mikoplaz|myco|ureaplaz|hpv|bakter|kandid|sekret/.test(lower)) {
    return 'brisevi';
  }
  if (/\bhp\b|hp[\s_.-]|patohis|biops|histolog/.test(lower)) return 'hp';
  if (/papa|pap[\s_.-]|citolog/.test(lower)) return 'papa';
  if (/ultrazvuk|uz[\s_.-]|4d|3d|folikul|sonograf/.test(lower)) return 'ultrazvuk';
  return 'ostalo';
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function SendResultInner() {
  const { user, role, loading: authLoading } = useAuth();
  const { language } = useLanguage();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();

  // Dashboard metadata & recent audit log
  const [meta, setMeta] = useState<SendResultDashboardMeta | null>(null);
  const [loadingMeta, setLoadingMeta] = useState(true);

  // Recipient selection (cross-referenced across Palm+ users AND 19.976 live clinic charts)
  const [selectedMatch, setSelectedMatch] = useState<CrossRefPatientMatch | null>(null);
  const [recipientEmail, setRecipientEmail] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [doctorComment, setDoctorComment] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<CrossRefPatientMatch[]>([]);
  const [isSearching, startSearchTransition] = useTransition();
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Files & options
  const [files, setFiles] = useState<File[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [category, setCategory] = useState<UploadCategory>('auto');
  const [emailLang, setEmailLang] = useState<EmailLang>('se-lat');
  const [sendEmailFlag, setSendEmailFlag] = useState(true);
  const [sendPushFlag, setSendPushFlag] = useState(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Submission state
  const [isSending, setIsSending] = useState(false);
  const [lastResult, setLastResult] = useState<SendApiResponse | null>(null);
  const prefilledRef = useRef(false);

  // Guard non-admins
  useEffect(() => {
    if (!authLoading && role !== 'admin') {
      router.push(`/${language}`);
    }
  }, [authLoading, role, router, language]);

  // Pre-fill from query params when coming from /admin/users/[uid]
  useEffect(() => {
    if (prefilledRef.current) return;
    const qpUid = searchParams.get('uid');
    const qpEmail = searchParams.get('email');
    const qpName = searchParams.get('name');
    const qpLang = searchParams.get('lang');
    const qpRole = searchParams.get('role');
    if (qpUid || qpEmail) {
      prefilledRef.current = true;
      if (qpEmail) setRecipientEmail(qpEmail);
      if (qpName) setRecipientName(qpName);
      if (qpLang === 'en' || qpLang === 'ru' || qpLang === 'se' || qpLang === 'se-lat') {
        setEmailLang(qpLang);
      }
      if (qpUid) {
        setSelectedMatch({
          key: `uid:${qpUid}`,
          fullName: qpName || qpEmail || 'Korisnica',
          email: qpEmail || '',
          phone: '',
          dob: '',
          chartId: null,
          palmUid: qpUid,
          palmRole: (qpRole as CrossRefPatientMatch['palmRole']) || 'authenticated',
          preferredLanguage: qpLang || null,
          source: 'palm_plus',
        });
      }
    }
  }, [searchParams]);

  const loadMeta = useCallback(async () => {
    if (!user || role !== 'admin') return;
    setLoadingMeta(true);
    try {
      const idToken = await user.getIdToken();
      const res = await getSendResultDashboardMeta(idToken);
      if (res.data) {
        setMeta(res.data);
      }
    } catch (err) {
      console.error('Failed to load send-result meta:', err);
    } finally {
      setLoadingMeta(false);
    }
  }, [user, role]);

  useEffect(() => {
    if (user && role === 'admin') {
      loadMeta();
    }
  }, [user, role, loadMeta]);

  useEffect(() => {
    return () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    };
  }, []);

  const runSearch = (term: string) => {
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    const cleaned = term.trim();
    if (cleaned.length < 2) {
      setSearchResults([]);
      return;
    }
    searchDebounceRef.current = setTimeout(() => {
      startSearchTransition(async () => {
        if (!user) return;
        const idToken = await user.getIdToken();
        const res = await searchAllPatientsForAdmin(idToken, cleaned);
        if (res.matches) {
          setSearchResults(res.matches);
        }
      });
    }, 220);
  };

  const handleSelectMatch = (m: CrossRefPatientMatch) => {
    setSelectedMatch(m);
    setRecipientEmail(m.email || '');
    setRecipientName(m.fullName || '');
    if (
      m.preferredLanguage === 'en' ||
      m.preferredLanguage === 'ru' ||
      m.preferredLanguage === 'se'
    ) {
      setEmailLang(m.preferredLanguage);
    } else {
      setEmailLang('se-lat');
    }
    setSearchQuery('');
    setSearchResults([]);
    setLastResult(null);
  };

  const handleClearSelectedMatch = () => {
    setSelectedMatch(null);
    setRecipientEmail('');
    setRecipientName('');
    setLastResult(null);
  };

  const addIncomingFiles = (incoming: FileList | File[]) => {
    const incomingArr = Array.from(incoming);
    if (incomingArr.length === 0) return;

    const next = [...files];
    let currentTotal = next.reduce((sum, f) => sum + f.size, 0);

    for (const file of incomingArr) {
      const isPdf =
        file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
      if (!isPdf) {
        toast({
          variant: 'destructive',
          title: 'Dozvoljeni su samo PDF fajlovi',
          description: `Fajl „${file.name}“ nije PDF dokument.`,
        });
        continue;
      }
      if (file.size > MAX_SINGLE_BYTES) {
        toast({
          variant: 'destructive',
          title: 'Fajl je prevelik',
          description: `„${file.name}“ prelazi maksimalnih 15 MB po dokumentu.`,
        });
        continue;
      }
      if (next.length >= MAX_FILES) {
        toast({
          variant: 'destructive',
          title: `Maksimalno ${MAX_FILES} PDF-a odjednom`,
          description: 'Možete poslati najviše 5 PDF nalaza u jednoj poruci.',
        });
        break;
      }
      if (currentTotal + file.size > MAX_TOTAL_BYTES) {
        toast({
          variant: 'destructive',
          title: 'Prekoračen ukupni limit (18 MB)',
          description: 'Zbog Gmail limita, pošaljite ostatak fajlova u posebnoj poruci.',
        });
        break;
      }
      // Avoid exact duplicate file added twice
      const alreadyAdded = next.some(
        (existing) => existing.name === file.name && existing.size === file.size
      );
      if (!alreadyAdded) {
        next.push(file);
        currentTotal += file.size;
      }
    }

    setFiles(next);
    setLastResult(null);
  };

  const removeFileAt = (idx: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  const totalBytes = useMemo(() => files.reduce((sum, f) => sum + f.size, 0), [files]);

  const effectiveCategories = useMemo(
    () =>
      files.map((f) =>
        category === 'auto' ? previewDetectCategory(f.name) : category
      ),
    [files, category]
  );

  const hasPapaSelected = effectiveCategories.includes('papa');
  const trimmedEmail = recipientEmail.trim().toLowerCase();
  const isEmailValid = EMAIL_REGEX.test(trimmedEmail);
  const canSubmit = isEmailValid && files.length > 0 && !isSending;

  const handleSubmit = async () => {
    if (!user || !canSubmit) return;
    setIsSending(true);
    setLastResult(null);

    try {
      const idToken = await user.getIdToken();
      const formData = new FormData();
      formData.append('recipientEmail', trimmedEmail);
      if (recipientName.trim()) {
        formData.append('recipientName', recipientName.trim());
      }
      if (selectedMatch?.palmUid) {
        formData.append('targetUid', selectedMatch.palmUid);
      }
      if (doctorComment.trim()) {
        formData.append(
          'approvedNoteJson',
          JSON.stringify({
            approvedSummary: doctorComment.trim(),
            recommendations: [],
            medications: [],
            doctorName: 'Ginekološka ordinacija Palmotićeva',
          })
        );
      }
      formData.append('category', category);
      formData.append('language', emailLang);
      formData.append('sendEmail', sendEmailFlag ? 'true' : 'false');
      formData.append('sendPush', sendPushFlag ? 'true' : 'false');
      for (const file of files) {
        formData.append('files', file, file.name);
      }

      const response = await fetch('/api/admin/send-result', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
        body: formData,
      });

      const payload = (await response.json().catch(() => ({}))) as SendApiResponse;

      if (!response.ok || !payload.success) {
        toast({
          variant: 'destructive',
          title: 'Slanje nije uspelo',
          description: payload.error || 'Došlo je do greške prilikom slanja nalaza.',
        });
        return;
      }

      setLastResult(payload);
      setFiles([]);
      setDoctorComment('');
      if (fileInputRef.current) fileInputRef.current.value = '';

      if (payload.emailStatus === 'sent') {
        toast({
          title: 'Nalaz uspešno poslat!',
          description: `PDF je sačuvan i poslat na ${payload.recipientEmail}.`,
        });
      } else if (payload.emailStatus === 'not_configured') {
        toast({
          title: 'Nalaz sačuvan u sistemu (email čeka lozinku)',
          description: 'PDF je sačuvan na portalu, ali SMTP lozinka za danka@palmoticeva.com još nije podešena.',
        });
      } else if (payload.emailStatus === 'failed') {
        toast({
          variant: 'destructive',
          title: 'Sačuvano na portalu, ali email nije prošao',
          description: payload.emailError || 'Proverite SMTP podešavanja.',
        });
      } else {
        toast({
          title: 'Nalaz sačuvan na portalu!',
          description: `Fajl je uspešno otpremljen za ${payload.recipientEmail}.`,
        });
      }

      loadMeta();
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Greška mreže',
        description: err?.message || 'Nije moguće kontaktirati server.',
      });
    } finally {
      setIsSending(false);
    }
  };

  const resetForNextPatient = () => {
    setSelectedMatch(null);
    setRecipientEmail('');
    setRecipientName('');
    setDoctorComment('');
    setFiles([]);
    setCategory('auto');
    setEmailLang('se-lat');
    setLastResult(null);
  };

  if (authLoading || role !== 'admin') {
    return (
      <div className="container mx-auto py-10 px-4">
        <Skeleton className="h-96 w-full rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="container mx-auto py-8 px-4 pb-24">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-2xl font-bold tracking-tight text-[#003561]">
            Slanje PDF nalaza pacijentkinji
          </h2>
          <p className="text-sm text-muted-foreground">
            Jednim slanjem nalaz ide u <strong>Palm +</strong> („Moji nalazi“), na email sa PDF prilogom i kao diskretan Push.
          </p>
        </div>
        {!loadingMeta && meta && (
          <Badge
            variant="outline"
            className={cn(
              'self-start sm:self-center px-3 py-1.5 text-xs font-medium rounded-full',
              meta.mailerConfigured
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-amber-300 bg-amber-50 text-amber-900'
            )}
          >
            <Mail className="h-3.5 w-3.5 mr-1.5" />
            {meta.mailerConfigured
              ? `SMTP aktivan: ${meta.senderEmail}`
              : `SMTP čeka lozinku (${meta.senderEmail})`}
          </Badge>
        )}
      </div>

      <Separator className="my-6" />

      <div className="flex flex-col space-y-8 lg:flex-row lg:space-x-12 lg:space-y-0">
        <aside className="lg:w-1/5">
          <MyProfileSidebarNav />
        </aside>

        <div className="flex-1 lg:max-w-4xl space-y-6">
          {!loadingMeta && meta && !meta.mailerConfigured && (
            <Alert className="border-amber-300 bg-amber-50/90 text-amber-950 rounded-xl">
              <AlertTriangle className="h-4 w-4 text-amber-700" />
              <AlertTitle className="text-amber-950 font-semibold">
                Email pošiljalac ({meta.senderEmail}) još nije povezan
              </AlertTitle>
              <AlertDescription className="text-amber-900 text-xs sm:text-sm">
                PDF nalazi će se uredno sačuvati u <strong>Palm +</strong> (i za pacijentkinje koje još nemaju nalog),
                a automatsko slanje emaila sa PDF prilogom proradiće odmah čim se upiše Google App Password u Secret Manager.
              </AlertDescription>
            </Alert>
          )}

          {lastResult?.success && (
            <Card className="border-emerald-300 bg-emerald-50/60 rounded-2xl">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base sm:text-lg text-emerald-900">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                  Slanje završeno za {lastResult.recipientName || lastResult.recipientEmail}
                </CardTitle>
                <CardDescription className="text-emerald-800">
                  {lastResult.recipientEmail} · {lastResult.fileNames?.length || 0} PDF dokument(a)
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs sm:text-sm text-emerald-950">
                <ul className="space-y-1.5">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    {lastResult.deliveryMode === 'portal_and_email'
                      ? 'Sačuvano u Palm + („Moji nalazi“) i poslato obaveštenje u aplikaciji.'
                      : 'Sačuvano za prvu prijavu (Opcija B) — čim se pacijentkinja prijavi ovim Google email-om, nalog se automatski verifikuje i nalaz se pojavljuje u „Moji nalazi“.'}
                  </li>
                  {lastResult.autoVerified && (
                    <li className="flex items-center gap-2">
                      <BadgeCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                      Profil pacijentkinje je automatski verifikovan.
                    </li>
                  )}
                  {lastResult.papaDateUpdated && (
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                      Datum poslednjeg PAPA testa je automatski ažuriran (godišnji podsetnik resetovan).
                    </li>
                  )}
                  {typeof lastResult.pushSentCount === 'number' && lastResult.pushSentCount > 0 && (
                    <li className="flex items-center gap-2">
                      <Bell className="h-4 w-4 text-emerald-600 shrink-0" />
                      Diskretna Push notifikacija poslata na {lastResult.pushSentCount} uređaj(a).
                    </li>
                  )}
                  {lastResult.emailStatus === 'sent' && (
                    <li className="flex items-center gap-2">
                      <Mail className="h-4 w-4 text-emerald-600 shrink-0" />
                      Email sa PDF prilogom uspešno poslat sa {meta?.senderEmail || 'danka@palmoticeva.com'}.
                    </li>
                  )}
                  {lastResult.emailStatus === 'not_configured' && (
                    <li className="flex items-center gap-2 text-amber-800">
                      <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                      Email nije poslat — nedostaje Google App Password za {meta?.senderEmail || 'danka@palmoticeva.com'}.
                    </li>
                  )}
                  {lastResult.emailStatus === 'failed' && (
                    <li className="flex items-center gap-2 text-red-700">
                      <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" />
                      Slanje emaila nije uspelo: {lastResult.emailError || 'SMTP greška'}
                    </li>
                  )}
                </ul>
                <div className="pt-2 flex flex-wrap gap-2">
                  <Button type="button" size="sm" onClick={resetForNextPatient}>
                    Pošalji sledeći nalaz
                  </Button>
                  {lastResult.targetUid && (
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/${language}/admin/users/${lastResult.targetUid}`}>
                        Otvori karton korisnice
                      </Link>
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* MAIN COMPOSER CARD */}
          <Card className="border-[#003561]/15 rounded-2xl shadow-sm">
            <CardHeader className="pb-4">
              <CardTitle className="text-lg text-[#003561] flex items-center gap-2">
                <FileUp className="h-5 w-5 text-[#00A3AD]" />
                1. Primalac nalaza
              </CardTitle>
            <CardDescription>
              Pretraga istovremeno pretražuje <strong>Palm + korisnice</strong> i svih <strong>19.976 kartona ordinacije</strong> (samo čitanje) — ili unesite email ručno.
            </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {selectedMatch ? (
                <div className="space-y-3">
                  <div className="rounded-xl border border-[#00A3AD]/35 bg-[#EAF3F8]/70 p-4 flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[#003561] text-base">
                          {selectedMatch.fullName}
                        </span>
                        {selectedMatch.chartId && (
                          <Badge variant="outline" className="border-[#003561]/30 bg-white text-[#003561] text-[11px]">
                            Karton #{selectedMatch.chartId}
                          </Badge>
                        )}
                        {selectedMatch.palmUid ? (
                          <Badge className="bg-[#003561] text-white text-[11px]">
                            <ShieldCheck className="h-3 w-3 mr-1" />
                            Ima Palm + nalog
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="border-amber-400 bg-amber-50 text-amber-900 text-[11px]">
                            Samo karton (Opcija B)
                          </Badge>
                        )}
                        {selectedMatch.palmRole === 'authenticated' && (
                          <Badge variant="outline" className="border-emerald-500 text-emerald-800 bg-emerald-50 text-[11px]">
                            Biće automatski verifikovana
                          </Badge>
                        )}
                      </div>
                      <p className="text-sm text-[#334155] break-all">
                        {selectedMatch.email || 'Nema upisan email u kartonu — unesite ispod'}
                        {selectedMatch.phone ? ` · ${selectedMatch.phone}` : ''}
                        {selectedMatch.dob ? ` · rođ. ${selectedMatch.dob}` : ''}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={handleClearSelectedMatch}
                      title="Promeni pacijentkinju"
                      className="shrink-0"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                  {!selectedMatch.email && (
                    <div className="space-y-1.5">
                      <Label htmlFor="selected-missing-email" className="text-xs font-semibold text-[#003561]">
                        Unesite email pacijentkinje za slanje *
                      </Label>
                      <Input
                        id="selected-missing-email"
                        type="email"
                        value={recipientEmail}
                        onChange={(e) => setRecipientEmail(e.target.value)}
                        placeholder="npr. ana.petrovic@gmail.com"
                        className="h-11 text-base"
                      />
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Search existing Palm+ patients & 19.976 clinic charts */}
                  <div className="space-y-2">
                    <Label htmlFor="patient-search" className="text-xs font-semibold uppercase tracking-wide text-[#003561]/75">
                      Pretraga kartoteke ordinacije (19.976 kartona) i Palm + korisnica
                    </Label>
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        id="patient-search"
                        value={searchQuery}
                        onChange={(e) => {
                          setSearchQuery(e.target.value);
                          runSearch(e.target.value);
                        }}
                        placeholder="Ime, prezime, broj kartona, email ili telefon..."
                        className="pl-9 h-11 text-base"
                      />
                      {isSearching && (
                        <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />
                      )}
                    </div>
                    {searchResults.length > 0 && (
                      <div className="border rounded-xl max-h-64 overflow-y-auto bg-white shadow-sm divide-y">
                        {searchResults.map((m) => (
                          <button
                            key={m.key}
                            type="button"
                            onClick={() => handleSelectMatch(m)}
                            className="w-full text-left flex items-center justify-between gap-3 p-3 hover:bg-[#EAF3F8]/60 transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-sm text-[#003561] truncate flex items-center gap-1.5">
                                <span className="truncate">{m.fullName}</span>
                                {m.chartId && (
                                  <span className="text-[11px] font-normal text-muted-foreground shrink-0">
                                    #{m.chartId}
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-muted-foreground truncate">
                                {m.email || 'Bez emaila u kartonu'}
                                {m.phone ? ` · ${m.phone}` : ''}
                                {m.dob ? ` · ${m.dob}` : ''}
                              </div>
                            </div>
                            <Badge
                              variant={m.palmUid ? 'default' : 'outline'}
                              className="shrink-0 text-[11px]"
                            >
                              {m.source === 'both'
                                ? 'Karton + Palm +'
                                : m.palmUid
                                ? 'Palm +'
                                : 'Karton'}
                            </Badge>
                          </button>
                        ))}
                      </div>
                    )}
                    {!isSearching && searchQuery.trim().length >= 2 && searchResults.length === 0 && (
                      <p className="text-xs text-muted-foreground">
                        Nema poklapanja za „{searchQuery.trim()}“ — unesite email ispod (Opcija B).
                      </p>
                    )}
                  </div>

                  <div className="relative flex items-center py-1">
                    <div className="flex-grow border-t border-[#003561]/10" />
                    <span className="mx-3 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                      ili unesite email direktno
                    </span>
                    <div className="flex-grow border-t border-[#003561]/10" />
                  </div>

                  {/* Direct email & optional name (Option B ready) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="recipient-email" className="text-xs font-semibold text-[#003561]">
                        Email pacijentkinje *
                      </Label>
                      <Input
                        id="recipient-email"
                        type="email"
                        value={recipientEmail}
                        onChange={(e) => {
                          setRecipientEmail(e.target.value);
                          setLastResult(null);
                        }}
                        placeholder="npr. ana.petrovic@gmail.com"
                        className="h-11 text-base"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="recipient-name" className="text-xs font-semibold text-[#003561]">
                        Ime i prezime (opciono, za pozdrav)
                      </Label>
                      <Input
                        id="recipient-name"
                        type="text"
                        value={recipientName}
                        onChange={(e) => setRecipientName(e.target.value)}
                        placeholder="npr. Ana Petrović"
                        className="h-11 text-base"
                      />
                    </div>
                  </div>

                  {isEmailValid && (
                    <div className="rounded-xl border border-[#F2C94C]/70 bg-[#FDF4D7]/55 px-3.5 py-2.5 text-xs text-[#003561] flex items-start gap-2">
                      <UserPlus className="h-4 w-4 text-[#003561] shrink-0 mt-0.5" />
                      <span>
                        Ako ova adresa već ima <strong>Palm +</strong> nalog, server će ga automatski povezati.
                        Ako još nema nalog (<strong>Opcija B</strong>), PDF se šalje na email i bezbedno čeka — čim se prijavi ovim Google nalogom, automatski postaje verifikovana pacijentkinja i nalazi se pojavljuju u <em>Moji nalazi</em>.
                      </span>
                    </div>
                  )}
                </div>
              )}

              <Separator />

              {/* STEP 2: PDF DROPZONE */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-semibold text-[#003561]">
                    2. PDF nalaz(i)
                  </h3>
                  <span className="text-xs text-muted-foreground">
                    {files.length}/{MAX_FILES} fajlova · {formatBytes(totalBytes)} / 18 MB
                  </span>
                </div>

                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    if (e.dataTransfer.files?.length) {
                      addIncomingFiles(e.dataTransfer.files);
                    }
                  }}
                  className={cn(
                    'rounded-2xl border-2 border-dashed p-6 sm:p-8 text-center cursor-pointer transition-all',
                    isDragging
                      ? 'border-[#F2C94C] bg-[#FDF4D7]/50 scale-[1.01]'
                      : 'border-[#003561]/25 bg-[#F2F6FA]/60 hover:border-[#003561]/50 hover:bg-[#EAF3F8]/60'
                  )}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/pdf,.pdf"
                    multiple
                    className="sr-only"
                    onChange={(e) => {
                      if (e.target.files?.length) {
                        addIncomingFiles(e.target.files);
                      }
                      e.target.value = '';
                    }}
                  />
                  <div className="mx-auto h-12 w-12 rounded-2xl bg-[#003561] text-[#F2C94C] flex items-center justify-center mb-3">
                    <FileUp className="h-6 w-6" />
                  </div>
                  <p className="font-semibold text-sm sm:text-base text-[#003561]">
                    Prevucite PDF nalaze ovde ili kliknite da izaberete fajl
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Samo PDF dokumenti · do 5 fajlova odjednom (max 15 MB po fajlu, 18 MB ukupno)
                  </p>
                </div>

                {files.length > 0 && (
                  <div className="space-y-2">
                    {files.map((file, idx) => {
                      const detected =
                        category === 'auto' ? previewDetectCategory(file.name) : category;
                      return (
                        <div
                          key={`${file.name}-${file.size}-${idx}`}
                          className="flex items-center justify-between gap-3 rounded-xl border border-[#003561]/15 bg-white px-3.5 py-2.5"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="h-9 w-9 rounded-lg bg-[#FDF4D7] text-[#003561] flex items-center justify-center shrink-0">
                              <FileText className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[#003561] truncate" title={file.name}>
                                {file.name}
                              </p>
                              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                <span>{formatBytes(file.size)}</span>
                                <span>·</span>
                                <span className="font-medium text-[#007A82]">
                                  {CATEGORY_BADGE_LABELS[detected] || 'Opšti'}
                                </span>
                              </div>
                            </div>
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => removeFileAt(idx)}
                            className="shrink-0 h-8 w-8 text-muted-foreground hover:text-destructive"
                            title="Ukloni fajl"
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Category pills */}
                <div className="space-y-1.5 pt-1">
                  <Label className="text-xs font-semibold uppercase tracking-wide text-[#003561]/75">
                    Kategorija nalaza
                  </Label>
                  <div className="flex flex-wrap gap-1.5">
                    {CATEGORY_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setCategory(opt.value)}
                        className={cn(
                          'px-3 py-1.5 rounded-full text-xs font-semibold transition-colors',
                          category === opt.value
                            ? 'bg-[#003561] text-white'
                            : 'bg-[#EAF3F8] text-[#003561] hover:bg-[#003561]/10'
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {hasPapaSelected && (
                    <p className="text-xs text-[#007A82] font-medium">
                      Prepoznat PAPA nalaz — datum godišnjeg PAPA podsetnika će se automatski ažurirati na današnji dan.
                    </p>
                  )}
                </div>
                {/* Optional Doctor Comment */}
                <div className="space-y-1.5 pt-2">
                  <Label htmlFor="doctor-comment" className="text-xs font-semibold uppercase tracking-wide text-[#003561]/75">
                    Mišljenje / preporuka lekara (opciono — prikazuje se ispod PDF-a u Moji nalazi)
                  </Label>
                  <Textarea
                    id="doctor-comment"
                    value={doctorComment}
                    onChange={(e) => setDoctorComment(e.target.value)}
                    placeholder="Npr. Nalaz je uredan. Redovna godišnja kontrola..."
                    className="min-h-[84px] text-base"
                  />
                </div>
              </div>

              <Separator />

              {/* STEP 3: LANGUAGE, CHANNELS & CONFIRMATION */}
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold uppercase tracking-wide text-[#003561]/75">
                      Jezik email poruke
                    </Label>
                    <div className="flex flex-wrap gap-1.5">
                      {LANG_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setEmailLang(opt.value)}
                          className={cn(
                            'px-3 py-1.5 rounded-full text-xs font-semibold transition-colors',
                            emailLang === opt.value
                              ? 'bg-[#003561] text-white'
                              : 'bg-[#F2F6FA] text-[#003561] hover:bg-[#EAF3F8]'
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-4 pt-1">
                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="chk-send-email"
                      checked={sendEmailFlag}
                      onCheckedChange={(v) => setSendEmailFlag(v === true)}
                    />
                    <Label htmlFor="chk-send-email" className="text-sm cursor-pointer">
                      Pošalji email sa PDF prilogom ({meta?.senderEmail || 'danka@palmoticeva.com'})
                    </Label>
                  </div>
                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="chk-send-push"
                      checked={sendPushFlag}
                      onCheckedChange={(v) => setSendPushFlag(v === true)}
                    />
                    <Label htmlFor="chk-send-push" className="text-sm cursor-pointer">
                      Diskretan Push u aplikaciju (ako ima nalog)
                    </Label>
                  </div>
                </div>

                {/* Safety summary right before Send */}
                {isEmailValid && files.length > 0 && (
                  <div className="rounded-xl border border-[#003561]/20 bg-[#F2F6FA] p-4 space-y-1.5 text-xs sm:text-sm">
                    <p className="font-semibold text-[#003561]">
                      Provera pre slanja (zaštita od pogrešnog primaoca):
                    </p>
                    <p className="text-[#334155]">
                      Primalac:{' '}
                      <strong>
                        {recipientName.trim() ? `${recipientName.trim()} (${trimmedEmail})` : trimmedEmail}
                      </strong>
                    </p>
                    <p className="text-[#334155]">
                      Dokumenti ({files.length}):{' '}
                      <strong className="break-all">{files.map((f) => f.name).join(', ')}</strong>
                    </p>
                  </div>
                )}

                <Button
                  type="button"
                  onClick={handleSubmit}
                  disabled={!canSubmit}
                  className="w-full sm:w-auto min-h-[48px] px-7 rounded-xl bg-[#003561] hover:bg-[#00284b] text-white font-semibold text-sm sm:text-base"
                >
                  {isSending ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Šaljem nalaz...
                    </>
                  ) : (
                    <>
                      <Send className="mr-2 h-4 w-4" />
                      Pošalji nalaz pacijentkinji
                    </>
                  )}
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* AUDIT LOG: LAST 25 SENT RESULTS */}
          <Card className="rounded-2xl">
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
              <div>
                <CardTitle className="text-base sm:text-lg text-[#003561]">
                  Poslednji poslati nalazi
                </CardTitle>
                <CardDescription>
                  Evidencija slanja{meta && meta.pendingPreverifiedCount > 0 ? ` · ${meta.pendingPreverifiedCount} čeka prvu prijavu u Palm +` : ''}
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={loadMeta}
                disabled={loadingMeta}
                className="h-9"
              >
                <RefreshCw className={cn('h-3.5 w-3.5 mr-1.5', loadingMeta && 'animate-spin')} />
                Osveži
              </Button>
            </CardHeader>
            <CardContent>
              {loadingMeta ? (
                <div className="space-y-2">
                  <Skeleton className="h-16 w-full rounded-xl" />
                  <Skeleton className="h-16 w-full rounded-xl" />
                </div>
              ) : !meta || meta.recentLogs.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-6">
                  Još uvek nema poslatih nalaza kroz ovaj modul.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {meta.recentLogs.map((log: SentResultLogEntry) => {
                    const sentDate = new Date(log.sentAt);
                    const dateLabel = Number.isNaN(sentDate.getTime())
                      ? log.sentAt
                      : format(sentDate, 'dd.MM.yyyy. HH:mm');
                    return (
                      <div
                        key={log.id}
                        className="rounded-xl border border-[#003561]/10 bg-[#F8FAFC] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {log.patientUid || log.targetUid ? (
                              <Link
                                href={`/${language}/admin/users/${log.patientUid || log.targetUid}`}
                                className="font-semibold text-sm text-[#003561] hover:underline truncate"
                              >
                                {log.recipientName || log.recipientEmail}
                              </Link>
                            ) : (
                              <span className="font-semibold text-sm text-[#003561] truncate">
                                {log.recipientName || log.recipientEmail}
                              </span>
                            )}
                            <span className="text-xs text-muted-foreground">{dateLabel}</span>
                          </div>
                          <p className="text-xs text-muted-foreground break-all">
                            {log.recipientEmail}
                          </p>
                          <p className="text-xs text-[#334155] break-all">
                            {log.fileNames.join(', ')} ({formatBytes(log.totalBytes)})
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {log.source === 'medicinski-analizator' && (
                            <Badge variant="outline" className="border-indigo-300 bg-indigo-50 text-indigo-800 text-[11px]">
                              Analizator
                            </Badge>
                          )}
                          {log.noteSaved && (
                            <Badge variant="outline" className="border-[#F2C94C] bg-[#FDF4D7] text-[#003561] text-[11px]">
                              + Preporuka
                            </Badge>
                          )}
                          {log.openedByPatient && (
                            <Badge variant="outline" className="border-emerald-400 bg-emerald-100 text-emerald-900 text-[11px] font-semibold">
                              <Eye className="h-3 w-3 mr-1" />
                              {log.fileNames.length > 1 && log.openedFileCount < log.fileNames.length
                                ? `Otvorila nalaz (${log.openedFileCount}/${log.fileNames.length})`
                                : 'Otvorila nalaz'}
                            </Badge>
                          )}
                          {log.deliveryMode === 'portal_and_email' ? (
                            <Badge variant="outline" className="border-[#003561]/30 bg-white text-[#003561] text-[11px]">
                              Palm +
                            </Badge>
                          ) : log.preuploadClaimed ? (
                            <Badge variant="outline" className="border-emerald-300 bg-emerald-50 text-emerald-800 text-[11px]">
                              <CheckCircle2 className="h-3 w-3 mr-1" />
                              Preuzela u Palm +
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-900 text-[11px]">
                              <Clock className="h-3 w-3 mr-1" />
                              Čeka prijavu
                            </Badge>
                          )}

                          {log.emailStatus === 'sent' && (
                            <Badge variant="outline" className="border-emerald-300 bg-emerald-50 text-emerald-800 text-[11px]">
                              Email poslat
                            </Badge>
                          )}
                          {log.emailStatus === 'not_configured' && (
                            <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-900 text-[11px]">
                              Bez SMTP
                            </Badge>
                          )}
                          {log.emailStatus === 'failed' && (
                            <Badge variant="destructive" className="text-[11px]">
                              Email greška
                            </Badge>
                          )}
                          {log.pushSentCount > 0 && (
                            <Badge variant="outline" className="border-[#00A3AD]/40 bg-[#EAF3F8] text-[#003561] text-[11px]">
                              Push ({log.pushSentCount})
                            </Badge>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

export default function AdminSendResultPage() {
  return (
    <Suspense
      fallback={
        <div className="container mx-auto py-10 px-4">
          <Skeleton className="h-96 w-full rounded-2xl" />
        </div>
      }
    >
      <SendResultInner />
    </Suspense>
  );
}
