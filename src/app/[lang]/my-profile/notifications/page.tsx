"use client";

import { useEffect, useState } from 'react';
import { useAuth } from '@/hooks/use-auth';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { MyProfileSidebarNav } from '@/components/layout/my-profile-sidebar-nav';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Loader2, Bell, FileText, CalendarClock, Handshake, BellRing } from 'lucide-react';
import { format, type Locale } from 'date-fns';
import { useLanguage } from '@/context/language-context';
import { sr, ru, srLatn, enUS } from 'date-fns/locale';
import type { LanguageCode } from '@/types/content';
import type { Notification } from '@/types/user';
import { cn } from '@/lib/utils';
import Link from 'next/link';
import { db, setupNotifications } from '@/lib/firebase/client';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  where,
  writeBatch,
} from 'firebase/firestore';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';

type NotificationWithId = Notification & { id: string };

const localeMap: Record<LanguageCode, Locale> = {
  en: enUS,
  se: sr,
  ru: ru,
  'se-lat': srLatn,
};

const iconMap = {
  new_result: <FileText className="h-5 w-5 text-primary" />,
  cycle_late: <CalendarClock className="h-5 w-5 text-destructive" />,
  welcome: <Handshake className="h-5 w-5 text-green-600" />,
  appointment_reminder: <FileText className="h-5 w-5 text-blue-600" />,
};

function parseCreatedAtDate(value: unknown): Date {
  if (value && typeof value === 'object' && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate();
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return new Date();
}

function NotificationsPageSkeleton() {
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <Skeleton className="h-6 w-48" />
        </CardHeader>
        <CardContent className="space-y-4">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </CardContent>
      </Card>
    </div>
  );
}

export default function MyNotificationsPage() {
  const { user, userProfile, loading } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const { language } = useLanguage();

  const [notifications, setNotifications] = useState<NotificationWithId[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notificationPermission, setNotificationPermission] = useState<string>('default');
  const [isEnablingPush, setIsEnablingPush] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setNotificationPermission(Notification.permission);
    } else {
      setNotificationPermission('unsupported');
    }
  }, []);

  useEffect(() => {
    if (loading) return;

    if (!user) {
      router.push(`/${language}/`);
      return;
    }

    const fetchNotifications = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const notificationsRef = collection(db, 'users', user.uid, 'notifications');
        const q = query(notificationsRef, orderBy('createdAt', 'desc'));
        const querySnapshot = await getDocs(q);

        const loaded: NotificationWithId[] = querySnapshot.docs.map((docSnap) => {
          const raw = docSnap.data() as Record<string, unknown>;
          return {
            id: docSnap.id,
            userId: String(raw.userId || user.uid),
            type: (raw.type as Notification['type']) || 'welcome',
            text: String(raw.text || ''),
            link: String(raw.link || '/my-profile'),
            createdAt: parseCreatedAtDate(raw.createdAt).toISOString(),
            read: Boolean(raw.read),
          };
        });

        setNotifications(loaded);

        // Mark unread notifications as read using the authenticated client session
        const userDocRef = doc(db, 'users', user.uid);
        const userDocSnap = await getDoc(userDocRef);
        const hasUnread = userDocSnap.exists() && (userDocSnap.data().unreadNotifications || 0) > 0;
        if (hasUnread) {
          const unreadQuery = query(notificationsRef, where('read', '==', false));
          const unreadSnap = await getDocs(unreadQuery);
          const batch = writeBatch(db);
          unreadSnap.forEach((docItem) => {
            batch.update(docItem.ref, { read: true });
          });
          batch.update(userDocRef, { unreadNotifications: 0 });
          await batch.commit();
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Nepoznata greška.';
        console.error('Error fetching notifications:', err);
        setError(`Greška prilikom preuzimanja obaveštenja: ${msg}`);
      } finally {
        setIsLoading(false);
      }
    };

    fetchNotifications();
  }, [user, loading, language, router, userProfile?.unreadNotifications]);

  const handleEnableNotifications = async () => {
    if (!user) return;
    setIsEnablingPush(true);
    try {
      const result = await setupNotifications(user);
      if (typeof Notification !== 'undefined') {
        setNotificationPermission(Notification.permission);
      }
      if (result.success) {
        toast({
          title: 'Obaveštenja su uključena!',
          description: 'Uspešno ste registrovali ovaj uređaj za push obaveštenja.',
        });
      } else if (result.reason === 'denied') {
        toast({
          variant: 'destructive',
          title: 'Dozvola je odbijena',
          description:
            'Obaveštenja su blokirana u podešavanjima pregledača. Omogućite ih pored adrese sajta pa pokušajte ponovo.',
        });
      } else if (result.reason === 'unsupported') {
        toast({
          variant: 'destructive',
          title: 'Nije podržano u ovom pregledaču',
          description:
            'Na iPhone uređajima prvo dodajte Palm + na početni ekran („Share → Add to Home Screen“), pa uključite obaveštenja iz instalirane aplikacije.',
        });
      } else {
        toast({
          variant: 'destructive',
          title: 'Greška',
          description: result.error || 'Nije uspelo preuzimanje push tokena. Pokušajte ponovo.',
        });
      }
    } catch {
      toast({
        variant: 'destructive',
        title: 'Greška',
        description: 'Nije uspelo omogućavanje obaveštenja.',
      });
    } finally {
      setIsEnablingPush(false);
    }
  };

  if (loading) {
    return (
      <div className="container mx-auto px-4 py-8">
        <div className="flex flex-col space-y-8 lg:flex-row lg:space-x-12 lg:space-y-0">
          <aside className="lg:w-1/5">
            <MyProfileSidebarNav />
          </aside>
          <div className="flex-1 lg:max-w-4xl">
            <NotificationsPageSkeleton />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pb-24">
      <section className="atelier-hero py-6 md:py-8">
        <div className="container mx-auto px-4 relative z-10">
          <h1 className="text-[clamp(1.5rem,3vw,2.2rem)] font-headline font-normal text-white tracking-tight">
            Moja Obaveštenja
          </h1>
          <p className="text-white/80 text-xs sm:text-sm mt-1">
            Istorija svih vaših obaveštenja u aplikaciji.
          </p>
        </div>
      </section>
      <div className="container mx-auto py-8 px-4">
        <div className="flex flex-col space-y-8 lg:flex-row lg:space-x-12 lg:space-y-0">
          <aside className="lg:w-1/5">
            <MyProfileSidebarNav />
          </aside>
          <div className="flex-1 lg:max-w-4xl">
            <Card>
              <CardHeader>
                <CardTitle>Sva Obaveštenja</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {(notificationPermission === 'default' ||
                  (notificationPermission === 'granted' && !userProfile?.fcmToken)) && (
                  <Alert className="mb-2 border-0 bg-[#f0f7fa]">
                    <BellRing className="h-4 w-4 text-[#00A3AD]" />
                    <AlertTitle>Uključite notifikacije</AlertTitle>
                    <AlertDescription className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mt-1">
                      <span>
                        Dozvolite nam da Vam šaljemo važne podsetnike o ciklusima i zdravlju.
                      </span>
                      <Button
                        onClick={handleEnableNotifications}
                        disabled={isEnablingPush}
                        size="sm"
                        className="w-full sm:w-auto shrink-0"
                      >
                        {isEnablingPush && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Uključi obaveštenja
                      </Button>
                    </AlertDescription>
                  </Alert>
                )}

                {notificationPermission === 'granted' && Boolean(userProfile?.fcmToken) && (
                  <Alert className="mb-2 border-0 bg-emerald-50 text-emerald-900">
                    <BellRing className="h-4 w-4 text-emerald-600" />
                    <AlertTitle>Push obaveštenja su aktivna</AlertTitle>
                    <AlertDescription className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs text-emerald-800 mt-1">
                      <span>
                        Ovaj nalog ima aktivna obaveštenja. Ako koristite i drugi telefon ili računar, registrujte i ovaj uređaj.
                      </span>
                      <Button
                        onClick={handleEnableNotifications}
                        disabled={isEnablingPush}
                        size="sm"
                        variant="outline"
                        className="w-full sm:w-auto shrink-0 border-emerald-600/30 text-emerald-900 hover:bg-emerald-100"
                      >
                        {isEnablingPush && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}
                        Registruj i ovaj uređaj
                      </Button>
                    </AlertDescription>
                  </Alert>
                )}

                {notificationPermission === 'denied' && (
                  <Alert className="mb-2 border-0 bg-amber-50 text-amber-950">
                    <Bell className="h-4 w-4 text-amber-600" />
                    <AlertTitle>Obaveštenja su blokirana u pregledaču</AlertTitle>
                    <AlertDescription className="text-xs text-amber-900">
                      Ako želite podsetnike, dozvolite obaveštenja za ovaj sajt u podešavanjima pregledača.
                    </AlertDescription>
                  </Alert>
                )}

                {isLoading ? (
                  <div className="flex items-center justify-center p-8">
                    <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                  </div>
                ) : error ? (
                  <Alert variant="destructive">
                    <AlertTitle>Greška</AlertTitle>
                    <AlertDescription>{error}</AlertDescription>
                  </Alert>
                ) : notifications.length === 0 ? (
                  <Alert className="border-0 bg-muted/40">
                    <Bell className="h-4 w-4 text-primary" />
                    <AlertTitle>Nema novih obaveštenja</AlertTitle>
                    <AlertDescription>
                      Sva vaša obaveštenja će se pojaviti ovde.
                    </AlertDescription>
                  </Alert>
                ) : (
                  <div className="space-y-3">
                    {notifications.map((n) => (
                      <Link key={n.id} href={`/${language}${n.link}`} className="block">
                        <Card className={cn("hover:bg-muted/50 transition-colors", !n.read && "bg-primary/5")}>
                          <CardContent className="p-4 flex items-start gap-4">
                            <div className="flex-shrink-0 mt-1">
                              {iconMap[n.type] || <Bell className="h-5 w-5 text-muted-foreground" />}
                            </div>
                            <div className="flex-grow">
                              <p className="text-sm font-medium">{n.text}</p>
                              <p className="text-xs text-muted-foreground">
                                {format(new Date(n.createdAt), 'dd. MMM yyyy, HH:mm', {
                                  locale: localeMap[language] || srLatn,
                                })}
                              </p>
                            </div>
                            {!n.read && (
                              <div className="h-2.5 w-2.5 rounded-full bg-primary flex-shrink-0 mt-2 animate-pulse" />
                            )}
                          </CardContent>
                        </Card>
                      </Link>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
