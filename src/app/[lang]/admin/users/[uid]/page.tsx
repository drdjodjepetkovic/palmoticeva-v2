
"use client";

import { useEffect, useState, useTransition } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/use-auth';
import Link from 'next/link';
import {
  getUserDetails,
  verifyUser,
  deleteUser,
  type UserDetails,
  sendNotificationToUser,
  getPatientResultsForAdmin,
  deletePatientResultForAdmin,
  type AdminPatientResultFile,
} from '@/lib/actions/admin-actions';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { MyProfileSidebarNav } from '@/components/layout/my-profile-sidebar-nav';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Loader2, User, Calendar, Droplet, Heart, Frown, Smile, Sun, Moon, UserCheck, ShieldAlert, BadgeCheck, Trash2, Languages, Palette, Bell, Info, Send, Award, FileUp, FileText, ExternalLink } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { format, differenceInDays } from 'date-fns';
import { getCycleDisplayMeta, diffCalendarDays, getTodayBelgrade } from '@/lib/cycle-utils';
import { Badge } from '@/components/ui/badge';
import type { DailyEvent, Cycle } from '@/types/user';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Textarea } from '@/components/ui/textarea';
import { getAllBadges } from '@/lib/data/content';
import { useContent } from '@/hooks/use-content';
import { useLanguage } from '@/context/language-context';
import { cn } from '@/lib/utils';

const badgeContentIds = [
    'badge_our_patient_title', 'badge_our_patient_desc',
    'badge_explorer_title', 'badge_explorer_desc',
    'badge_routine_queen_title', 'badge_routine_queen_desc',
    'badge_punctual_title', 'badge_punctual_desc',
    'badge_ambassador_title', 'badge_ambassador_desc',
    'badge_golden_recommendation_title', 'badge_golden_recommendation_desc',
    'badge_installer_title', 'badge_installer_desc',
];

function SendNotificationCard({ userId }: { userId: string }) {
    const { user } = useAuth();
    const [message, setMessage] = useState('');
    const [isSending, startSendingTransition] = useTransition();
    const { toast } = useToast();

    const handleSend = () => {
        if (!message.trim() || !user) return;
        startSendingTransition(async () => {
            const idToken = await user.getIdToken();
            const result = await sendNotificationToUser(idToken, userId, message);
            if (result.success) {
                toast({ title: "Poslato!", description: "Notifikacija je uspešno poslata korisniku." });
                setMessage('');
            } else {
                toast({ variant: 'destructive', title: "Greška", description: result.error });
            }
        });
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle>Pošalji Notifikaciju</CardTitle>
                <CardDescription>Pošaljite direktnu poruku/obaveštenje ovom korisniku.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                <Textarea 
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Unesite tekst poruke..."
                    disabled={isSending}
                />
                <Button onClick={handleSend} disabled={isSending || !message.trim()}>
                    {isSending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    <Send className="mr-2 h-4 w-4" />
                    Pošalji
                </Button>
            </CardContent>
        </Card>
    );
}


function UserDetailsPageSkeleton() {
    return (
        <div className="space-y-6">
            <div className="flex items-center gap-4">
                <Skeleton className="h-16 w-16 rounded-full" />
                <div className="space-y-2">
                    <Skeleton className="h-6 w-48" />
                    <Skeleton className="h-4 w-64" />
                </div>
            </div>
            <div className="grid md:grid-cols-2 gap-6">
                <Card><CardHeader><Skeleton className="h-5 w-24" /></CardHeader><CardContent><Skeleton className="h-20 w-full" /></CardContent></Card>
                <Card><CardHeader><Skeleton className="h-5 w-24" /></CardHeader><CardContent><Skeleton className="h-20 w-full" /></CardContent></Card>
            </div>
            <Card><CardHeader><Skeleton className="h-5 w-32" /></CardHeader><CardContent><Skeleton className="h-48 w-full" /></CardContent></Card>
        </div>
    );
}

const LANGUAGE_LABELS: Record<string, string> = {
    'se-lat': 'Srpski',
    se: 'Srpski',
    en: 'Engleski',
    ru: 'Ruski',
};

const MODE_LABELS: Record<string, string> = {
    cycling: 'Praćenje ciklusa',
    pregnancy: 'Trudnoća',
    menopause: 'Menopauza',
};

const ROLE_LABELS: Record<string, string> = {
    admin: 'Admin',
    verified: 'Verifikovana pacijentkinja',
    authenticated: 'Ulogovana korisnica',
};

const eventIcons: { [key in keyof Omit<DailyEvent, 'id' | 'date'>]: React.ElementType } = {
    intercourse: Heart,
    pain: Frown,
    spotting: Droplet,
    mood: Smile,
    hotFlashes: Sun,
    insomnia: Moon,
    routineCheckup: UserCheck,
    problemCheckup: ShieldAlert
};

export default function UserDetailsPage() {
    const { user, role, loading: authLoading } = useAuth();
    const { language } = useLanguage();
    const router = useRouter();
    const params = useParams();
    const { toast } = useToast();
    const { uid } = params as { uid: string };

    const [userDetails, setUserDetails] = useState<UserDetails | null>(null);
    const [patientFiles, setPatientFiles] = useState<AdminPatientResultFile[]>([]);
    const [loadingFiles, setLoadingFiles] = useState(false);
    const [deletingFileName, setDeletingFileName] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isVerifying, setIsVerifying] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const { content, loading: tLoading } = useContent(badgeContentIds);

    useEffect(() => {
        if (authLoading) return;
        if (!user || role !== 'admin') {
            router.push(`/${language}`);
            return;
        }

        const fetchDetails = async () => {
            setIsLoading(true);
            setLoadingFiles(true);
            try {
                const idToken = await user.getIdToken();
                const [result, filesRes] = await Promise.all([
                    getUserDetails(idToken, uid),
                    getPatientResultsForAdmin(idToken, uid),
                ]);
                if (result.error) {
                    setError(result.error);
                } else if (result.data) {
                    setUserDetails(result.data);
                }
                if (filesRes.files) {
                    setPatientFiles(filesRes.files);
                }
            } catch (err: any) {
                setError(err?.message || 'Greška prilikom učitavanja korisnika.');
            } finally {
                setLoadingFiles(false);
                setIsLoading(false);
            }
        };
        fetchDetails();
    }, [uid, user, role, authLoading, router, language]);
    
    const handleVerify = async () => {
        if (!user) return;
        setIsVerifying(true);
        try {
            const idToken = await user.getIdToken();
            const result = await verifyUser(idToken, uid);
            if (result.success) {
                toast({ title: 'Uspeh!', description: 'Korisnik je uspešno verifikovan.' });
                setUserDetails(prev => prev ? ({ ...prev, profile: { ...prev.profile, role: 'verified', verificationRequested: false } }) : null);
            } else {
                toast({ variant: 'destructive', title: 'Greška', description: result.error || 'Verifikacija nije uspela.' });
            }
        } catch (err: any) {
            toast({ variant: 'destructive', title: 'Greška', description: err?.message || 'Verifikacija nije uspela.' });
        } finally {
            setIsVerifying(false);
        }
    };

    const handleDelete = async () => {
        if (!user) return;
        setIsDeleting(true);
        try {
            const idToken = await user.getIdToken();
            const result = await deleteUser(idToken, uid);
            if (result.success) {
                toast({ title: 'Uspeh!', description: 'Korisnik je obrisan.' });
                router.push(`/${language}/admin`);
            } else {
                toast({ variant: 'destructive', title: 'Greška', description: result.error || 'Brisanje nije uspelo.' });
                setIsDeleting(false);
            }
        } catch (err: any) {
            toast({ variant: 'destructive', title: 'Greška', description: err?.message || 'Brisanje nije uspelo.' });
            setIsDeleting(false);
        }
    };

    const handleDeleteFile = async (fileName: string) => {
        if (!user) return;
        setDeletingFileName(fileName);
        try {
            const idToken = await user.getIdToken();
            const res = await deletePatientResultForAdmin(idToken, uid, fileName);
            if (res.success) {
                setPatientFiles((prev) => prev.filter((f) => f.name !== fileName));
                toast({
                    title: 'Nalaz obrisan',
                    description: `Fajl „${fileName}“ je obrisan i broj nepročitanih nalaza je usklađen.`,
                });
            } else {
                toast({
                    variant: 'destructive',
                    title: 'Greška',
                    description: res.error || 'Brisanje nalaza nije uspelo.',
                });
            }
        } catch (err: any) {
            toast({
                variant: 'destructive',
                title: 'Greška',
                description: err?.message || 'Brisanje nalaza nije uspelo.',
            });
        } finally {
            setDeletingFileName(null);
        }
    };

    const getInitials = (name?: string | null) => {
        if (!name) return 'K';
        return name.split(' ').map(n => n[0]).join('');
    };

    const renderEventBadges = (event: DailyEvent) => {
        return Object.entries(event)
            .filter(([key, value]) => key !== 'id' && key !== 'date' && value === true)
            .map(([key]) => {
                const Icon = eventIcons[key as keyof typeof eventIcons];
                return Icon ? <Icon key={key} className="h-4 w-4 text-muted-foreground" /> : null;
            });
    };

    const badges = userDetails ? getAllBadges(userDetails.profile, userDetails.cycles.length) : [];

    return (
        <div className="container mx-auto py-8 px-4">
            <div className="space-y-0.5">
                <h2 className="text-2xl font-bold tracking-tight">Detalji Korisnika</h2>
                <p className="text-muted-foreground">Pregled svih podataka za izabranog korisnika.</p>
            </div>
            <Separator className="my-6" />
            <div className="flex flex-col space-y-8 lg:flex-row lg:space-x-12 lg:space-y-0">
                <aside className="lg:w-1/5">
                    <MyProfileSidebarNav />
                </aside>
                <div className="flex-1 lg:max-w-4xl">
                    {isLoading || tLoading ? (
                        <UserDetailsPageSkeleton />
                    ) : error ? (
                        <Alert variant="destructive">
                            <AlertTitle>Greška</AlertTitle>
                            <AlertDescription>{error}</AlertDescription>
                        </Alert>
                    ) : userDetails ? (
                        <div className="space-y-8">
                            <div className="flex items-start gap-4">
                                <Avatar className="h-16 w-16">
                                    <AvatarImage src={userDetails.profile.photoURL || undefined} />
                                    <AvatarFallback>{getInitials(userDetails.profile.displayName)}</AvatarFallback>
                                </Avatar>
                                <div className="flex-grow">
                                    <h3 className="text-2xl font-bold">{userDetails.profile.displayName}</h3>
                                    <p className="text-muted-foreground">{userDetails.profile.email}</p>
                                    <p className="text-sm text-muted-foreground">Telefon: {userDetails.profile.phone || 'N/A'}</p>
                                    <Badge variant={userDetails.profile.role === 'verified' || userDetails.profile.role === 'admin' ? 'default' : 'outline'} className="mt-2">
                                        {ROLE_LABELS[userDetails.profile.role] || userDetails.profile.role}
                                    </Badge>
                                </div>
                                <div className="flex flex-col sm:flex-row gap-2">
                                    <Button asChild className="bg-[#003561] hover:bg-[#00284b] text-white">
                                        <Link
                                            href={`/${language}/admin/send-result?uid=${encodeURIComponent(uid)}&email=${encodeURIComponent(userDetails.profile.email || '')}&name=${encodeURIComponent(userDetails.profile.displayName || '')}&lang=${encodeURIComponent(userDetails.profile.preferredLanguage === 'en' || userDetails.profile.preferredLanguage === 'ru' ? userDetails.profile.preferredLanguage : 'se-lat')}&role=${encodeURIComponent(userDetails.profile.role || 'authenticated')}`}
                                        >
                                            <FileUp className="mr-2 h-4 w-4 text-[#F2C94C]" />
                                            Pošalji nalaz
                                        </Link>
                                    </Button>
                                    {userDetails.profile.role === 'authenticated' && (
                                        <Button onClick={handleVerify} disabled={isVerifying} variant="outline">
                                            {isVerifying && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                            <BadgeCheck className="mr-2 h-4 w-4" />
                                            Verifikuj
                                        </Button>
                                    )}
                                </div>
                            </div>

                            <Card>
                                <CardHeader><CardTitle className="flex items-center gap-2"><Info className="h-5 w-5 text-primary"/> Info</CardTitle></CardHeader>
                                <CardContent>
                                    <ul className="text-sm text-muted-foreground space-y-2">
                                        <li className="flex items-center gap-2"><Calendar className="h-4 w-4" /> <strong>Registrovan:</strong> {userDetails.profile.createdAt && !Number.isNaN(new Date(userDetails.profile.createdAt).getTime()) ? format(new Date(userDetails.profile.createdAt), 'dd.MM.yyyy HH:mm') : 'N/A'}</li>
                                        <li className="flex items-center gap-2"><Languages className="h-4 w-4" /> <strong>Jezik:</strong> {LANGUAGE_LABELS[userDetails.profile.preferredLanguage || ''] || userDetails.profile.preferredLanguage || 'N/A'}</li>
                                        <li className="flex items-center gap-2"><Palette className="h-4 w-4" /> <strong>Tema:</strong> {userDetails.profile.preferredTheme === 'theme-london' ? 'London (aktivna)' : (userDetails.profile.preferredTheme || 'London')}</li>
                                        <li className="flex items-center gap-2"><Bell className="h-4 w-4" /> <strong>Nepročitanih notifikacija:</strong> {userDetails.profile.unreadNotifications || 0}</li>
                                        <li className="flex items-center gap-2"><UserCheck className="h-4 w-4" /> <strong>Zatražena verifikacija:</strong> {userDetails.profile.verificationRequested ? 'Da' : 'Ne'}</li>
                                        <li className="flex items-center gap-2"><Calendar className="h-4 w-4" /> <strong>Mod praćenja:</strong> {MODE_LABELS[userDetails.profile.trackingMode || 'cycling'] || userDetails.profile.trackingMode}</li>
                                        {userDetails.profile.lastPeriodDate && !Number.isNaN(new Date(userDetails.profile.lastPeriodDate).getTime()) && <li className="flex items-center gap-2"><Calendar className="h-4 w-4" /> <strong>Poslednja menstruacija:</strong> {format(new Date(userDetails.profile.lastPeriodDate), 'dd.MM.yyyy')}</li>}
                                    </ul>
                                </CardContent>
                            </Card>

                            <Card>
                                <CardHeader><CardTitle className="flex items-center gap-2"><Award className="h-5 w-5 text-primary"/> Osvojeni Bedževi</CardTitle></CardHeader>
                                <CardContent className="space-y-3">
                                    {badges.map((badge) => {
                                        const Icon = badge.icon;
                                        return (
                                        <div key={badge.key} className={cn("flex items-center gap-4 transition-opacity", !badge.unlocked && "opacity-40")}>
                                            <div className={cn("flex-shrink-0 rounded-full h-10 w-10 flex items-center justify-center", badge.unlocked ? `${badge.colorClass} bg-opacity-10` : 'bg-muted')}>
                                            <Icon className={cn("h-5 w-5", badge.unlocked ? badge.colorClass : 'text-muted-foreground')} />
                                            </div>
                                            <div>
                                            <h3 className="font-semibold">{content[badge.titleKey]}</h3>
                                            <p className="text-sm text-muted-foreground">{content[badge.descKey]}</p>
                                            </div>
                                        </div>
                                        );
                                    })}
                                </CardContent>
                            </Card>
                            
                            <Card>
                                <CardHeader className="flex flex-row items-center justify-between gap-2">
                                    <div>
                                        <CardTitle className="flex items-center gap-2">
                                            <FileText className="h-5 w-5 text-primary" />
                                            Poslati PDF nalazi ({patientFiles.length})
                                        </CardTitle>
                                        <CardDescription>Dokumenti u folderu ove pacijentkinje na Palm + portalu.</CardDescription>
                                    </div>
                                </CardHeader>
                                <CardContent>
                                    {loadingFiles ? (
                                        <Skeleton className="h-14 w-full" />
                                    ) : patientFiles.length === 0 ? (
                                        <p className="text-muted-foreground text-sm">Ova pacijentkinja još uvek nema poslatih nalaza.</p>
                                    ) : (
                                        <div className="space-y-2">
                                            {patientFiles.map((file) => (
                                                <div key={file.fullPath} className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-md border">
                                                    <div className="min-w-0">
                                                        <p className="font-semibold text-sm truncate" title={file.name}>{file.name}</p>
                                                        <p className="text-xs text-muted-foreground">
                                                            {format(new Date(file.updatedAt), 'dd.MM.yyyy.')} · {(file.size / 1024).toFixed(0)} KB · {file.category.toUpperCase()}
                                                        </p>
                                                    </div>
                                                    <div className="flex items-center gap-1.5">
                                                        <Button asChild size="sm" variant="outline">
                                                            <a href={file.downloadUrl} target="_blank" rel="noopener noreferrer">
                                                                <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                                                                Otvori PDF
                                                            </a>
                                                        </Button>
                                                        <AlertDialog>
                                                            <AlertDialogTrigger asChild>
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    variant="ghost"
                                                                    disabled={deletingFileName === file.name}
                                                                    className="text-destructive hover:text-destructive hover:bg-destructive/10 px-2.5"
                                                                    aria-label={`Obriši nalaz ${file.name}`}
                                                                >
                                                                    {deletingFileName === file.name ? (
                                                                        <Loader2 className="h-4 w-4 animate-spin" />
                                                                    ) : (
                                                                        <Trash2 className="h-4 w-4" />
                                                                    )}
                                                                </Button>
                                                            </AlertDialogTrigger>
                                                            <AlertDialogContent>
                                                                <AlertDialogHeader>
                                                                    <AlertDialogTitle>Obrisati ovaj PDF nalaz?</AlertDialogTitle>
                                                                    <AlertDialogDescription>
                                                                        Dokument „{file.name}“ biće trajno uklonjen iz profila pacijentkinje, a bedž nepročitanih nalaza biće automatski ažuriran.
                                                                    </AlertDialogDescription>
                                                                </AlertDialogHeader>
                                                                <AlertDialogFooter>
                                                                    <AlertDialogCancel>Otkaži</AlertDialogCancel>
                                                                    <AlertDialogAction onClick={() => handleDeleteFile(file.name)}>
                                                                        Obriši nalaz
                                                                    </AlertDialogAction>
                                                                </AlertDialogFooter>
                                                            </AlertDialogContent>
                                                        </AlertDialog>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </CardContent>
                            </Card>

                            <SendNotificationCard userId={uid} />

                            <Card>
                                <CardHeader><CardTitle>Ciklusi</CardTitle></CardHeader>
                                <CardContent>
                                    {userDetails.cycles.length > 0 ? (() => {
                                        const sortedAsc = userDetails.cycles
                                            .slice()
                                            .sort((a, b) => diffCalendarDays(new Date(a.startDate), new Date(b.startDate)));
                                        const reversed = sortedAsc.slice().reverse();
                                        const today = getTodayBelgrade();
                                        return (
                                            <div className="space-y-2">
                                                {reversed.map((cycle, idx) => {
                                                    let nextCycle: Cycle | undefined;
                                                    for (let k = idx - 1; k >= 0; k--) {
                                                        if (reversed[k].type === 'regular') {
                                                            nextCycle = reversed[k];
                                                            break;
                                                        }
                                                    }
                                                    const startDate = new Date(cycle.startDate);
                                                    const endDate = cycle.endDate ? new Date(cycle.endDate) : null;
                                                    const normalizedCycle: Cycle = { ...cycle, startDate, endDate };
                                                    const normalizedNext = nextCycle
                                                        ? { ...nextCycle, startDate: new Date(nextCycle.startDate), endDate: nextCycle.endDate ? new Date(nextCycle.endDate) : null }
                                                        : undefined;
                                                    const meta = getCycleDisplayMeta(normalizedCycle, normalizedNext, 5, today);
                                                    const statusText = endDate
                                                        ? `${differenceInDays(endDate, startDate) + 1} dana`
                                                        : meta.isActuallyOngoing
                                                        ? 'Aktivan (u toku)'
                                                        : 'Bez završnog datuma';
                                                    return (
                                                        <div key={cycle.id} className="flex flex-wrap justify-between items-center gap-2 p-2.5 rounded-md border">
                                                            <span className="font-semibold text-sm">
                                                                {format(startDate, 'dd.MM.yyyy')} - {endDate ? format(endDate, 'dd.MM.yyyy') : '…'}
                                                            </span>
                                                            <div className="flex items-center gap-2">
                                                                <Badge variant={cycle.type === 'irregular' ? 'destructive' : 'outline'}>
                                                                    {cycle.type === 'irregular' ? 'Neredovan' : 'Redovan'}
                                                                </Badge>
                                                                <span className={cn("text-xs sm:text-sm", meta.isActuallyOngoing ? "font-semibold text-[#007A82]" : "text-muted-foreground")}>
                                                                    {statusText}
                                                                </span>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        );
                                    })() : <p className="text-muted-foreground text-sm">Nema unetih ciklusa.</p>}
                                </CardContent>
                            </Card>

                             <Card>
                                <CardHeader><CardTitle>Dnevni Unosi</CardTitle></CardHeader>
                                <CardContent>
                                    {userDetails.events.length > 0 ? (
                                        <div className="space-y-2">
                                            {userDetails.events.map(event => (
                                                <div key={event.id} className="flex justify-between items-center p-2 rounded-md border">
                                                    <span className="font-semibold">
                                                        {event.date && !Number.isNaN(new Date(event.date).getTime())
                                                          ? format(new Date(event.date), 'dd.MM.yyyy')
                                                          : event.date || 'N/A'}
                                                    </span>
                                                    <div className="flex gap-2">
                                                        {renderEventBadges(event)}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    ) : <p className="text-muted-foreground text-sm">Nema dnevnih unosa.</p>}
                                </CardContent>
                            </Card>

                            {user?.uid !== uid && (
                                <Card className="border-destructive/40 bg-destructive/5">
                                    <CardHeader className="pb-2">
                                        <CardTitle className="text-base text-destructive">Opasna zona</CardTitle>
                                        <CardDescription>
                                            Trajno brisanje naloga i svih unosa ciklusa, događaja i obaveštenja ove korisnice.
                                        </CardDescription>
                                    </CardHeader>
                                    <CardContent>
                                        <AlertDialog>
                                            <AlertDialogTrigger asChild>
                                                <Button variant="destructive" disabled={isDeleting}>
                                                    <Trash2 className="mr-2 h-4 w-4" />
                                                    Obriši nalog korisnice
                                                </Button>
                                            </AlertDialogTrigger>
                                            <AlertDialogContent>
                                                <AlertDialogHeader>
                                                    <AlertDialogTitle>Da li ste sigurni?</AlertDialogTitle>
                                                    <AlertDialogDescription>
                                                        Ova akcija će trajno obrisati korisnika i sve njegove podatke.
                                                    </AlertDialogDescription>
                                                </AlertDialogHeader>
                                                <AlertDialogFooter>
                                                    <AlertDialogCancel>Otkaži</AlertDialogCancel>
                                                    <AlertDialogAction onClick={handleDelete} disabled={isDeleting}>
                                                        {isDeleting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                                                        Obriši
                                                    </AlertDialogAction>
                                                </AlertDialogFooter>
                                            </AlertDialogContent>
                                        </AlertDialog>
                                    </CardContent>
                                </Card>
                            )}
                        </div>
                    ) : (
                        <p>Nema podataka za ovog korisnika.</p>
                    )}
                </div>
            </div>
        </div>
    );
}

    