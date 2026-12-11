import { format } from 'date-fns';
import type { Cycle, DailyEvent } from '@/types/user';
import type { LanguageCode } from '@/types/content';
import {
  diffCalendarDays,
  getCycleDisplayMeta,
  getEffectiveAveragePeriodLength,
  getTodayBelgrade,
  toBelgradeDateKey,
} from '@/lib/cycle-utils';

const CANVAS_WIDTH = 1240; // A4 @ 150 DPI
const CANVAS_HEIGHT = 1754;
const PDF_PAGE_WIDTH_PT = 595.28; // A4 210mm in PDF points
const PDF_PAGE_HEIGHT_PT = 841.89; // A4 297mm in PDF points

const JPEG_QUALITY = 0.92;

const HEADING_FONT_STACK =
  '"Outfit", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const BODY_FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

export interface CyclePdfReportInput {
  patientName: string;
  cycles: Cycle[];
  dailyEvents: Record<string, DailyEvent>;
  avgCycleLength: number;
  avgPeriodLength: number;
  isIrregular?: boolean;
  lastPapaDate?: Date | null;
  language: LanguageCode;
  today?: Date;
}

export interface CyclePdfReportOutput {
  blob: Blob;
  file: File;
  fileName: string;
}

interface PdfCopy {
  clinicEyebrow: string;
  reportTitle: string;
  generatedLabel: string;
  patientLabel: string;
  lmpLabel: string;
  papaLabel: string;
  avgCycleLabel: string;
  avgPeriodLabel: string;
  regularityLabel: string;
  notRecorded: string;
  cyclesHeading: string;
  cyclesCountBadge: (shown: number) => string;
  colIndex: string;
  colStart: string;
  colEnd: string;
  colBleed: string;
  colCycleLen: string;
  noCycles: string;
  ongoing: string;
  currentCycle: string;
  trackingGap: string;
  shortGapTag: string;
  daysUnit: string;
  ongoingDay: (day: number) => string;
  estimatedNote: string;
  symptomsHeading: string;
  noSymptoms: string;
  activeDaysSummary: (count: number) => string;
  notesHeading: string;
  irregularMarkedNote: string;
  shortGapWarningNote: string;
  irregularEntriesNote: (count: number) => string;
  regularityRegular: (min: number, max: number) => string;
  regularitySlightlyVar: (min: number, max: number) => string;
  regularityVariable: (min: number, max: number) => string;
  regularityIrregularRange: (min: number, max: number) => string;
  regularityIrregularOnly: string;
  regularitySingleNormal: (days: number) => string;
  regularitySingleOut: (days: number) => string;
  regularityCollecting: string;
  footerPrimary: string;
  footerContact: string;
  footerDisclaimer: string;
}

const PDF_COPY: Record<LanguageCode, PdfCopy> = {
  'se-lat': {
    clinicEyebrow: 'GINEKOLOŠKA ORDINACIJA · BEOGRAD',
    reportTitle: 'Izveštaj menstrualnog ciklusa za ginekologa',
    generatedLabel: 'DATUM GENERISANJA',
    patientLabel: 'PACIJENTKINJA',
    lmpLabel: 'POSLEDNJA MENSTRUACIJA (LMP)',
    papaLabel: 'POSLEDNJI PAPA TEST',
    avgCycleLabel: 'PROSEČNA DUŽINA CIKLUSA',
    avgPeriodLabel: 'PROSEČNO TRAJANJE MENSTRUACIJE',
    regularityLabel: 'REGULARNOST / OPSEG CIKLUSA',
    notRecorded: 'Nije uneto',
    cyclesHeading: 'Pregled poslednjih 6 ciklusa',
    cyclesCountBadge: (n) => (n === 1 ? '1 ciklus' : `${n} ciklusa`),
    colIndex: '#',
    colStart: 'Početak menstruacije',
    colEnd: 'Kraj menstruacije',
    colBleed: 'Trajanje krvarenja',
    colCycleLen: 'Dužina ciklusa',
    noCycles: 'Nema zabeleženih ciklusa u kalendaru.',
    ongoing: 'U toku',
    currentCycle: 'Tekući ciklus',
    trackingGap: 'Pauza u unosu (>60 d.)',
    shortGapTag: 'kratak razmak',
    daysUnit: 'dana',
    ongoingDay: (d) => `${d}. dan (u toku)`,
    estimatedNote:
      'Napomena: Datumi i trajanja sa oznakom ~ su procena na osnovu prosečnog trajanja jer kraj nije ručno unet.',
    symptomsHeading: 'Zabeleženi simptomi i napomene (poslednjih 90 dana)',
    noSymptoms: 'Nema posebno zabeleženih simptoma u poslednjih 90 dana.',
    activeDaysSummary: (count) =>
      `Ukupno dana sa zabeleženim unosima u poslednjih 90 dana: ${count}`,
    notesHeading: 'Kliničke napomene:',
    irregularMarkedNote: 'Pacijentkinja je u kalendaru označila da ima neregularne cikluse.',
    shortGapWarningNote:
      'U prikazanim ciklusima postoji kratak razmak između krvarenja (< 14 dana).',
    irregularEntriesNote: (count) =>
      count === 1
        ? 'Evidentiran je 1 unos pauze / neregularnog ciklusa.'
        : `Evidentirano je ${count} unosa pauze / neregularnih ciklusa.`,
    regularityRegular: (min, max) =>
      min === max ? `Regularan (${min} dana)` : `Regularan (${min}–${max} dana)`,
    regularitySlightlyVar: (min, max) => `Blago varijabilan (${min}–${max} dana)`,
    regularityVariable: (min, max) => `Varijabilan (${min}–${max} dana)`,
    regularityIrregularRange: (min, max) =>
      min === max ? `Neregularan (${min} dana)` : `Neregularan (${min}–${max} dana)`,
    regularityIrregularOnly: 'Označen kao neregularan',
    regularitySingleNormal: (days) => `Uredan opseg (${days} dana)`,
    regularitySingleOut: (days) => `Van uobičajenog opsega (${days} dana)`,
    regularityCollecting: 'U prikupljanju podataka',
    footerPrimary: 'Generisano u Palm + · Ginekološka ordinacija Palmotićeva, Beograd',
    footerContact: 'Palmotićeva 33 · +381 11 322 60 40',
    footerDisclaimer:
      'Informativni sažetak iz ličnog dnevnika pacijentkinje — namenjen kao podrška ginekološkom pregledu.',
  },
  se: {
    clinicEyebrow: 'ГИНЕКОЛОШКА ОРДИНАЦИЈА · БЕОГРАД',
    reportTitle: 'Извештај менструалног циклуса за гинеколога',
    generatedLabel: 'ДАТУМ ГЕНЕРИСАЊА',
    patientLabel: 'ПАЦИЈЕНТКИЊА',
    lmpLabel: 'ПОСЛЕДЊА МЕНСТРУАЦИЈА (LMP)',
    papaLabel: 'ПОСЛЕДЊИ ПАПА ТЕСТ',
    avgCycleLabel: 'ПРОСЕЧНА ДУЖИНА ЦИКЛУСА',
    avgPeriodLabel: 'ПРОСЕЧНО ТРАЈАЊЕ МЕНСТРУАЦИЈЕ',
    regularityLabel: 'РЕГУЛАРНОСТ / ОПСЕГ ЦИКЛУСА',
    notRecorded: 'Није унето',
    cyclesHeading: 'Преглед последњих 6 циклуса',
    cyclesCountBadge: (n) => (n === 1 ? '1 циклус' : `${n} циклуса`),
    colIndex: '#',
    colStart: 'Почетак менструације',
    colEnd: 'Крај менструације',
    colBleed: 'Трајање крварења',
    colCycleLen: 'Дужина циклуса',
    noCycles: 'Нема забележених циклуса у календару.',
    ongoing: 'У току',
    currentCycle: 'Текући циклус',
    trackingGap: 'Пауза у уносу (>60 д.)',
    shortGapTag: 'кратак размак',
    daysUnit: 'дана',
    ongoingDay: (d) => `${d}. дан (у току)`,
    estimatedNote:
      'Напомена: Датуми и трајања са ознаком ~ су процена на основу просечног трајања јер крај није ручно унет.',
    symptomsHeading: 'Забележени симптоми и напомене (последњих 90 дана)',
    noSymptoms: 'Нема посебно забележених симптома у последњих 90 дана.',
    activeDaysSummary: (count) =>
      `Укупно дана са забележеним уносима у последњих 90 дана: ${count}`,
    notesHeading: 'Клиничке напомене:',
    irregularMarkedNote: 'Пацијенткиња је у календару означила да има нерегуларне циклусе.',
    shortGapWarningNote:
      'У приказаним циклусима постоји кратак размак између крварења (< 14 дана).',
    irregularEntriesNote: (count) =>
      count === 1
        ? 'Евидентиран је 1 унос паузе / нерегуларног циклуса.'
        : `Евидентирано је ${count} уноса паузе / нерегуларних циклуса.`,
    regularityRegular: (min, max) =>
      min === max ? `Регуларан (${min} дана)` : `Регуларан (${min}–${max} дана)`,
    regularitySlightlyVar: (min, max) => `Благо варијабилан (${min}–${max} дана)`,
    regularityVariable: (min, max) => `Варијабилан (${min}–${max} дана)`,
    regularityIrregularRange: (min, max) =>
      min === max ? `Нерегуларан (${min} дана)` : `Нерегуларан (${min}–${max} дана)`,
    regularityIrregularOnly: 'Означен као нерегуларан',
    regularitySingleNormal: (days) => `Уредан опсег (${days} дана)`,
    regularitySingleOut: (days) => `Ван уобичајеног опсега (${days} дана)`,
    regularityCollecting: 'У прикупљању података',
    footerPrimary: 'Генерисано у Palm + · Гинеколошка ординација Палмотићева, Београд',
    footerContact: 'Палмотићева 33 · +381 11 322 60 40',
    footerDisclaimer:
      'Информативни сажетак из личног дневника пацијенткиње — намењен као подршка гинеколошком прегледу.',
  },
  en: {
    clinicEyebrow: 'GYNECOLOGY CLINIC · BELGRADE',
    reportTitle: 'Menstrual Cycle Report for Gynecologist',
    generatedLabel: 'GENERATED ON',
    patientLabel: 'PATIENT',
    lmpLabel: 'LAST MENSTRUAL PERIOD (LMP)',
    papaLabel: 'LAST PAP TEST',
    avgCycleLabel: 'AVERAGE CYCLE LENGTH',
    avgPeriodLabel: 'AVERAGE BLEEDING DURATION',
    regularityLabel: 'REGULARITY / CYCLE RANGE',
    notRecorded: 'Not recorded',
    cyclesHeading: 'Last 6 Cycles Overview',
    cyclesCountBadge: (n) => (n === 1 ? '1 cycle' : `${n} cycles`),
    colIndex: '#',
    colStart: 'Period Start',
    colEnd: 'Period End',
    colBleed: 'Bleeding Duration',
    colCycleLen: 'Cycle Length',
    noCycles: 'No cycles logged yet.',
    ongoing: 'Ongoing',
    currentCycle: 'Current cycle',
    trackingGap: 'Tracking gap (>60 d)',
    shortGapTag: 'short gap',
    daysUnit: 'days',
    ongoingDay: (d) => `Day ${d} (ongoing)`,
    estimatedNote:
      'Note: Dates and durations marked with ~ are estimated from average bleeding length when no end date was logged.',
    symptomsHeading: 'Logged Symptoms & Notes (Last 90 Days)',
    noSymptoms: 'No specific symptoms logged in the last 90 days.',
    activeDaysSummary: (count) => `Total days with logged entries in the last 90 days: ${count}`,
    notesHeading: 'Clinical notes:',
    irregularMarkedNote: 'Patient has marked cycles as irregular in calendar settings.',
    shortGapWarningNote: 'A short interval between bleeding episodes (< 14 days) was recorded.',
    irregularEntriesNote: (count) =>
      count === 1
        ? '1 irregular cycle / pause entry recorded.'
        : `${count} irregular cycle / pause entries recorded.`,
    regularityRegular: (min, max) =>
      min === max ? `Regular (${min} days)` : `Regular (${min}–${max} days)`,
    regularitySlightlyVar: (min, max) => `Mildly variable (${min}–${max} days)`,
    regularityVariable: (min, max) => `Variable (${min}–${max} days)`,
    regularityIrregularRange: (min, max) =>
      min === max ? `Irregular (${min} days)` : `Irregular (${min}–${max} days)`,
    regularityIrregularOnly: 'Marked as irregular',
    regularitySingleNormal: (days) => `Within range (${days} days)`,
    regularitySingleOut: (days) => `Outside typical range (${days} days)`,
    regularityCollecting: 'Collecting data',
    footerPrimary: 'Generated in Palm + · Palmotićeva Gynecology Clinic, Belgrade',
    footerContact: 'Palmotićeva 33 · +381 11 322 60 40',
    footerDisclaimer:
      'Informational summary from the patient’s personal cycle log — intended to assist clinical consultation.',
  },
  ru: {
    clinicEyebrow: 'ГИНЕКОЛОГИЧЕСКАЯ КЛИНИКА · БЕЛГРАД',
    reportTitle: 'Отчет о менструальном цикле для гинеколога',
    generatedLabel: 'ДАТА СОЗДАНИЯ',
    patientLabel: 'ПАЦИЕНТКА',
    lmpLabel: 'ПОСЛЕДНЯЯ МЕНСТРУАЦИЯ (LMP)',
    papaLabel: 'ПОСЛЕДНИЙ ПАП-ТЕСТ',
    avgCycleLabel: 'СРЕДНЯЯ ДЛИНА ЦИКЛА',
    avgPeriodLabel: 'СРЕДНЯЯ ДЛИТЕЛЬНОСТЬ',
    regularityLabel: 'РЕГУЛЯРНОСТЬ / ДИАПАЗОН',
    notRecorded: 'Не указано',
    cyclesHeading: 'Обзор последних 6 циклов',
    cyclesCountBadge: (n) => `${n} цик.`,
    colIndex: '#',
    colStart: 'Начало менструации',
    colEnd: 'Конец менструации',
    colBleed: 'Длительность',
    colCycleLen: 'Длина цикла',
    noCycles: 'Циклы пока не отмечены.',
    ongoing: 'Идет',
    currentCycle: 'Текущий цикл',
    trackingGap: 'Пауза в записях (>60 д.)',
    shortGapTag: 'короткий интервал',
    daysUnit: 'дн.',
    ongoingDay: (d) => `${d}-й день (идет)`,
    estimatedNote:
      'Примечание: даты и длительность со знаком ~ рассчитаны по среднему значению, если окончание не отмечено вручную.',
    symptomsHeading: 'Отмеченные симптомы и заметки (последние 90 дней)',
    noSymptoms: 'За последние 90 дней особые симптомы не отмечены.',
    activeDaysSummary: (count) => `Всего дней с записями за последние 90 дней: ${count}`,
    notesHeading: 'Клинические заметки:',
    irregularMarkedNote: 'Пациентка отметила нерегулярные циклы в настройках календаря.',
    shortGapWarningNote:
      'В отображаемых циклах зафиксирован короткий интервал между кровотечениями (< 14 дн.).',
    irregularEntriesNote: (count) => `Зафиксировано отметок нерегулярного цикла: ${count}.`,
    regularityRegular: (min, max) =>
      min === max ? `Регулярный (${min} дн.)` : `Регулярный (${min}–${max} дн.)`,
    regularitySlightlyVar: (min, max) => `Умеренно вариаб. (${min}–${max} дн.)`,
    regularityVariable: (min, max) => `Вариабельный (${min}–${max} дн.)`,
    regularityIrregularRange: (min, max) =>
      min === max ? `Нерегулярный (${min} дн.)` : `Нерегулярный (${min}–${max} дн.)`,
    regularityIrregularOnly: 'Отмечен как нерегулярный',
    regularitySingleNormal: (days) => `В пределах нормы (${days} дн.)`,
    regularitySingleOut: (days) => `Вне обычного диапазона (${days} дн.)`,
    regularityCollecting: 'Сбор данных',
    footerPrimary: 'Создано в Palm + · Гинекологическая клиника «Палмотичева», Белград',
    footerContact: 'Палмотичева 33 · +381 11 322 60 40',
    footerDisclaimer:
      'Информационная сводка из личного дневника пациентки — предназначена для осмотра гинекологом.',
  },
};

const SYMPTOM_LABELS: Record<LanguageCode, Record<string, string>> = {
  'se-lat': {
    pain: 'Bolovi',
    spotting: 'Tačkasto krvarenje',
    intercourse: 'Odnos',
    mood: 'Promene raspoloženja',
    hotFlashes: 'Valunzi',
    insomnia: 'Nesanica',
    routineCheckup: 'Redovan pregled',
    problemCheckup: 'Pregled zbog tegoba',
  },
  se: {
    pain: 'Болови',
    spotting: 'Тачкасто крварење',
    intercourse: 'Однос',
    mood: 'Промене расположења',
    hotFlashes: 'Валунзи',
    insomnia: 'Несаница',
    routineCheckup: 'Редован преглед',
    problemCheckup: 'Преглед због тегоба',
  },
  en: {
    pain: 'Pain',
    spotting: 'Spotting',
    intercourse: 'Intercourse',
    mood: 'Mood shifts',
    hotFlashes: 'Hot flashes',
    insomnia: 'Insomnia',
    routineCheckup: 'Routine checkup',
    problemCheckup: 'Symptom visit',
  },
  ru: {
    pain: 'Боли',
    spotting: 'Мажущие выделения',
    intercourse: 'Контакт',
    mood: 'Смена настроения',
    hotFlashes: 'Приливы',
    insomnia: 'Бессонница',
    routineCheckup: 'Плановый осмотр',
    problemCheckup: 'Внеплановый осмотр',
  },
};

export function buildCyclePdfFileName(date: Date = getTodayBelgrade()): string {
  const dateKey = toBelgradeDateKey(date);
  return `PalmPlus_Izvestaj_Ciklusa_${dateKey}.pdf`;
}

function encodeAscii(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    out[i] = text.charCodeAt(i) & 0x7f;
  }
  return out;
}

function sanitizePdfAscii(text: string): string {
  return text
    .replace(/[^\x20-\x7e]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function formatPdfCreationDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `D:${date.getUTCFullYear()}` +
    `${pad(date.getUTCMonth() + 1)}` +
    `${pad(date.getUTCDate())}` +
    `${pad(date.getUTCHours())}` +
    `${pad(date.getUTCMinutes())}` +
    `${pad(date.getUTCSeconds())}Z`
  );
}

/**
 * Wraps a raw baseline JPEG byte array into a 100% compliant single-page A4 PDF 1.4 document
 * (`/Subtype /Image /Filter /DCTDecode`, 595.28 x 841.89 pt) with zero external dependencies.
 */
export function wrapJpegInPdf14(
  jpegBytes: Uint8Array,
  pixelWidth: number,
  pixelHeight: number,
  metadata?: { title?: string; createdAt?: Date }
): Uint8Array {
  if (jpegBytes.length < 4 || jpegBytes[0] !== 0xff || jpegBytes[1] !== 0xd8) {
    throw new Error('Invalid JPEG payload for PDF generation');
  }

  const chunks: Uint8Array[] = [];
  let offset = 0;

  const push = (bytes: Uint8Array) => {
    chunks.push(bytes);
    offset += bytes.length;
  };
  const pushStr = (str: string) => push(encodeAscii(str));

  // PDF 1.4 binary header (includes 4 high-bit comment bytes per PDF spec 7.5.2)
  push(
    new Uint8Array([
      0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a,
      0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a,
    ])
  );

  const offsets: number[] = new Array(7).fill(0);

  // 1: Catalog
  offsets[1] = offset;
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // 2: Pages
  offsets[2] = offset;
  pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  // 3: Single A4 Page
  offsets[3] = offset;
  pushStr(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PDF_PAGE_WIDTH_PT} ${PDF_PAGE_HEIGHT_PT}] ` +
      `/Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
  );

  // 4: Embedded JPEG Image XObject
  offsets[4] = offset;
  pushStr(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${pixelWidth} /Height ${pixelHeight} ` +
      `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
  );
  push(jpegBytes);
  pushStr('\nendstream\nendobj\n');

  // 5: Page Content Stream drawing /Im0 across full A4 MediaBox
  const contentStream = `q\n${PDF_PAGE_WIDTH_PT} 0 0 ${PDF_PAGE_HEIGHT_PT} 0 0 cm\n/Im0 Do\nQ\n`;
  const contentBytes = encodeAscii(contentStream);
  offsets[5] = offset;
  pushStr(`5 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`);
  push(contentBytes);
  pushStr('endstream\nendobj\n');

  // 6: Document Info dictionary (strict 7-bit ASCII for universal viewer compatibility)
  const title = sanitizePdfAscii(metadata?.title || 'Palm+ Cycle Report');
  const createdAt = formatPdfCreationDate(metadata?.createdAt || new Date());
  offsets[6] = offset;
  pushStr(
    `6 0 obj\n<< /Title (${title}) /Creator (Palm+) /Producer (Palm+) /CreationDate (${createdAt}) >>\nendobj\n`
  );

  // Cross-reference table (strict 20-byte entries per PDF spec 7.5.4)
  const xrefOffset = offset;
  pushStr('xref\n0 7\n0000000000 65535 f \n');
  for (let i = 1; i <= 6; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }

  pushStr(
    `trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  const result = new Uint8Array(offset);
  let pos = 0;
  for (const chunk of chunks) {
    result.set(chunk, pos);
    pos += chunk.length;
  }
  return result;
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
) {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = '…';
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const candidate = `${text.slice(0, mid).trimEnd()}${ellipsis}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo > 0 ? `${text.slice(0, lo).trimEnd()}${ellipsis}` : ellipsis;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const test = `${current} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        const remaining = [current, ...words.slice(i + 1)].join(' ');
        lines.push(truncateText(ctx, remaining, maxWidth));
        return lines;
      }
    }
  }
  lines.push(truncateText(ctx, current, maxWidth));
  return lines.slice(0, maxLines);
}

interface PreparedRow {
  index: number;
  startFormatted: string;
  endFormatted: string;
  bleedFormatted: string;
  cycleLengthFormatted: string;
  cycleLengthTone: 'normal' | 'current' | 'warning' | 'caution' | 'muted';
  isOngoing: boolean;
  isEstimatedEnd: boolean;
  isShortGap: boolean;
}

function prepareClinicalData(input: CyclePdfReportInput) {
  const langKey: LanguageCode = input.language in PDF_COPY ? input.language : 'se-lat';
  const copy = PDF_COPY[langKey];
  const today = input.today ?? getTodayBelgrade();

  const regularAsc = (input.cycles || [])
    .filter((c) => c.type === 'regular')
    .slice()
    .sort((a, b) => diffCalendarDays(a.startDate, b.startDate));

  const irregularEntriesCount = (input.cycles || []).filter((c) => c.type === 'irregular').length;

  const allRowsDesc = regularAsc
    .map((cycle, idx) => {
      const next = regularAsc[idx + 1];
      const meta = getCycleDisplayMeta(cycle, next, input.avgPeriodLength, today);

      const startFormatted = format(cycle.startDate, 'dd.MM.yyyy.');
      const endFormatted = meta.isActuallyOngoing
        ? copy.ongoing
        : meta.effectiveEndDate
        ? `${meta.isEstimatedEnd ? '~' : ''}${format(meta.effectiveEndDate, 'dd.MM.yyyy.')}`
        : copy.ongoing;

      const bleedFormatted = meta.isActuallyOngoing
        ? copy.ongoingDay(meta.bleedingDays)
        : `${meta.isEstimatedEnd ? '~' : ''}${meta.bleedingDays} ${copy.daysUnit}`;

      let cycleLengthFormatted = copy.currentCycle;
      let cycleLengthTone: PreparedRow['cycleLengthTone'] = 'current';

      if (next && meta.intervalDays !== null) {
        if (meta.intervalStatus === 'tracking_gap') {
          cycleLengthFormatted = copy.trackingGap;
          cycleLengthTone = 'muted';
        } else if (meta.intervalStatus === 'short_gap') {
          cycleLengthFormatted = `${meta.intervalDays} ${copy.daysUnit} (${copy.shortGapTag})`;
          cycleLengthTone = 'warning';
        } else if (
          meta.intervalStatus === 'short_cycle' ||
          meta.intervalStatus === 'long_cycle'
        ) {
          cycleLengthFormatted = `${meta.intervalDays} ${copy.daysUnit}`;
          cycleLengthTone = 'caution';
        } else {
          cycleLengthFormatted = `${meta.intervalDays} ${copy.daysUnit}`;
          cycleLengthTone = 'normal';
        }
      }

      return {
        startFormatted,
        endFormatted,
        bleedFormatted,
        cycleLengthFormatted,
        cycleLengthTone,
        isOngoing: meta.isActuallyOngoing,
        isEstimatedEnd: meta.isEstimatedEnd,
        isShortGap: meta.intervalStatus === 'short_gap',
        intervalDays: meta.intervalDays,
        intervalStatus: meta.intervalStatus,
      };
    })
    .reverse();

  const rows: PreparedRow[] = allRowsDesc.slice(0, 6).map((r, idx) => ({
    index: idx + 1,
    startFormatted: r.startFormatted,
    endFormatted: r.endFormatted,
    bleedFormatted: r.bleedFormatted,
    cycleLengthFormatted: r.cycleLengthFormatted,
    cycleLengthTone: r.cycleLengthTone,
    isOngoing: r.isOngoing,
    isEstimatedEnd: r.isEstimatedEnd,
    isShortGap: r.isShortGap,
  }));

  const recentValidIntervals = allRowsDesc
    .slice(0, 8)
    .filter(
      (r) =>
        r.intervalDays !== null &&
        r.intervalStatus !== 'tracking_gap' &&
        r.intervalDays >= 14 &&
        r.intervalDays <= 60
    )
    .map((r) => r.intervalDays as number);

  let regularityText = copy.regularityCollecting;
  let regularityTone: 'good' | 'caution' | 'neutral' = 'neutral';

  if (recentValidIntervals.length >= 2) {
    const min = Math.min(...recentValidIntervals);
    const max = Math.max(...recentValidIntervals);
    const spread = max - min;
    if (input.isIrregular) {
      regularityText = copy.regularityIrregularRange(min, max);
      regularityTone = 'caution';
    } else if (min >= 21 && max <= 35 && spread <= 7) {
      regularityText = copy.regularityRegular(min, max);
      regularityTone = 'good';
    } else if (spread <= 9 && min >= 19 && max <= 40) {
      regularityText = copy.regularitySlightlyVar(min, max);
      regularityTone = 'caution';
    } else {
      regularityText = copy.regularityVariable(min, max);
      regularityTone = 'caution';
    }
  } else if (recentValidIntervals.length === 1) {
    const single = recentValidIntervals[0];
    if (input.isIrregular) {
      regularityText = copy.regularityIrregularRange(single, single);
      regularityTone = 'caution';
    } else if (single >= 21 && single <= 35) {
      regularityText = copy.regularitySingleNormal(single);
      regularityTone = 'good';
    } else {
      regularityText = copy.regularitySingleOut(single);
      regularityTone = 'caution';
    }
  } else if (input.isIrregular) {
    regularityText = copy.regularityIrregularOnly;
    regularityTone = 'caution';
  }

  // Symptoms logged in the last 90 days (excluding future dates)
  const symptomCounts: Record<string, number> = {};
  const labels = SYMPTOM_LABELS[langKey];
  let activeEventDays = 0;

  Object.values(input.dailyEvents || {}).forEach((ev) => {
    if (!ev?.date) return;
    const evDate = new Date(`${ev.date}T12:00:00Z`);
    if (Number.isNaN(evDate.getTime())) return;
    const ageDays = diffCalendarDays(today, evDate);
    if (ageDays < 0 || ageDays > 90) return;

    let hadDaySymptom = false;
    Object.entries(ev).forEach(([key, val]) => {
      if (val === true && key !== 'id' && key !== 'date' && labels[key]) {
        symptomCounts[labels[key]] = (symptomCounts[labels[key]] || 0) + 1;
        hadDaySymptom = true;
      }
    });
    if (hadDaySymptom) activeEventDays += 1;
  });

  const sortedSymptoms = Object.entries(symptomCounts)
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  const clinicalNotes: string[] = [];
  if (input.isIrregular) clinicalNotes.push(copy.irregularMarkedNote);
  if (rows.some((r) => r.isShortGap)) clinicalNotes.push(copy.shortGapWarningNote);
  if (irregularEntriesCount > 0) clinicalNotes.push(copy.irregularEntriesNote(irregularEntriesCount));

  const effectivePeriodLen =
    input.avgPeriodLength > 0
      ? Math.round(input.avgPeriodLength)
      : regularAsc.length > 0
      ? getEffectiveAveragePeriodLength(input.avgPeriodLength)
      : 0;

  return {
    copy,
    today,
    rows,
    hasAnyEstimated: rows.some((r) => r.isEstimatedEnd),
    lmpFormatted: rows[0]?.startFormatted || '—',
    papaFormatted:
      input.lastPapaDate && !Number.isNaN(input.lastPapaDate.getTime())
        ? format(input.lastPapaDate, 'dd.MM.yyyy.')
        : null,
    avgCycleText:
      input.avgCycleLength > 0 ? `${Math.round(input.avgCycleLength)} ${copy.daysUnit}` : '—',
    avgPeriodText:
      effectivePeriodLen > 0 ? `${effectivePeriodLen} ${copy.daysUnit}` : '—',
    regularityText,
    regularityTone,
    sortedSymptoms,
    activeEventDays,
    clinicalNotes,
  };
}

async function canvasToJpegBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  if (typeof canvas.toBlob === 'function') {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', JPEG_QUALITY)
    );
    if (blob) {
      const buffer = await blob.arrayBuffer();
      return new Uint8Array(buffer);
    }
  }

  // Fallback for environments where toBlob is unavailable
  const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('Failed to encode PDF canvas image');
  }
  const binaryStr = atob(dataUrl.slice(commaIdx + 1));
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  return bytes;
}

async function waitForFontsBriefly(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  if (document.fonts.status === 'loaded') return;
  try {
    await Promise.race([
      document.fonts.ready,
      new Promise<void>((resolve) => setTimeout(resolve, 150)),
    ]);
  } catch {
    // System font fallback works cleanly without custom web fonts
  }
}

/**
 * Generates a crisp, single-page A4 clinical PDF report directly in the browser
 * (full Serbian Latin čćšžđ, Serbian Cyrillic, Russian Cyrillic, and English support,
 * zero external libraries, 100% offline-safe).
 */
export async function generateCyclePdfReport(
  input: CyclePdfReportInput
): Promise<CyclePdfReportOutput> {
  if (typeof document === 'undefined') {
    throw new Error('Cycle PDF generation requires a browser environment');
  }

  await waitForFontsBriefly();

  const data = prepareClinicalData(input);
  const { copy, today } = data;

  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context');
  }

  const MARGIN_X = 72;
  const CONTENT_W = CANVAS_WIDTH - MARGIN_X * 2; // 1096px

  // 0. Pure white page base (JPEG has no alpha)
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  // 1. London Navy Header (#003561) + Gold Accent Bar (#F2C94C)
  const HEADER_H = 194;
  ctx.fillStyle = '#003561';
  ctx.fillRect(0, 0, CANVAS_WIDTH, HEADER_H);

  // Subtle geometric clinical highlight inside header
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, CANVAS_WIDTH, HEADER_H);
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.beginPath();
  ctx.arc(CANVAS_WIDTH - 90, 26, 210, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(242, 201, 76, 0.07)';
  ctx.beginPath();
  ctx.arc(CANVAS_WIDTH - 240, 195, 130, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Gold bar underneath header
  ctx.fillStyle = '#F2C94C';
  ctx.fillRect(0, HEADER_H, CANVAS_WIDTH, 8);

  // Brand lockup: PALMOTIĆEVA +
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.font = `700 26px ${HEADING_FONT_STACK}`;
  const brandWord = 'PALMOTIĆEVA';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(brandWord, MARGIN_X, 66);
  const brandWordW = ctx.measureText(brandWord).width;

  ctx.font = `800 30px ${HEADING_FONT_STACK}`;
  ctx.fillStyle = '#F2C94C';
  ctx.fillText(' +', MARGIN_X + brandWordW, 67);

  // Clinic eyebrow
  ctx.font = `600 13px ${BODY_FONT_STACK}`;
  ctx.fillStyle = '#B5CEE3';
  ctx.fillText(copy.clinicEyebrow, MARGIN_X, 92);

  // Main Report Title (auto-fit font size so it never overlaps date badge)
  const titleMaxW = 790;
  let titleSize = 33;
  ctx.font = `600 ${titleSize}px ${HEADING_FONT_STACK}`;
  while (titleSize > 24 && ctx.measureText(copy.reportTitle).width > titleMaxW) {
    titleSize -= 1;
    ctx.font = `600 ${titleSize}px ${HEADING_FONT_STACK}`;
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(truncateText(ctx, copy.reportTitle, titleMaxW), MARGIN_X, 148);

  // Top-right Generation Date Box
  const dateBoxW = 248;
  const dateBoxH = 84;
  const dateBoxX = CANVAS_WIDTH - MARGIN_X - dateBoxW;
  const dateBoxY = 56;
  roundedRectPath(ctx, dateBoxX, dateBoxY, dateBoxW, dateBoxH, 14);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(242, 201, 76, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'right';
  ctx.font = `700 13px ${BODY_FONT_STACK}`;
  ctx.fillStyle = '#F2C94C';
  ctx.fillText(copy.generatedLabel, dateBoxX + dateBoxW - 20, dateBoxY + 31);

  ctx.font = `700 25px ${HEADING_FONT_STACK}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(format(today, 'dd.MM.yyyy.'), dateBoxX + dateBoxW - 20, dateBoxY + 65);

  // 2. Patient & Clinical Overview Card (2 rows x 3 columns)
  let cursorY = 238;
  const OVERVIEW_H = 242;

  roundedRectPath(ctx, MARGIN_X, cursorY, CONTENT_W, OVERVIEW_H, 18);
  ctx.fillStyle = '#F2F6FA';
  ctx.fill();
  ctx.strokeStyle = '#D6E4F0';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Left Navy accent stripe inside overview card
  ctx.save();
  roundedRectPath(ctx, MARGIN_X, cursorY, CONTENT_W, OVERVIEW_H, 18);
  ctx.clip();
  ctx.fillStyle = '#003561';
  ctx.fillRect(MARGIN_X, cursorY, 8, OVERVIEW_H);
  ctx.restore();

  const innerPadX = 28;
  const innerPadY = 22;
  const tileGap = 16;
  const gridX = MARGIN_X + innerPadX;
  const gridW = CONTENT_W - innerPadX * 2;
  const tileW = (gridW - tileGap * 2) / 3;
  const tileH = (OVERVIEW_H - innerPadY * 2 - tileGap) / 2;

  const tiles: {
    label: string;
    value: string;
    tone: 'navy' | 'teal' | 'caution' | 'muted';
  }[] = [
    {
      label: copy.patientLabel,
      value: input.patientName?.trim() || '—',
      tone: 'navy',
    },
    {
      label: copy.lmpLabel,
      value: data.lmpFormatted,
      tone: 'navy',
    },
    {
      label: copy.papaLabel,
      value: data.papaFormatted ?? copy.notRecorded,
      tone: data.papaFormatted ? 'teal' : 'muted',
    },
    {
      label: copy.avgCycleLabel,
      value: data.avgCycleText,
      tone: 'navy',
    },
    {
      label: copy.avgPeriodLabel,
      value: data.avgPeriodText,
      tone: 'navy',
    },
    {
      label: copy.regularityLabel,
      value: data.regularityText,
      tone:
        data.regularityTone === 'good'
          ? 'teal'
          : data.regularityTone === 'caution'
          ? 'caution'
          : 'muted',
    },
  ];

  tiles.forEach((tile, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const tx = gridX + col * (tileW + tileGap);
    const ty = cursorY + innerPadY + row * (tileH + tileGap);

    roundedRectPath(ctx, tx, ty, tileW, tileH, 12);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#E1EBF4';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = `700 12.5px ${BODY_FONT_STACK}`;
    ctx.fillStyle = '#5A6C7D';
    ctx.fillText(truncateText(ctx, tile.label, tileW - 32), tx + 16, ty + 30);

    const valMaxW = tileW - 32;
    let valFontSize = 22;
    ctx.font = `700 ${valFontSize}px ${HEADING_FONT_STACK}`;
    while (valFontSize > 16 && ctx.measureText(tile.value).width > valMaxW) {
      valFontSize -= 1;
      ctx.font = `700 ${valFontSize}px ${HEADING_FONT_STACK}`;
    }

    ctx.fillStyle =
      tile.tone === 'teal'
        ? '#007A82'
        : tile.tone === 'caution'
        ? '#B45309'
        : tile.tone === 'muted'
        ? '#6B7B8C'
        : '#003561';
    ctx.fillText(truncateText(ctx, tile.value, valMaxW), tx + 16, ty + 68);
  });

  cursorY += OVERVIEW_H + 42;

  // 3. Last 6 Cycles Table Section
  roundedRectPath(ctx, MARGIN_X, cursorY - 24, 6, 30, 3);
  ctx.fillStyle = '#00A3AD';
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.font = `700 25px ${HEADING_FONT_STACK}`;
  ctx.fillStyle = '#003561';
  ctx.fillText(copy.cyclesHeading, MARGIN_X + 18, cursorY);

  // Subtle count pill on the right
  if (data.rows.length > 0) {
    const badgeText = copy.cyclesCountBadge(data.rows.length);
    ctx.font = `600 15px ${BODY_FONT_STACK}`;
    const badgeW = ctx.measureText(badgeText).width + 28;
    const badgeX = CANVAS_WIDTH - MARGIN_X - badgeW;
    roundedRectPath(ctx, badgeX, cursorY - 25, badgeW, 32, 16);
    ctx.fillStyle = '#EAF3F8';
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#003561';
    ctx.fillText(badgeText, badgeX + badgeW / 2, cursorY - 4);
  }

  cursorY += 20;

  const TABLE_HEADER_H = 54;
  const TABLE_ROW_H = 60;
  const rowCount = Math.max(1, data.rows.length);
  const tableTotalH = TABLE_HEADER_H + rowCount * TABLE_ROW_H;

  // Column x offsets (within MARGIN_X .. MARGIN_X + CONTENT_W)
  const colX = {
    idx: MARGIN_X + 22,
    start: MARGIN_X + 76,
    end: MARGIN_X + 332,
    bleed: MARGIN_X + 590,
    cycleLen: MARGIN_X + 836,
  };
  const colW = {
    start: 244,
    end: 244,
    bleed: 232,
    cycleLen: 242,
  };

  // Clipped rounded table frame
  ctx.save();
  roundedRectPath(ctx, MARGIN_X, cursorY, CONTENT_W, tableTotalH, 14);
  ctx.clip();

  // Header row background
  ctx.fillStyle = '#003561';
  ctx.fillRect(MARGIN_X, cursorY, CONTENT_W, TABLE_HEADER_H);

  ctx.textAlign = 'left';
  ctx.font = `700 16px ${BODY_FONT_STACK}`;
  ctx.fillStyle = '#FFFFFF';
  const headTextY = cursorY + 34;
  ctx.fillText(copy.colIndex, colX.idx, headTextY);
  ctx.fillText(truncateText(ctx, copy.colStart, colW.start), colX.start, headTextY);
  ctx.fillText(truncateText(ctx, copy.colEnd, colW.end), colX.end, headTextY);
  ctx.fillText(truncateText(ctx, copy.colBleed, colW.bleed), colX.bleed, headTextY);
  ctx.fillText(truncateText(ctx, copy.colCycleLen, colW.cycleLen), colX.cycleLen, headTextY);

  if (data.rows.length === 0) {
    const emptyY = cursorY + TABLE_HEADER_H;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(MARGIN_X, emptyY, CONTENT_W, TABLE_ROW_H);
    ctx.textAlign = 'center';
    ctx.font = `500 18px ${BODY_FONT_STACK}`;
    ctx.fillStyle = '#6B7B8C';
    ctx.fillText(copy.noCycles, MARGIN_X + CONTENT_W / 2, emptyY + 37);
  } else {
    data.rows.forEach((row, i) => {
      const ry = cursorY + TABLE_HEADER_H + i * TABLE_ROW_H;
      ctx.fillStyle = i % 2 === 0 ? '#FFFFFF' : '#F6F9FC';
      ctx.fillRect(MARGIN_X, ry, CONTENT_W, TABLE_ROW_H);

      if (i > 0) {
        ctx.strokeStyle = '#E3ECF4';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(MARGIN_X, ry);
        ctx.lineTo(MARGIN_X + CONTENT_W, ry);
        ctx.stroke();
      }

      const textY = ry + 37;
      ctx.textAlign = 'left';

      // Row number
      ctx.font = `600 17px ${BODY_FONT_STACK}`;
      ctx.fillStyle = '#6B7B8C';
      ctx.fillText(`${row.index}.`, colX.idx, textY);

      // Start date
      ctx.font = `700 18.5px ${BODY_FONT_STACK}`;
      ctx.fillStyle = '#003561';
      ctx.fillText(row.startFormatted, colX.start, textY);

      // End date
      if (row.isOngoing) {
        ctx.font = `700 17.5px ${BODY_FONT_STACK}`;
        ctx.fillStyle = '#007A82';
      } else {
        ctx.font = `500 18.5px ${BODY_FONT_STACK}`;
        ctx.fillStyle = '#1F2F3E';
      }
      ctx.fillText(truncateText(ctx, row.endFormatted, colW.end), colX.end, textY);

      // Bleeding duration
      ctx.font = `500 18px ${BODY_FONT_STACK}`;
      ctx.fillStyle = row.isOngoing ? '#007A82' : '#1F2F3E';
      ctx.fillText(truncateText(ctx, row.bleedFormatted, colW.bleed), colX.bleed, textY);

      // Cycle length
      if (row.cycleLengthTone === 'warning') {
        ctx.font = `700 17px ${BODY_FONT_STACK}`;
        ctx.fillStyle = '#C86D6D';
      } else if (row.cycleLengthTone === 'caution') {
        ctx.font = `700 18px ${BODY_FONT_STACK}`;
        ctx.fillStyle = '#B45309';
      } else if (row.cycleLengthTone === 'current') {
        ctx.font = `600 17.5px ${BODY_FONT_STACK}`;
        ctx.fillStyle = '#007A82';
      } else if (row.cycleLengthTone === 'muted') {
        ctx.font = `italic 500 16.5px ${BODY_FONT_STACK}`;
        ctx.fillStyle = '#6B7B8C';
      } else {
        ctx.font = `700 18.5px ${BODY_FONT_STACK}`;
        ctx.fillStyle = '#003561';
      }
      ctx.fillText(
        truncateText(ctx, row.cycleLengthFormatted, colW.cycleLen),
        colX.cycleLen,
        textY
      );
    });
  }
  ctx.restore();

  // Outer border of table
  roundedRectPath(ctx, MARGIN_X, cursorY, CONTENT_W, tableTotalH, 14);
  ctx.strokeStyle = '#CFDDE9';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  cursorY += tableTotalH;

  if (data.hasAnyEstimated) {
    cursorY += 24;
    ctx.textAlign = 'left';
    ctx.font = `500 14.5px ${BODY_FONT_STACK}`;
    ctx.fillStyle = '#5A6C7D';
    const noteLines = wrapTextLines(ctx, copy.estimatedNote, CONTENT_W, 2);
    noteLines.forEach((line, idx) => {
      ctx.fillText(line, MARGIN_X, cursorY + idx * 20);
    });
    cursorY += noteLines.length * 20;
  }

  cursorY += 46;

  // 4. Symptoms & Clinical Notes (Last 90 Days)
  const FOOTER_LINE_Y = 1618;
  const maxSectionBottom = FOOTER_LINE_Y - 34;

  roundedRectPath(ctx, MARGIN_X, cursorY - 24, 6, 30, 3);
  ctx.fillStyle = '#F2C94C';
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.font = `700 25px ${HEADING_FONT_STACK}`;
  ctx.fillStyle = '#003561';
  ctx.fillText(truncateText(ctx, copy.symptomsHeading, CONTENT_W - 24), MARGIN_X + 18, cursorY);

  cursorY += 20;

  // Pre-calculate symptoms card layout so box height adapts cleanly without ever crossing footer
  const cardPadX = 28;
  const cardPadY = 26;
  const innerRight = MARGIN_X + CONTENT_W - cardPadX;
  const innerStartX = MARGIN_X + cardPadX;
  const innerWidth = CONTENT_W - cardPadX * 2;

  const pillHeight = 44;
  const pillGapX = 14;
  const pillGapY = 14;

  interface PillPlacement {
    x: number;
    y: number;
    w: number;
    label: string;
    countText: string;
    countBadgeW: number;
  }

  const pills: PillPlacement[] = [];
  let relY = cardPadY;

  if (data.sortedSymptoms.length > 0) {
    relY += 26; // space for activeDaysSummary line
    relY += 16; // gap before pills

    let px = innerStartX;
    let py = relY;

    data.sortedSymptoms.forEach((item) => {
      ctx.font = `600 17.5px ${BODY_FONT_STACK}`;
      const labelW = ctx.measureText(item.label).width;
      const countText = `${item.count}×`;
      ctx.font = `700 15.5px ${BODY_FONT_STACK}`;
      const countW = Math.max(36, ctx.measureText(countText).width + 18);
      const pillW = Math.min(innerWidth, Math.ceil(18 + labelW + 14 + countW + 10));

      if (px > innerStartX && px + pillW > innerRight) {
        px = innerStartX;
        py += pillHeight + pillGapY;
      }

      pills.push({
        x: px,
        y: py,
        w: pillW,
        label: item.label,
        countText,
        countBadgeW: countW,
      });

      px += pillW + pillGapX;
    });

    relY = py + pillHeight;
  } else {
    relY += 28; // single no-symptoms line
  }

  const wrappedNotes: string[] = [];
  if (data.clinicalNotes.length > 0) {
    ctx.font = `500 16.5px ${BODY_FONT_STACK}`;
    data.clinicalNotes.forEach((note) => {
      const lines = wrapTextLines(ctx, `• ${note}`, innerWidth, 2);
      wrappedNotes.push(...lines);
    });
  }

  let notesBlockH = 0;
  if (wrappedNotes.length > 0) {
    notesBlockH = 22 + 26 + wrappedNotes.length * 24;
  }

  const desiredCardH = relY + notesBlockH + cardPadY;
  const availableCardH = Math.max(110, maxSectionBottom - cursorY);
  const cardH = Math.min(desiredCardH, availableCardH);

  // Draw symptoms card background
  roundedRectPath(ctx, MARGIN_X, cursorY, CONTENT_W, cardH, 16);
  ctx.fillStyle = '#FDF9EC';
  ctx.fill();
  ctx.strokeStyle = '#EFE0AF';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Left Gold accent bar inside symptoms card
  ctx.save();
  roundedRectPath(ctx, MARGIN_X, cursorY, CONTENT_W, cardH, 16);
  ctx.clip();
  ctx.fillStyle = '#F2C94C';
  ctx.fillRect(MARGIN_X, cursorY, 7, cardH);

  ctx.textAlign = 'left';

  if (data.sortedSymptoms.length > 0) {
    ctx.font = `600 16.5px ${BODY_FONT_STACK}`;
    ctx.fillStyle = '#4A5B6D';
    ctx.fillText(
      copy.activeDaysSummary(data.activeEventDays),
      innerStartX,
      cursorY + cardPadY + 14
    );

    pills.forEach((p) => {
      const pyAbs = cursorY + p.y;
      if (pyAbs + pillHeight > cursorY + cardH - 12) return;

      roundedRectPath(ctx, p.x, pyAbs, p.w, pillHeight, 22);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = '#E5D39B';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // Symptom label
      ctx.textAlign = 'left';
      ctx.font = `600 17.5px ${BODY_FONT_STACK}`;
      ctx.fillStyle = '#003561';
      const maxLabelW = p.w - p.countBadgeW - 36;
      ctx.fillText(truncateText(ctx, p.label, maxLabelW), p.x + 18, pyAbs + 28);

      // Frequency badge inside pill
      const badgeX = p.x + p.w - p.countBadgeW - 8;
      const badgeY = pyAbs + 7;
      roundedRectPath(ctx, badgeX, badgeY, p.countBadgeW, 30, 15);
      ctx.fillStyle = '#003561';
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.font = `700 15px ${BODY_FONT_STACK}`;
      ctx.fillStyle = '#F2C94C';
      ctx.fillText(p.countText, badgeX + p.countBadgeW / 2, badgeY + 20);
    });
  } else {
    ctx.font = `500 18px ${BODY_FONT_STACK}`;
    ctx.fillStyle = '#4A5B6D';
    ctx.fillText(copy.noSymptoms, innerStartX, cursorY + cardPadY + 20);
  }

  if (wrappedNotes.length > 0) {
    const notesStartY = cursorY + relY + 18;
    if (notesStartY + 34 < cursorY + cardH) {
      ctx.strokeStyle = '#EAD9A3';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(innerStartX, notesStartY);
      ctx.lineTo(innerRight, notesStartY);
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.font = `700 15.5px ${BODY_FONT_STACK}`;
      ctx.fillStyle = '#003561';
      ctx.fillText(copy.notesHeading, innerStartX, notesStartY + 26);

      ctx.font = `500 16px ${BODY_FONT_STACK}`;
      ctx.fillStyle = '#334155';
      wrappedNotes.forEach((line, idx) => {
        const ly = notesStartY + 52 + idx * 24;
        if (ly < cursorY + cardH - 10) {
          ctx.fillText(line, innerStartX, ly);
        }
      });
    }
  }
  ctx.restore();

  // 5. Discreet Footer (anchored near bottom of A4 page)
  ctx.strokeStyle = '#D6E4F0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(MARGIN_X, FOOTER_LINE_Y);
  ctx.lineTo(CANVAS_WIDTH - MARGIN_X, FOOTER_LINE_Y);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.font = `700 17px ${HEADING_FONT_STACK}`;
  ctx.fillStyle = '#003561';
  ctx.fillText(copy.footerPrimary, MARGIN_X, FOOTER_LINE_Y + 38);

  ctx.textAlign = 'right';
  ctx.font = `600 16px ${BODY_FONT_STACK}`;
  ctx.fillStyle = '#4A5B6D';
  ctx.fillText(copy.footerContact, CANVAS_WIDTH - MARGIN_X, FOOTER_LINE_Y + 38);

  ctx.textAlign = 'left';
  ctx.font = `400 14.5px ${BODY_FONT_STACK}`;
  ctx.fillStyle = '#6B7B8C';
  ctx.fillText(
    truncateText(ctx, copy.footerDisclaimer, CONTENT_W),
    MARGIN_X,
    FOOTER_LINE_Y + 70
  );

  // Encode Canvas -> JPEG -> PDF 1.4
  const jpegBytes = await canvasToJpegBytes(canvas);
  const fileName = buildCyclePdfFileName(today);
  const pdfBytes = wrapJpegInPdf14(jpegBytes, CANVAS_WIDTH, CANVAS_HEIGHT, {
    title: `Palm+ Cycle Report ${toBelgradeDateKey(today)}`,
    createdAt: new Date(),
  });

  // Free backing canvas memory immediately (important on iOS Safari)
  canvas.width = 0;
  canvas.height = 0;

  const pdfBuffer = pdfBytes.buffer.slice(
    pdfBytes.byteOffset,
    pdfBytes.byteOffset + pdfBytes.byteLength
  ) as ArrayBuffer;
  const blob = new Blob([pdfBuffer], { type: 'application/pdf' });
  const file = new File([blob], fileName, { type: 'application/pdf' });

  return { blob, file, fileName };
}

export function canSharePdfFile(file: File): boolean {
  if (typeof navigator === 'undefined') return false;
  if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') {
    return false;
  }
  try {
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

export function downloadPdfBlob(blob: Blob, fileName: string): void {
  if (typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Keep URL alive 60s so iOS Safari / Android PWA download sheets never abort mid-save
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
