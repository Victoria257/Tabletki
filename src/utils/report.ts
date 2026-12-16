import * as XLSX from 'xlsx';
import {
  DoseLog,
  MEAL_TIMING_LABELS,
  Medication,
  Profile,
} from '../types/medication';
import { formatFullDateDot } from './cabinet';
import {
  isNativeAndroidApp,
  saveNativeBackupFile,
  shareNativeFile,
} from './nativeNotifications';
import {
  addDays,
  buildDailyDoses,
  diffDays,
  formatDosageUk,
  getCurrentTimeHHMM,
  getTodayKey,
  isMedicationArchived,
} from './schedule';

export type ReportFormat = 'pdf' | 'excel';
export type ReportDeliveryMode = 'share' | 'save';

export interface ReportCourseSummary {
  medicationId: string;
  medName: string;
  profileName: string;
  dosageLabel: string;
  scheduleLabel: string;
  periodLabel: string;
  statusNote: string;
  takenCount: number;
  missedCount: number;
  notes: string;
}

export interface ReportDoseRow {
  dateKey: string;
  dateLabel: string;
  scheduledTime: string;
  medName: string;
  profileName: string;
  dosage: string;
  mealTiming: string;
  statusKind: 'taken' | 'skipped' | 'overdue' | 'upcoming';
  statusLabel: string;
  actualTime: string;
}

export interface MedicationReportData {
  fromDate: string;
  toDate: string;
  profileLabel: string;
  generatedAtLabel: string;
  multipleProfiles: boolean;
  totalCourses: number;
  takenCount: number;
  missedCount: number;
  upcomingCount: number;
  adherencePercent: number | null;
  courseSummaries: ReportCourseSummary[];
  doseRows: ReportDoseRow[];
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function formatActualTime(recordedAt?: string): string {
  if (!recordedAt) return '—';
  const d = new Date(recordedAt);
  if (Number.isNaN(d.getTime())) return '—';
  return getCurrentTimeHHMM(d);
}

export function buildMedicationReportData(params: {
  medications: Medication[];
  profiles: Profile[];
  logs: Record<string, DoseLog>;
  fromDate: string;
  toDate: string;
  profileFilterId: string | 'all';
  now?: Date;
}): MedicationReportData {
  const now = params.now || new Date();
  const rawFrom = params.fromDate <= params.toDate ? params.fromDate : params.toDate;
  const rawTo = params.fromDate <= params.toDate ? params.toDate : params.fromDate;

  // Guard against overly huge ranges (cap at 366 days)
  const spanDays = Math.max(0, Math.min(365, diffDays(rawFrom, rawTo)));
  const clampedTo = addDays(rawFrom, spanDays);

  const selectedProfile =
    params.profileFilterId === 'all'
      ? null
      : params.profiles.find((p) => p.id === params.profileFilterId) || null;

  const profileLabel = selectedProfile ? selectedProfile.name : 'Усі профілі';
  const todayKey = getTodayKey();

  const courseStatsMap = new Map<
    string,
    {
      med: Medication;
      profileName: string;
      takenCount: number;
      missedCount: number;
    }
  >();

  const doseRows: ReportDoseRow[] = [];
  let takenCount = 0;
  let missedCount = 0;
  let upcomingCount = 0;

  for (let offset = 0; offset <= spanDays; offset++) {
    const dateKey = addDays(rawFrom, offset);
    const daily = buildDailyDoses(
      params.medications,
      params.profiles,
      params.logs,
      dateKey,
      params.profileFilterId,
      now
    );

    for (const item of daily) {
      const medDisplayName = item.medication.strength
        ? `${item.medication.name} (${item.medication.strength})`
        : item.medication.name;
      const dosage = formatDosageUk(
        item.medication.dosageAmount,
        item.medication.form,
        undefined,
        item.medication.customForm
      );

      let entry = courseStatsMap.get(item.medication.id);
      if (!entry) {
        entry = {
          med: item.medication,
          profileName: item.profile.name,
          takenCount: 0,
          missedCount: 0,
        };
        courseStatsMap.set(item.medication.id, entry);
      }

      let statusKind: ReportDoseRow['statusKind'] = 'upcoming';
      let statusLabel = 'Заплановано';
      let actualTime = '—';

      if (item.state === 'taken') {
        statusKind = 'taken';
        statusLabel = 'Прийнято';
        actualTime = formatActualTime(item.log?.recordedAt);
        takenCount += 1;
        entry.takenCount += 1;
      } else if (item.state === 'skipped') {
        statusKind = 'skipped';
        statusLabel = 'Пропущено';
        missedCount += 1;
        entry.missedCount += 1;
      } else if (item.state === 'overdue') {
        statusKind = 'overdue';
        statusLabel = 'Не відмічено';
        missedCount += 1;
        entry.missedCount += 1;
      } else {
        statusKind = 'upcoming';
        statusLabel = 'Заплановано';
        upcomingCount += 1;
      }

      doseRows.push({
        dateKey,
        dateLabel: formatFullDateDot(dateKey),
        scheduledTime: item.scheduledTime,
        medName: medDisplayName,
        profileName: item.profile.name,
        dosage,
        mealTiming:
          item.medication.mealTiming !== 'any'
            ? MEAL_TIMING_LABELS[item.medication.mealTiming]
            : 'Незалежно від їжі',
        statusKind,
        statusLabel,
        actualTime,
      });
    }
  }

  const courseSummaries: ReportCourseSummary[] = Array.from(courseStatsMap.values())
    .map(({ med, profileName, takenCount: cTaken, missedCount: cMissed }) => {
      const medName = med.strength ? `${med.name} (${med.strength})` : med.name;
      const dosageLabel = formatDosageUk(med.dosageAmount, med.form, undefined, med.customForm);
      const mealNote =
        med.mealTiming !== 'any' ? ` · ${MEAL_TIMING_LABELS[med.mealTiming]}` : '';
      const scheduleLabel = `${med.scheduleTimes.join(', ')}${mealNote}`;

      let periodLabel = `з ${formatFullDateDot(med.startDate)}`;
      if (med.durationDays === null) {
        periodLabel += ' · Постійно';
      } else {
        const endDate = addDays(med.startDate, Math.max(0, med.durationDays - 1));
        periodLabel += ` — ${formatFullDateDot(endDate)}`;
      }

      let statusNote = 'Активний';
      if (isMedicationArchived(med, todayKey)) {
        statusNote = 'Завершено';
      } else if (!med.active) {
        statusNote = 'На паузі';
      }

      return {
        medicationId: med.id,
        medName,
        profileName,
        dosageLabel,
        scheduleLabel,
        periodLabel,
        statusNote,
        takenCount: cTaken,
        missedCount: cMissed,
        notes: med.notes?.trim() || '—',
      };
    })
    .sort((a, b) => a.medName.localeCompare(b.medName, 'uk'));

  const completedTotal = takenCount + missedCount;
  const adherencePercent =
    completedTotal > 0 ? Math.round((takenCount / completedTotal) * 100) : null;

  const generatedAtLabel = `${formatFullDateDot(todayKey)} о ${getCurrentTimeHHMM(now)}`;

  return {
    fromDate: rawFrom,
    toDate: clampedTo,
    profileLabel,
    generatedAtLabel,
    multipleProfiles: params.profiles.length > 1 && params.profileFilterId === 'all',
    totalCourses: courseSummaries.length,
    takenCount,
    missedCount,
    upcomingCount,
    adherencePercent,
    courseSummaries,
    doseRows,
  };
}

export function buildMedicationReportXlsxWorkbook(
  report: MedicationReportData
): XLSX.WorkBook {
  const periodStr = `${formatFullDateDot(report.fromDate)} — ${formatFullDateDot(report.toDate)}`;
  const adherenceStr =
    report.adherencePercent !== null ? `${report.adherencePercent}%` : '—';

  const summaryRows: (string | number)[][] = [
    ['Звіт про прийом ліків — Таблетки'],
    ['Період:', periodStr],
    ['Профіль:', report.profileLabel],
    ['Сформовано:', report.generatedAtLabel],
    [
      'Підсумок:',
      `Курсів: ${report.totalCourses} · Прийнято: ${report.takenCount} · Пропущено/не відмічено: ${report.missedCount} · Дотримання: ${adherenceStr}`,
    ],
    [],
    [
      '№',
      'Препарат',
      'Профіль',
      'Разова доза',
      'Режим прийому',
      'Період курсу',
      'Статус курсу',
      'Прийнято',
      'Пропущено',
      'Примітка',
    ],
  ];

  report.courseSummaries.forEach((c, idx) => {
    summaryRows.push([
      idx + 1,
      c.medName,
      c.profileName,
      c.dosageLabel,
      c.scheduleLabel,
      c.periodLabel,
      c.statusNote,
      c.takenCount,
      c.missedCount,
      c.notes,
    ]);
  });

  const summarySheet = XLSX.utils.aoa_to_sheet(summaryRows);
  summarySheet['!cols'] = [
    { wch: 5 },
    { wch: 26 },
    { wch: 15 },
    { wch: 16 },
    { wch: 28 },
    { wch: 25 },
    { wch: 14 },
    { wch: 11 },
    { wch: 12 },
    { wch: 28 },
  ];

  const journalRows: (string | number)[][] = [
    [
      'Дата',
      'Час за планом',
      'Препарат',
      'Профіль',
      'Дозування',
      'Відносно їжі',
      'Статус',
      'Фактичний час',
    ],
  ];

  report.doseRows.forEach((row) => {
    journalRows.push([
      row.dateLabel,
      row.scheduledTime,
      row.medName,
      row.profileName,
      row.dosage,
      row.mealTiming,
      row.statusLabel,
      row.actualTime,
    ]);
  });

  const journalSheet = XLSX.utils.aoa_to_sheet(journalRows);
  journalSheet['!cols'] = [
    { wch: 13 },
    { wch: 14 },
    { wch: 28 },
    { wch: 15 },
    { wch: 16 },
    { wch: 20 },
    { wch: 16 },
    { wch: 15 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Зведення по ліках');
  XLSX.utils.book_append_sheet(workbook, journalSheet, 'Журнал прийомів');
  return workbook;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return ['—'];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  stroke?: string
) {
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
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

export async function buildMedicationReportPdfBytes(
  report: MedicationReportData
): Promise<Uint8Array> {
  // Crisp A4 portrait @ ~150 DPI
  const PAGE_W = 1240;
  const PAGE_H = 1754;
  const MARGIN = 68;
  const CONTENT_W = PAGE_W - MARGIN * 2;
  const FOOTER_TOP = PAGE_H - 72;
  const FONT_FAMILY =
    '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans", Arial, sans-serif';

  const pages: HTMLCanvasElement[] = [];

  const createNewPage = () => {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Не вдалося ініціалізувати генератор PDF.');
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    pages.push(canvas);
    return { canvas, ctx };
  };

  let { ctx } = createNewPage();
  let y = MARGIN;

  const ensureSpace = (neededHeight: number, onNewPage?: () => void) => {
    if (y + neededHeight > FOOTER_TOP) {
      ({ ctx } = createNewPage());
      y = MARGIN;
      if (onNewPage) onNewPage();
    }
  };

  // --- Top Brand Header ---
  drawRoundedRect(ctx, MARGIN, y, CONTENT_W, 138, 20, '#0D7A72');
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 34px ${FONT_FAMILY}`;
  ctx.fillText('Звіт про прийом ліків', MARGIN + 30, y + 52);

  ctx.fillStyle = '#D9F2EE';
  ctx.font = `500 20px ${FONT_FAMILY}`;
  const periodStr = `Період: ${formatFullDateDot(report.fromDate)} — ${formatFullDateDot(report.toDate)}   ·   Профіль: ${report.profileLabel}`;
  ctx.fillText(periodStr, MARGIN + 30, y + 88);

  ctx.font = `400 17px ${FONT_FAMILY}`;
  ctx.fillStyle = '#BFEBE5';
  ctx.fillText(`Сформовано у додатку «Таблетки» · ${report.generatedAtLabel}`, MARGIN + 30, y + 118);

  y += 162;

  // --- 4 KPI Summary Cards ---
  const gap = 16;
  const cardW = (CONTENT_W - gap * 3) / 4;
  const kpis = [
    { label: 'Препаратів у звіті', value: String(report.totalCourses), color: '#0F172A' },
    { label: 'Прийнято доз', value: String(report.takenCount), color: '#15803D' },
    { label: 'Пропущено / не відмічено', value: String(report.missedCount), color: '#B91C1C' },
    {
      label: 'Дотримання режиму',
      value: report.adherencePercent !== null ? `${report.adherencePercent}%` : '—',
      color: '#0D7A72',
    },
  ];

  kpis.forEach((kpi, idx) => {
    const cx = MARGIN + idx * (cardW + gap);
    drawRoundedRect(ctx, cx, y, cardW, 92, 14, '#F8FAFC', '#E2E8F0');
    ctx.fillStyle = '#64748B';
    ctx.font = `600 16px ${FONT_FAMILY}`;
    ctx.fillText(kpi.label, cx + 18, y + 32);
    ctx.fillStyle = kpi.color;
    ctx.font = `700 32px ${FONT_FAMILY}`;
    ctx.fillText(kpi.value, cx + 18, y + 72);
  });

  y += 120;

  // --- Section 1: Courses Summary Table ---
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 24px ${FONT_FAMILY}`;
  ctx.fillText('1. Зведення по призначених препаратах', MARGIN, y);
  y += 18;

  const courseCols = [
    { title: 'Препарат', width: 280 },
    { title: 'Профіль', width: 130 },
    { title: 'Доза та режим', width: 295 },
    { title: 'Період курсу', width: 230 },
    { title: 'Прийом / Пропуск', width: 169 },
  ];

  const drawCoursesHeader = () => {
    drawRoundedRect(ctx, MARGIN, y, CONTENT_W, 40, 8, '#E6F4F2');
    ctx.fillStyle = '#0D7A72';
    ctx.font = `700 16px ${FONT_FAMILY}`;
    let cx = MARGIN + 12;
    for (const col of courseCols) {
      ctx.fillText(col.title, cx, y + 26);
      cx += col.width;
    }
    y += 44;
  };

  drawCoursesHeader();

  if (report.courseSummaries.length === 0) {
    drawRoundedRect(ctx, MARGIN, y, CONTENT_W, 54, 10, '#F8FAFC', '#E2E8F0');
    ctx.fillStyle = '#64748B';
    ctx.font = `500 17px ${FONT_FAMILY}`;
    ctx.fillText('За обраний період записів про прийом ліків не знайдено.', MARGIN + 18, y + 34);
    y += 74;
  } else {
    report.courseSummaries.forEach((course, rowIdx) => {
      ctx.font = `600 16px ${FONT_FAMILY}`;
      const nameLines = wrapTextLines(ctx, course.medName, courseCols[0].width - 18);
      ctx.font = `400 15px ${FONT_FAMILY}`;
      const profileLines = wrapTextLines(ctx, course.profileName, courseCols[1].width - 16);
      const schedLines = wrapTextLines(
        ctx,
        `${course.dosageLabel} · ${course.scheduleLabel}`,
        courseCols[2].width - 18
      );
      const periodLines = wrapTextLines(
        ctx,
        `${course.periodLabel} (${course.statusNote})`,
        courseCols[3].width - 18
      );
      const maxLines = Math.max(
        nameLines.length,
        profileLines.length,
        schedLines.length,
        periodLines.length
      );
      const rowH = Math.max(46, maxLines * 22 + 20);

      ensureSpace(rowH + 6, drawCoursesHeader);

      if (rowIdx % 2 === 1) {
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(MARGIN, y, CONTENT_W, rowH);
      }

      let cx = MARGIN + 12;

      ctx.fillStyle = '#0F172A';
      ctx.font = `600 16px ${FONT_FAMILY}`;
      nameLines.forEach((ln, idx) => ctx.fillText(ln, cx, y + 24 + idx * 22));
      cx += courseCols[0].width;

      ctx.fillStyle = '#334155';
      ctx.font = `500 15px ${FONT_FAMILY}`;
      profileLines.forEach((ln, idx) => ctx.fillText(ln, cx, y + 24 + idx * 22));
      cx += courseCols[1].width;

      ctx.fillStyle = '#334155';
      ctx.font = `400 15px ${FONT_FAMILY}`;
      schedLines.forEach((ln, idx) => ctx.fillText(ln, cx, y + 24 + idx * 22));
      cx += courseCols[2].width;

      periodLines.forEach((ln, idx) => ctx.fillText(ln, cx, y + 24 + idx * 22));
      cx += courseCols[3].width;

      ctx.font = `700 16px ${FONT_FAMILY}`;
      ctx.fillStyle = '#15803D';
      ctx.fillText(`+${course.takenCount}`, cx, y + 26);
      ctx.fillStyle = '#94A3B8';
      ctx.fillText('/', cx + 44, y + 26);
      ctx.fillStyle = course.missedCount > 0 ? '#B91C1C' : '#64748B';
      ctx.fillText(`−${course.missedCount}`, cx + 62, y + 26);

      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(MARGIN, y + rowH);
      ctx.lineTo(MARGIN + CONTENT_W, y + rowH);
      ctx.stroke();

      y += rowH;
    });
    y += 30;
  }

  // --- Section 2: Chronological Dose Log ---
  ensureSpace(120);
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 24px ${FONT_FAMILY}`;
  ctx.fillText('2. Щоденний журнал прийомів', MARGIN, y);
  y += 18;

  const logCols = [
    { title: 'Дата', width: 122 },
    { title: 'План', width: 82 },
    { title: 'Препарат', width: 315 },
    { title: 'Профіль', width: 135 },
    { title: 'Дозування', width: 185 },
    { title: 'Статус', width: 165 },
    { title: 'Факт', width: 100 },
  ];

  const drawJournalHeader = () => {
    drawRoundedRect(ctx, MARGIN, y, CONTENT_W, 40, 8, '#E6F4F2');
    ctx.fillStyle = '#0D7A72';
    ctx.font = `700 16px ${FONT_FAMILY}`;
    let cx = MARGIN + 12;
    for (const col of logCols) {
      ctx.fillText(col.title, cx, y + 26);
      cx += col.width;
    }
    y += 44;
  };

  drawJournalHeader();

  if (report.doseRows.length === 0) {
    drawRoundedRect(ctx, MARGIN, y, CONTENT_W, 54, 10, '#F8FAFC', '#E2E8F0');
    ctx.fillStyle = '#64748B';
    ctx.font = `500 17px ${FONT_FAMILY}`;
    ctx.fillText('Журнал прийомів за обраний діапазон дат порожній.', MARGIN + 18, y + 34);
    y += 64;
  } else {
    report.doseRows.forEach((row, rowIdx) => {
      ctx.font = `600 15px ${FONT_FAMILY}`;
      const medLines = wrapTextLines(ctx, row.medName, logCols[2].width - 16);
      ctx.font = `400 15px ${FONT_FAMILY}`;
      const profLines = wrapTextLines(ctx, row.profileName, logCols[3].width - 14);
      const doseLines = wrapTextLines(ctx, row.dosage, logCols[4].width - 14);
      const maxLines = Math.max(medLines.length, profLines.length, doseLines.length);
      const rowH = Math.max(38, maxLines * 20 + 16);

      ensureSpace(rowH + 4, drawJournalHeader);

      if (rowIdx % 2 === 1) {
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(MARGIN, y, CONTENT_W, rowH);
      }

      let cx = MARGIN + 12;
      ctx.fillStyle = '#334155';
      ctx.font = `500 15px ${FONT_FAMILY}`;
      ctx.fillText(row.dateLabel, cx, y + 23);
      cx += logCols[0].width;

      ctx.fillStyle = '#0F172A';
      ctx.font = `700 15px ${FONT_FAMILY}`;
      ctx.fillText(row.scheduledTime, cx, y + 23);
      cx += logCols[1].width;

      ctx.font = `600 15px ${FONT_FAMILY}`;
      medLines.forEach((ln, idx) => ctx.fillText(ln, cx, y + 23 + idx * 20));
      cx += logCols[2].width;

      ctx.fillStyle = '#475569';
      ctx.font = `400 15px ${FONT_FAMILY}`;
      profLines.forEach((ln, idx) => ctx.fillText(ln, cx, y + 23 + idx * 20));
      cx += logCols[3].width;

      doseLines.forEach((ln, idx) => ctx.fillText(ln, cx, y + 23 + idx * 20));
      cx += logCols[4].width;

      ctx.font = `700 15px ${FONT_FAMILY}`;
      ctx.fillStyle =
        row.statusKind === 'taken'
          ? '#15803D'
          : row.statusKind === 'skipped' || row.statusKind === 'overdue'
          ? '#B91C1C'
          : '#64748B';
      ctx.fillText(row.statusLabel, cx, y + 23);
      cx += logCols[5].width;

      ctx.fillStyle = '#334155';
      ctx.font = `500 15px ${FONT_FAMILY}`;
      ctx.fillText(row.actualTime, cx, y + 23);

      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(MARGIN, y + rowH);
      ctx.lineTo(MARGIN + CONTENT_W, y + rowH);
      ctx.stroke();

      y += rowH;
    });
  }

  // --- Stamp Page Numbers + Assemble PDF ---
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const totalPages = pages.length;

  pages.forEach((canvas, idx) => {
    const pageCtx = canvas.getContext('2d');
    if (pageCtx) {
      pageCtx.strokeStyle = '#E2E8F0';
      pageCtx.lineWidth = 1;
      pageCtx.beginPath();
      pageCtx.moveTo(MARGIN, PAGE_H - 54);
      pageCtx.lineTo(MARGIN + CONTENT_W, PAGE_H - 54);
      pageCtx.stroke();

      pageCtx.fillStyle = '#64748B';
      pageCtx.font = `400 15px ${FONT_FAMILY}`;
      pageCtx.fillText(
        `Звіт сформовано у додатку «Таблетки» (${formatFullDateDot(report.fromDate)} — ${formatFullDateDot(report.toDate)})`,
        MARGIN,
        PAGE_H - 28
      );
      const pageNumLabel = `Сторінка ${idx + 1} з ${totalPages}`;
      const numWidth = pageCtx.measureText(pageNumLabel).width;
      pageCtx.fillText(pageNumLabel, MARGIN + CONTENT_W - numWidth, PAGE_H - 28);
    }

    if (idx > 0) doc.addPage();
    const imgData = canvas.toDataURL('image/jpeg', 0.92);
    doc.addImage(imgData, 'JPEG', 0, 0, 210, 297);
  });

  const arrayBuffer = doc.output('arraybuffer');
  return new Uint8Array(arrayBuffer);
}

async function deliverBinaryReport(params: {
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
  title: string;
  mode: ReportDeliveryMode;
}): Promise<{ shared: boolean; filename: string; location?: string }> {
  const { bytes, filename, mimeType, title, mode } = params;

  if (isNativeAndroidApp()) {
    const base64Data = uint8ArrayToBase64(bytes);
    if (mode === 'share') {
      const ok = await shareNativeFile({
        title,
        filename,
        content: base64Data,
        mimeType,
        isBase64: true,
      });
      if (ok) {
        return { shared: true, filename };
      }
    }
    const saved = await saveNativeBackupFile(filename, base64Data, mimeType, true);
    return { shared: false, filename: saved.filename, location: saved.location };
  }

  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: mimeType });

  if (mode === 'share' && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([blob], filename, { type: mimeType });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({ title, files: [file] });
        return { shared: true, filename };
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return { shared: true, filename };
      }
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return { shared: false, filename, location: 'Завантаження (Downloads)' };
}

export async function exportMedicationReport(params: {
  report: MedicationReportData;
  format: ReportFormat;
  mode: ReportDeliveryMode;
}): Promise<{ shared: boolean; filename: string; location?: string }> {
  const { report, format, mode } = params;
  const dateSuffix = `${report.fromDate}_${report.toDate}`;
  const title = `Звіт про прийом ліків (${formatFullDateDot(report.fromDate)} — ${formatFullDateDot(report.toDate)})`;

  if (format === 'excel') {
    const workbook = buildMedicationReportXlsxWorkbook(report);
    const out = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
    return deliverBinaryReport({
      bytes: new Uint8Array(out),
      filename: `Таблетки-звіт-${dateSuffix}.xlsx`,
      mimeType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      title,
      mode,
    });
  }

  const pdfBytes = await buildMedicationReportPdfBytes(report);
  return deliverBinaryReport({
    bytes: pdfBytes,
    filename: `Таблетки-звіт-${dateSuffix}.pdf`,
    mimeType: 'application/pdf',
    title,
    mode,
  });
}
