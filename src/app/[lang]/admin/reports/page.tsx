"use client";

import { useState } from 'react';
import { useAuth } from '@/hooks/use-auth';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { MyProfileSidebarNav } from '@/components/layout/my-profile-sidebar-nav';
import { Separator } from '@/components/ui/separator';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  AlertCircle,
  Bot,
  Calendar as CalendarIcon,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Loader2,
  Users,
} from 'lucide-react';
import {
  format,
  startOfDay,
  startOfMonth,
  endOfMonth,
  subMonths,
  subDays,
  type Locale,
} from 'date-fns';
import { DateRange } from 'react-day-picker';
import { useToast } from '@/hooks/use-toast';
import { generateAiConversationsReport, generateUsersReport } from '@/lib/actions/admin-actions';
import { useLanguage } from '@/context/language-context';
import { sr, ru, srLatn, enUS } from 'date-fns/locale';
import type { LanguageCode } from '@/types/content';
import { cn } from '@/lib/utils';
import {
  downloadAdminPdfBlob,
  formatReportPeriod,
  generateAiConversationsPdfReport,
  generateUsersPdfReport,
  parseAiConversationsReportCsv,
  parseUsersReportCsv,
  pluralSr,
  summarizeAiConversationsReport,
  summarizeUsersReport,
} from '@/lib/admin/admin-pdf-report';

const localeMap: Record<LanguageCode, Locale> = {
  en: enUS,
  se: sr,
  ru: ru,
  'se-lat': srLatn,
};

type ExportFormat = 'pdf' | 'csv';

interface ReportRunFeedback {
  status: 'success' | 'empty';
  periodLabel: string;
  recordCount: number;
  detailLine: string;
  formatUsed: ExportFormat;
  pageCount?: number;
}

function ReportsPageSkeleton() {
  return (
    <div className="space-y-6">
      <div>
        <Skeleton className="h-8 w-1/3 mb-2" />
        <Skeleton className="h-4 w-2/3" />
      </div>
      <Card>
        <CardHeader>
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-full mt-2" />
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex gap-4">
            <Skeleton className="h-10 w-1/2" />
            <Skeleton className="h-10 w-1/2" />
          </div>
          <Skeleton className="h-10 w-full" />
        </CardContent>
      </Card>
    </div>
  );
}

const downloadCsv = (csvData: string, baseFilename: string) => {
  const blob = new Blob([`\uFEFF${csvData}`], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.setAttribute('href', url);
  const filename = `${baseFilename}_${format(new Date(), 'yyyy-MM-dd')}.csv`;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const buildQuickRanges = (): { label: string; range: DateRange }[] => {
  const now = new Date();
  const prevMonth = subMonths(now, 1);
  return [
    { label: '7 dana', range: { from: startOfDay(subDays(now, 6)), to: now } },
    { label: '30 dana', range: { from: startOfDay(subDays(now, 29)), to: now } },
    { label: 'Ovaj mesec', range: { from: startOfMonth(now), to: now } },
    { label: 'Prošli mesec', range: { from: startOfMonth(prevMonth), to: endOfMonth(prevMonth) } },
  ];
};

function ReportFeedbackBanner({
  feedback,
  emptyLabel,
}: {
  feedback: ReportRunFeedback;
  emptyLabel: string;
}) {
  if (feedback.status === 'empty') {
    return (
      <div
        role="status"
        className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-sm text-amber-900"
      >
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
        <div>
          <p className="font-semibold">Nema zapisa za izabrani period</p>
          <p className="text-xs text-amber-800/90 mt-0.5">
            {emptyLabel} ({feedback.periodLabel}). Pokušajte sa širim opsegom datuma.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      className="flex items-start gap-2.5 rounded-xl border border-[#003561]/15 bg-[#F2F6FA] px-3.5 py-2.5 text-sm text-[#003561]"
    >
      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#007A82]" />
      <div className="min-w-0">
        <p className="font-semibold">
          Pronađeno {feedback.recordCount}{' '}
          {pluralSr(feedback.recordCount, 'zapis', 'zapisa', 'zapisa')} · {feedback.periodLabel}
        </p>
        <p className="text-xs text-slate-600 mt-0.5">
          {feedback.detailLine}
          {feedback.formatUsed === 'pdf' && feedback.pageCount
            ? ` · PDF (${feedback.pageCount} ${pluralSr(feedback.pageCount, 'strana', 'strane', 'strana')})`
            : feedback.formatUsed === 'csv'
            ? ' · Preuzet CSV (Excel)'
            : ''}
        </p>
      </div>
    </div>
  );
}

export default function AdminReportsPage() {
  const { user, role, loading } = useAuth();
  const { toast } = useToast();
  const { language } = useLanguage();
  const activeLocale = localeMap[language] ?? srLatn;

  const [aiDateRange, setAiDateRange] = useState<DateRange | undefined>(() => ({
    from: startOfDay(subDays(new Date(), 29)),
    to: new Date(),
  }));
  const [userDateRange, setUserDateRange] = useState<DateRange | undefined>(() => ({
    from: startOfDay(subDays(new Date(), 29)),
    to: new Date(),
  }));

  const [aiExportMode, setAiExportMode] = useState<ExportFormat | null>(null);
  const [usersExportMode, setUsersExportMode] = useState<ExportFormat | null>(null);

  const [aiFeedback, setAiFeedback] = useState<ReportRunFeedback | null>(null);
  const [usersFeedback, setUsersFeedback] = useState<ReportRunFeedback | null>(null);

  const isGeneratingAi = aiExportMode !== null;
  const isGeneratingUsers = usersExportMode !== null;

  if (loading || role !== 'admin') {
    return (
      <div className="container mx-auto px-4 py-8">
        <div className="flex flex-col space-y-8 lg:flex-row lg:space-x-12 lg:space-y-0">
          <aside className="-mx-4 lg:w-1/5">
            <MyProfileSidebarNav />
          </aside>
          <div className="flex-1 lg:max-w-4xl">
            <ReportsPageSkeleton />
          </div>
        </div>
      </div>
    );
  }

  const updateAiRange = (nextRange: DateRange | undefined) => {
    setAiDateRange(nextRange);
    setAiFeedback(null);
  };

  const updateUserRange = (nextRange: DateRange | undefined) => {
    setUserDateRange(nextRange);
    setUsersFeedback(null);
  };

  const handleGenerateAiReport = async (exportFormat: ExportFormat) => {
    if (!aiDateRange?.from) {
      toast({
        variant: 'destructive',
        title: 'Greška',
        description: 'Morate izabrati opseg datuma.',
      });
      return;
    }

    const effectiveFrom = startOfDay(aiDateRange.from);
    const effectiveTo = aiDateRange.to ?? aiDateRange.from;
    const periodLabel = formatReportPeriod(effectiveFrom, effectiveTo);

    setAiExportMode(exportFormat);
    try {
      if (!user) throw new Error('Niste prijavljeni.');
      const idToken = await user.getIdToken();
      const result = await generateAiConversationsReport(idToken, {
        startDate: effectiveFrom,
        endDate: effectiveTo,
      });
      if (result.error) throw new Error(result.error);

      const csvData = result.csvData || '';
      const rows = parseAiConversationsReportCsv(csvData);

      if (rows.length === 0) {
        setAiFeedback({
          status: 'empty',
          periodLabel,
          recordCount: 0,
          detailLine: '',
          formatUsed: exportFormat,
        });
        toast({
          title: 'Nema zapisa za izabrani period',
          description: `U periodu ${periodLabel} nema zabeleženih razgovora sa AI asistentom.`,
        });
        return;
      }

      const summary = summarizeAiConversationsReport(rows);
      const langsShort = summary.languages
        .slice(0, 3)
        .map((l) => `${l.shortLabel}: ${l.count}`)
        .join(', ');
      const detailLine = `${summary.uniqueUsers} ${pluralSr(summary.uniqueUsers, 'prijavljen', 'prijavljena', 'prijavljenih')} · ${summary.anonymousMessages} anonim. · Jezici: ${langsShort}`;

      if (exportFormat === 'pdf') {
        const pdf = await generateAiConversationsPdfReport({
          rows,
          startDate: effectiveFrom,
          endDate: effectiveTo,
        });
        downloadAdminPdfBlob(pdf.blob, pdf.fileName);
        setAiFeedback({
          status: 'success',
          periodLabel,
          recordCount: rows.length,
          detailLine,
          formatUsed: 'pdf',
          pageCount: pdf.pageCount,
        });
        toast({
          title: 'PDF izveštaj je generisan!',
          description: `Preuzimanje fajla ${pdf.fileName} je počelo (${rows.length} ${pluralSr(rows.length, 'razgovor', 'razgovora', 'razgovora')}, ${pdf.pageCount} ${pluralSr(pdf.pageCount, 'strana', 'strane', 'strana')}).`,
        });
      } else {
        downloadCsv(csvData, 'ai_conversations_report');
        setAiFeedback({
          status: 'success',
          periodLabel,
          recordCount: rows.length,
          detailLine,
          formatUsed: 'csv',
        });
        toast({
          title: 'CSV izveštaj je generisan!',
          description: `Preuzimanje CSV fajla za Excel je počelo (${rows.length} ${pluralSr(rows.length, 'zapis', 'zapisa', 'zapisa')}).`,
        });
      }
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Neočekivana greška pri generisanju izveštaja.';
      toast({
        variant: 'destructive',
        title: 'Greška pri generisanju izveštaja',
        description: message,
      });
    } finally {
      setAiExportMode(null);
    }
  };

  const handleGenerateUsersReport = async (exportFormat: ExportFormat) => {
    if (!userDateRange?.from) {
      toast({
        variant: 'destructive',
        title: 'Greška',
        description: 'Morate izabrati opseg datuma.',
      });
      return;
    }

    const effectiveFrom = startOfDay(userDateRange.from);
    const effectiveTo = userDateRange.to ?? userDateRange.from;
    const periodLabel = formatReportPeriod(effectiveFrom, effectiveTo);

    setUsersExportMode(exportFormat);
    try {
      if (!user) throw new Error('Niste prijavljeni.');
      const idToken = await user.getIdToken();
      const result = await generateUsersReport(idToken, {
        startDate: effectiveFrom,
        endDate: effectiveTo,
      });
      if (result.error) throw new Error(result.error);

      const csvData = result.csvData || '';
      const rows = parseUsersReportCsv(csvData);

      if (rows.length === 0) {
        setUsersFeedback({
          status: 'empty',
          periodLabel,
          recordCount: 0,
          detailLine: '',
          formatUsed: exportFormat,
        });
        toast({
          title: 'Nema zapisa za izabrani period',
          description: `U periodu ${periodLabel} nema registrovanih korisnika.`,
        });
        return;
      }

      const summary = summarizeUsersReport(rows);
      const detailParts = [
        `${summary.verified} verifikovanih`,
        `${summary.unverified} neverifikovanih`,
      ];
      if (summary.admins > 0) {
        detailParts.push(`${summary.admins} admin`);
      }
      const detailLine = detailParts.join(' · ');

      if (exportFormat === 'pdf') {
        const pdf = await generateUsersPdfReport({
          rows,
          startDate: effectiveFrom,
          endDate: effectiveTo,
        });
        downloadAdminPdfBlob(pdf.blob, pdf.fileName);
        setUsersFeedback({
          status: 'success',
          periodLabel,
          recordCount: rows.length,
          detailLine,
          formatUsed: 'pdf',
          pageCount: pdf.pageCount,
        });
        toast({
          title: 'PDF izveštaj je generisan!',
          description: `Preuzimanje fajla ${pdf.fileName} je počelo (${rows.length} ${pluralSr(rows.length, 'korisnik', 'korisnika', 'korisnika')}, ${pdf.pageCount} ${pluralSr(pdf.pageCount, 'strana', 'strane', 'strana')}).`,
        });
      } else {
        downloadCsv(csvData, 'users_report');
        setUsersFeedback({
          status: 'success',
          periodLabel,
          recordCount: rows.length,
          detailLine,
          formatUsed: 'csv',
        });
        toast({
          title: 'CSV izveštaj je generisan!',
          description: `Preuzimanje CSV fajla za Excel je počelo (${rows.length} ${pluralSr(rows.length, 'korisnik', 'korisnika', 'korisnika')}).`,
        });
      }
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Neočekivana greška pri generisanju izveštaja.';
      toast({
        variant: 'destructive',
        title: 'Greška pri generisanju izveštaja',
        description: message,
      });
    } finally {
      setUsersExportMode(null);
    }
  };

  return (
    <div className="container mx-auto py-8 px-4">
      <div className="space-y-0.5">
        <h2 className="text-2xl font-bold tracking-tight text-[#003561]">Izveštaji</h2>
        <p className="text-muted-foreground">
          Generišite i preuzmite uredne PDF izveštaje ili CSV tabele za Excel iz Palm + sistema.
        </p>
      </div>
      <Separator className="my-6" />
      <div className="flex flex-col space-y-8 lg:flex-row lg:space-x-12 lg:space-y-0">
        <aside className="lg:w-1/5">
          <MyProfileSidebarNav />
        </aside>
        <div className="flex-1 lg:max-w-2xl space-y-8">
          <Card className="border-[#003561]/15">
            <CardHeader>
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#003561]/10 text-[#003561]">
                  <Bot className="h-5 w-5" />
                </span>
                <div>
                  <CardTitle className="text-[#003561]">Izveštaj o AI Razgovorima</CardTitle>
                </div>
              </div>
              <CardDescription className="pt-1">
                Izaberite period i preuzmite uredan PDF izveštaj za izabrani period sa sažetkom tema,
                jezika i pregledom razgovora sa AI asistentom.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-1.5">
                {buildQuickRanges().map((preset) => (
                  <Button
                    key={preset.label}
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => updateAiRange(preset.range)}
                    className="h-7 rounded-full text-xs px-2.5"
                  >
                    {preset.label}
                  </Button>
                ))}
              </div>
              <div className="grid gap-2">
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      id="aiDate"
                      variant="outline"
                      className={cn(
                        'w-full justify-start text-left font-normal',
                        !aiDateRange && 'text-muted-foreground'
                      )}
                    >
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {aiDateRange?.from ? (
                        aiDateRange.to ? (
                          <>
                            {format(aiDateRange.from, 'LLL dd, y', { locale: activeLocale })} -{' '}
                            {format(aiDateRange.to, 'LLL dd, y', { locale: activeLocale })}
                          </>
                        ) : (
                          format(aiDateRange.from, 'LLL dd, y', { locale: activeLocale })
                        )
                      ) : (
                        <span>Izaberite datum</span>
                      )}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      initialFocus
                      mode="range"
                      defaultMonth={aiDateRange?.from}
                      selected={aiDateRange}
                      onSelect={updateAiRange}
                      numberOfMonths={2}
                      locale={activeLocale}
                    />
                  </PopoverContent>
                </Popover>
              </div>

              {aiFeedback && (
                <ReportFeedbackBanner
                  feedback={aiFeedback}
                  emptyLabel="U ovom periodu nema zabeleženih razgovora sa AI asistentom"
                />
              )}

              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <Button
                  type="button"
                  size="lg"
                  onClick={() => handleGenerateAiReport('pdf')}
                  disabled={isGeneratingAi}
                  className="flex-1 bg-[#003561] text-white hover:bg-[#004980]"
                >
                  {aiExportMode === 'pdf' ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <FileText className="mr-2 h-4 w-4" />
                  )}
                  {aiExportMode === 'pdf' ? 'Generisanje PDF-a...' : 'Preuzmi PDF izveštaj'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={() => handleGenerateAiReport('csv')}
                  disabled={isGeneratingAi}
                  className="sm:w-auto text-xs sm:text-sm font-medium text-slate-600 hover:text-[#003561]"
                  title="Preuzmite sirove podatke u CSV formatu za Excel"
                >
                  {aiExportMode === 'csv' ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="mr-2 h-4 w-4" />
                  )}
                  CSV (Excel)
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="border-[#003561]/15">
            <CardHeader>
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#003561]/10 text-[#003561]">
                  <Users className="h-5 w-5" />
                </span>
                <div>
                  <CardTitle className="text-[#003561]">Izveštaj o Korisnicima</CardTitle>
                </div>
              </div>
              <CardDescription className="pt-1">
                Izaberite period i preuzmite uredan PDF izveštaj za izabrani period sa pregledom svih
                novoregistrovanih korisnika i statusom verifikacije.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-1.5">
                {buildQuickRanges().map((preset) => (
                  <Button
                    key={preset.label}
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => updateUserRange(preset.range)}
                    className="h-7 rounded-full text-xs px-2.5"
                  >
                    {preset.label}
                  </Button>
                ))}
              </div>
              <div className="grid gap-2">
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      id="userDate"
                      variant="outline"
                      className={cn(
                        'w-full justify-start text-left font-normal',
                        !userDateRange && 'text-muted-foreground'
                      )}
                    >
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {userDateRange?.from ? (
                        userDateRange.to ? (
                          <>
                            {format(userDateRange.from, 'LLL dd, y', { locale: activeLocale })} -{' '}
                            {format(userDateRange.to, 'LLL dd, y', { locale: activeLocale })}
                          </>
                        ) : (
                          format(userDateRange.from, 'LLL dd, y', { locale: activeLocale })
                        )
                      ) : (
                        <span>Izaberite datum</span>
                      )}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      initialFocus
                      mode="range"
                      defaultMonth={userDateRange?.from}
                      selected={userDateRange}
                      onSelect={updateUserRange}
                      numberOfMonths={2}
                      locale={activeLocale}
                    />
                  </PopoverContent>
                </Popover>
              </div>

              {usersFeedback && (
                <ReportFeedbackBanner
                  feedback={usersFeedback}
                  emptyLabel="U ovom periodu nema registrovanih korisnika"
                />
              )}

              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <Button
                  type="button"
                  size="lg"
                  onClick={() => handleGenerateUsersReport('pdf')}
                  disabled={isGeneratingUsers}
                  className="flex-1 bg-[#003561] text-white hover:bg-[#004980]"
                >
                  {usersExportMode === 'pdf' ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <FileText className="mr-2 h-4 w-4" />
                  )}
                  {usersExportMode === 'pdf' ? 'Generisanje PDF-a...' : 'Preuzmi PDF izveštaj'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={() => handleGenerateUsersReport('csv')}
                  disabled={isGeneratingUsers}
                  className="sm:w-auto text-xs sm:text-sm font-medium text-slate-600 hover:text-[#003561]"
                  title="Preuzmite sirove podatke u CSV formatu za Excel"
                >
                  {usersExportMode === 'csv' ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="mr-2 h-4 w-4" />
                  )}
                  CSV (Excel)
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
