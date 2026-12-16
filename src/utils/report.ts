import * as XLSX from 'xlsx';
import {
  DoseLog,
  MEAL_TIMING_LABELS,
  Medication,
  MedicationForm,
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
  formatDateKey,
  formatDosageUk,
  getCurrentTimeHHMM,
  getTodayKey,
  isMedicationArchived,
  parseDateKey,
  pluralUk,
} from './schedule';

export type ReportFormat = 'pdf' | 'excel';
export type ReportDeliveryMode = 'share' | 'save';

export interface ReportDayMedicationEntry {
  medicationId: string;
  medName: string;
  profileName: string;
  courseDayLabel: string; // e.g. '1/5 день прийому'
  titleLine: string; // e.g. 'Ібупрофен 400 мг (1/5 день прийому)'
  regimenText: string; // e.g. '1 табл. 3р/день після їжі'
  missedCount: number;
  missedLabel: string; // e.g. 'пропущено 1 прийом' or ''
  takenTimes: string[]; // actual intake HH:MM times
  upcomingTimes: string[]; // remaining planned times if today/future
  timesLine: string; // e.g. '08:05, 20:12' or 'Не прийнято'
  earliestTime: string;
}

export interface ReportDaySection {
  dateKey: string;
  dateLabel: string; // '01.01.2000'
  weekdayLabel: string; // 'понеділок'
  headerText: string; // '01.01.2000 (понеділок)'
  medications: ReportDayMedicationEntry[];
}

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
  days: ReportDaySection[];
  courseSummaries: ReportCourseSummary[];
}

const UK_WEEKDAYS_FULL = [
  'неділя',
  'понеділок',
  'вівторок',
  'середа',
  'четвер',
  "п'ятниця",
  'субота',
];

const COMPACT_FORM_UNITS: Record<MedicationForm, string> = {
  tablet: 'табл.',
  capsule: 'капс.',
  syrup: 'мл',
  drops: 'крап.',
  powder: 'саше',
  spray: 'вприск.',
  ointment: 'нанес.',
  other: 'од.',
};

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function formatCompactDose(
  amount: number,
  form: MedicationForm,
  customForm?: string
): string {
  const numStr = Number.isInteger(amount)
    ? String(amount)
    : String(Math.round(amount * 100) / 100).replace('.', ',');
  const unit =
    form === 'other' && customForm?.trim()
      ? customForm.trim()
      : COMPACT_FORM_UNITS[form] || 'од.';
  return `${numStr} ${unit}`;
}

function formatMissedLabel(missedCount: number): string {
  if (missedCount <= 0) return '';
  return `пропущено ${missedCount} ${pluralUk(missedCount, ['прийом', 'прийоми', 'прийомів'])}`;
}

function resolveActualTimeForDate(
  recordedAt: string | undefined,
  dateKey: string,
  fallbackScheduledTime: string
): string {
  if (recordedAt) {
    const recDate = new Date(recordedAt);
    if (!Number.isNaN(recDate.getTime()) && formatDateKey(recDate) === dateKey) {
      return getCurrentTimeHHMM(recDate);
    }
  }
  return fallbackScheduledTime;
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

  const spanDays = Math.max(0, Math.min(365, diffDays(rawFrom, rawTo)));
  const clampedTo = addDays(rawFrom, spanDays);

  const selectedProfile =
    params.profileFilterId === 'all'
      ? null
      : params.profiles.find((p) => p.id === params.profileFilterId) || null;

  const profileLabel = selectedProfile ? selectedProfile.name : 'Усі профілі';
  const multipleProfiles = params.profiles.length > 1 && params.profileFilterId === 'all';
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

  const days: ReportDaySection[] = [];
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

    if (daily.length === 0) continue;

    // Group daily doses by medication
    const byMed = new Map<
      string,
      {
        med: Medication;
        profileName: string;
        takenTimes: string[];
        upcomingTimes: string[];
        missedCount: number;
        totalSlots: number;
        earliestTime: string;
      }
    >();

    for (const item of daily) {
      let courseEntry = courseStatsMap.get(item.medication.id);
      if (!courseEntry) {
        courseEntry = {
          med: item.medication,
          profileName: item.profile.name,
          takenCount: 0,
          missedCount: 0,
        };
        courseStatsMap.set(item.medication.id, courseEntry);
      }

      let dayMed = byMed.get(item.medication.id);
      if (!dayMed) {
        dayMed = {
          med: item.medication,
          profileName: item.profile.name,
          takenTimes: [],
          upcomingTimes: [],
          missedCount: 0,
          totalSlots: 0,
          earliestTime: item.scheduledTime,
        };
        byMed.set(item.medication.id, dayMed);
      }

      dayMed.totalSlots += 1;
      if (item.scheduledTime < dayMed.earliestTime) {
        dayMed.earliestTime = item.scheduledTime;
      }

      if (item.state === 'taken') {
        const realTime = resolveActualTimeForDate(
          item.log?.recordedAt,
          dateKey,
          item.scheduledTime
        );
        dayMed.takenTimes.push(realTime);
        takenCount += 1;
        courseEntry.takenCount += 1;
      } else if (item.state === 'skipped' || item.state === 'overdue') {
        dayMed.missedCount += 1;
        missedCount += 1;
        courseEntry.missedCount += 1;
      } else {
        dayMed.upcomingTimes.push(item.scheduledTime);
        upcomingCount += 1;
      }
    }

    const dayEntries: ReportDayMedicationEntry[] = Array.from(byMed.values())
      .map((entry) => {
        const { med } = entry;
        const medName = med.strength ? `${med.name} ${med.strength}` : med.name;

        const dayNum = diffDays(med.startDate, dateKey) + 1;
        let courseDayLabel = '';
        if (med.durationDays !== null && dayNum >= 1) {
          const clampedDay = Math.min(dayNum, med.durationDays);
          courseDayLabel = `${clampedDay}/${med.durationDays} день прийому`;
        } else if (med.durationDays === null && dayNum >= 1) {
          courseDayLabel = `${dayNum} день прийому`;
        }

        const titleLine = courseDayLabel ? `${medName} (${courseDayLabel})` : medName;

        const doseCompact = formatCompactDose(med.dosageAmount, med.form, med.customForm);
        const perDay = Math.max(
          med.timesPerDay || 0,
          med.scheduleTimes.length,
          entry.totalSlots
        );
        const mealPart =
          med.mealTiming !== 'any'
            ? ` ${MEAL_TIMING_LABELS[med.mealTiming].toLocaleLowerCase('uk')}`
            : '';
        const regimenText = `${doseCompact} ${perDay}р/день${mealPart}`;

        const missedLabel = formatMissedLabel(entry.missedCount);
        const sortedTaken = [...entry.takenTimes].sort((a, b) => a.localeCompare(b));
        const sortedUpcoming = [...entry.upcomingTimes].sort((a, b) => a.localeCompare(b));

        let timesLine = '';
        if (sortedTaken.length > 0 && sortedUpcoming.length > 0) {
          timesLine = `${sortedTaken.join(', ')} (ще заплановано: ${sortedUpcoming.join(', ')})`;
        } else if (sortedTaken.length > 0) {
          timesLine = sortedTaken.join(', ');
        } else if (entry.missedCount > 0) {
          timesLine = 'Не прийнято';
        } else if (sortedUpcoming.length > 0) {
          timesLine = `Заплановано: ${sortedUpcoming.join(', ')}`;
        } else {
          timesLine = '—';
        }

        return {
          medicationId: med.id,
          medName,
          profileName: entry.profileName,
          courseDayLabel,
          titleLine,
          regimenText,
          missedCount: entry.missedCount,
          missedLabel,
          takenTimes: sortedTaken,
          upcomingTimes: sortedUpcoming,
          timesLine,
          earliestTime: entry.earliestTime,
        };
      })
      .sort((a, b) => {
        if (a.earliestTime !== b.earliestTime) {
          return a.earliestTime.localeCompare(b.earliestTime);
        }
        return a.medName.localeCompare(b.medName, 'uk');
      });

    const dateObj = parseDateKey(dateKey);
    const dateLabel = formatFullDateDot(dateKey);
    const weekdayLabel = UK_WEEKDAYS_FULL[dateObj.getDay()];

    days.push({
      dateKey,
      dateLabel,
      weekdayLabel,
      headerText: `${dateLabel} (${weekdayLabel})`,
      medications: dayEntries,
    });
  }

  const courseSummaries: ReportCourseSummary[] = Array.from(courseStatsMap.values())
    .map(({ med, profileName, takenCount: cTaken, missedCount: cMissed }) => {
      const medName = med.strength ? `${med.name} ${med.strength}` : med.name;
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
    multipleProfiles,
    totalCourses: courseSummaries.length,
    takenCount,
    missedCount,
    upcomingCount,
    adherencePercent,
    days,
    courseSummaries,
  };
}

export function buildMedicationReportXlsxWorkbook(
  report: MedicationReportData
): XLSX.WorkBook {
  const periodStr = `${formatFullDateDot(report.fromDate)} — ${formatFullDateDot(report.toDate)}`;
  const adherenceStr =
    report.adherencePercent !== null ? `${report.adherencePercent}%` : '—';

  // Sheet 1: Day-by-day doctor report matching the requested structure
  const dailyRows: (string | number)[][] = [
    ['Звіт про прийом ліків — Таблетки'],
    ['Період:', periodStr],
    ['Профіль:', report.profileLabel],
    ['Сформовано:', report.generatedAtLabel],
    [
      'Підсумок:',
      `Препаратів: ${report.totalCourses} · Прийнято: ${report.takenCount} · Пропущено: ${report.missedCount} · Дотримання: ${adherenceStr}`,
    ],
    ['Примітка:', 'Вказано фактичний час прийому ліків'],
    [],
  ];

  const headerRow = report.multipleProfiles
    ? ['Дата / Препарат', 'Профіль', 'Режим прийому', 'Пропуски', 'Фактичний час прийому']
    : ['Дата / Препарат', 'Режим прийому', 'Пропуски', 'Фактичний час прийому'];
  dailyRows.push(headerRow);

  if (report.days.length === 0) {
    dailyRows.push(['За обраний період записів про прийом ліків не знайдено.']);
  } else {
    report.days.forEach((day) => {
      dailyRows.push([day.headerText]);
      day.medications.forEach((med) => {
        if (report.multipleProfiles) {
          dailyRows.push([
            `  ${med.titleLine}`,
            med.profileName,
            med.regimenText,
            med.missedLabel || '—',
            med.timesLine,
          ]);
        } else {
          dailyRows.push([
            `  ${med.titleLine}`,
            med.regimenText,
            med.missedLabel || '—',
            med.timesLine,
          ]);
        }
      });
      dailyRows.push([]);
    });
  }

  const dailySheet = XLSX.utils.aoa_to_sheet(dailyRows);
  dailySheet['!cols'] = report.multipleProfiles
    ? [{ wch: 40 }, { wch: 15 }, { wch: 30 }, { wch: 24 }, { wch: 28 }]
    : [{ wch: 42 }, { wch: 30 }, { wch: 24 }, { wch: 30 }];

  // Sheet 2: Compact courses reference
  const summaryRows: (string | number)[][] = [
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
    { wch: 28 },
    { wch: 15 },
    { wch: 16 },
    { wch: 28 },
    { wch: 25 },
    { wch: 14 },
    { wch: 11 },
    { wch: 12 },
    { wch: 28 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, dailySheet, 'Звіт по днях');
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Зведення по курсах');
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
  const FOOTER_TOP = PAGE_H - 76;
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
  drawRoundedRect(ctx, MARGIN, y, CONTENT_W, 134, 20, '#0D7A72');
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 34px ${FONT_FAMILY}`;
  ctx.fillText('Звіт про прийом ліків', MARGIN + 30, y + 50);

  ctx.fillStyle = '#D9F2EE';
  ctx.font = `500 20px ${FONT_FAMILY}`;
  const periodStr = `Період: ${formatFullDateDot(report.fromDate)} — ${formatFullDateDot(report.toDate)}   ·   Профіль: ${report.profileLabel}`;
  ctx.fillText(periodStr, MARGIN + 30, y + 86);

  ctx.font = `400 16px ${FONT_FAMILY}`;
  ctx.fillStyle = '#BFEBE5';
  const summaryMeta = `Препаратів: ${report.totalCourses}  ·  Прийнято: ${report.takenCount}  ·  Пропущено: ${report.missedCount}${
    report.adherencePercent !== null ? `  ·  Дотримання: ${report.adherencePercent}%` : ''
  }  ·  Вказано фактичний час прийому`;
  ctx.fillText(summaryMeta, MARGIN + 30, y + 115);

  y += 162;

  if (report.days.length === 0) {
    drawRoundedRect(ctx, MARGIN, y, CONTENT_W, 74, 14, '#F8FAFC', '#E2E8F0');
    ctx.fillStyle = '#64748B';
    ctx.font = `500 20px ${FONT_FAMILY}`;
    ctx.fillText(
      'За обраний період записів про прийом ліків не знайдено.',
      MARGIN + 24,
      y + 44
    );
  } else {
    const drawDayBanner = (headerText: string, continued = false) => {
      drawRoundedRect(ctx, MARGIN, y, CONTENT_W, 46, 12, '#E6F4F2');
      ctx.fillStyle = '#0D7A72';
      ctx.font = `700 22px ${FONT_FAMILY}`;
      ctx.fillText(
        continued ? `${headerText} (продовження)` : headerText,
        MARGIN + 20,
        y + 30
      );
      y += 58;
    };

    for (const day of report.days) {
      // Ensure date banner + at least the first medication fit together
      ensureSpace(170);
      drawDayBanner(day.headerText, false);

      day.medications.forEach((med, medIdx) => {
        const titleWithProfile = report.multipleProfiles
          ? `${med.titleLine} · ${med.profileName}`
          : med.titleLine;

        ctx.font = `700 20px ${FONT_FAMILY}`;
        const titleLines = wrapTextLines(ctx, titleWithProfile, CONTENT_W - 24);

        const regimenFull = med.missedLabel
          ? `${med.regimenText}  (${med.missedLabel})`
          : med.regimenText;
        ctx.font = `500 18px ${FONT_FAMILY}`;
        const regimenLines = wrapTextLines(ctx, regimenFull, CONTENT_W - 44);

        ctx.font = `600 18px ${FONT_FAMILY}`;
        const timesLines = wrapTextLines(ctx, med.timesLine, CONTENT_W - 24);

        const blockHeight =
          titleLines.length * 26 +
          regimenLines.length * 24 +
          timesLines.length * 24 +
          26;

        ensureSpace(blockHeight + 8, () => drawDayBanner(day.headerText, true));

        // 1. Medication name + (X/Y день прийому)
        ctx.fillStyle = '#0F172A';
        ctx.font = `700 20px ${FONT_FAMILY}`;
        titleLines.forEach((ln) => {
          ctx.fillText(ln, MARGIN + 12, y + 20);
          y += 26;
        });

        // 2. Indented regimen line + optional red missed count
        if (med.missedLabel && regimenLines.length === 1) {
          ctx.font = `500 18px ${FONT_FAMILY}`;
          ctx.fillStyle = '#334155';
          ctx.fillText(med.regimenText, MARGIN + 34, y + 18);
          const regW = ctx.measureText(med.regimenText).width;
          ctx.fillStyle = '#B91C1C';
          ctx.font = `600 18px ${FONT_FAMILY}`;
          ctx.fillText(`  (${med.missedLabel})`, MARGIN + 34 + regW, y + 18);
          y += 24;
        } else {
          ctx.font = `500 18px ${FONT_FAMILY}`;
          ctx.fillStyle = med.missedLabel ? '#334155' : '#334155';
          regimenLines.forEach((ln) => {
            ctx.fillText(ln, MARGIN + 34, y + 18);
            y += 24;
          });
        }

        // 3. Actual intake times line
        ctx.font = `600 18px ${FONT_FAMILY}`;
        ctx.fillStyle =
          med.takenTimes.length > 0
            ? '#0D7A72'
            : med.missedCount > 0
            ? '#B91C1C'
            : '#64748B';
        timesLines.forEach((ln) => {
          ctx.fillText(ln, MARGIN + 12, y + 18);
          y += 24;
        });

        // Subtle divider between medications within the same day
        if (medIdx < day.medications.length - 1) {
          y += 8;
          ctx.strokeStyle = '#E2E8F0';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(MARGIN + 12, y);
          ctx.lineTo(MARGIN + CONTENT_W - 12, y);
          ctx.stroke();
          y += 12;
        } else {
          y += 22;
        }
      });
    }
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
        `Таблетки · Звіт за ${formatFullDateDot(report.fromDate)} — ${formatFullDateDot(report.toDate)} · Сформовано ${report.generatedAtLabel}`,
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
