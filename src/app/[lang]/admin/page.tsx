
"use client";

import { useEffect, useState, useTransition, ChangeEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/use-auth';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Terminal, Search, User, Upload, Loader2, FileUp, BellRing, FlaskConical } from 'lucide-react';
import { useContent } from '@/hooks/use-content';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { searchUsers, sendTestPushToSelf, dryRunCycleNotifications } from '@/lib/actions/admin-actions';
import type { CronCheckResult } from '@/lib/actions/cron-actions';
import { type UserProfile } from '@/types/user';
import { Separator } from '@/components/ui/separator';
import { useToast } from '@/hooks/use-toast';
import { ref, uploadBytes } from 'firebase/storage';
import { storage, setupNotifications } from '@/lib/firebase/client';
import { MyProfileSidebarNav } from '@/components/layout/my-profile-sidebar-nav';
import { useLanguage } from '@/context/language-context';
import Link from 'next/link';
import AiInsights from '@/components/admin/ai-insights';


const contentIds = [
  'admin_title',
  'admin_description',
  'admin_alert_title',
  'admin_alert_desc',
  'admin_body_text'
];

export default function AdminPage() {
  const { user, userProfile, role, loading } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const { language } = useLanguage();

  const [searchTerm, setSearchTerm] = useState('');
  const [isSearching, startSearchTransition] = useTransition();
  const [searchResults, setSearchResults] = useState<UserProfile[]>([]);
  const [isRegisteringDevice, setIsRegisteringDevice] = useState(false);
  const [isTestingPush, setIsTestingPush] = useState(false);
  const [isTestingDelayedPush, setIsTestingDelayedPush] = useState(false);
  const [isRunningDryRun, setIsRunningDryRun] = useState(false);
  const [dryRunResult, setDryRunResult] = useState<CronCheckResult | null>(null);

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
    startSearchTransition(async () => {
      if (term.length > 2 && user) {
        const idToken = await user.getIdToken();
        const result = await searchUsers(idToken, term);
        if (result.users) {
          setSearchResults(result.users);
        } else if (result.error) {
          toast({ variant: 'destructive', title: 'Greška', description: result.error });
        }
      } else {
        setSearchResults([]);
      }
    });
  };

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
      <div className="space-y-0.5">
        <h2 className="text-2xl font-bold tracking-tight">Admin Panel</h2>
      </div>
      <Separator className="my-6" />
      <div className="flex flex-col space-y-8 lg:flex-row lg:space-x-12 lg:space-y-0">
        <aside className="lg:w-1/5">
          <MyProfileSidebarNav />
        </aside>
        <div className="flex-1 lg:max-w-5xl">
          <Card className="mb-8">
            <CardHeader>
              <CardTitle>Pretraga Korisnika</CardTitle>
              <CardDescription>Pronađite korisnika po imenu ili email adresi da vidite njihove unose.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-4">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
                  <Input
                    placeholder="Pretraži pacijente po imenu ili email-u..."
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
                  <div className="border rounded-md max-h-60 overflow-y-auto">
                    {searchResults.map(user => (
                      <Link href={`/${language}/admin/users/${user.uid}`} key={user.uid} className="block">
                        <div className="flex items-center gap-3 p-3 hover:bg-muted cursor-pointer border-b">
                          <img src={user.photoURL || ''} alt="" className="h-8 w-8 rounded-full" />
                          <div>
                            <div className="font-semibold">{user.displayName}</div>
                            <div className="text-xs text-muted-foreground">{user.email}</div>
                          </div>
                        </div>
                      </Link>
                    ))}
                  </div>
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
                    <li>Danas bi dobile podsetnik (kasni 5–21 dan, prvi put za ciklus): <strong>{dryRunResult.stats.wouldNotifyCount}</strong></li>
                  </ul>
                  {dryRunResult.stats.candidates.length > 0 && (
                    <div className="pt-2 border-t border-[#003561]/10 space-y-1">
                      <p className="font-medium text-xs">Kandidatkinje danas:</p>
                      {dryRunResult.stats.candidates.slice(0, 10).map((c) => (
                        <div key={c.uid} className="text-xs text-[#42474f]">
                          • {c.displayName} — kasni {c.daysLate} d. (poslednji ciklus: {c.lastCycleDate})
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
