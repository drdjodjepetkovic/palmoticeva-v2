"use client";

import { useState, useEffect, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { format, isValid } from 'date-fns';
import { Trash2, Pencil, X, CalendarIcon } from 'lucide-react';
import type { Cycle } from '@/types/user';
import type { LanguageCode } from '@/types/content';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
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
} from "@/components/ui/alert-dialog";
import { sr, ru, srLatn, enUS } from 'date-fns/locale';
import type { Locale } from 'date-fns';
import { DialogFooter, DialogClose } from '../ui/dialog';
import { Card } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import {
  addCalendarDays,
  diffCalendarDays,
  fromPickerDate,
  getTodayBelgrade,
  toCalendarDate,
} from '@/lib/cycle-utils';

const localeMap: Record<LanguageCode, Locale> = {
  en: enUS,
  se: sr,
  ru: ru,
  'se-lat': srLatn,
};

const SHEET_COPY: Record<
  LanguageCode,
  {
    errorTitle: string;
    futureError: string;
    endBeforeStart: string;
    overlapTitle: string;
    overlapNewDesc: string;
    overlapEditDesc: string;
    endDatePlaceholder: string;
    addBtn: string;
    emptyState: string;
    closeBtn: string;
    saveBtn: string;
    cancelBtn: string;
    deleteBtn: string;
    editAria: string;
    deleteAria: string;
    deleteConfirmTitle: string;
    deleteConfirmDesc: string;
    daysUnit: (n: number) => string;
  }
> = {
  'se-lat': {
    errorTitle: 'Greška',
    futureError: 'Datum ciklusa ne može biti u budućnosti.',
    endBeforeStart: 'Datum kraja ne može biti pre datuma početka.',
    overlapTitle: 'Greška: Preklapanje datuma',
    overlapNewDesc: 'Novi ciklus se preklapa sa postojećim. Molimo proverite datume.',
    overlapEditDesc: 'Izmenjeni ciklus se preklapa sa postojećim.',
    endDatePlaceholder: 'Završni datum (opciono)',
    addBtn: 'Dodaj',
    emptyState: 'Nema unetih ciklusa.',
    closeBtn: 'Zatvori',
    saveBtn: 'Sačuvaj',
    cancelBtn: 'Otkaži',
    deleteBtn: 'Obriši',
    editAria: 'Izmeni ciklus',
    deleteAria: 'Obriši ciklus',
    deleteConfirmTitle: 'Da li ste sigurni?',
    deleteConfirmDesc: 'Ova akcija će trajno obrisati ciklus.',
    daysUnit: (n) => (n % 10 === 1 && n % 100 !== 11 ? `${n} dan` : `${n} dana`),
  },
  se: {
    errorTitle: 'Грешка',
    futureError: 'Датум циклуса не може бити у будућности.',
    endBeforeStart: 'Датум краја не може бити пре датума почетка.',
    overlapTitle: 'Грешка: Преклапање датума',
    overlapNewDesc: 'Нови циклус се преклапа са постојећим. Молимо проверите датуме.',
    overlapEditDesc: 'Измењени циклус се преклапа са постојећим.',
    endDatePlaceholder: 'Завршни датум (опционо)',
    addBtn: 'Додај',
    emptyState: 'Нема унетих циклуса.',
    closeBtn: 'Затвори',
    saveBtn: 'Сачувај',
    cancelBtn: 'Откажи',
    deleteBtn: 'Обриши',
    editAria: 'Измени циклус',
    deleteAria: 'Обриши циклус',
    deleteConfirmTitle: 'Да ли сте сигурни?',
    deleteConfirmDesc: 'Ова акција ће трајно обрисати циклус.',
    daysUnit: (n) => (n % 10 === 1 && n % 100 !== 11 ? `${n} дан` : `${n} дана`),
  },
  en: {
    errorTitle: 'Error',
    futureError: 'Cycle date cannot be in the future.',
    endBeforeStart: 'End date cannot be before start date.',
    overlapTitle: 'Overlapping dates',
    overlapNewDesc: 'This cycle overlaps with an existing entry. Please check the dates.',
    overlapEditDesc: 'The updated cycle overlaps with an existing entry.',
    endDatePlaceholder: 'End date (optional)',
    addBtn: 'Add',
    emptyState: 'No cycles logged yet.',
    closeBtn: 'Close',
    saveBtn: 'Save',
    cancelBtn: 'Cancel',
    deleteBtn: 'Delete',
    editAria: 'Edit cycle',
    deleteAria: 'Delete cycle',
    deleteConfirmTitle: 'Are you sure?',
    deleteConfirmDesc: 'This action will permanently delete this cycle.',
    daysUnit: (n) => (n === 1 ? '1 day' : `${n} days`),
  },
  ru: {
    errorTitle: 'Ошибка',
    futureError: 'Дата цикла не может быть в будущем.',
    endBeforeStart: 'Дата окончания не может быть раньше даты начала.',
    overlapTitle: 'Пересечение дат',
    overlapNewDesc: 'Новый цикл пересекается с уже существующим. Проверьте даты.',
    overlapEditDesc: 'Измененный цикл пересекается с существующим.',
    endDatePlaceholder: 'Дата окончания (необязательно)',
    addBtn: 'Добавить',
    emptyState: 'Циклы еще не добавлены.',
    closeBtn: 'Закрыть',
    saveBtn: 'Сохранить',
    cancelBtn: 'Отмена',
    deleteBtn: 'Удалить',
    editAria: 'Редактировать цикл',
    deleteAria: 'Удалить цикл',
    deleteConfirmTitle: 'Вы уверены?',
    deleteConfirmDesc: 'Это действие навсегда удалит цикл.',
    daysUnit: (n) => {
      const mod10 = n % 10;
      const mod100 = n % 100;
      if (mod10 === 1 && mod100 !== 11) return `${n} день`;
      if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} дня`;
      return `${n} дней`;
    },
  },
};

function rangesOverlap(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean {
  return diffCalendarDays(aStart, bEnd) <= 0 && diffCalendarDays(bStart, aEnd) <= 0;
}

function getEffectiveEnd(cycle: Cycle, avgPeriodLength: number): Date {
  if (cycle.endDate) return toCalendarDate(cycle.endDate);
  const span = Math.max(1, Math.min(15, avgPeriodLength || 5)) - 1;
  return addCalendarDays(toCalendarDate(cycle.startDate), span);
}

function AddNewCycleForm({
  onAdd,
  language,
  t,
  existingCycles,
  avgPeriodLength,
}: {
  onAdd: (start: Date, end: Date | null) => void;
  language: LanguageCode;
  t: (key: string) => string;
  existingCycles: Cycle[];
  avgPeriodLength: number;
}) {
  const [startDate, setStartDate] = useState<Date | undefined>();
  const [endDate, setEndDate] = useState<Date | undefined>();
  const [isStartOpen, setIsStartOpen] = useState(false);
  const [isEndOpen, setIsEndOpen] = useState(false);
  const langKey: LanguageCode = language in SHEET_COPY ? language : 'se-lat';
  const copy = SHEET_COPY[langKey];
  const locale = localeMap[langKey] || srLatn;
  const { toast } = useToast();
  const today = useMemo(() => getTodayBelgrade(), []);

  const handleAdd = () => {
    if (!startDate) return;

    const newStart = toCalendarDate(startDate);
    const newEnd = endDate ? toCalendarDate(endDate) : newStart;

    if (diffCalendarDays(newStart, today) > 0 || diffCalendarDays(newEnd, today) > 0) {
      toast({
        title: copy.errorTitle,
        description: copy.futureError,
        variant: 'destructive',
      });
      return;
    }

    if (endDate && diffCalendarDays(newEnd, newStart) < 0) {
      toast({
        title: copy.errorTitle,
        description: copy.endBeforeStart,
        variant: 'destructive',
      });
      return;
    }

    for (const cycle of existingCycles) {
      if (cycle.type !== 'regular') continue;
      const existingStart = toCalendarDate(cycle.startDate);
      const existingEnd = getEffectiveEnd(cycle, avgPeriodLength);

      if (rangesOverlap(newStart, newEnd, existingStart, existingEnd)) {
        toast({
          title: copy.overlapTitle,
          description: copy.overlapNewDesc,
          variant: 'destructive',
        });
        return;
      }
    }

    onAdd(newStart, endDate ? newEnd : null);
    setStartDate(undefined);
    setEndDate(undefined);
  };

  return (
    <div className="p-4 bg-gray-100 dark:bg-slate-800/50 rounded-lg border border-gray-200 dark:border-slate-700">
      <h3 className="font-semibold text-foreground mb-3">{t('log_new_cycle_title')}</h3>
      <div className="flex flex-col gap-2">
        <Popover open={isStartOpen} onOpenChange={setIsStartOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              className="w-full justify-start text-left bg-white dark:bg-slate-900 border-gray-300 dark:border-slate-600 font-normal"
            >
              <CalendarIcon className="mr-2 h-4 w-4" />
              {startDate
                ? format(startDate, 'dd. MM. yyyy.', { locale })
                : t('period_start_date_label')}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0">
            <Calendar
              mode="single"
              selected={startDate}
              onSelect={(d) => {
                const picked = d ? fromPickerDate(d) : undefined;
                setStartDate(picked);
                if (picked && endDate && diffCalendarDays(endDate, picked) < 0) {
                  setEndDate(undefined);
                }
                setIsStartOpen(false);
              }}
              initialFocus
              locale={locale}
              weekStartsOn={1}
              disabled={(date) => diffCalendarDays(fromPickerDate(date), today) > 0}
            />
          </PopoverContent>
        </Popover>

        <Popover open={isEndOpen} onOpenChange={setIsEndOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              className="w-full justify-start text-left bg-white dark:bg-slate-900 border-gray-300 dark:border-slate-600 font-normal"
            >
              <CalendarIcon className="mr-2 h-4 w-4" />
              {endDate ? format(endDate, 'dd. MM. yyyy.', { locale }) : copy.endDatePlaceholder}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0">
            <Calendar
              mode="single"
              selected={endDate}
              onSelect={(d) => {
                setEndDate(d ? fromPickerDate(d) : undefined);
                setIsEndOpen(false);
              }}
              initialFocus
              locale={locale}
              weekStartsOn={1}
              disabled={(date) => {
                const picked = fromPickerDate(date);
                return (
                  !startDate ||
                  diffCalendarDays(picked, startDate) < 0 ||
                  diffCalendarDays(picked, today) > 0
                );
              }}
            />
          </PopoverContent>
        </Popover>

        <Button onClick={handleAdd} disabled={!startDate}>
          {copy.addBtn}
        </Button>
      </div>
    </div>
  );
}

export function EditCyclesSheet({
  cycles,
  avgPeriodLength = 5,
  onCyclesUpdate,
  t,
  language,
}: {
  cycles: Cycle[];
  avgPeriodLength?: number;
  onCyclesUpdate: (cycles: Cycle[]) => void;
  t: (key: string) => string;
  language: LanguageCode;
}) {
  const [internalCycles, setInternalCycles] = useState<Cycle[]>([]);
  const [editingCycleId, setEditingCycleId] = useState<string | null>(null);
  const { toast } = useToast();
  const langKey: LanguageCode = language in SHEET_COPY ? language : 'se-lat';
  const copy = SHEET_COPY[langKey];
  const today = useMemo(() => getTodayBelgrade(), []);

  useEffect(() => {
    setInternalCycles(
      [...cycles].sort((a, b) => diffCalendarDays(b.startDate, a.startDate))
    );
  }, [cycles]);

  const handleUpdate = (updatedCycle: Cycle) => {
    const newStart = toCalendarDate(updatedCycle.startDate);
    const newEnd = updatedCycle.endDate ? toCalendarDate(updatedCycle.endDate) : newStart;

    if (diffCalendarDays(newStart, today) > 0 || diffCalendarDays(newEnd, today) > 0) {
      toast({
        title: copy.errorTitle,
        description: copy.futureError,
        variant: 'destructive',
      });
      return;
    }

    if (updatedCycle.endDate && diffCalendarDays(newEnd, newStart) < 0) {
      toast({
        title: copy.errorTitle,
        description: copy.endBeforeStart,
        variant: 'destructive',
      });
      return;
    }

    for (const cycle of internalCycles) {
      if (cycle.id === updatedCycle.id || cycle.type !== 'regular') continue;
      const existingStart = toCalendarDate(cycle.startDate);
      const existingEnd = getEffectiveEnd(cycle, avgPeriodLength);
      if (rangesOverlap(newStart, newEnd, existingStart, existingEnd)) {
        toast({
          title: copy.overlapTitle,
          description: copy.overlapEditDesc,
          variant: 'destructive',
        });
        return;
      }
    }

    const updated = internalCycles
      .map((c) =>
        c.id === updatedCycle.id
          ? { ...updatedCycle, startDate: newStart, endDate: updatedCycle.endDate ? newEnd : null }
          : c
      )
      .sort((a, b) => diffCalendarDays(a.startDate, b.startDate));
    onCyclesUpdate(updated);
    setEditingCycleId(null);
  };

  const handleAddNew = (startDate: Date, endDate: Date | null) => {
    const newCycle: Cycle = {
      id: `new-${Date.now()}`,
      startDate,
      endDate,
      type: 'regular',
    };
    const updated = [...internalCycles, newCycle].sort((a, b) =>
      diffCalendarDays(a.startDate, b.startDate)
    );
    onCyclesUpdate(updated);
  };

  const handleDelete = (cycleId: string) => {
    const updated = internalCycles
      .filter((c) => c.id !== cycleId)
      .sort((a, b) => diffCalendarDays(a.startDate, b.startDate));
    onCyclesUpdate(updated);
  };

  const sortedCycles = [...internalCycles].sort((a, b) =>
    diffCalendarDays(b.startDate, a.startDate)
  );

  return (
    <div className="flex flex-col h-full mt-4">
      <div className="px-1">
        <AddNewCycleForm
          onAdd={handleAddNew}
          language={langKey}
          t={t}
          existingCycles={internalCycles}
          avgPeriodLength={avgPeriodLength}
        />
      </div>

      <ScrollArea className="flex-1 my-4 h-[250px] sm:h-[300px]">
        <div className="space-y-3 pr-4">
          {sortedCycles.length > 0 ? (
            sortedCycles.map((cycle) => (
              <CycleEditItem
                key={cycle.id}
                cycle={cycle}
                isEditing={editingCycleId === cycle.id}
                onEditClick={setEditingCycleId}
                onSave={handleUpdate}
                onCancel={() => setEditingCycleId(null)}
                onDelete={handleDelete}
                language={langKey}
              />
            ))
          ) : (
            <p className="text-center text-muted-foreground py-4">{copy.emptyState}</p>
          )}
        </div>
      </ScrollArea>
      <DialogFooter className="bg-gray-50 dark:bg-slate-900/50 -mx-6 -mb-6 mt-auto px-6 py-4 rounded-b-lg justify-end border-t">
        <DialogClose asChild>
          <Button variant="secondary">{copy.closeBtn}</Button>
        </DialogClose>
      </DialogFooter>
    </div>
  );
}

interface CycleEditItemProps {
  cycle: Cycle;
  isEditing: boolean;
  onEditClick: (id: string) => void;
  onSave: (cycle: Cycle) => void;
  onCancel: () => void;
  onDelete: (id: string) => void;
  language: LanguageCode;
}

function CycleEditItem({
  cycle,
  isEditing,
  onEditClick,
  onSave,
  onCancel,
  onDelete,
  language,
}: CycleEditItemProps) {
  const [tempStartDate, setTempStartDate] = useState<Date>(cycle.startDate);
  const [tempEndDate, setTempEndDate] = useState<Date | null>(cycle.endDate);
  const [isStartOpen, setIsStartOpen] = useState(false);
  const [isEndOpen, setIsEndOpen] = useState(false);

  const langKey: LanguageCode = language in SHEET_COPY ? language : 'se-lat';
  const copy = SHEET_COPY[langKey];
  const locale = localeMap[langKey] || srLatn;
  const today = useMemo(() => getTodayBelgrade(), []);
  const duration =
    cycle.endDate && cycle.startDate && isValid(cycle.endDate) && isValid(cycle.startDate)
      ? diffCalendarDays(cycle.endDate, cycle.startDate) + 1
      : null;

  const handleSave = () => {
    if (!isValid(tempStartDate)) return;
    onSave({ ...cycle, startDate: tempStartDate, endDate: tempEndDate });
  };

  useEffect(() => {
    setTempStartDate(cycle.startDate);
    setTempEndDate(cycle.endDate);
  }, [isEditing, cycle]);

  return (
    <Card className="p-3 bg-white dark:bg-slate-900 min-h-[72px] flex flex-col justify-center">
      <div className="flex items-center justify-between w-full">
        {isEditing ? (
          <div className="flex-1 w-full flex flex-col gap-2">
            <div className="flex flex-col sm:flex-row items-center gap-2">
              <Popover open={isStartOpen} onOpenChange={setIsStartOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className="flex-1 w-full justify-center text-center font-normal bg-gray-100 border-gray-300 dark:bg-slate-800 dark:border-slate-600"
                  >
                    {format(tempStartDate, 'dd. MM. yyyy.', { locale })}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0">
                  <Calendar
                    mode="single"
                    selected={tempStartDate}
                    onSelect={(d) => {
                      if (d) {
                        const picked = fromPickerDate(d);
                        setTempStartDate(picked);
                        if (tempEndDate && diffCalendarDays(tempEndDate, picked) < 0) {
                          setTempEndDate(null);
                        }
                      }
                      setIsStartOpen(false);
                    }}
                    disabled={(date) => diffCalendarDays(fromPickerDate(date), today) > 0}
                    initialFocus
                    locale={locale}
                    weekStartsOn={1}
                  />
                </PopoverContent>
              </Popover>
              <span className="text-muted-foreground hidden sm:block">-</span>
              <Popover open={isEndOpen} onOpenChange={setIsEndOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className="flex-1 w-full justify-center text-center font-normal bg-gray-100 border-gray-300 dark:bg-slate-800 dark:border-slate-600"
                  >
                    {tempEndDate ? format(tempEndDate, 'dd. MM. yyyy.', { locale }) : '...'}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0">
                  <Calendar
                    mode="single"
                    selected={tempEndDate || undefined}
                    onSelect={(d) => {
                      setTempEndDate(d ? fromPickerDate(d) : null);
                      setIsEndOpen(false);
                    }}
                    initialFocus
                    locale={locale}
                    weekStartsOn={1}
                    disabled={(date) => {
                      const picked = fromPickerDate(date);
                      return (
                        diffCalendarDays(picked, tempStartDate) < 0 ||
                        diffCalendarDays(picked, today) > 0
                      );
                    }}
                  />
                </PopoverContent>
              </Popover>
            </div>
            <div className="flex justify-end items-center gap-1 sm:gap-2 mt-1">
              <Button onClick={handleSave} size="sm">
                {copy.saveBtn}
              </Button>
              <Button
                onClick={onCancel}
                size="icon"
                variant="ghost"
                aria-label={copy.cancelBtn}
                className="text-destructive hover:text-destructive h-8 w-8"
              >
                <X className="w-5 h-5" />
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                {format(cycle.startDate, 'dd. MM. yyyy.', { locale })} -{' '}
                {cycle.endDate ? format(cycle.endDate, 'dd. MM. yyyy.', { locale }) : '...'}
              </p>
              {duration !== null && duration > 0 && (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {copy.daysUnit(duration)}
                </p>
              )}
            </div>
            <div className="flex items-center space-x-1 flex-shrink-0 ml-2">
              <Button
                variant="ghost"
                size="icon"
                aria-label={copy.editAria}
                className="text-slate-500 hover:text-[#003561]"
                onClick={() => onEditClick(cycle.id)}
              >
                <Pencil className="w-4 h-4" />
              </Button>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={copy.deleteAria}
                    className="text-slate-500 hover:text-rose-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{copy.deleteConfirmTitle}</AlertDialogTitle>
                    <AlertDialogDescription>{copy.deleteConfirmDesc}</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>{copy.cancelBtn}</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={() => onDelete(cycle.id)}
                      className="bg-destructive hover:bg-destructive/90"
                    >
                      {copy.deleteBtn}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </>
        )}
      </div>
    </Card>
  );
}
