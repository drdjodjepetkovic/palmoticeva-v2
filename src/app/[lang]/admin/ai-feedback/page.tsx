"use client";

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/hooks/use-auth';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useContent } from '@/hooks/use-content';
import { MyProfileSidebarNav } from '@/components/layout/my-profile-sidebar-nav';
import { Separator } from '@/components/ui/separator';
import {
  deleteAiKnowledgeOverride,
  listAiFeedbackItems,
  listAiKnowledgeOverrides,
  resolveAiFeedbackItem,
  saveAiKnowledgeOverride,
  toggleAiKnowledgeOverride,
  type AiFeedbackFilter,
  type AiFeedbackItem,
  type AiFeedbackReason,
  type AiKnowledgeLanguage,
  type AiKnowledgeOverride,
} from '@/lib/actions/ai-knowledge-actions';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import {
  BookOpenCheck,
  Check,
  CheckCircle2,
  Flag,
  GraduationCap,
  HelpCircle,
  Lightbulb,
  Loader2,
  MessageSquareWarning,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { format, type Locale } from 'date-fns';
import { useLanguage } from '@/context/language-context';
import { enUS, ru, sr, srLatn } from 'date-fns/locale';
import type { LanguageCode } from '@/types/content';

const localeMap: Record<LanguageCode, Locale> = {
  en: enUS,
  se: sr,
  ru: ru,
  'se-lat': srLatn,
};

const contentIds = [
  'ai_feedback_title',
  'ai_feedback_description',
  'ai_feedback_no_results',
];

const REASON_META: Record<
  AiFeedbackReason,
  { label: string; className: string }
> = {
  uncertain: {
    label: 'Nije siguran',
    className: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-50',
  },
  not_understood: {
    label: 'Nije razumeo',
    className: 'bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-50',
  },
  medical_limit: {
    label: 'Medicinsko ograničenje',
    className: 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-50',
  },
  user_reported: {
    label: 'Prijava korisnice',
    className: 'bg-purple-50 text-purple-800 border-purple-200 hover:bg-purple-50',
  },
};

const LANGUAGE_LABELS: Record<AiKnowledgeLanguage, string> = {
  all: 'Svi jezici (preporučeno)',
  'se-lat': 'Srpski (latinica)',
  se: 'Srpski (ćirilica)',
  en: 'English',
  ru: 'Русский',
};

const LANGUAGE_SHORT_BADGE: Record<AiKnowledgeLanguage, string> = {
  all: 'SVI JEZICI',
  'se-lat': 'SR',
  se: 'СР',
  en: 'EN',
  ru: 'RU',
};

function AiFeedbackPageSkeleton() {
  return (
    <div className="space-y-6">
      <div>
        <Skeleton className="h-8 w-1/3 mb-2" />
        <Skeleton className="h-4 w-2/3" />
      </div>
      <Card>
        <CardHeader>
          <Skeleton className="h-6 w-56" />
        </CardHeader>
        <CardContent className="space-y-4">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </CardContent>
      </Card>
    </div>
  );
}

function formatPlainAiText(text: string): string {
  return (text || '')
    .replace(/\[NEEDS_CLINIC_REVIEW[^\]]*\]/gi, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .trim();
}

function formatDateSafe(iso: string | null | undefined, locale: Locale): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  try {
    return format(d, 'dd.MM.yyyy HH:mm', { locale });
  } catch {
    return d.toLocaleString('sr-RS');
  }
}

export default function AiFeedbackPage() {
  const { user, role, loading } = useAuth();
  const { language } = useLanguage();
  const { toast } = useToast();
  const { content, loading: contentLoading } = useContent(contentIds);

  const [activeTab, setActiveTab] = useState<'feedback' | 'overrides'>('feedback');
  const [feedbackFilter, setFeedbackFilter] = useState<AiFeedbackFilter>('open');

  const [feedbackItems, setFeedbackItems] = useState<AiFeedbackItem[]>([]);
  const [overrides, setOverrides] = useState<AiKnowledgeOverride[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Per-row resolve loading
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  // Inline "Teach AI" form inside a feedback item
  const [trainingItemId, setTrainingItemId] = useState<string | null>(null);
  const [trainQuestionPattern, setTrainQuestionPattern] = useState('');
  const [trainInstruction, setTrainInstruction] = useState('');
  const [trainLanguage, setTrainLanguage] = useState<AiKnowledgeLanguage>('all');
  const [isSavingTrain, setIsSavingTrain] = useState(false);

  // New proactive instruction form in Tab 2
  const [isAddingOverride, setIsAddingOverride] = useState(false);
  const [newPattern, setNewPattern] = useState('');
  const [newInstruction, setNewInstruction] = useState('');
  const [newLanguage, setNewLanguage] = useState<AiKnowledgeLanguage>('all');
  const [newActive, setNewActive] = useState(true);
  const [isSavingNew, setIsSavingNew] = useState(false);

  // Inline edit form for an existing override in Tab 2
  const [editingOverrideId, setEditingOverrideId] = useState<string | null>(null);
  const [editPattern, setEditPattern] = useState('');
  const [editInstruction, setEditInstruction] = useState('');
  const [editLanguage, setEditLanguage] = useState<AiKnowledgeLanguage>('all');
  const [editActive, setEditActive] = useState(true);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Toggle & delete states in Tab 2
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [overrideSearch, setOverrideSearch] = useState('');

  const T = (id: string, fallback?: string) => content[id] || fallback || id;
  const activeLocale = localeMap[language] || srLatn;

  const fetchAllData = useCallback(
    async (showFullLoader: boolean) => {
      if (!user || role !== 'admin') return;
      if (showFullLoader) setIsLoading(true);
      else setIsRefreshing(true);
      setError(null);

      try {
        const idToken = await user.getIdToken();
        const [feedbackRes, overridesRes] = await Promise.all([
          listAiFeedbackItems(idToken, 'all'),
          listAiKnowledgeOverrides(idToken),
        ]);

        if (feedbackRes.error && overridesRes.error) {
          setError(feedbackRes.error);
        } else {
          if (feedbackRes.error) {
            toast({
              variant: 'destructive',
              title: 'Upozorenje',
              description: feedbackRes.error,
            });
          }
          if (overridesRes.error) {
            toast({
              variant: 'destructive',
              title: 'Upozorenje',
              description: overridesRes.error,
            });
          }
          setFeedbackItems(feedbackRes.items);
          setOverrides(overridesRes.overrides);
        }
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Greška prilikom učitavanja podataka.';
        setError(message);
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [role, toast, user]
  );

  useEffect(() => {
    if (role === 'admin' && user) {
      fetchAllData(true);
    }
  }, [fetchAllData, role, user]);

  const counts = useMemo(() => {
    const open = feedbackItems.filter((i) => !i.resolved).length;
    const resolved = feedbackItems.length - open;
    return { open, resolved, all: feedbackItems.length };
  }, [feedbackItems]);

  const filteredFeedbackItems = useMemo(() => {
    if (feedbackFilter === 'open') return feedbackItems.filter((i) => !i.resolved);
    if (feedbackFilter === 'resolved') return feedbackItems.filter((i) => i.resolved);
    return feedbackItems;
  }, [feedbackFilter, feedbackItems]);

  const activeOverridesCount = useMemo(
    () => overrides.filter((o) => o.active).length,
    [overrides]
  );

  const filteredOverrides = useMemo(() => {
    const q = overrideSearch.trim().toLowerCase();
    if (!q) return overrides;
    return overrides.filter(
      (o) =>
        o.questionPattern.toLowerCase().includes(q) ||
        o.instruction.toLowerCase().includes(q)
    );
  }, [overrideSearch, overrides]);

  // --- Feedback Item Actions ---

  const openInlineTrain = (item: AiFeedbackItem) => {
    if (trainingItemId === item.id) {
      setTrainingItemId(null);
      return;
    }
    setTrainingItemId(item.id);
    setTrainQuestionPattern(item.userMessage);
    setTrainInstruction(item.adminInstruction || '');
    setTrainLanguage('all');
  };

  const handleSaveTrainFromFeedback = async (item: AiFeedbackItem) => {
    if (!user) return;
    if (trainQuestionPattern.trim().length < 2 || trainInstruction.trim().length < 2) {
      toast({
        variant: 'destructive',
        title: 'Nepotpuni podaci',
        description: 'Unesite temu/pitanje i jasnu instrukciju za asistenta.',
      });
      return;
    }

    setIsSavingTrain(true);
    try {
      const idToken = await user.getIdToken();
      const res = await saveAiKnowledgeOverride(idToken, {
        questionPattern: trainQuestionPattern.trim(),
        instruction: trainInstruction.trim(),
        language: trainLanguage,
        active: true,
        sourceFeedbackId: item.id,
        sourceFeedbackCollection: item.source,
      });

      if (res.success && res.override) {
        const savedOverride = res.override;
        setFeedbackItems((prev) =>
          prev.map((row) =>
            row.id === item.id && row.source === item.source
              ? {
                  ...row,
                  resolved: true,
                  status: 'resolved',
                  resolvedAt: new Date().toISOString(),
                  overrideId: savedOverride.id,
                  adminInstruction: savedOverride.instruction,
                }
              : row
          )
        );
        setOverrides((prev) => [
          savedOverride,
          ...prev.filter((o) => o.id !== savedOverride.id),
        ]);
        setTrainingItemId(null);
        setTrainQuestionPattern('');
        setTrainInstruction('');
        toast({
          title: 'Asistent je naučen i pitanje je rešeno',
          description: 'Nova instrukcija lekara je aktivna sa najvišim prioritetom.',
        });
      } else {
        toast({
          variant: 'destructive',
          title: 'Greška pri čuvanju',
          description: res.error || 'Nije moguće sačuvati instrukciju.',
        });
      }
    } catch (err: unknown) {
      toast({
        variant: 'destructive',
        title: 'Greška',
        description: err instanceof Error ? err.message : 'Neočekivana greška.',
      });
    } finally {
      setIsSavingTrain(false);
    }
  };

  const handleToggleResolveFeedback = async (item: AiFeedbackItem, targetResolved: boolean) => {
    if (!user) return;
    setResolvingId(item.id);
    try {
      const idToken = await user.getIdToken();
      const res = await resolveAiFeedbackItem(idToken, item.id, item.source, targetResolved);
      if (res.success) {
        setFeedbackItems((prev) =>
          prev.map((row) =>
            row.id === item.id && row.source === item.source
              ? {
                  ...row,
                  resolved: targetResolved,
                  status: targetResolved ? 'resolved' : 'open',
                  resolvedAt: targetResolved ? new Date().toISOString() : null,
                }
              : row
          )
        );
        if (targetResolved && trainingItemId === item.id) {
          setTrainingItemId(null);
        }
        toast({
          title: targetResolved ? 'Označeno kao rešeno' : 'Vraćeno u otvorena pitanja',
          description: targetResolved
            ? 'Pitanje je prebačeno u listu rešenih.'
            : 'Pitanje ponovo čeka odgovor.',
        });
      } else {
        toast({
          variant: 'destructive',
          title: 'Greška',
          description: res.error || 'Promena statusa nije uspela.',
        });
      }
    } catch (err: unknown) {
      toast({
        variant: 'destructive',
        title: 'Greška',
        description: err instanceof Error ? err.message : 'Neočekivana greška.',
      });
    } finally {
      setResolvingId(null);
    }
  };

  // --- Knowledge Overrides CRUD Actions ---

  const handleCreateOverride = async () => {
    if (!user) return;
    if (newPattern.trim().length < 2 || newInstruction.trim().length < 2) {
      toast({
        variant: 'destructive',
        title: 'Nepotpuni podaci',
        description: 'Unesite temu/pitanje i instrukciju za asistenta.',
      });
      return;
    }

    setIsSavingNew(true);
    try {
      const idToken = await user.getIdToken();
      const res = await saveAiKnowledgeOverride(idToken, {
        questionPattern: newPattern.trim(),
        instruction: newInstruction.trim(),
        language: newLanguage,
        active: newActive,
      });

      if (res.success && res.override) {
        const created = res.override;
        setOverrides((prev) => [created, ...prev]);
        setIsAddingOverride(false);
        setNewPattern('');
        setNewInstruction('');
        setNewLanguage('all');
        setNewActive(true);
        toast({
          title: 'Instrukcija je sačuvana',
          description: created.active
            ? 'Asistent će odmah primenjivati ovo uputstvo.'
            : 'Instrukcija je sačuvana kao neaktivna.',
        });
      } else {
        toast({
          variant: 'destructive',
          title: 'Greška pri čuvanju',
          description: res.error || 'Nije moguće dodati instrukciju.',
        });
      }
    } catch (err: unknown) {
      toast({
        variant: 'destructive',
        title: 'Greška',
        description: err instanceof Error ? err.message : 'Neočekivana greška.',
      });
    } finally {
      setIsSavingNew(false);
    }
  };

  const startEditOverride = (item: AiKnowledgeOverride) => {
    setEditingOverrideId(item.id);
    setEditPattern(item.questionPattern);
    setEditInstruction(item.instruction);
    setEditLanguage(item.language);
    setEditActive(item.active);
    setConfirmDeleteId(null);
  };

  const handleSaveEditOverride = async (id: string) => {
    if (!user) return;
    if (editPattern.trim().length < 2 || editInstruction.trim().length < 2) {
      toast({
        variant: 'destructive',
        title: 'Nepotpuni podaci',
        description: 'Tema/pitanje i instrukcija ne mogu biti prazni.',
      });
      return;
    }

    setIsSavingEdit(true);
    try {
      const idToken = await user.getIdToken();
      const res = await saveAiKnowledgeOverride(idToken, {
        id,
        questionPattern: editPattern.trim(),
        instruction: editInstruction.trim(),
        language: editLanguage,
        active: editActive,
      });

      if (res.success && res.override) {
        const updated = res.override;
        setOverrides((prev) => prev.map((o) => (o.id === id ? updated : o)));
        setEditingOverrideId(null);
        toast({
          title: 'Instrukcija je izmenjena',
          description: 'Ažurirano uputstvo je odmah dostupno asistentu.',
        });
      } else {
        toast({
          variant: 'destructive',
          title: 'Greška',
          description: res.error || 'Izmena nije uspela.',
        });
      }
    } catch (err: unknown) {
      toast({
        variant: 'destructive',
        title: 'Greška',
        description: err instanceof Error ? err.message : 'Neočekivana greška.',
      });
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleToggleOverrideActive = async (item: AiKnowledgeOverride, checked: boolean) => {
    if (!user) return;
    setTogglingId(item.id);
    try {
      const idToken = await user.getIdToken();
      const res = await toggleAiKnowledgeOverride(idToken, item.id, checked);
      if (res.success) {
        setOverrides((prev) =>
          prev.map((o) =>
            o.id === item.id ? { ...o, active: checked, updatedAt: new Date().toISOString() } : o
          )
        );
        toast({
          title: checked ? 'Instrukcija aktivirana' : 'Instrukcija pauzirana',
          description: checked
            ? 'Asistent će koristiti ovu instrukciju u odgovorima.'
            : 'Instrukcija je privremeno isključena.',
        });
      } else {
        toast({
          variant: 'destructive',
          title: 'Greška',
          description: res.error || 'Promena statusa nije uspela.',
        });
      }
    } catch (err: unknown) {
      toast({
        variant: 'destructive',
        title: 'Greška',
        description: err instanceof Error ? err.message : 'Neočekivana greška.',
      });
    } finally {
      setTogglingId(null);
    }
  };

  const handleDeleteOverride = async (id: string) => {
    if (!user) return;
    setDeletingId(id);
    try {
      const idToken = await user.getIdToken();
      const res = await deleteAiKnowledgeOverride(idToken, id);
      if (res.success) {
        setOverrides((prev) => prev.filter((o) => o.id !== id));
        setConfirmDeleteId(null);
        if (editingOverrideId === id) setEditingOverrideId(null);
        toast({
          title: 'Instrukcija obrisana',
          description: 'Uputstvo je uklonjeno iz znanja asistenta.',
        });
      } else {
        toast({
          variant: 'destructive',
          title: 'Greška pri brisanju',
          description: res.error || 'Nije moguće obrisati instrukciju.',
        });
      }
    } catch (err: unknown) {
      toast({
        variant: 'destructive',
        title: 'Greška',
        description: err instanceof Error ? err.message : 'Neočekivana greška.',
      });
    } finally {
      setDeletingId(null);
    }
  };

  if (loading || contentLoading) {
    return (
      <div className="container mx-auto px-4 py-8">
        <div className="flex flex-col space-y-8 lg:flex-row lg:space-x-12 lg:space-y-0">
          <aside className="-mx-4 lg:w-1/5">
            <MyProfileSidebarNav />
          </aside>
          <div className="flex-1 lg:max-w-5xl">
            <AiFeedbackPageSkeleton />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto py-8 px-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-0.5">
          <h2 className="text-2xl font-bold tracking-tight text-[#003561]">
            {T('ai_feedback_title', 'AI Povratne Informacije i Učenje Asistenta')}
          </h2>
          <p className="text-muted-foreground">
            {T(
              'ai_feedback_description',
              'Pregledajte pitanja na koja asistent nije bio siguran i dodajte zvanične instrukcije lekara.'
            )}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => fetchAllData(false)}
          disabled={isLoading || isRefreshing}
          className="self-start sm:self-auto border-[#003561]/20 text-[#003561] hover:bg-[#003561]/5"
        >
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? 'animate-spin' : ''}`} />
          Osveži
        </Button>
      </div>

      <Separator className="my-6" />

      <div className="flex flex-col space-y-8 lg:flex-row lg:space-x-12 lg:space-y-0">
        <aside className="lg:w-1/5">
          <MyProfileSidebarNav />
        </aside>

        <div className="flex-1 lg:max-w-5xl space-y-6">
          {error ? (
            <Alert variant="destructive">
              <AlertTitle>Greška</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <Tabs
            value={activeTab}
            onValueChange={(v) => setActiveTab(v === 'overrides' ? 'overrides' : 'feedback')}
            className="w-full"
          >
            <TabsList className="grid w-full grid-cols-1 sm:grid-cols-2 h-auto p-1 bg-slate-100/90 border border-slate-200/80 rounded-xl">
              <TabsTrigger
                value="feedback"
                className="flex items-center justify-center gap-2 py-2.5 rounded-lg data-[state=active]:bg-[#003561] data-[state=active]:text-white"
              >
                <MessageSquareWarning className="h-4 w-4" />
                <span>Neodgovorena / nesigurna pitanja</span>
                {counts.open > 0 && (
                  <Badge className="ml-1 bg-[#F2C94C] text-[#003561] hover:bg-[#F2C94C] font-semibold px-1.5 py-0 text-xs">
                    {counts.open}
                  </Badge>
                )}
              </TabsTrigger>
              <TabsTrigger
                value="overrides"
                className="flex items-center justify-center gap-2 py-2.5 rounded-lg data-[state=active]:bg-[#003561] data-[state=active]:text-white"
              >
                <BookOpenCheck className="h-4 w-4" />
                <span>Aktivne instrukcije za asistenta</span>
                <Badge
                  variant="secondary"
                  className="ml-1 bg-white/80 text-[#003561] font-semibold px-1.5 py-0 text-xs"
                >
                  {activeOverridesCount}/{overrides.length}
                </Badge>
              </TabsTrigger>
            </TabsList>

            {/* ================= TAB 1: AI FEEDBACK ================= */}
            <TabsContent value="feedback" className="mt-5 space-y-4">
              <Card className="border-slate-200/90 shadow-sm">
                <CardHeader className="pb-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <CardTitle className="text-lg text-[#003561]">
                        Pitanja za pregled lekara
                      </CardTitle>
                      <CardDescription>
                        Automatski zabeležena pitanja gde asistent nije bio siguran, nije razumeo ili je naišao na medicinsko ograničenje.
                      </CardDescription>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant={feedbackFilter === 'open' ? 'default' : 'outline'}
                        onClick={() => setFeedbackFilter('open')}
                        className={
                          feedbackFilter === 'open'
                            ? 'bg-[#003561] text-white hover:bg-[#00294d]'
                            : 'text-slate-700'
                        }
                      >
                        Čeka odgovor ({counts.open})
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={feedbackFilter === 'resolved' ? 'default' : 'outline'}
                        onClick={() => setFeedbackFilter('resolved')}
                        className={
                          feedbackFilter === 'resolved'
                            ? 'bg-[#007A82] text-white hover:bg-[#00666d]'
                            : 'text-slate-700'
                        }
                      >
                        Rešeno ({counts.resolved})
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={feedbackFilter === 'all' ? 'default' : 'outline'}
                        onClick={() => setFeedbackFilter('all')}
                        className={
                          feedbackFilter === 'all'
                            ? 'bg-slate-800 text-white hover:bg-slate-900'
                            : 'text-slate-700'
                        }
                      >
                        Sve ({counts.all})
                      </Button>
                    </div>
                  </div>
                </CardHeader>

                <CardContent>
                  {isLoading ? (
                    <div className="flex items-center justify-center p-10">
                      <Loader2 className="h-8 w-8 animate-spin text-[#007A82]" />
                    </div>
                  ) : filteredFeedbackItems.length === 0 ? (
                    <Alert className="bg-slate-50 border-slate-200">
                      <Lightbulb className="h-4 w-4 text-[#007A82]" />
                      <AlertTitle className="text-[#003561]">
                        {feedbackFilter === 'open'
                          ? 'Trenutno nema pitanja koja čekaju odgovor'
                          : feedbackFilter === 'resolved'
                          ? 'Još uvek nema rešenih pitanja'
                          : T('ai_feedback_no_results', 'Nisu pronađena pitanja za pregled.')}
                      </AlertTitle>
                      <AlertDescription>
                        {feedbackFilter === 'open'
                          ? 'Sva zabeležena pitanja su pregledana. Možete unapred dodati pravila u tabu „Aktivne instrukcije za asistenta“.'
                          : 'Promenite filter iznad za prikaz drugih stavki.'}
                      </AlertDescription>
                    </Alert>
                  ) : (
                    <div className="space-y-4">
                      {filteredFeedbackItems.map((item) => {
                        const reasonMeta = REASON_META[item.reason] || REASON_META.uncertain;
                        const isTrainingOpen = trainingItemId === item.id;
                        const isResolvingThis = resolvingId === item.id;

                        return (
                          <div
                            key={`${item.source}:${item.id}`}
                            className={`rounded-xl border p-4 transition-colors ${
                              item.resolved
                                ? 'bg-slate-50/70 border-slate-200'
                                : 'bg-white border-slate-200 shadow-sm'
                            }`}
                          >
                            {/* Top badges & metadata row */}
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge variant="outline" className={reasonMeta.className}>
                                  {item.reason === 'medical_limit' ? (
                                    <ShieldAlert className="h-3 w-3 mr-1" />
                                  ) : item.reason === 'not_understood' ? (
                                    <HelpCircle className="h-3 w-3 mr-1" />
                                  ) : item.reason === 'user_reported' ? (
                                    <Flag className="h-3 w-3 mr-1" />
                                  ) : (
                                    <MessageSquareWarning className="h-3 w-3 mr-1" />
                                  )}
                                  {reasonMeta.label}
                                </Badge>

                                <Badge variant="outline" className="text-xs font-mono">
                                  {LANGUAGE_SHORT_BADGE[item.language] || item.language.toUpperCase()}
                                </Badge>

                                {item.resolved && (
                                  <Badge className="bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-50">
                                    <CheckCircle2 className="h-3 w-3 mr-1" />
                                    Rešeno
                                  </Badge>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                                <span className="font-medium text-slate-700">{item.userName}</span>
                                {item.userEmail && item.userEmail !== item.userName && (
                                  <span>({item.userEmail})</span>
                                )}
                                <span>·</span>
                                <span>{formatDateSafe(item.createdAt, activeLocale)}</span>
                              </div>
                            </div>

                            {/* Question & AI Answer */}
                            <div className="grid gap-3 md:grid-cols-2">
                              <div className="rounded-lg bg-slate-50 border border-slate-200/70 p-3">
                                <div className="text-[11px] font-semibold uppercase tracking-wide text-[#003561]/70 mb-1">
                                  Pitanje pacijentkinje
                                </div>
                                <p className="text-sm font-medium text-slate-900 whitespace-pre-wrap">
                                  {item.userMessage || '—'}
                                </p>
                              </div>

                              <div className="rounded-lg bg-slate-50/50 border border-slate-200/70 p-3">
                                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                                  Odgovor asistenta
                                </div>
                                <p className="text-sm text-muted-foreground whitespace-pre-wrap">
                                  {formatPlainAiText(item.aiResponse) || '—'}
                                </p>
                              </div>
                            </div>

                            {item.userComment && (
                              <div className="mt-3 rounded-lg bg-purple-50/70 border border-purple-200/70 p-3">
                                <div className="flex items-center gap-1.5 text-xs font-semibold text-purple-800 mb-1">
                                  <Flag className="h-3.5 w-3.5" />
                                  Komentar korisnice uz prijavu
                                  {item.reportCategory ? ` (${item.reportCategory})` : ''}
                                </div>
                                <p className="text-sm text-slate-800 whitespace-pre-wrap">
                                  {item.userComment}
                                </p>
                              </div>
                            )}

                            {/* Saved doctor instruction preview (when resolved via instruction) */}
                            {item.adminInstruction && (
                              <div className="mt-3 rounded-lg bg-[#007A82]/5 border border-[#007A82]/25 p-3">
                                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#007A82] mb-1">
                                  <Sparkles className="h-3.5 w-3.5" />
                                  Sačuvana instrukcija lekara
                                </div>
                                <p className="text-sm text-slate-800 whitespace-pre-wrap">
                                  {item.adminInstruction}
                                </p>
                              </div>
                            )}

                            {/* Action Buttons */}
                            <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant={isTrainingOpen ? 'secondary' : 'default'}
                                onClick={() => openInlineTrain(item)}
                                className={
                                  isTrainingOpen
                                    ? 'bg-slate-200 text-slate-800 hover:bg-slate-300'
                                    : 'bg-[#003561] text-white hover:bg-[#00294d]'
                                }
                              >
                                <GraduationCap className="h-4 w-4 mr-1.5" />
                                {isTrainingOpen
                                  ? 'Zatvori formu'
                                  : 'Nauči asistenta / Dodaj instrukciju'}
                              </Button>

                              {!item.resolved ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleToggleResolveFeedback(item, true)}
                                  disabled={isResolvingThis}
                                  className="text-[#007A82] border-[#007A82]/30 hover:bg-[#007A82]/10 hover:text-[#003561]"
                                >
                                  {isResolvingThis ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                                  ) : (
                                    <Check className="h-3.5 w-3.5 mr-1.5" />
                                  )}
                                  Rešeno
                                </Button>
                              ) : (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => handleToggleResolveFeedback(item, false)}
                                  disabled={isResolvingThis}
                                  className="text-slate-600 hover:text-[#003561]"
                                >
                                  {isResolvingThis ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                                  ) : (
                                    <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                                  )}
                                  Vrati u otvorena
                                </Button>
                              )}
                            </div>

                            {/* Inline Teach Assistant Form */}
                            {isTrainingOpen && (
                              <div className="mt-4 rounded-xl border-2 border-[#003561]/20 bg-[#F8FAFC] p-4 space-y-3">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 text-sm font-semibold text-[#003561]">
                                    <Sparkles className="h-4 w-4 text-[#007A82]" />
                                    Nauči asistenta tačnom odgovoru ordinacije
                                  </div>
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    className="h-7 w-7 text-slate-500"
                                    onClick={() => setTrainingItemId(null)}
                                  >
                                    <X className="h-4 w-4" />
                                  </Button>
                                </div>

                                <div className="grid gap-3 sm:grid-cols-3">
                                  <div className="sm:col-span-2 space-y-1.5">
                                    <Label htmlFor={`train-pattern-${item.id}`} className="text-xs font-medium">
                                      Pitanje / tema pacijentkinje
                                    </Label>
                                    <Input
                                      id={`train-pattern-${item.id}`}
                                      value={trainQuestionPattern}
                                      onChange={(e) => setTrainQuestionPattern(e.target.value)}
                                      placeholder="Npr. Medikamentozni prekid trudnoće — procedura i cena"
                                      maxLength={500}
                                      className="bg-white"
                                    />
                                  </div>

                                  <div className="space-y-1.5">
                                    <Label htmlFor={`train-lang-${item.id}`} className="text-xs font-medium">
                                      Jezik primene
                                    </Label>
                                    <Select
                                      value={trainLanguage}
                                      onValueChange={(v) => setTrainLanguage(v as AiKnowledgeLanguage)}
                                    >
                                      <SelectTrigger id={`train-lang-${item.id}`} className="bg-white">
                                        <SelectValue />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="all">{LANGUAGE_LABELS.all}</SelectItem>
                                        <SelectItem value="se-lat">{LANGUAGE_LABELS['se-lat']}</SelectItem>
                                        <SelectItem value="se">{LANGUAGE_LABELS.se}</SelectItem>
                                        <SelectItem value="en">{LANGUAGE_LABELS.en}</SelectItem>
                                        <SelectItem value="ru">{LANGUAGE_LABELS.ru}</SelectItem>
                                      </SelectContent>
                                    </Select>
                                  </div>
                                </div>

                                <div className="space-y-1.5">
                                  <Label htmlFor={`train-instruction-${item.id}`} className="text-xs font-medium">
                                    Kako asistent treba da odgovori / instrukcija
                                  </Label>
                                  <Textarea
                                    id={`train-instruction-${item.id}`}
                                    value={trainInstruction}
                                    onChange={(e) => setTrainInstruction(e.target.value)}
                                    placeholder="Napišite tačan odgovor, cenu, protokol ili uputstvo ordinacije koje asistent treba da koristi kada pacijentkinja postavi ovakvo pitanje..."
                                    rows={4}
                                    maxLength={3000}
                                    className="bg-white"
                                  />
                                </div>

                                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => setTrainingItemId(null)}
                                    disabled={isSavingTrain}
                                  >
                                    Otkaži
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => handleSaveTrainFromFeedback(item)}
                                    disabled={
                                      isSavingTrain ||
                                      trainQuestionPattern.trim().length < 2 ||
                                      trainInstruction.trim().length < 2
                                    }
                                    className="bg-[#007A82] text-white hover:bg-[#00636a]"
                                  >
                                    {isSavingTrain ? (
                                      <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                                    ) : (
                                      <Save className="h-4 w-4 mr-1.5" />
                                    )}
                                    Sačuvaj instrukciju i označi rešeno
                                  </Button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            {/* ================= TAB 2: AI KNOWLEDGE OVERRIDES ================= */}
            <TabsContent value="overrides" className="mt-5 space-y-4">
              <Alert className="bg-[#003561]/[0.04] border-[#003561]/20">
                <Sparkles className="h-4 w-4 text-[#007A82]" />
                <AlertTitle className="text-[#003561]">
                  Zvanična baza instrukcija lekara (najviši prioritet)
                </AlertTitle>
                <AlertDescription className="text-slate-700">
                  Sve aktivne instrukcije sa ove liste automatski se ubacuju u sistemsko znanje AI asistenta. Asistent odmah na sledećem upitu (najkasnije za 2 minuta) odgovara tačno po Vašim uputstvima.
                </AlertDescription>
              </Alert>

              <Card className="border-slate-200/90 shadow-sm">
                <CardHeader className="pb-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <CardTitle className="text-lg text-[#003561]">
                        Instrukcije za asistenta ({activeOverridesCount} aktivnih / {overrides.length} ukupno)
                      </CardTitle>
                      <CardDescription>
                        Dodajte cene, protokole, pripreme za preglede ili specifične odgovore ordinacije unapred.
                      </CardDescription>
                    </div>

                    <Button
                      type="button"
                      onClick={() => {
                        setIsAddingOverride((prev) => !prev);
                        setEditingOverrideId(null);
                      }}
                      className="bg-[#003561] text-white hover:bg-[#00294d] self-start sm:self-auto"
                    >
                      {isAddingOverride ? (
                        <>
                          <X className="h-4 w-4 mr-1.5" />
                          Zatvori formu
                        </>
                      ) : (
                        <>
                          <Plus className="h-4 w-4 mr-1.5" />
                          Dodaj novu instrukciju
                        </>
                      )}
                    </Button>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  {/* New proactive instruction form */}
                  {isAddingOverride && (
                    <div className="rounded-xl border-2 border-[#003561]/25 bg-[#F8FAFC] p-4 space-y-3">
                      <div className="text-sm font-semibold text-[#003561]">
                        Nova instrukcija za AI asistenta
                      </div>

                      <div className="grid gap-3 sm:grid-cols-3">
                        <div className="sm:col-span-2 space-y-1.5">
                          <Label htmlFor="new-override-pattern" className="text-xs font-medium">
                            Tema / tip pitanja pacijentkinje
                          </Label>
                          <Input
                            id="new-override-pattern"
                            value={newPattern}
                            onChange={(e) => setNewPattern(e.target.value)}
                            placeholder="Npr. Cena medikamentoznog prekida trudnoće, radno vreme subotom, priprema za kolposkopiju..."
                            maxLength={500}
                            className="bg-white"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <Label htmlFor="new-override-lang" className="text-xs font-medium">
                            Jezik primene
                          </Label>
                          <Select
                            value={newLanguage}
                            onValueChange={(v) => setNewLanguage(v as AiKnowledgeLanguage)}
                          >
                            <SelectTrigger id="new-override-lang" className="bg-white">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="all">{LANGUAGE_LABELS.all}</SelectItem>
                              <SelectItem value="se-lat">{LANGUAGE_LABELS['se-lat']}</SelectItem>
                              <SelectItem value="se">{LANGUAGE_LABELS.se}</SelectItem>
                              <SelectItem value="en">{LANGUAGE_LABELS.en}</SelectItem>
                              <SelectItem value="ru">{LANGUAGE_LABELS.ru}</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="new-override-instruction" className="text-xs font-medium">
                          Kako asistent treba da odgovori / zvanična instrukcija
                        </Label>
                        <Textarea
                          id="new-override-instruction"
                          value={newInstruction}
                          onChange={(e) => setNewInstruction(e.target.value)}
                          placeholder="Unesite precizan odgovor ili pravilo koje asistent mora da poštuje..."
                          rows={4}
                          maxLength={3000}
                          className="bg-white"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <div className="flex items-center gap-2">
                          <Switch
                            id="new-override-active"
                            checked={newActive}
                            onCheckedChange={setNewActive}
                          />
                          <Label htmlFor="new-override-active" className="text-sm cursor-pointer">
                            Aktivno odmah
                          </Label>
                        </div>

                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => setIsAddingOverride(false)}
                            disabled={isSavingNew}
                          >
                            Otkaži
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            onClick={handleCreateOverride}
                            disabled={
                              isSavingNew ||
                              newPattern.trim().length < 2 ||
                              newInstruction.trim().length < 2
                            }
                            className="bg-[#007A82] text-white hover:bg-[#00636a]"
                          >
                            {isSavingNew ? (
                              <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                            ) : (
                              <Save className="h-4 w-4 mr-1.5" />
                            )}
                            Sačuvaj instrukciju
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Search bar when there are overrides */}
                  {overrides.length > 3 && (
                    <div className="relative">
                      <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                      <Input
                        value={overrideSearch}
                        onChange={(e) => setOverrideSearch(e.target.value)}
                        placeholder="Pretraži sačuvane instrukcije po temi ili tekstu..."
                        className="pl-9"
                      />
                    </div>
                  )}

                  {/* Overrides List */}
                  {isLoading ? (
                    <div className="flex items-center justify-center p-10">
                      <Loader2 className="h-8 w-8 animate-spin text-[#007A82]" />
                    </div>
                  ) : overrides.length === 0 ? (
                    <Alert className="bg-slate-50 border-slate-200">
                      <BookOpenCheck className="h-4 w-4 text-[#007A82]" />
                      <AlertTitle className="text-[#003561]">
                        Još uvek nema dodatih instrukcija
                      </AlertTitle>
                      <AlertDescription>
                        Kliknite na „Dodaj novu instrukciju“ iznad ili naučite asistenta direktno iz nekog pitanja pacijentkinje u prvom tabu.
                      </AlertDescription>
                    </Alert>
                  ) : filteredOverrides.length === 0 ? (
                    <Alert className="bg-slate-50 border-slate-200">
                      <Search className="h-4 w-4 text-slate-500" />
                      <AlertTitle>Nema rezultata pretrage</AlertTitle>
                      <AlertDescription>
                        Pokušajte sa drugom ključnom rečju.
                      </AlertDescription>
                    </Alert>
                  ) : (
                    <div className="space-y-3">
                      {filteredOverrides.map((item) => {
                        const isEditing = editingOverrideId === item.id;
                        const isToggling = togglingId === item.id;
                        const isDeleting = deletingId === item.id;
                        const isConfirmingDelete = confirmDeleteId === item.id;

                        return (
                          <div
                            key={item.id}
                            className={`rounded-xl border p-4 transition-colors ${
                              item.active
                                ? 'bg-white border-slate-200 shadow-sm'
                                : 'bg-slate-50/80 border-slate-200/80 opacity-80'
                            }`}
                          >
                            {isEditing ? (
                              <div className="space-y-3">
                                <div className="grid gap-3 sm:grid-cols-3">
                                  <div className="sm:col-span-2 space-y-1.5">
                                    <Label htmlFor={`edit-pattern-${item.id}`} className="text-xs font-medium">
                                      Tema / pitanje
                                    </Label>
                                    <Input
                                      id={`edit-pattern-${item.id}`}
                                      value={editPattern}
                                      onChange={(e) => setEditPattern(e.target.value)}
                                      maxLength={500}
                                      className="bg-white"
                                    />
                                  </div>
                                  <div className="space-y-1.5">
                                    <Label htmlFor={`edit-lang-${item.id}`} className="text-xs font-medium">
                                      Jezik primene
                                    </Label>
                                    <Select
                                      value={editLanguage}
                                      onValueChange={(v) => setEditLanguage(v as AiKnowledgeLanguage)}
                                    >
                                      <SelectTrigger id={`edit-lang-${item.id}`} className="bg-white">
                                        <SelectValue />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="all">{LANGUAGE_LABELS.all}</SelectItem>
                                        <SelectItem value="se-lat">{LANGUAGE_LABELS['se-lat']}</SelectItem>
                                        <SelectItem value="se">{LANGUAGE_LABELS.se}</SelectItem>
                                        <SelectItem value="en">{LANGUAGE_LABELS.en}</SelectItem>
                                        <SelectItem value="ru">{LANGUAGE_LABELS.ru}</SelectItem>
                                      </SelectContent>
                                    </Select>
                                  </div>
                                </div>

                                <div className="space-y-1.5">
                                  <Label htmlFor={`edit-instruction-${item.id}`} className="text-xs font-medium">
                                    Instrukcija / odgovor za asistenta
                                  </Label>
                                  <Textarea
                                    id={`edit-instruction-${item.id}`}
                                    value={editInstruction}
                                    onChange={(e) => setEditInstruction(e.target.value)}
                                    rows={4}
                                    maxLength={3000}
                                    className="bg-white"
                                  />
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                                  <div className="flex items-center gap-2">
                                    <Switch
                                      id={`edit-active-${item.id}`}
                                      checked={editActive}
                                      onCheckedChange={setEditActive}
                                    />
                                    <Label htmlFor={`edit-active-${item.id}`} className="text-sm cursor-pointer">
                                      {editActive ? 'Aktivno' : 'Neaktivno'}
                                    </Label>
                                  </div>

                                  <div className="flex items-center gap-2">
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => setEditingOverrideId(null)}
                                      disabled={isSavingEdit}
                                    >
                                      Otkaži
                                    </Button>
                                    <Button
                                      type="button"
                                      size="sm"
                                      onClick={() => handleSaveEditOverride(item.id)}
                                      disabled={
                                        isSavingEdit ||
                                        editPattern.trim().length < 2 ||
                                        editInstruction.trim().length < 2
                                      }
                                      className="bg-[#007A82] text-white hover:bg-[#00636a]"
                                    >
                                      {isSavingEdit ? (
                                        <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                                      ) : (
                                        <Save className="h-4 w-4 mr-1.5" />
                                      )}
                                      Sačuvaj izmene
                                    </Button>
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <>
                                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                  <div className="space-y-1.5 flex-1 min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <Badge
                                        variant="outline"
                                        className={
                                          item.active
                                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                            : 'bg-slate-100 text-slate-600 border-slate-200'
                                        }
                                      >
                                        {item.active ? 'Aktivno' : 'Neaktivno'}
                                      </Badge>
                                      <Badge variant="outline" className="text-xs font-mono">
                                        {LANGUAGE_SHORT_BADGE[item.language]}
                                      </Badge>
                                      {item.sourceFeedbackId && (
                                        <Badge
                                          variant="secondary"
                                          className="text-[11px] bg-[#003561]/10 text-[#003561]"
                                        >
                                          Iz pitanja pacijentkinje
                                        </Badge>
                                      )}
                                      <span className="text-xs text-muted-foreground">
                                        Izmenjeno: {formatDateSafe(item.updatedAt, activeLocale)}
                                      </span>
                                    </div>

                                    <h4 className="font-semibold text-[#003561] text-base leading-snug">
                                      {item.questionPattern}
                                    </h4>
                                    <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                                      {item.instruction}
                                    </p>
                                  </div>

                                  {/* Controls: Switch + Edit + Delete */}
                                  <div className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-end shrink-0">
                                    <div className="flex items-center gap-2">
                                      <span className="text-xs text-muted-foreground">
                                        {item.active ? 'Aktivno' : 'Pauzirano'}
                                      </span>
                                      <Switch
                                        checked={item.active}
                                        disabled={isToggling}
                                        onCheckedChange={(checked) =>
                                          handleToggleOverrideActive(item, checked)
                                        }
                                        aria-label={`Uključi ili isključi instrukciju: ${item.questionPattern}`}
                                      />
                                    </div>

                                    <div className="flex items-center gap-1.5">
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() => startEditOverride(item)}
                                        className="h-8 px-2.5 text-xs"
                                      >
                                        <Pencil className="h-3.5 w-3.5 mr-1" />
                                        Izmeni
                                      </Button>

                                      {isConfirmingDelete ? (
                                        <div className="flex items-center gap-1">
                                          <Button
                                            type="button"
                                            size="sm"
                                            variant="destructive"
                                            onClick={() => handleDeleteOverride(item.id)}
                                            disabled={isDeleting}
                                            className="h-8 px-2.5 text-xs"
                                          >
                                            {isDeleting ? (
                                              <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                                            ) : (
                                              <Trash2 className="h-3.5 w-3.5 mr-1" />
                                            )}
                                            Potvrdi
                                          </Button>
                                          <Button
                                            type="button"
                                            size="sm"
                                            variant="ghost"
                                            onClick={() => setConfirmDeleteId(null)}
                                            disabled={isDeleting}
                                            className="h-8 px-2 text-xs"
                                          >
                                            Ne
                                          </Button>
                                        </div>
                                      ) : (
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="ghost"
                                          onClick={() => setConfirmDeleteId(item.id)}
                                          className="h-8 px-2 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                                        >
                                          <Trash2 className="h-3.5 w-3.5 mr-1" />
                                          Obriši
                                        </Button>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  );
}
