"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/hooks/use-auth';
import { useLanguage } from '@/context/language-context';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { MyProfileSidebarNav } from '@/components/layout/my-profile-sidebar-nav';
import { Separator } from '@/components/ui/separator';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  getEnhancedAnalyticsData,
  type AnalyticsAiConversationItem,
  type AnalyticsMetricKey,
  type AnalyticsSentResultItem,
  type AnalyticsUserItem,
  type EnhancedAnalyticsData,
} from '@/lib/actions/admin-actions';
import { cn } from '@/lib/utils';
import {
  Activity,
  ArrowRight,
  BadgeCheck,
  BarChart3,
  BellOff,
  BellRing,
  Bot,
  Calendar,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  Clock,
  Eye,
  FileCheck2,
  FileText,
  Mail,
  RefreshCw,
  Search,
  Shield,
  UserPlus,
  Users,
  X,
} from 'lucide-react';

// +------------------------------------------+
// |   FORMATTING HELPERS (Europe/Belgrade)   |
// +------------------------------------------+

function getBelgradeDateParts(iso: string | null | undefined) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Belgrade',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const pick = (type: string) => parts.find((p) => p.type === type)?.value || '';
  return {
    day: pick('day'),
    month: pick('month'),
    year: pick('year'),
    hour: pick('hour'),
    minute: pick('minute'),
    ms: d.getTime(),
  };
}

function formatDateBelgrade(iso: string | null | undefined): string {
  const p = getBelgradeDateParts(iso);
  if (!p) return '—';
  return `${p.day}.${p.month}.${p.year}.`;
}

function formatDateTimeBelgrade(iso: string | null | undefined): string {
  const p = getBelgradeDateParts(iso);
  if (!p) return '—';
  return `${p.day}.${p.month}.${p.year}. ${p.hour}:${p.minute}`;
}

function formatTimeBelgrade(iso: string | null | undefined): string {
  const p = getBelgradeDateParts(iso);
  if (!p) return '';
  return `${p.hour}:${p.minute}`;
}

function formatRelativeSerbian(iso: string | null | undefined): string {
  if (!iso) return '';
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'upravo sada';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `pre ${diffMin} min`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return diffHr === 1 ? 'pre 1 sat' : diffHr < 5 ? `pre ${diffHr} sata` : `pre ${diffHr} sati`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return 'juče';
  if (diffDay < 30) return `pre ${diffDay} dana`;
  const diffMonth = Math.floor(diffDay / 30);
  if (diffMonth === 1) return 'pre 1 mesec';
  if (diffMonth < 5) return `pre ${diffMonth} meseca`;
  if (diffMonth < 12) return `pre ${diffMonth} meseci`;
  const diffYear = Math.floor(diffMonth / 12);
  return diffYear === 1 ? 'pre 1 godinu' : `pre ${diffYear} god.`;
}

function formatPct(part: number, total: number): number {
  if (!total || total <= 0) return 0;
  return Math.round((part / total) * 100);
}

function getInitials(name: string | null | undefined, email: string | null | undefined): string {
  const base = (name || email || '?').trim();
  const words = base.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return base.slice(0, 2).toUpperCase();
}

const LANGUAGE_BADGES: Record<string, string> = {
  'se-lat': 'SR lat',
  se: 'SR ćir',
  en: 'EN',
  ru: 'RU',
};

const ACTIVITY_SOURCE_LABELS: Record<string, string> = {
  session: 'Aplikacija / sesija',
  ai: 'AI asistent',
  registration: 'Registracija',
  profile: 'Profil',
};

const PAGE_STEP = 25;

// +------------------------------------------+
// |   LOADING SKELETON                       |
// +------------------------------------------+

function AnalyticsPageSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 9 }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-2xl bg-white border border-[#003561]/10 p-5 shadow-[0_6px_22px_rgba(0,40,74,0.05)] space-y-3"
          >
            <div className="flex items-center justify-between">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-8 w-8 rounded-xl" />
            </div>
            <Skeleton className="h-9 w-20" />
            <div className="flex items-center justify-between pt-1">
              <Skeleton className="h-3.5 w-36" />
              <Skeleton className="h-3.5 w-16" />
            </div>
          </div>
        ))}
      </div>
      <div className="rounded-2xl bg-white border border-[#003561]/10 p-6 shadow-[0_6px_22px_rgba(0,40,74,0.05)] space-y-4">
        <Skeleton className="h-5 w-52" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    </div>
  );
}

// +------------------------------------------+
// |   ROLE & STATUS BADGES                   |
// +------------------------------------------+

function UserRoleBadge({ user }: { user: AnalyticsUserItem }) {
  if (user.role === 'admin') {
    return (
      <Badge className="bg-[#003561] text-white hover:bg-[#003561] text-[11px] font-medium gap-1 px-2 py-0.5">
        <Shield className="h-3 w-3 text-[#F2C94C]" />
        Admin
      </Badge>
    );
  }
  if (user.role === 'verified') {
    return (
      <Badge className="bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-50 text-[11px] font-medium gap-1 px-2 py-0.5">
        <BadgeCheck className="h-3 w-3 text-emerald-600" />
        Verifikovana
      </Badge>
    );
  }
  if (user.verificationRequested) {
    return (
      <Badge className="bg-[#FDF4D7] text-[#003561] border border-[#F2C94C]/80 hover:bg-[#FDF4D7] text-[11px] font-medium gap-1 px-2 py-0.5">
        <Clock className="h-3 w-3 text-[#003561]" />
        Čeka verifikaciju
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="text-slate-600 border-slate-200 bg-slate-50/70 text-[11px] font-normal px-2 py-0.5">
      Neverifikovana
    </Badge>
  );
}

// +------------------------------------------+
// |   MAIN ANALYTICS PAGE                    |
// +------------------------------------------+

export default function AnalyticsPage() {
  const { user, role, loading } = useAuth();
  const { language } = useLanguage();

  const [data, setData] = useState<EnhancedAnalyticsData | null>(null);
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Drill-down interactive state
  const [selectedMetric, setSelectedMetric] = useState<AnalyticsMetricKey | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'verified' | 'unverified' | 'admin'>('all');
  const [verifiedChartFilter, setVerifiedChartFilter] = useState<'all' | 'withChart' | 'withoutChart'>('all');
  const [pushTab, setPushTab] = useState<'enabled' | 'verifiedWithout'>('enabled');
  const [resultStatusFilter, setResultStatusFilter] = useState<'all' | 'seen' | 'unseen'>('all');
  const [aiLangFilter, setAiLangFilter] = useState<string>('all');
  const [expandedAiIds, setExpandedAiIds] = useState<Record<string, boolean>>({});
  const [visibleCount, setVisibleCount] = useState(PAGE_STEP);

  // 14-day chart active day (hover on desktop, tap on mobile)
  const [activeTrendIndex, setActiveTrendIndex] = useState<number>(13);

  const drilldownRef = useRef<HTMLDivElement | null>(null);

  const fetchAnalytics = useCallback(
    async (manual = false) => {
      if (!user || role !== 'admin') return;
      if (manual) {
        setIsRefreshing(true);
      } else {
        setIsLoadingData(true);
      }
      try {
        const idToken = await user.getIdToken();
        const result = await getEnhancedAnalyticsData(idToken);
        if (!result) {
          setError('Nije moguće dobiti podatke sa servera.');
        } else if (result.error || !result.data) {
          setError(result.error || 'Nije moguće dobiti podatke sa servera.');
        } else {
          setData(result.data);
          setError(null);
          if (result.data.trend14d.length > 0) {
            setActiveTrendIndex(result.data.trend14d.length - 1);
          }
        }
      } catch (err: any) {
        setError(err?.message || 'Nije moguće dobiti podatke sa servera.');
      } finally {
        setIsLoadingData(false);
        setIsRefreshing(false);
      }
    },
    [user, role]
  );

  useEffect(() => {
    if (role === 'admin' && user) {
      fetchAnalytics(false);
    }
  }, [role, user, fetchAnalytics]);

  const handleSelectMetric = (metric: AnalyticsMetricKey) => {
    if (selectedMetric === metric) {
      setSelectedMetric(null);
      return;
    }
    setSelectedMetric(metric);
    setSearchQuery('');
    setRoleFilter('all');
    setVerifiedChartFilter('all');
    setPushTab('enabled');
    setResultStatusFilter('all');
    setAiLangFilter('all');
    setExpandedAiIds({});
    setVisibleCount(PAGE_STEP);
  };

  // Smoothly scroll the drill-down panel into view when a card is selected
  useEffect(() => {
    if (!selectedMetric) return;
    const frameId = requestAnimationFrame(() => {
      drilldownRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    return () => cancelAnimationFrame(frameId);
  }, [selectedMetric]);

  // Derived collections for instant drill-down
  const derived = useMemo(() => {
    const users = data?.users || [];
    const newUsers30dList = users
      .filter((u) => u.isNew30d)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    const activeUsers30dList = users
      .filter((u) => u.isActive30d)
      .sort((a, b) => (b.lastActive || '').localeCompare(a.lastActive || ''));
    const verifiedUsersList = users
      .filter((u) => u.role === 'verified')
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    const pushEnabledList = users
      .filter((u) => u.hasPush)
      .sort((a, b) => (b.lastActive || b.createdAt || '').localeCompare(a.lastActive || a.createdAt || ''));
    const verifiedWithoutPushList = users
      .filter((u) => u.role === 'verified' && !u.hasPush)
      .sort((a, b) => (b.lastActive || b.createdAt || '').localeCompare(a.lastActive || a.createdAt || ''));
    const cycleUsersList = users
      .filter((u) => u.cycleCount > 0)
      .sort((a, b) => b.cycleCount - a.cycleCount || b.eventCount - a.eventCount);
    const eventUsersList = users
      .filter((u) => u.eventCount > 0)
      .sort((a, b) => b.eventCount - a.eventCount || b.cycleCount - a.cycleCount);

    const unverifiedCount = users.filter((u) => u.role !== 'verified' && u.role !== 'admin').length;
    const adminCount = users.filter((u) => u.role === 'admin').length;
    const verifiedWithChartCount = verifiedUsersList.filter((u) => Boolean(u.clinicChartId)).length;

    const sentResults = data?.sentResults || [];
    const seenResultsCount = sentResults.filter((r) => r.seen).length;
    const unseenResultsCount = sentResults.length - seenResultsCount;

    const aiConversations = data?.aiConversations || [];
    const aiLangCounts: Record<string, number> = {};
    for (const c of aiConversations) {
      const k = c.language || 'se-lat';
      aiLangCounts[k] = (aiLangCounts[k] || 0) + 1;
    }

    return {
      allUsers: users,
      newUsers30dList,
      activeUsers30dList,
      verifiedUsersList,
      pushEnabledList,
      verifiedWithoutPushList,
      cycleUsersList,
      eventUsersList,
      unverifiedCount,
      adminCount,
      verifiedWithChartCount,
      sentResults,
      seenResultsCount,
      unseenResultsCount,
      aiConversations,
      aiLangCounts,
    };
  }, [data]);

  // KPI Card definitions (all 9 required metrics)
  const kpiCards = useMemo(() => {
    if (!data) return [];
    const { kpis } = data;
    return [
      {
        key: 'totalUsers' as AnalyticsMetricKey,
        title: 'Ukupno korisnika',
        value: kpis.totalUsers,
        subtitle:
          kpis.pendingVerifications > 0
            ? `${kpis.pendingVerifications} čeka verifikaciju`
            : 'Svi registrovani nalozi',
        highlightSub: kpis.pendingVerifications > 0,
        icon: Users,
        iconBg: 'bg-[#EAF3F8] text-[#003561]',
      },
      {
        key: 'newUsers30d' as AnalyticsMetricKey,
        title: 'Novi korisnici (30d)',
        value: kpis.newUsers30d,
        subtitle: `${formatPct(kpis.newUsers30d, kpis.totalUsers)}% ukupne baze`,
        highlightSub: false,
        icon: UserPlus,
        iconBg: 'bg-[#003561] text-[#F2C94C]',
      },
      {
        key: 'activeUsers30d' as AnalyticsMetricKey,
        title: 'Aktivni korisnici (30d)',
        value: kpis.activeUsers30d,
        subtitle: `${formatPct(kpis.activeUsers30d, kpis.totalUsers)}% koristilo aplikaciju`,
        highlightSub: false,
        icon: Activity,
        iconBg: 'bg-[#00A3AD]/15 text-[#007A82]',
      },
      {
        key: 'verifiedUsers' as AnalyticsMetricKey,
        title: 'Verifikovane pacijentkinje',
        value: kpis.verifiedUsers,
        subtitle: `${formatPct(kpis.verifiedUsers, kpis.totalUsers)}% od svih naloga`,
        highlightSub: false,
        icon: BadgeCheck,
        iconBg: 'bg-emerald-50 text-emerald-700',
      },
      {
        key: 'pushEnabledUsers' as AnalyticsMetricKey,
        title: 'Push obaveštenja',
        value: kpis.pushEnabledUsers,
        subtitle: `${kpis.verifiedWithoutPush} verifikovanih bez Push-a`,
        highlightSub: kpis.verifiedWithoutPush > 0,
        icon: BellRing,
        iconBg: 'bg-[#FDF4D7] text-[#003561]',
      },
      {
        key: 'sentResults30d' as AnalyticsMetricKey,
        title: 'Poslati PDF nalazi (30d)',
        value: kpis.sentResults30d,
        subtitle:
          kpis.sentResults30d > 0
            ? `${kpis.openedResults30d} otvoreno (${formatPct(kpis.openedResults30d, kpis.sentResults30d)}%)`
            : 'Nema poslatih nalaza (30d)',
        highlightSub: false,
        icon: FileCheck2,
        iconBg: 'bg-[#00A3AD]/15 text-[#007A82]',
      },
      {
        key: 'aiConversations' as AnalyticsMetricKey,
        title: 'AI Razgovori (30d)',
        value: kpis.aiConversations,
        subtitle: 'Pitanja za asistenta',
        highlightSub: false,
        icon: Bot,
        iconBg: 'bg-[#EAF3F8] text-[#003561]',
      },
      {
        key: 'loggedCycles' as AnalyticsMetricKey,
        title: 'Uneti ciklusi',
        value: kpis.loggedCycles,
        subtitle: `${derived.cycleUsersList.length} korisnica vodi kalendar`,
        highlightSub: false,
        icon: CalendarDays,
        iconBg: 'bg-rose-50 text-rose-700',
      },
      {
        key: 'loggedEvents' as AnalyticsMetricKey,
        title: 'Uneti događaji',
        value: kpis.loggedEvents,
        subtitle: `${derived.eventUsersList.length} korisnica beleži simptome`,
        highlightSub: false,
        icon: ClipboardList,
        iconBg: 'bg-indigo-50 text-indigo-700',
      },
    ];
  }, [data, derived.cycleUsersList.length, derived.eventUsersList.length]);

  // Filtered items for the active drill-down panel
  const filteredUserRows = useMemo((): AnalyticsUserItem[] => {
    if (!selectedMetric) return [];
    let base: AnalyticsUserItem[] = [];
    switch (selectedMetric) {
      case 'totalUsers':
        base = derived.allUsers;
        if (roleFilter === 'verified') base = base.filter((u) => u.role === 'verified');
        else if (roleFilter === 'unverified')
          base = base.filter((u) => u.role !== 'verified' && u.role !== 'admin');
        else if (roleFilter === 'admin') base = base.filter((u) => u.role === 'admin');
        break;
      case 'newUsers30d':
        base = derived.newUsers30dList;
        if (roleFilter === 'verified') base = base.filter((u) => u.role === 'verified');
        else if (roleFilter === 'unverified')
          base = base.filter((u) => u.role !== 'verified' && u.role !== 'admin');
        break;
      case 'activeUsers30d':
        base = derived.activeUsers30dList;
        break;
      case 'verifiedUsers':
        base = derived.verifiedUsersList;
        if (verifiedChartFilter === 'withChart') base = base.filter((u) => Boolean(u.clinicChartId));
        else if (verifiedChartFilter === 'withoutChart') base = base.filter((u) => !u.clinicChartId);
        break;
      case 'pushEnabledUsers':
        base = pushTab === 'enabled' ? derived.pushEnabledList : derived.verifiedWithoutPushList;
        break;
      case 'loggedCycles':
        base = derived.cycleUsersList;
        break;
      case 'loggedEvents':
        base = derived.eventUsersList;
        break;
      default:
        return [];
    }

    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter((u) => {
      const name = (u.displayName || '').toLowerCase();
      const email = (u.email || '').toLowerCase();
      const phone = (u.phone || '').toLowerCase();
      const chart = (u.clinicChartId || '').toLowerCase();
      return (
        name.includes(q) ||
        email.includes(q) ||
        phone.includes(q) ||
        chart.includes(q) ||
        `#${chart}`.includes(q)
      );
    });
  }, [
    selectedMetric,
    derived,
    roleFilter,
    verifiedChartFilter,
    pushTab,
    searchQuery,
  ]);

  const filteredSentResults = useMemo((): AnalyticsSentResultItem[] => {
    if (selectedMetric !== 'sentResults30d') return [];
    let base = derived.sentResults;
    if (resultStatusFilter === 'seen') base = base.filter((r) => r.seen);
    else if (resultStatusFilter === 'unseen') base = base.filter((r) => !r.seen);

    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter((r) => {
      const name = (r.recipientName || '').toLowerCase();
      const email = (r.recipientEmail || '').toLowerCase();
      const files = r.fileNames.join(' ').toLowerCase();
      return name.includes(q) || email.includes(q) || files.includes(q);
    });
  }, [selectedMetric, derived.sentResults, resultStatusFilter, searchQuery]);

  const filteredAiConversations = useMemo((): AnalyticsAiConversationItem[] => {
    if (selectedMetric !== 'aiConversations') return [];
    let base = derived.aiConversations;
    if (aiLangFilter !== 'all') {
      base = base.filter((c) => (c.language || 'se-lat') === aiLangFilter);
    }

    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter((c) => {
      return (
        c.question.toLowerCase().includes(q) ||
        c.answer.toLowerCase().includes(q) ||
        c.userName.toLowerCase().includes(q) ||
        (c.userEmail || '').toLowerCase().includes(q)
      );
    });
  }, [selectedMetric, derived.aiConversations, aiLangFilter, searchQuery]);

  // Drill-down header copy
  const drilldownMeta = useMemo(() => {
    if (!selectedMetric || !data) return null;
    const { kpis } = data;
    switch (selectedMetric) {
      case 'totalUsers':
        return {
          title: `Ukupno korisnika (${kpis.totalUsers})`,
          description: 'Kompletan spisak registrovanih korisnica sa brzim filterima i direktnim otvaranjem profila.',
          placeholder: 'Pretraži po imenu, emailu, telefonu ili #kartonu...',
          totalFiltered: filteredUserRows.length,
        };
      case 'newUsers30d':
        return {
          title: `Novi korisnici u poslednjih 30 dana (${kpis.newUsers30d})`,
          description: 'Sortirano od najnovije registracije, sa statusom verifikacije i direktnim klikom na profil.',
          placeholder: 'Pretraži nove korisnice po imenu, emailu ili telefonu...',
          totalFiltered: filteredUserRows.length,
        };
      case 'activeUsers30d':
        return {
          title: `Aktivni korisnici u poslednjih 30 dana (${kpis.activeUsers30d})`,
          description: 'Korisnice koje su stvarno koristile aplikaciju ili asistenta u poslednjih 30 dana, sortirano po poslednjoj aktivnosti.',
          placeholder: 'Pretraži aktivne korisnice po imenu ili emailu...',
          totalFiltered: filteredUserRows.length,
        };
      case 'verifiedUsers':
        return {
          title: `Verifikovane pacijentkinje (${kpis.verifiedUsers})`,
          description: 'Pacijentkinje sa otključanim pristupom nalazima i povezanim brojem kartona iz ordinacije.',
          placeholder: 'Pretraži po imenu, emailu, telefonu ili #broju kartona...',
          totalFiltered: filteredUserRows.length,
        };
      case 'pushEnabledUsers':
        return {
          title:
            pushTab === 'enabled'
              ? `Push obaveštenja — Aktivni uređaji (${kpis.pushEnabledUsers})`
              : `Verifikovane pacijentkinje bez Push obaveštenja (${kpis.verifiedWithoutPush})`,
          description:
            pushTab === 'enabled'
              ? 'Korisnice koje primaju push obaveštenja kada stigne nalaz ili podsetnik ciklusa.'
              : 'Verifikovane pacijentkinje koje još nisu uključile push obaveštenja na svom telefonu.',
          placeholder: 'Pretraži po imenu, emailu ili #kartonu...',
          totalFiltered: filteredUserRows.length,
        };
      case 'sentResults30d':
        return {
          title: `Poslati PDF nalazi u poslednjih 30 dana (${kpis.sentResults30d})`,
          description: 'Pregled isporučenih nalaza sa statusom da li je pacijentkinja otvorila PDF u Palm + aplikaciji.',
          placeholder: 'Pretraži po imenu pacijentkinje, emailu ili nazivu PDF fajla...',
          totalFiltered: filteredSentResults.length,
        };
      case 'aiConversations':
        return {
          title: `Razgovori sa AI asistentom — 30d (${kpis.aiConversations})`,
          description: 'Poslednja pitanja pacijentkinja i odgovori asistenta sa oznakom jezika i datumom.',
          placeholder: 'Pretraži po pitanju, odgovoru ili imenu korisnice...',
          totalFiltered: filteredAiConversations.length,
        };
      case 'loggedCycles':
        return {
          title: `Najaktivnije korisnice kalendara — Uneti ciklusi (${kpis.loggedCycles})`,
          description: 'Korisnice sortirane po broju zabeleženih ciklusa u kalendaru.',
          placeholder: 'Pretraži korisnice po imenu ili emailu...',
          totalFiltered: filteredUserRows.length,
        };
      case 'loggedEvents':
        return {
          title: `Najaktivnije korisnice kalendara — Uneti događaji (${kpis.loggedEvents})`,
          description: 'Korisnice sortirane po broju unetih simptoma, kontrola i dnevnih beleški.',
          placeholder: 'Pretraži korisnice po imenu ili emailu...',
          totalFiltered: filteredUserRows.length,
        };
    }
  }, [
    selectedMetric,
    data,
    pushTab,
    filteredUserRows.length,
    filteredSentResults.length,
    filteredAiConversations.length,
  ]);

  // 14-day chart totals & scale
  const trendStats = useMemo(() => {
    const days = data?.trend14d || [];
    let totalNewUsers = 0;
    let totalSentResults = 0;
    let maxVal = 1;
    for (const d of days) {
      totalNewUsers += d.newUsers;
      totalSentResults += d.sentResults;
      if (d.newUsers > maxVal) maxVal = d.newUsers;
      if (d.sentResults > maxVal) maxVal = d.sentResults;
    }
    return { days, totalNewUsers, totalSentResults, maxVal };
  }, [data?.trend14d]);

  const activeTrendDay =
    trendStats.days[activeTrendIndex] || trendStats.days[trendStats.days.length - 1] || null;

  if (loading) {
    return (
      <div className="container mx-auto px-4 py-8">
        <div className="flex flex-col space-y-8 lg:flex-row lg:space-x-12 lg:space-y-0">
          <aside className="lg:w-1/5">
            <MyProfileSidebarNav />
          </aside>
          <div className="flex-1 lg:max-w-5xl">
            <AnalyticsPageSkeleton />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto py-8 px-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-headline text-2xl sm:text-3xl font-bold tracking-tight text-[#003561]">
              Analitika
            </h2>
            <Badge className="bg-[#EAF3F8] text-[#003561] border border-[#003561]/15 hover:bg-[#EAF3F8] font-medium text-xs">
              Palm + · Uživo
            </Badge>
          </div>
          <p className="text-sm text-[#4a5b6d]">
            Pregled ključnih metrika aplikacije. Kliknite na bilo koju karticu za detaljan spisak.
          </p>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-end">
          {data?.generatedAt && (
            <span className="text-xs text-[#4a5b6d] hidden sm:inline">
              Osveženo u {formatTimeBelgrade(data.generatedAt)}
            </span>
          )}
          <Button
            type="button"
            onClick={() => fetchAnalytics(true)}
            disabled={isLoadingData || isRefreshing}
            className="bg-[#003561] hover:bg-[#002344] text-white rounded-xl h-10 px-4 shadow-sm"
          >
            <RefreshCw
              className={cn('mr-2 h-4 w-4 text-[#F2C94C]', isRefreshing && 'animate-spin')}
            />
            {isRefreshing ? 'Osvežavam...' : 'Osveži podatke'}
          </Button>
        </div>
      </div>

      <Separator className="my-6" />

      <div className="flex flex-col space-y-8 lg:flex-row lg:space-x-12 lg:space-y-0">
        <aside className="lg:w-1/5">
          <MyProfileSidebarNav />
        </aside>

        <div className="flex-1 lg:max-w-5xl min-w-0 space-y-6">
          {isLoadingData ? (
            <AnalyticsPageSkeleton />
          ) : error && !data ? (
            <Alert variant="destructive">
              <AlertTitle>Greška pri učitavanju analitike</AlertTitle>
              <AlertDescription className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <span>{error}</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => fetchAnalytics(false)}
                  className="self-start sm:self-auto bg-white"
                >
                  Pokušaj ponovo
                </Button>
              </AlertDescription>
            </Alert>
          ) : data ? (
            <>
              {error && (
                <Alert variant="destructive">
                  <AlertTitle>Osvežavanje nije uspelo</AlertTitle>
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              {/* 1. CLICKABLE LONDON KPI GRID (9 CARDS) */}
              <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
                {kpiCards.map((card) => {
                  const Icon = card.icon;
                  const isSelected = selectedMetric === card.key;
                  return (
                    <button
                      key={card.key}
                      type="button"
                      onClick={() => handleSelectMetric(card.key)}
                      aria-pressed={isSelected}
                      className={cn(
                        'group relative flex flex-col justify-between rounded-2xl p-5 text-left transition-all duration-200 focus-visible:outline-none',
                        isSelected
                          ? 'bg-gradient-to-br from-[#003561]/[0.05] via-white to-[#FDF4D7]/55 border-2 border-[#003561] ring-2 ring-[#F2C94C] shadow-[0_12px_30px_rgba(0,53,97,0.14)] -translate-y-0.5'
                          : 'bg-white border border-[#003561]/10 shadow-[0_6px_22px_rgba(0,40,74,0.06)] hover:border-[#003561]/35 hover:shadow-[0_12px_28px_rgba(0,40,74,0.10)] hover:-translate-y-0.5'
                      )}
                    >
                      <div className="flex items-start justify-between gap-3 w-full">
                        <span className="text-sm font-semibold text-[#1a2b3c] leading-snug">
                          {card.title}
                        </span>
                        <span
                          className={cn(
                            'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105',
                            isSelected ? 'bg-[#003561] text-[#F2C94C]' : card.iconBg
                          )}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                      </div>

                      <div className="mt-3 mb-2 flex items-baseline gap-2">
                        <span className="text-3xl font-bold tracking-tight text-[#003561] tabular-nums">
                          {card.value.toLocaleString('sr-RS')}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#003561]/[0.07] w-full">
                        <span
                          className={cn(
                            'text-xs truncate',
                            card.highlightSub
                              ? 'font-semibold text-[#007A82]'
                              : 'text-[#4a5b6d]'
                          )}
                        >
                          {card.subtitle}
                        </span>
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 text-[11px] font-semibold shrink-0 transition-colors',
                            isSelected
                              ? 'text-[#003561]'
                              : 'text-[#007A82] group-hover:text-[#003561]'
                          )}
                        >
                          {isSelected ? (
                            <>
                              Otvoreno
                              <ChevronDown className="h-3.5 w-3.5" />
                            </>
                          ) : (
                            <>
                              <span className="hidden sm:inline">Klikni za spisak</span>
                              <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                            </>
                          )}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* 2. DRILL-DOWN DETAIL PANEL (SMOOTHLY OPENS BELOW KPI CARDS) */}
              {!selectedMetric ? (
                <div className="rounded-2xl border border-dashed border-[#003561]/20 bg-[#EAF3F8]/45 px-4 py-3 text-xs sm:text-sm text-[#003561] flex items-center justify-between gap-3">
                  <span>
                    Kliknite na bilo koju karticu iznad (npr.{' '}
                    <button
                      type="button"
                      onClick={() => handleSelectMetric('newUsers30d')}
                      className="font-semibold underline decoration-[#00A3AD] underline-offset-4 hover:text-[#007A82]"
                    >
                      Novi korisnici (30d)
                    </button>{' '}
                    ili{' '}
                    <button
                      type="button"
                      onClick={() => handleSelectMetric('sentResults30d')}
                      className="font-semibold underline decoration-[#00A3AD] underline-offset-4 hover:text-[#007A82]"
                    >
                      Poslati PDF nalazi
                    </button>
                    ) za interaktivni spisak i pretragu.
                  </span>
                  <ArrowRight className="h-4 w-4 text-[#00A3AD] shrink-0 hidden sm:block" />
                </div>
              ) : drilldownMeta ? (
                <div
                  ref={drilldownRef}
                  className="scroll-mt-6 animate-in fade-in slide-in-from-top-2 duration-200"
                >
                  <Card className="rounded-2xl border-[#003561]/20 border-t-4 border-t-[#003561] bg-white shadow-[0_10px_32px_rgba(0,40,74,0.10)] overflow-hidden">
                    <CardHeader className="bg-gradient-to-r from-[#F2F6FA] via-white to-[#FDF4D7]/35 pb-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <CardTitle className="font-headline text-lg sm:text-xl text-[#003561] leading-snug">
                            {drilldownMeta.title}
                          </CardTitle>
                          <CardDescription className="text-xs sm:text-sm text-[#4a5b6d]">
                            {drilldownMeta.description}
                          </CardDescription>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setSelectedMetric(null)}
                          className="shrink-0 h-8 px-2.5 text-xs text-[#4a5b6d] hover:text-[#003561] hover:bg-[#EAF3F8]"
                        >
                          <X className="h-4 w-4 sm:mr-1" />
                          <span className="hidden sm:inline">Zatvori</span>
                        </Button>
                      </div>

                      {/* Search & Metric-Specific Quick Filter Pills */}
                      <div className="pt-3 space-y-3">
                        <div className="relative">
                          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#4a5b6d]" />
                          <Input
                            value={searchQuery}
                            onChange={(e) => {
                              setSearchQuery(e.target.value);
                              setVisibleCount(PAGE_STEP);
                            }}
                            placeholder={drilldownMeta.placeholder}
                            className="pl-9 pr-9 h-10 rounded-xl bg-white border-[#003561]/15 focus-visible:ring-[#00A3AD] text-sm"
                          />
                          {searchQuery && (
                            <button
                              type="button"
                              onClick={() => {
                                setSearchQuery('');
                                setVisibleCount(PAGE_STEP);
                              }}
                              aria-label="Obriši pretragu"
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#4a5b6d] hover:text-[#003561]"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          )}
                        </div>

                        {/* Quick Filter Pills for Total Users */}
                        {selectedMetric === 'totalUsers' && (
                          <div className="flex flex-wrap gap-1.5">
                            {(
                              [
                                { id: 'all', label: `Sve (${derived.allUsers.length})` },
                                { id: 'verified', label: `Verifikovane (${derived.verifiedUsersList.length})` },
                                { id: 'unverified', label: `Neverifikovane (${derived.unverifiedCount})` },
                                { id: 'admin', label: `Admin (${derived.adminCount})` },
                              ] as const
                            ).map((tab) => (
                              <button
                                key={tab.id}
                                type="button"
                                onClick={() => {
                                  setRoleFilter(tab.id);
                                  setVisibleCount(PAGE_STEP);
                                }}
                                className={cn(
                                  'rounded-full px-3 py-1.5 text-xs font-medium transition-colors',
                                  roleFilter === tab.id
                                    ? 'bg-[#003561] text-white shadow-sm'
                                    : 'bg-white border border-[#003561]/15 text-[#003561] hover:bg-[#EAF3F8]'
                                )}
                              >
                                {tab.label}
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Quick Filter Pills for New Users 30d */}
                        {selectedMetric === 'newUsers30d' && (
                          <div className="flex flex-wrap gap-1.5">
                            {(
                              [
                                { id: 'all', label: `Sve (${derived.newUsers30dList.length})` },
                                {
                                  id: 'verified',
                                  label: `Verifikovane (${derived.newUsers30dList.filter((u) => u.role === 'verified').length})`,
                                },
                                {
                                  id: 'unverified',
                                  label: `Neverifikovane (${derived.newUsers30dList.filter((u) => u.role !== 'verified' && u.role !== 'admin').length})`,
                                },
                              ] as const
                            ).map((tab) => (
                              <button
                                key={tab.id}
                                type="button"
                                onClick={() => {
                                  setRoleFilter(tab.id);
                                  setVisibleCount(PAGE_STEP);
                                }}
                                className={cn(
                                  'rounded-full px-3 py-1.5 text-xs font-medium transition-colors',
                                  roleFilter === tab.id
                                    ? 'bg-[#003561] text-white shadow-sm'
                                    : 'bg-white border border-[#003561]/15 text-[#003561] hover:bg-[#EAF3F8]'
                                )}
                              >
                                {tab.label}
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Quick Filter Pills for Verified Users */}
                        {selectedMetric === 'verifiedUsers' && (
                          <div className="flex flex-wrap gap-1.5">
                            {(
                              [
                                { id: 'all', label: `Sve (${derived.verifiedUsersList.length})` },
                                { id: 'withChart', label: `Sa #kartonom (${derived.verifiedWithChartCount})` },
                                {
                                  id: 'withoutChart',
                                  label: `Bez #kartona (${derived.verifiedUsersList.length - derived.verifiedWithChartCount})`,
                                },
                              ] as const
                            ).map((tab) => (
                              <button
                                key={tab.id}
                                type="button"
                                onClick={() => {
                                  setVerifiedChartFilter(tab.id);
                                  setVisibleCount(PAGE_STEP);
                                }}
                                className={cn(
                                  'rounded-full px-3 py-1.5 text-xs font-medium transition-colors',
                                  verifiedChartFilter === tab.id
                                    ? 'bg-[#003561] text-white shadow-sm'
                                    : 'bg-white border border-[#003561]/15 text-[#003561] hover:bg-[#EAF3F8]'
                                )}
                              >
                                {tab.label}
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Quick Filter Pills for Push Notifications (Enabled vs Verified without Push) */}
                        {selectedMetric === 'pushEnabledUsers' && (
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setPushTab('enabled');
                                setVisibleCount(PAGE_STEP);
                              }}
                              className={cn(
                                'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors',
                                pushTab === 'enabled'
                                  ? 'bg-[#003561] text-white shadow-sm'
                                  : 'bg-white border border-[#003561]/15 text-[#003561] hover:bg-[#EAF3F8]'
                              )}
                            >
                              <BellRing className="h-3.5 w-3.5 text-[#F2C94C]" />
                              Push aktivan ({derived.pushEnabledList.length})
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setPushTab('verifiedWithout');
                                setVisibleCount(PAGE_STEP);
                              }}
                              className={cn(
                                'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors',
                                pushTab === 'verifiedWithout'
                                  ? 'bg-[#003561] text-white shadow-sm'
                                  : 'bg-[#FDF4D7]/80 border border-[#F2C94C] text-[#003561] hover:bg-[#FDF4D7]'
                              )}
                            >
                              <BellOff className="h-3.5 w-3.5" />
                              Verifikovane bez Push-a ({derived.verifiedWithoutPushList.length})
                            </button>
                          </div>
                        )}

                        {/* Quick Filter Pills for Sent Results */}
                        {selectedMetric === 'sentResults30d' && (
                          <div className="flex flex-wrap gap-1.5">
                            {(
                              [
                                { id: 'all', label: `Svi nalazi (${derived.sentResults.length})` },
                                { id: 'seen', label: `Otvorila nalaz (${derived.seenResultsCount})` },
                                { id: 'unseen', label: `Čeka otvaranje (${derived.unseenResultsCount})` },
                              ] as const
                            ).map((tab) => (
                              <button
                                key={tab.id}
                                type="button"
                                onClick={() => {
                                  setResultStatusFilter(tab.id);
                                  setVisibleCount(PAGE_STEP);
                                }}
                                className={cn(
                                  'rounded-full px-3 py-1.5 text-xs font-medium transition-colors',
                                  resultStatusFilter === tab.id
                                    ? 'bg-[#003561] text-white shadow-sm'
                                    : 'bg-white border border-[#003561]/15 text-[#003561] hover:bg-[#EAF3F8]'
                                )}
                              >
                                {tab.label}
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Quick Filter Pills for AI Conversations */}
                        {selectedMetric === 'aiConversations' && (
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setAiLangFilter('all');
                                setVisibleCount(PAGE_STEP);
                              }}
                              className={cn(
                                'rounded-full px-3 py-1.5 text-xs font-medium transition-colors',
                                aiLangFilter === 'all'
                                  ? 'bg-[#003561] text-white shadow-sm'
                                  : 'bg-white border border-[#003561]/15 text-[#003561] hover:bg-[#EAF3F8]'
                              )}
                            >
                              Svi jezici ({derived.aiConversations.length})
                            </button>
                            {Object.entries(derived.aiLangCounts).map(([langKey, cnt]) => (
                              <button
                                key={langKey}
                                type="button"
                                onClick={() => {
                                  setAiLangFilter(langKey);
                                  setVisibleCount(PAGE_STEP);
                                }}
                                className={cn(
                                  'rounded-full px-3 py-1.5 text-xs font-medium transition-colors',
                                  aiLangFilter === langKey
                                    ? 'bg-[#003561] text-white shadow-sm'
                                    : 'bg-white border border-[#003561]/15 text-[#003561] hover:bg-[#EAF3F8]'
                                )}
                              >
                                {LANGUAGE_BADGES[langKey] || langKey.toUpperCase()} ({cnt})
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </CardHeader>

                    <CardContent className="p-0">
                      {/* A) SENT RESULTS DRILL-DOWN */}
                      {selectedMetric === 'sentResults30d' ? (
                        filteredSentResults.length === 0 ? (
                          <div className="py-12 px-4 text-center text-sm text-[#4a5b6d]">
                            Nema poslatih PDF nalaza za izabrani filter.
                          </div>
                        ) : (
                          <>
                            <div className="divide-y divide-[#003561]/10">
                              {filteredSentResults.slice(0, visibleCount).map((item) => {
                                const content = (
                                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-3.5 transition-colors hover:bg-[#EAF3F8]/45">
                                    <div className="min-w-0 flex-1 space-y-1.5">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-semibold text-sm text-[#003561] truncate">
                                          {item.recipientName || item.recipientEmail || 'Pacijentkinja'}
                                        </span>
                                        {item.seen ? (
                                          <Badge className="bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-50 text-[11px] font-medium gap-1">
                                            <Eye className="h-3 w-3 text-emerald-600" />
                                            Otvorila nalaz
                                            {item.fileNames.length > 1
                                              ? ` (${item.openedFileCount}/${item.fileNames.length})`
                                              : ''}
                                          </Badge>
                                        ) : item.deliveryMode === 'preupload_and_email' &&
                                          !item.preuploadClaimed ? (
                                          <Badge className="bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-100 text-[11px] font-medium gap-1">
                                            <Clock className="h-3 w-3" />
                                            Čeka registraciju
                                          </Badge>
                                        ) : (
                                          <Badge className="bg-[#FDF4D7] text-[#003561] border border-[#F2C94C]/80 hover:bg-[#FDF4D7] text-[11px] font-medium gap-1">
                                            <Clock className="h-3 w-3" />
                                            Čeka otvaranje
                                          </Badge>
                                        )}
                                        {item.pushSentCount > 0 && (
                                          <Badge className="bg-[#00A3AD]/15 text-[#007A82] border border-[#00A3AD]/25 hover:bg-[#00A3AD]/15 text-[10px] gap-1">
                                            <BellRing className="h-2.5 w-2.5" />
                                            Push
                                          </Badge>
                                        )}
                                        {item.emailStatus === 'sent' && (
                                          <Badge
                                            variant="outline"
                                            className="text-[10px] text-[#4a5b6d] border-[#003561]/15 gap-1"
                                          >
                                            <Mail className="h-2.5 w-2.5" />
                                            Email
                                          </Badge>
                                        )}
                                      </div>

                                      {item.recipientName && item.recipientEmail && (
                                        <p className="text-xs text-[#4a5b6d] truncate">
                                          {item.recipientEmail}
                                        </p>
                                      )}

                                      {item.fileNames.length > 0 && (
                                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                                          {item.fileNames.map((fn, i) => (
                                            <span
                                              key={`${item.id}-f-${i}`}
                                              className="inline-flex items-center gap-1 rounded-md bg-[#F2F6FA] border border-[#003561]/10 px-2 py-0.5 text-[11px] text-[#1a2b3c] max-w-full"
                                            >
                                              <FileText className="h-3 w-3 text-[#007A82] shrink-0" />
                                              <span className="truncate max-w-[230px] sm:max-w-[320px]">
                                                {fn}
                                              </span>
                                            </span>
                                          ))}
                                        </div>
                                      )}
                                    </div>

                                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0 text-right">
                                      <span className="text-xs font-medium text-[#1a2b3c] tabular-nums">
                                        {formatDateTimeBelgrade(item.sentAt)}
                                      </span>
                                      <span className="text-[11px] text-[#4a5b6d] inline-flex items-center gap-1">
                                        {formatRelativeSerbian(item.sentAt)}
                                        {item.patientUid && (
                                          <ChevronRight className="h-3.5 w-3.5 text-[#007A82]" />
                                        )}
                                      </span>
                                    </div>
                                  </div>
                                );

                                return item.patientUid ? (
                                  <Link
                                    key={item.id}
                                    href={`/${language}/admin/users/${item.patientUid}`}
                                    className="block"
                                  >
                                    {content}
                                  </Link>
                                ) : (
                                  <div key={item.id}>{content}</div>
                                );
                              })}
                            </div>
                          </>
                        )
                      ) : selectedMetric === 'aiConversations' ? (
                        /* B) AI CONVERSATIONS DRILL-DOWN */
                        filteredAiConversations.length === 0 ? (
                          <div className="py-12 px-4 text-center text-sm text-[#4a5b6d]">
                            Nema zabeleženih razgovora sa asistentom za izabrani filter.
                          </div>
                        ) : (
                          <div className="divide-y divide-[#003561]/10">
                            {filteredAiConversations.slice(0, visibleCount).map((convo) => {
                              const isExpanded = Boolean(expandedAiIds[convo.id]);
                              const canExpand = convo.answer.length > convo.messagePreview.length;
                              return (
                                <div key={`${convo.source}-${convo.id}`} className="px-4 sm:px-5 py-4 space-y-2.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                                      {convo.hasProfile ? (
                                        <Link
                                          href={`/${language}/admin/users/${convo.userId}`}
                                          className="inline-flex items-center gap-1 font-semibold text-sm text-[#003561] hover:text-[#007A82] hover:underline truncate"
                                        >
                                          {convo.userName}
                                          <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                                        </Link>
                                      ) : (
                                        <span className="font-medium text-sm text-[#4a5b6d]">
                                          {convo.userName}
                                        </span>
                                      )}
                                      <Badge className="bg-[#EAF3F8] text-[#003561] hover:bg-[#EAF3F8] text-[10px] font-semibold">
                                        {LANGUAGE_BADGES[convo.language] || convo.language.toUpperCase()}
                                      </Badge>
                                      {convo.actionType && (
                                        <Badge className="bg-[#FDF4D7] text-[#003561] border border-[#F2C94C]/80 hover:bg-[#FDF4D7] text-[10px]">
                                          Akcija: {convo.actionType}
                                        </Badge>
                                      )}
                                    </div>
                                    <span className="text-xs text-[#4a5b6d] tabular-nums shrink-0">
                                      {formatDateTimeBelgrade(convo.createdAt)}
                                    </span>
                                  </div>

                                  <div className="text-sm font-semibold text-[#003561] leading-snug">
                                    Pitanje: {convo.question || '—'}
                                  </div>

                                  <div className="rounded-xl bg-[#F2F6FA] border border-[#003561]/10 px-3.5 py-2.5 text-xs sm:text-sm text-[#1a2b3c] leading-relaxed">
                                    <span className="font-semibold text-[#007A82] mr-1">Odgovor:</span>
                                    {isExpanded ? convo.answer : convo.messagePreview || '—'}
                                    {canExpand && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedAiIds((prev) => ({
                                            ...prev,
                                            [convo.id]: !prev[convo.id],
                                          }))
                                        }
                                        className="ml-2 inline-flex items-center gap-0.5 font-semibold text-[#003561] hover:text-[#007A82] underline underline-offset-2"
                                      >
                                        {isExpanded ? (
                                          <>
                                            Sakrij <ChevronUp className="h-3.5 w-3.5" />
                                          </>
                                        ) : (
                                          <>
                                            Ceo odgovor <ChevronDown className="h-3.5 w-3.5" />
                                          </>
                                        )}
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )
                      ) : /* C) USER-BASED DRILL-DOWNS (7 METRICS) */
                      filteredUserRows.length === 0 ? (
                        <div className="py-12 px-4 text-center text-sm text-[#4a5b6d]">
                          Nema pronađenih korisnica za izabrani kriterijum.
                        </div>
                      ) : (
                        <div className="divide-y divide-[#003561]/10">
                          {filteredUserRows.slice(0, visibleCount).map((u, idx) => {
                            const isCalendarMetric =
                              selectedMetric === 'loggedCycles' || selectedMetric === 'loggedEvents';
                            return (
                              <Link
                                key={u.uid}
                                href={`/${language}/admin/users/${u.uid}`}
                                className="group flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-3.5 transition-colors hover:bg-[#EAF3F8]/55"
                              >
                                <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                                  {/* Avatar or Calendar Rank */}
                                  {isCalendarMetric ? (
                                    <div
                                      className={cn(
                                        'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold tabular-nums',
                                        idx < 3
                                          ? 'bg-[#003561] text-[#F2C94C] shadow-sm'
                                          : 'bg-[#EAF3F8] text-[#003561]'
                                      )}
                                    >
                                      #{idx + 1}
                                    </div>
                                  ) : (
                                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EAF3F8] text-xs font-bold text-[#003561] ring-1 ring-[#003561]/10">
                                      {getInitials(u.displayName, u.email)}
                                    </div>
                                  )}

                                  <div className="min-w-0 flex-1 space-y-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-semibold text-sm text-[#003561] group-hover:text-[#007A82] transition-colors truncate">
                                        {u.displayName || 'Korisnica bez imena'}
                                      </span>
                                      <UserRoleBadge user={u} />
                                      {u.clinicChartId && (
                                        <Badge className="bg-[#EAF3F8] text-[#003561] border border-[#003561]/15 hover:bg-[#EAF3F8] text-[11px] font-semibold tabular-nums px-2 py-0.5">
                                          #{u.clinicChartId}
                                        </Badge>
                                      )}
                                      {u.hasPush ? (
                                        <Badge className="bg-[#00A3AD]/15 text-[#007A82] border border-[#00A3AD]/25 hover:bg-[#00A3AD]/15 text-[11px] font-medium gap-1 px-2 py-0.5">
                                          <BellRing className="h-3 w-3" />
                                          Push aktivan
                                          {u.pushTokenCount > 1 ? ` (${u.pushTokenCount})` : ''}
                                        </Badge>
                                      ) : (
                                        selectedMetric === 'pushEnabledUsers' && (
                                          <Badge
                                            variant="outline"
                                            className="text-amber-800 border-amber-300 bg-amber-50 text-[11px] gap-1 px-2 py-0.5"
                                          >
                                            <BellOff className="h-3 w-3" />
                                            Bez Push-a
                                          </Badge>
                                        )
                                      )}
                                    </div>

                                    <div className="text-xs text-[#4a5b6d] truncate">
                                      {u.email || 'Bez emaila'}
                                      {u.phone ? ` · ${u.phone}` : ''}
                                    </div>
                                  </div>
                                </div>

                                {/* Right-side contextual metadata per metric */}
                                <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 pl-12 sm:pl-0 shrink-0 text-right">
                                  {selectedMetric === 'activeUsers30d' ? (
                                    <>
                                      <span className="text-xs font-semibold text-[#003561] tabular-nums">
                                        {formatDateTimeBelgrade(u.lastActive)}
                                      </span>
                                      <span className="text-[11px] text-[#4a5b6d] inline-flex items-center gap-1.5">
                                        <span>{formatRelativeSerbian(u.lastActive)}</span>
                                        {u.lastActiveSource && (
                                          <span className="rounded bg-[#EAF3F8] px-1.5 py-0.5 text-[10px] font-medium text-[#003561]">
                                            {ACTIVITY_SOURCE_LABELS[u.lastActiveSource] || u.lastActiveSource}
                                          </span>
                                        )}
                                        <ChevronRight className="h-3.5 w-3.5 text-[#007A82] transition-transform group-hover:translate-x-0.5" />
                                      </span>
                                    </>
                                  ) : selectedMetric === 'loggedCycles' ? (
                                    <>
                                      <div className="flex items-center gap-1.5">
                                        <Badge className="bg-[#003561] text-white hover:bg-[#003561] text-xs font-semibold tabular-nums">
                                          {u.cycleCount} {u.cycleCount === 1 ? 'ciklus' : 'ciklusa'}
                                        </Badge>
                                        {u.eventCount > 0 && (
                                          <Badge
                                            variant="outline"
                                            className="text-[11px] text-[#4a5b6d] border-[#003561]/15 tabular-nums"
                                          >
                                            {u.eventCount} dog.
                                          </Badge>
                                        )}
                                      </div>
                                      <span className="text-[11px] text-[#4a5b6d] inline-flex items-center gap-1">
                                        {u.lastCycleDate
                                          ? `Poslednji: ${formatDateBelgrade(u.lastCycleDate)}`
                                          : 'Otvori profil'}
                                        <ChevronRight className="h-3.5 w-3.5 text-[#007A82] transition-transform group-hover:translate-x-0.5" />
                                      </span>
                                    </>
                                  ) : selectedMetric === 'loggedEvents' ? (
                                    <>
                                      <div className="flex items-center gap-1.5">
                                        <Badge className="bg-[#00A3AD] text-white hover:bg-[#00A3AD] text-xs font-semibold tabular-nums">
                                          {u.eventCount} {u.eventCount === 1 ? 'događaj' : 'događaja'}
                                        </Badge>
                                        {u.cycleCount > 0 && (
                                          <Badge
                                            variant="outline"
                                            className="text-[11px] text-[#4a5b6d] border-[#003561]/15 tabular-nums"
                                          >
                                            {u.cycleCount} cik.
                                          </Badge>
                                        )}
                                      </div>
                                      <span className="text-[11px] text-[#4a5b6d] inline-flex items-center gap-1">
                                        Otvori profil
                                        <ChevronRight className="h-3.5 w-3.5 text-[#007A82] transition-transform group-hover:translate-x-0.5" />
                                      </span>
                                    </>
                                  ) : (
                                    <>
                                      <span className="text-xs font-medium text-[#1a2b3c] tabular-nums inline-flex items-center gap-1">
                                        <Calendar className="h-3 w-3 text-[#007A82] shrink-0" />
                                        {formatDateBelgrade(u.createdAt)}
                                      </span>
                                      <span className="text-[11px] text-[#4a5b6d] inline-flex items-center gap-1">
                                        {selectedMetric === 'pushEnabledUsers' && u.lastActive
                                          ? `Aktivna ${formatRelativeSerbian(u.lastActive)}`
                                          : u.createdAt
                                          ? formatRelativeSerbian(u.createdAt)
                                          : 'Otvori profil'}
                                        <ChevronRight className="h-3.5 w-3.5 text-[#007A82] transition-transform group-hover:translate-x-0.5" />
                                      </span>
                                    </>
                                  )}
                                </div>
                              </Link>
                            );
                          })}
                        </div>
                      )}

                      {/* Pagination / Count Footer */}
                      {drilldownMeta.totalFiltered > 0 && (
                        <div className="flex flex-col sm:flex-row items-center justify-between gap-2 px-4 sm:px-5 py-3 bg-[#F2F6FA]/70 border-t border-[#003561]/10 text-xs text-[#4a5b6d]">
                          <span>
                            Prikazano{' '}
                            <strong className="text-[#003561]">
                              {Math.min(visibleCount, drilldownMeta.totalFiltered)}
                            </strong>{' '}
                            od <strong className="text-[#003561]">{drilldownMeta.totalFiltered}</strong>
                          </span>
                          {drilldownMeta.totalFiltered > visibleCount && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setVisibleCount((prev) => prev + PAGE_STEP)}
                              className="h-8 text-xs border-[#003561]/20 text-[#003561] hover:bg-[#EAF3F8]"
                            >
                              Prikaži još ({Math.min(PAGE_STEP, drilldownMeta.totalFiltered - visibleCount)})
                            </Button>
                          )}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>
              ) : null}

              {/* 3. CLEAN 14-DAY ACTIVITY BAR CHART (PURE TAILWIND/CSS, MOBILE-FRIENDLY) */}
              <Card className="rounded-2xl border-[#003561]/10 bg-white shadow-[0_6px_22px_rgba(0,40,74,0.06)]">
                <CardHeader className="pb-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <CardTitle className="font-headline text-base sm:text-lg text-[#003561] flex items-center gap-2">
                        <BarChart3 className="h-5 w-5 text-[#00A3AD]" />
                        Aktivnost u poslednjih 14 dana
                      </CardTitle>
                      <CardDescription className="text-xs sm:text-sm text-[#4a5b6d]">
                        Dnevni pregled novih registracija i poslatih PDF nalaza (dodirnite dan za detalje)
                      </CardDescription>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EAF3F8] px-3 py-1 text-xs font-semibold text-[#003561]">
                        <span className="h-2.5 w-2.5 rounded-sm bg-[#003561]" />
                        Novi korisnici: {trendStats.totalNewUsers}
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#00A3AD]/15 px-3 py-1 text-xs font-semibold text-[#007A82]">
                        <span className="h-2.5 w-2.5 rounded-sm bg-[#00A3AD]" />
                        Poslati nalazi: {trendStats.totalSentResults}
                      </span>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  {/* Hover / Tap Interactive Detail Strip (Zero clipping on mobile!) */}
                  {activeTrendDay && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F2F6FA] border border-[#003561]/10 px-3.5 py-2.5 text-xs sm:text-sm">
                      <div className="font-semibold text-[#003561] flex items-center gap-2">
                        <span className="inline-flex h-2 w-2 rounded-full bg-[#F2C94C] ring-2 ring-[#003561]/20" />
                        <span>
                          {activeTrendDay.shortDay}, {activeTrendDay.date.split('-').reverse().join('.')}.
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-4 tabular-nums">
                        <span className="text-[#003561]">
                          Novi korisnici:{' '}
                          <strong className="font-bold">{activeTrendDay.newUsers}</strong>
                        </span>
                        <span className="text-[#007A82]">
                          Poslati nalazi:{' '}
                          <strong className="font-bold">{activeTrendDay.sentResults}</strong>
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Responsive 14-Column Bar Chart */}
                  <div className="relative pt-1">
                    {/* Subtle Horizontal Gridlines + Y-axis labels */}
                    <div className="flex gap-2">
                      <div className="hidden sm:flex flex-col justify-between mt-4 h-40 text-[10px] font-medium text-[#4a5b6d] tabular-nums text-right w-7 shrink-0 leading-none">
                        <span>{trendStats.maxVal}</span>
                        <span>
                          {trendStats.maxVal >= 2 ? Math.round(trendStats.maxVal / 2) : ''}
                        </span>
                        <span>0</span>
                      </div>

                      <div className="relative flex-1 min-w-0">
                        {/* Dashed gridlines aligned pixel-for-pixel with the h-40 bar track */}
                        <div className="pointer-events-none absolute inset-x-0 top-4 h-40 flex flex-col justify-between">
                          <div className="border-t border-dashed border-[#003561]/10 w-full" />
                          <div className="border-t border-dashed border-[#003561]/10 w-full" />
                          <div className="border-t border-[#003561]/20 w-full" />
                        </div>

                        {/* 14 Day Columns */}
                        <div
                          className="relative grid gap-1 sm:gap-1.5 items-end"
                          style={{ gridTemplateColumns: 'repeat(14, minmax(0, 1fr))' }}
                        >
                          {trendStats.days.map((day, idx) => {
                            const isSelectedDay = activeTrendIndex === idx;
                            const usersHeightPct =
                              day.newUsers > 0
                                ? Math.max(6, Math.round((day.newUsers / trendStats.maxVal) * 100))
                                : 0;
                            const resultsHeightPct =
                              day.sentResults > 0
                                ? Math.max(6, Math.round((day.sentResults / trendStats.maxVal) * 100))
                                : 0;
                            const dayNumberOnly = day.label.split('.')[0];

                            return (
                              <button
                                key={day.date}
                                type="button"
                                onMouseEnter={() => setActiveTrendIndex(idx)}
                                onFocus={() => setActiveTrendIndex(idx)}
                                onClick={() => setActiveTrendIndex(idx)}
                                aria-label={`${day.shortDay} ${day.label}: ${day.newUsers} novih korisnika, ${day.sentResults} poslatih nalaza`}
                                className={cn(
                                  'group flex flex-col items-center rounded-lg px-0.5 pt-4 pb-1 transition-colors focus-visible:outline-none',
                                  isSelectedDay
                                    ? 'bg-[#FDF4D7]/80 ring-1 ring-[#F2C94C]'
                                    : 'hover:bg-[#EAF3F8]/60'
                                )}
                              >
                                <div className="flex items-end justify-center gap-[2px] sm:gap-1 h-40 w-full px-0.5">
                                  {/* New Users Bar (#003561) */}
                                  <div className="flex items-end justify-center h-full flex-1 max-w-[14px]">
                                    <div
                                      className={cn(
                                        'relative w-full rounded-t-sm transition-all duration-300',
                                        day.newUsers > 0
                                          ? 'bg-[#003561] group-hover:bg-[#002344]'
                                          : 'bg-[#003561]/10 h-[2px]'
                                      )}
                                      style={
                                        day.newUsers > 0 ? { height: `${usersHeightPct}%` } : undefined
                                      }
                                    >
                                      {day.newUsers > 0 && (
                                        <span className="hidden md:block absolute -top-3.5 left-1/2 -translate-x-1/2 text-[9px] font-bold text-[#003561] leading-none tabular-nums pointer-events-none">
                                          {day.newUsers}
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  {/* Sent Results Bar (#00A3AD) */}
                                  <div className="flex items-end justify-center h-full flex-1 max-w-[14px]">
                                    <div
                                      className={cn(
                                        'relative w-full rounded-t-sm transition-all duration-300',
                                        day.sentResults > 0
                                          ? 'bg-[#00A3AD] group-hover:bg-[#007A82]'
                                          : 'bg-[#00A3AD]/15 h-[2px]'
                                      )}
                                      style={
                                        day.sentResults > 0
                                          ? { height: `${resultsHeightPct}%` }
                                          : undefined
                                      }
                                    >
                                      {day.sentResults > 0 && (
                                        <span className="hidden md:block absolute -top-3.5 left-1/2 -translate-x-1/2 text-[9px] font-bold text-[#007A82] leading-none tabular-nums pointer-events-none">
                                          {day.sentResults}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                {/* X-Axis Date Label (compact day number on narrow mobile, dd.MM. on sm+) */}
                                <span
                                  className={cn(
                                    'mt-1.5 h-4 flex items-center justify-center text-[10px] leading-none tabular-nums',
                                    isSelectedDay
                                      ? 'font-bold text-[#003561]'
                                      : 'text-[#4a5b6d]'
                                  )}
                                >
                                  <span className="sm:hidden">{dayNumberOnly}</span>
                                  <span className="hidden sm:inline">{day.label}</span>
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
