
"use client";

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/use-auth';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Search, Loader2, BellRing, FlaskConical, BadgeCheck, UserCheck, FileUp } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  searchUsers,
  getPendingVerifications,
  verifyUser,
  sendTestPushToSelf,
  dryRunCycleNotifications,
} from '@/lib/actions/admin-actions';
import type { CronCandidatePreview, CronCheckResult, CronReminderKind } from '@/lib/actions/cron-actions';
import { type UserProfile } from '@/types/user';
import { Separator } from '@/components/ui/separator';
import { useToast } from '@/hooks/use-toast';
import { setupNotifications } from '@/lib/firebase/client';
import { MyProfileSidebarNav } from '@/components/layout/my-profile-sidebar-nav';
import { useLanguage } from '@/context/language-context';
import Link from 'next/link';
import AiInsights from '@/components/admin/ai-insights';

const CRON_KIND_LABELS: Record<CronReminderKind, string> = {
  period_upcoming: 'Predstojeći ciklus',
  fertile_window: 'Plodni dani',
  ovulation: 'Ovulacija',
  cycle_late: 'Kašnjenje ciklusa',
  follow_up: 'Kontrolni pregled',
  papa_annual: 'Godišnji PAPA',
};

function formatCronCandidateLine(c: CronCandidatePreview): string {
  const kindLabel = CRON_KIND_LABELS[c.kind] || c.kind;
  if (c.kind === 'cycle_late') {
    return `${kindLabel} — kasni ${c.daysLate} d. (poslednji ciklus: ${c.lastCycleDate})`;
  }
  const dateInfo = c.targetDate ? `termin: ${c.targetDate}` : `ref: ${c.lastCycleDate}`;
  return `${kindLabel} (${dateInfo})`;
}

export default function AdminPage() {
  const { user, userProfile, role, loading } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const { language } = useLanguage();

  const [searchTerm, setSearchTerm] = useState('');
  const [isSearching, startSearchTransition] = useTransition();
  const [searchResults, setSearchResults] = useState<UserProfile[]>([]);
  const [pendingVerifications, setPendingVerifications] = useState<UserProfile[]>([]);
  const [loadingPending, setLoadingPending] = useState(true);
  const [verifyingUid, setVerifyingUid] = useState<string | null>(null);
  const [isRegisteringDevice, setIsRegisteringDevice] = useState(false);
  const [isTestingPush, setIsTestingPush] = useState(false);
  const [isTestingDelayedPush, setIsTestingDelayedPush] = useState(false);
  const [isRunningDryRun, setIsRunningDryRun] = useState(false);
  const [dryRunResult, setDryRunResult] = useState<CronCheckResult | null>(null);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!user || role !== 'admin') return;
    let active = true;
    const loadPending = async () => {
      setLoadingPending(true);
      try {
        const idToken = await user.getIdToken();
        const res = await getPendingVerifications(idToken);
        if (active && res.users) {
          setPendingVerifications(res.users);
        }
      } catch (err) {
        console.error('Failed to load pending verifications:', err);
      } finally {
        if (active) setLoadingPending(false);
      }
    };
    loadPending();
    return () => {
      active = false;
    };
  }, [user, role]);

  const handleQuickVerify = async (targetUid: string) => {
    if (!user) return;
    setVerifyingUid(targetUid);
    try {
      const idToken = await user.getIdToken();
      const res = await verifyUser(idToken, targetUid);
      if (res.success) {
        setPendingVerifications((prev) => prev.filter((u) => u.uid !== targetUid));
        toast({ title: 'Verifikovana!', description: 'Pacijentkinja je uspešno verifikovana i obaveštena.' });
      } else {
        toast({ variant: 'destructive', title: 'Greška', description: res.error || 'Verifikacija nije uspela.' });
      }
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Greška', description: err?.message || 'Verifikacija nije uspela.' });
    } finally {
      setVerifyingUid(null);
    }
  };

  const handleRegisterAdminDevice = async () => {
    if (!user) return;
    setIsRegisteringDevice(true);
    try {
      const res = await setupNotifications(user);
      if (res.success) {
        toast({
          title: 'Uređaj registrovan!',
          description: `Novi push token je sačuvan (${res.token?.slice(0, 10)}...). Sada kliknite „Pošalji test push odmah“.`,
        });
      } else {
        toast({
          variant: 'destructive',
          title: 'Registracija nije uspela',
          description: res.error || (res.reason === 'denied' ? 'Dozvola za obaveštenja je blokirana u pregledaču.' : 'Pregledač ne podržava Web Push.'),
        });
      }
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Greška', description: err?.message || 'Greška pri registraciji.' });
    } finally {
      setIsRegisteringDevice(false);
    }
  };

  const handleTestPushSelf = async (delaySeconds = 0) => {
    if (!user) return;
    if (delaySeconds > 0) {
      setIsTestingDelayedPush(true);
      toast({
        title: `Šaljem za ${delaySeconds} sekundi...`,
        description: 'Sada spustite pregledač (Home dugme) da biste proverili Android notifikaciju u pozadini.',
      });
    } else {
      setIsTestingPush(true);
    }
    try {
      const idToken = await user.getIdToken();
      const res = await sendTestPushToSelf(idToken, delaySeconds);
      if (res.success) {
        toast({ title: 'Test push poslat!', description: res.message });
      } else {
        toast({ variant: 'destructive', title: 'Test push nije poslat', description: res.error });
      }
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Greška', description: err?.message || 'Greška pri testu.' });
    } finally {
      setIsTestingPush(false);
      setIsTestingDelayedPush(false);
    }
  };

  const handleDryRunCron = async () => {
    if (!user) return;
    setIsRunningDryRun(true);
    try {
      const idToken = await user.getIdToken();
      const res = await dryRunCycleNotifications(idToken);
      setDryRunResult(res);
      if (!res.success) {
        toast({ variant: 'destructive', title: 'Dry-Run greška', description: res.error });
      }
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Greška', description: err?.message || 'Greška pri proveri.' });
    } finally {
      setIsRunningDryRun(false);
    }
  };

  const handleSearch = (term: string) => {
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current);
    }
    const cleaned = term.trim();
    if (cleaned.length < 2) {
      setSearchResults([]);
      return;
    }
    searchDebounceRef.current = setTimeout(() => {
      startSearchTransition(async () => {
        if (user) {
          const idToken = await user.getIdToken();
          const result = await searchUsers(idToken, cleaned);
          if (result.users) {
            setSearchResults(result.users);
          } else if (result.error) {
            toast({ variant: 'destructive', title: 'Greška', description: result.error });
          }
        }
      });
    }, 250);
  };

  useEffect(() => {
    return () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    };
  }, []);

  useEffect(() => {
    if (!loading && role !== 'admin') {
      router.push(`/${language}`);
    }
  }, [role, loading, router, language]);

  if (loading || role !== 'admin') {
    return (
      <div className="container mx-auto py-10 px-4 md:px-6">
        <Card>
          <CardHeader>
            <Skeleton className="h-8 w-1/4" />
            <Skeleton className="h-4 w-1/2 mt-2" />
          </CardHeader>
          <CardContent className="space-y-4 pt-6">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-24 w-full" />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="container mx-auto py-8 px-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h2 className="text-2xl font-bold tracking-tight">Admin Panel</h2>
        <Button asChild className="self-start sm:self-center bg-[#003561] hover:bg-[#00284b] text-white rounded-xl h-10">
          <Link href={`/${language}/admin/send-result`}>
            <FileUp className="mr-2 h-4 w-4 text-[#F2C94C]" />
            Pošalji PDF nalaz
          </Link>
        </Button>
      </div>
      <Separator className="my-6" />
      <div className="flex flex-col space-y-8 lg:flex-row lg:space-x-12 lg:space-y-0">
        <aside className="lg:w-1/5">
          <MyProfileSidebarNav />
        </aside>
        <div className="flex-1 lg:max-w-5xl">
          {(loadingPending || pendingVerifications.length > 0) && (
            <Card className="mb-8 border-[#F2C94C]/60 bg-[#FDF4D7]/35">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base sm:text-lg text-[#003561]">
                    <UserCheck className="h-5 w-5 text-[#007A82]" />
                    Čekaonica za verifikaciju
                  </CardTitle>
                  {!loadingPending && (
                    <Badge variant="secondary" className="bg-[#003561] text-white">
                      {pendingVerifications.length}
                    </Badge>
                  )}
                </div>
                <CardDescription>
                  Pacijentkinje koje su zatražile pristup nalazima i status verifikovane pacijentkinje.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {loadingPending ? (
                  <div className="space-y-2">
                    <Skeleton className="h-12 w-full" />
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {pendingVerifications.map((pending) => (
                      <div
                        key={pending.uid}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-white border border-[#003561]/10 p-3"
                      >
                        <Link
                          href={`/${language}/admin/users/${pending.uid}`}
                          className="min-w-0 flex-1 hover:underline"
                        >
                          <div className="font-semibold text-sm text-[#003561] truncate">
                            {pending.displayName || 'Korisnica bez imena'}
                          </div>
                          <div className="text-xs text-muted-foreground truncate">
                            {pending.email || 'Bez emaila'}
                            {pending.phone ? ` · ${pending.phone}` : ''}
                          </div>
                        </Link>
                        <div className="flex items-center gap-2 shrink-0">
                          <Button
                            size="sm"
                            onClick={() => handleQuickVerify(pending.uid)}
                            disabled={verifyingUid === pending.uid}
                            className="h-9"
                          >
                            {verifyingUid === pending.uid ? (
                              <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                            ) : (
                              <BadgeCheck className="mr-1.5 h-4 w-4" />
                            )}
                            Verifikuj
                          </Button>
                          <Button asChild size="sm" variant="outline" className="h-9">
                            <Link href={`/${language}/admin/users/${pending.uid}`}>Detalji</Link>
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          <Card className="mb-8">
            <CardHeader>
              <CardTitle>Pretraga Korisnika</CardTitle>
              <CardDescription>Pronađite pacijentkinju po imenu, email adresi ili broju telefona.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-4">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
                  <Input
                    placeholder="Pretraži po imenu, email-u ili telefonu..."
                    className="pl-10"
                    value={searchTerm}
                    onChange={(e) => {
                      setSearchTerm(e.target.value);
                      handleSearch(e.target.value);
                    }}
                  />
                </div>
                {isSearching && <Loader2 className="animate-spin mx-auto" />}
                {searchResults.length > 0 && (
                  <div className="border rounded-md max-h-72 overflow-y-auto">
                    {searchResults.map((matchedUser) => (
                      <Link href={`/${language}/admin/users/${matchedUser.uid}`} key={matchedUser.uid} className="block">
                        <div className="flex items-center justify-between gap-3 p-3 hover:bg-muted cursor-pointer border-b last:border-b-0">
                          <div className="flex items-center gap-3 min-w-0">
                            <img src={matchedUser.photoURL || '/favicon.png'} alt="" className="h-8 w-8 rounded-full object-cover shrink-0 bg-muted" />
                            <div className="min-w-0">
                              <div className="font-semibold text-sm truncate">{matchedUser.displayName || 'Bez imena'}</div>
                              <div className="text-xs text-muted-foreground truncate">
                                {matchedUser.email}
                                {matchedUser.phone ? ` · ${matchedUser.phone}` : ''}
                              </div>
                            </div>
                          </div>
                          <Badge
                            variant={matchedUser.role === 'verified' || matchedUser.role === 'admin' ? 'default' : 'outline'}
                            className="shrink-0 text-[11px]"
                          >
                            {matchedUser.role === 'admin'
                              ? 'Admin'
                              : matchedUser.role === 'verified'
                              ? 'Verifikovana'
                              : matchedUser.verificationRequested
                              ? 'Čeka verifikaciju'
                              : 'Ulogovana'}
                          </Badge>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
                {!isSearching && searchTerm.trim().length >= 2 && searchResults.length === 0 && (
                  <p className="text-xs text-muted-foreground text-center py-2">
                    Nema pronađenih korisnica za upit „{searchTerm.trim()}“.
                  </p>
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="mb-8">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <BellRing className="h-5 w-5 text-[#00A3AD]" />
                Bezbedan test push notifikacija i cron-a
              </CardTitle>
              <CardDescription>
                Proverite isporuku push poruke isključivo na Vaš admin uređaj i simulirajte dnevnu proveru ciklusa bez slanja ijedne poruke pacijentkinjama.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-xl bg-[#EAF3F8]/60 px-3.5 py-2.5 text-xs text-[#003561] flex flex-wrap items-center justify-between gap-2">
                <span>
                  Registrovanih push tokena na Vašem nalogu:{' '}
                  <strong>
                    {Array.isArray(userProfile?.fcmTokens) && userProfile.fcmTokens.length > 0
                      ? userProfile.fcmTokens.length
                      : userProfile?.fcmToken
                      ? 1
                      : 0}
                  </strong>
                </span>
              </div>
              <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2.5">
                <Button
                  onClick={handleRegisterAdminDevice}
                  disabled={isRegisteringDevice}
                  variant="default"
                  className="w-full sm:w-auto h-auto py-2.5 whitespace-normal text-center"
                >
                  {isRegisteringDevice ? <Loader2 className="mr-2 h-4 w-4 shrink-0 animate-spin" /> : <BellRing className="mr-2 h-4 w-4 shrink-0" />}
                  1. Registruj / osveži ovaj uređaj
                </Button>
                <Button
                  onClick={() => handleTestPushSelf(0)}
                  disabled={isTestingPush || isTestingDelayedPush}
                  variant="secondary"
                  className="w-full sm:w-auto h-auto py-2.5 whitespace-normal text-center"
                >
                  {isTestingPush ? <Loader2 className="mr-2 h-4 w-4 shrink-0 animate-spin" /> : <BellRing className="mr-2 h-4 w-4 shrink-0" />}
                  2. Pošalji test push odmah
                </Button>
                <Button
                  onClick={() => handleTestPushSelf(6)}
                  disabled={isTestingPush || isTestingDelayedPush}
                  variant="outline"
                  className="w-full sm:w-auto h-auto py-2.5 whitespace-normal text-center"
                >
                  {isTestingDelayedPush ? <Loader2 className="mr-2 h-4 w-4 shrink-0 animate-spin" /> : <BellRing className="mr-2 h-4 w-4 shrink-0" />}
                  3. Test push za 6s (spustite aplikaciju)
                </Button>
                <Button
                  onClick={handleDryRunCron}
                  disabled={isRunningDryRun}
                  variant="outline"
                  className="w-full sm:w-auto h-auto py-2.5 whitespace-normal text-center"
                >
                  {isRunningDryRun ? <Loader2 className="mr-2 h-4 w-4 shrink-0 animate-spin" /> : <FlaskConical className="mr-2 h-4 w-4 shrink-0" />}
                  Simuliraj dnevni cron (Dry-Run)
                </Button>
              </div>
              {dryRunResult?.stats && (
                <div className="rounded-xl bg-[#EAF3F8]/70 p-4 text-xs sm:text-sm space-y-2 text-[#003561]">
                  <p className="font-semibold">
                    Rezultat Dry-Run simulacije (NIŠTA nije poslato ni upisano):
                  </p>
                  <ul className="list-disc pl-5 space-y-1 text-[#42474f]">
                    <li>Korisnica sa aktivnim push tokenom: <strong>{dryRunResult.stats.usersWithFcmToken}</strong></li>
                    <li>Aktivnih u režimu ciklusa (bez trudnica/menopauze): <strong>{dryRunResult.stats.eligibleCyclingUsers}</strong></li>
                    <li>Ukupno podsetnika za slanje danas (svih 6 kategorija): <strong>{dryRunResult.stats.wouldNotifyCount}</strong></li>
                  </ul>
                  {dryRunResult.stats.wouldNotifyCount > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {(Object.entries(dryRunResult.stats.breakdown) as Array<[CronReminderKind, number]>)
                        .filter(([, count]) => count > 0)
                        .map(([kind, count]) => (
                          <Badge key={kind} variant="secondary" className="bg-white text-[#003561] text-[11px]">
                            {CRON_KIND_LABELS[kind]}: {count}
                          </Badge>
                        ))}
                    </div>
                  )}
                  {dryRunResult.stats.candidates.length > 0 && (
                    <div className="pt-2 border-t border-[#003561]/10 space-y-1">
                      <p className="font-medium text-xs">Kandidatkinje danas:</p>
                      {dryRunResult.stats.candidates.slice(0, 10).map((c, idx) => (
                        <div
                          key={`${c.uid}-${c.kind}-${c.targetDate || c.lastCycleDate}-${idx}`}
                          className="text-xs text-[#42474f]"
                        >
                          • <strong>{c.displayName}</strong> — {formatCronCandidateLine(c)}
                        </div>
                      ))}
                      {dryRunResult.stats.candidates.length > 10 && (
                        <div className="text-xs text-muted-foreground">
                          ...i još {dryRunResult.stats.candidates.length - 10}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <Separator className="my-8" />

          <div className="space-y-4">
            <h3 className="text-lg font-medium">AI Statistika & Pitanja</h3>
            <AiInsights />
          </div>
        </div>
      </div>
    </div>
  );
}
