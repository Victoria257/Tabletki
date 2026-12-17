import * as XLSX from 'xlsx';
import {
  formatEnglishUnit,
  getAppLanguage,
  getMealTimingLabel,
  pluralEn,
  tr,
} from '../i18n';
import {
  DoseLog,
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
  courseDayLabel: string; // e.g. '1/5 день прийому' (empty for 1-day/single dose)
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
  generatedAtLabel: string;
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

const EN_WEEKDAYS_FULL = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const COMPACT_FORM_UNITS_UK: Record<MedicationForm, string> = {
  tablet: 'табл.',
  capsule: 'капс.',
  syrup: 'мл',
  drops: 'крап.',
  powder: 'саше',
  spray: 'вприск.',
  ointment: 'нанес.',
  other: 'од.',
};

const COMPACT_FORM_UNITS_EN: Record<MedicationForm, string> = {
  tablet: 'tab.',
  capsule: 'cap.',
  syrup: 'ml',
  drops: 'drops',
  powder: 'sachet',
  spray: 'sprays',
  ointment: 'appl.',
  other: 'units',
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
  const isEn = getAppLanguage() === 'en';
  const numStr = Number.isInteger(amount)
    ? String(amount)
    : isEn
    ? String(Math.round(amount * 100) / 100)
    : String(Math.round(amount * 100) / 100).replace('.', ',');
  const unit =
    form === 'other' && customForm?.trim()
      ? isEn
        ? formatEnglishUnit(amount, customForm.trim())
        : customForm.trim()
      : isEn
      ? COMPACT_FORM_UNITS_EN[form] || 'units'
      : COMPACT_FORM_UNITS_UK[form] || 'од.';
  return `${numStr} ${unit}`;
}

function formatMissedLabel(missedCount: number): string {
  if (missedCount <= 0) return '';
  if (getAppLanguage() === 'en') {
    return `missed ${missedCount} ${pluralEn(missedCount, 'dose', 'doses')}`;
  }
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
  profileId: string;
  now?: Date;
}): MedicationReportData {
  const now = params.now || new Date();
  const rawFrom = params.fromDate <= params.toDate ? params.fromDate : params.toDate;
  const rawTo = params.fromDate <= params.toDate ? params.toDate : params.fromDate;

  const spanDays = Math.max(0, Math.min(365, diffDays(rawFrom, rawTo)));
  const clampedTo = addDays(rawFrom, spanDays);

  const resolvedProfileId =
    params.profiles.find((p) => p.id === params.profileId)?.id ||
    params.profiles[0]?.id ||
    params.profileId;

  const todayKey = getTodayKey();

  const courseStatsMap = new Map<
    string,
    {
      med: Medication;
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
      resolvedProfileId,
      now
    );

    if (daily.length === 0) continue;

    // Group daily doses by medication
    const byMed = new Map<
      string,
      {
        med: Medication;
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
          takenCount: 0,
          missedCount: 0,
        };
        courseStatsMap.set(item.medication.id, courseEntry);
      }

      let dayMed = byMed.get(item.medication.id);
      if (!dayMed) {
        dayMed = {
          med: item.medication,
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
        if (med.durationDays !== null && med.durationDays > 1 && dayNum >= 1) {
          const clampedDay = Math.min(dayNum, med.durationDays);
          courseDayLabel = tr(
            `${clampedDay}/${med.durationDays} день прийому`,
            `Day ${clampedDay}/${med.durationDays}`
          );
        } else if (med.durationDays === null && dayNum >= 1) {
          courseDayLabel = tr(`${dayNum} день прийому`, `Day ${dayNum}`);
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
            ? ` ${getMealTimingLabel(med.mealTiming).toLocaleLowerCase(getAppLanguage() === 'en' ? 'en' : 'uk')}`
            : '';
        const regimenText = tr(
          `${doseCompact} ${perDay}р/день${mealPart}`,
          `${doseCompact} ${perDay}x/day${mealPart}`
        );

        const missedLabel = formatMissedLabel(entry.missedCount);
        const sortedTaken = [...entry.takenTimes].sort((a, b) => a.localeCompare(b));
        const sortedUpcoming = [...entry.upcomingTimes].sort((a, b) => a.localeCompare(b));

        let timesLine = '';
        if (sortedTaken.length > 0 && sortedUpcoming.length > 0) {
          timesLine = tr(
            `${sortedTaken.join(', ')} (ще заплановано: ${sortedUpcoming.join(', ')})`,
            `${sortedTaken.join(', ')} (upcoming: ${sortedUpcoming.join(', ')})`
          );
        } else if (sortedTaken.length > 0) {
          timesLine = sortedTaken.join(', ');
        } else if (entry.missedCount > 0) {
          timesLine = tr('Не прийнято', 'Not taken');
        } else if (sortedUpcoming.length > 0) {
          timesLine = tr(
            `Заплановано: ${sortedUpcoming.join(', ')}`,
            `Scheduled: ${sortedUpcoming.join(', ')}`
          );
        } else {
          timesLine = '—';
        }

        return {
          medicationId: med.id,
          medName,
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
        return a.medName.localeCompare(b.medName, getAppLanguage() === 'en' ? 'en' : 'uk');
      });

    const dateObj = parseDateKey(dateKey);
    const dateLabel = formatFullDateDot(dateKey);
    const weekdayLabel =
      getAppLanguage() === 'en'
        ? EN_WEEKDAYS_FULL[dateObj.getDay()]
        : UK_WEEKDAYS_FULL[dateObj.getDay()];

    days.push({
      dateKey,
      dateLabel,
      weekdayLabel,
      headerText: `${dateLabel} (${weekdayLabel})`,
      medications: dayEntries,
    });
  }

  const courseSummaries: ReportCourseSummary[] = Array.from(courseStatsMap.values())
    .map(({ med, takenCount: cTaken, missedCount: cMissed }) => {
      const medName = med.strength ? `${med.name} ${med.strength}` : med.name;
      const dosageLabel = formatDosageUk(med.dosageAmount, med.form, undefined, med.customForm);
      const mealNote =
        med.mealTiming !== 'any' ? ` · ${getMealTimingLabel(med.mealTiming)}` : '';
      const scheduleLabel = `${med.scheduleTimes.join(', ')}${mealNote}`;

      let periodLabel = tr(`з ${formatFullDateDot(med.startDate)}`, `from ${formatFullDateDot(med.startDate)}`);
      if (med.durationDays === null) {
        periodLabel += tr(' · Постійно', ' · Ongoing');
      } else if (med.durationDays === 1) {
        periodLabel = tr(
          `${formatFullDateDot(med.startDate)} · Разово`,
          `${formatFullDateDot(med.startDate)} · Single day`
        );
      } else {
        const endDate = addDays(med.startDate, Math.max(0, med.durationDays - 1));
        periodLabel += ` — ${formatFullDateDot(endDate)}`;
      }

      let statusNote = tr('Активний', 'Active');
      if (isMedicationArchived(med, todayKey)) {
        statusNote = tr('Завершено', 'Completed');
      } else if (!med.active) {
        statusNote = tr('На паузі', 'Paused');
      }

      return {
        medicationId: med.id,
        medName,
        dosageLabel,
        scheduleLabel,
        periodLabel,
        statusNote,
        takenCount: cTaken,
        missedCount: cMissed,
        notes: med.notes?.trim() || '—',
      };
    })
    .sort((a, b) => a.medName.localeCompare(b.medName, getAppLanguage() === 'en' ? 'en' : 'uk'));

  const completedTotal = takenCount + missedCount;
  const adherencePercent =
    completedTotal > 0 ? Math.round((takenCount / completedTotal) * 100) : null;

  const generatedAtLabel = tr(
    `${formatFullDateDot(todayKey)} о ${getCurrentTimeHHMM(now)}`,
    `${formatFullDateDot(todayKey)} at ${getCurrentTimeHHMM(now)}`
  );

  return {
    fromDate: rawFrom,
    toDate: clampedTo,
    generatedAtLabel,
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
  const isEn = getAppLanguage() === 'en';
  const periodStr = `${formatFullDateDot(report.fromDate)} — ${formatFullDateDot(report.toDate)}`;
  const adherenceStr =
    report.adherencePercent !== null ? `${report.adherencePercent}%` : '—';

  // Sheet 1: Day-by-day doctor report without profile labels
  const dailyRows: (string | number)[][] = isEn
    ? [
        ['Medication Intake Report'],
        ['Period:', periodStr],
        ['Generated:', report.generatedAtLabel],
        [
          'Summary:',
          `Medications: ${report.totalCourses} · Taken: ${report.takenCount} · Missed: ${report.missedCount} · Adherence: ${adherenceStr}`,
        ],
        ['Note:', 'Actual intake times are shown'],
        [],
        ['Date / Medication', 'Regimen', 'Missed', 'Actual Intake Time'],
      ]
    : [
        ['Звіт про прийом ліків'],
        ['Період:', periodStr],
        ['Сформовано:', report.generatedAtLabel],
        [
          'Підсумок:',
          `Препаратів: ${report.totalCourses} · Прийнято: ${report.takenCount} · Пропущено: ${report.missedCount} · Дотримання: ${adherenceStr}`,
        ],
        ['Примітка:', 'Вказано фактичний час прийому ліків'],
        [],
        ['Дата / Препарат', 'Режим прийому', 'Пропуски', 'Фактичний час прийому'],
      ];

  if (report.days.length === 0) {
    dailyRows.push([
      tr(
        'За обраний період записів про прийом ліків не знайдено.',
        'No medication intake records found for the selected period.'
      ),
    ]);
  } else {
    report.days.forEach((day) => {
      dailyRows.push([day.headerText]);
      day.medications.forEach((med) => {
        dailyRows.push([
          `  ${med.titleLine}`,
          med.regimenText,
          med.missedLabel || '—',
          med.timesLine,
        ]);
      });
      dailyRows.push([]);
    });
  }

  const dailySheet = XLSX.utils.aoa_to_sheet(dailyRows);
  dailySheet['!cols'] = [{ wch: 42 }, { wch: 30 }, { wch: 24 }, { wch: 30 }];

  // Sheet 2: Compact courses reference without profile column
  const summaryRows: (string | number)[][] = [
    isEn
      ? [
          '#',
          'Medication',
          'Single Dose',
          'Regimen',
          'Course Period',
          'Status',
          'Taken',
          'Missed',
          'Notes',
        ]
      : [
          '№',
          'Препарат',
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
    { wch: 16 },
    { wch: 28 },
    { wch: 25 },
    { wch: 14 },
    { wch: 11 },
    { wch: 12 },
    { wch: 28 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, dailySheet, tr('Звіт по днях', 'Daily Log'));
  XLSX.utils.book_append_sheet(workbook, summarySheet, tr('Зведення по курсах', 'Courses Summary'));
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
  // Crisp A4 portrait @ ~150 DPI with 2-column layout
  const PAGE_W = 1240;
  const PAGE_H = 1754;
  const MARGIN = 58;
  const CONTENT_W = PAGE_W - MARGIN * 2;
  const COL_GAP = 32;
  const COL_W = Math.floor((CONTENT_W - COL_GAP) / 2);
  const FOOTER_TOP = PAGE_H - 72;
  const FONT_FAMILY =
    '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans", Arial, sans-serif';

  const pages: { canvas: HTMLCanvasElement; colStartY: number; usedTwoCols: boolean }[] = [];

  const createNewPage = (colStartY: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error(
        tr('Не вдалося ініціалізувати генератор PDF.', 'Failed to initialize PDF generator.')
      );
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    const pageMeta = { canvas, colStartY, usedTwoCols: false };
    pages.push(pageMeta);
    return { canvas, ctx, pageMeta };
  };

  let { ctx, pageMeta } = createNewPage(MARGIN + 136);
  let y = MARGIN;
  let colIdx = 0;

  // --- Top Full-Width Header on Page 1 (no profile printed) ---
  drawRoundedRect(ctx, MARGIN, y, CONTENT_W, 114, 18, '#0D7A72');
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 32px ${FONT_FAMILY}`;
  ctx.fillText(
    tr('Звіт про прийом ліків', 'Medication Intake Report'),
    MARGIN + 28,
    y + 46
  );

  ctx.fillStyle = '#D9F2EE';
  ctx.font = `500 18px ${FONT_FAMILY}`;
  const periodStr = tr(
    `Період: ${formatFullDateDot(report.fromDate)} — ${formatFullDateDot(report.toDate)}   ·   Препаратів: ${report.totalCourses}   ·   Прийнято: ${report.takenCount}   ·   Пропущено: ${report.missedCount}${
      report.adherencePercent !== null ? `   ·   Дотримання: ${report.adherencePercent}%` : ''
    }`,
    `Period: ${formatFullDateDot(report.fromDate)} — ${formatFullDateDot(report.toDate)}   ·   Meds: ${report.totalCourses}   ·   Taken: ${report.takenCount}   ·   Missed: ${report.missedCount}${
      report.adherencePercent !== null ? `   ·   Adherence: ${report.adherencePercent}%` : ''
    }`
  );
  ctx.fillText(periodStr, MARGIN + 28, y + 84);

  y = pageMeta.colStartY;

  const getColX = () => MARGIN + colIdx * (COL_W + COL_GAP);

  const advanceToNextColumnOrPage = (onNewSlot?: () => void) => {
    if (colIdx === 0) {
      colIdx = 1;
      pageMeta.usedTwoCols = true;
      y = pageMeta.colStartY;
    } else {
      ({ ctx, pageMeta } = createNewPage(MARGIN));
      colIdx = 0;
      y = pageMeta.colStartY;
    }
    if (onNewSlot) onNewSlot();
  };

  const ensureColSpace = (neededHeight: number, onMoved?: () => void) => {
    if (y + neededHeight > FOOTER_TOP) {
      advanceToNextColumnOrPage(onMoved);
    }
  };

  if (report.days.length === 0) {
    drawRoundedRect(ctx, MARGIN, y, CONTENT_W, 74, 14, '#F8FAFC', '#E2E8F0');
    ctx.fillStyle = '#64748B';
    ctx.font = `500 20px ${FONT_FAMILY}`;
    ctx.fillText(
      tr(
        'За обраний період записів про прийом ліків не знайдено.',
        'No medication intake records found for the selected period.'
      ),
      MARGIN + 24,
      y + 44
    );
  } else {
    const drawDayBanner = (headerText: string, continued = false) => {
      const colX = getColX();
      drawRoundedRect(ctx, colX, y, COL_W, 40, 10, '#E6F4F2');
      ctx.fillStyle = '#0D7A72';
      ctx.font = `700 18px ${FONT_FAMILY}`;
      ctx.fillText(
        continued ? `${headerText} (${tr('продовження', 'cont.')})` : headerText,
        colX + 14,
        y + 26
      );
      y += 48;
    };

    const measureMedBlock = (med: ReportDayMedicationEntry) => {
      ctx.font = `700 17px ${FONT_FAMILY}`;
      const titleLines = wrapTextLines(ctx, med.titleLine, COL_W - 18);

      ctx.font = `500 15.5px ${FONT_FAMILY}`;
      const regimenFull = med.missedLabel
        ? `${med.regimenText} (${med.missedLabel})`
        : med.regimenText;
      const regimenLines = wrapTextLines(ctx, regimenFull, COL_W - 32);

      ctx.font = `600 15.5px ${FONT_FAMILY}`;
      const timesLines = wrapTextLines(ctx, med.timesLine, COL_W - 18);

      const height =
        titleLines.length * 22 +
        regimenLines.length * 21 +
        timesLines.length * 21 +
        18;

      return { titleLines, regimenLines, timesLines, height };
    };

    for (const day of report.days) {
      const firstMedLayout =
        day.medications.length > 0 ? measureMedBlock(day.medications[0]) : null;
      const minNeededForDayStart = 48 + (firstMedLayout ? firstMedLayout.height : 40);

      ensureColSpace(minNeededForDayStart);
      drawDayBanner(day.headerText, false);

      day.medications.forEach((med, medIdx) => {
        const layout =
          medIdx === 0 && firstMedLayout ? firstMedLayout : measureMedBlock(med);

        ensureColSpace(layout.height + 6, () => drawDayBanner(day.headerText, true));

        const colX = getColX();

        // 1. Medication name + (X/Y день прийому)
        ctx.fillStyle = '#0F172A';
        ctx.font = `700 17px ${FONT_FAMILY}`;
        layout.titleLines.forEach((ln) => {
          ctx.fillText(ln, colX + 8, y + 17);
          y += 22;
        });

        // 2. Indented regimen + optional red missed count
        ctx.font = `500 15.5px ${FONT_FAMILY}`;
        if (med.missedLabel && layout.regimenLines.length === 1) {
          ctx.fillStyle = '#334155';
          ctx.fillText(med.regimenText, colX + 22, y + 16);
          const regW = ctx.measureText(med.regimenText).width;
          ctx.fillStyle = '#B91C1C';
          ctx.font = `600 15.5px ${FONT_FAMILY}`;
          ctx.fillText(` (${med.missedLabel})`, colX + 22 + regW, y + 16);
          y += 21;
        } else {
          ctx.fillStyle = '#334155';
          layout.regimenLines.forEach((ln) => {
            ctx.fillText(ln, colX + 22, y + 16);
            y += 21;
          });
        }

        // 3. Actual intake times
        ctx.font = `600 15.5px ${FONT_FAMILY}`;
        ctx.fillStyle =
          med.takenTimes.length > 0
            ? '#0D7A72'
            : med.missedCount > 0
            ? '#B91C1C'
            : '#64748B';
        layout.timesLines.forEach((ln) => {
          ctx.fillText(ln, colX + 8, y + 16);
          y += 21;
        });

        if (medIdx < day.medications.length - 1) {
          y += 6;
          ctx.strokeStyle = '#E2E8F0';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(colX + 8, y);
          ctx.lineTo(colX + COL_W - 8, y);
          ctx.stroke();
          y += 10;
        } else {
          y += 18;
        }
      });
    }
  }

  // --- Stamp Vertical Column Divider + Page Numbers + Assemble PDF ---
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const totalPages = pages.length;
  const dividerX = MARGIN + COL_W + Math.floor(COL_GAP / 2);

  pages.forEach((p, idx) => {
    const pageCtx = p.canvas.getContext('2d');
    if (pageCtx) {
      if (p.usedTwoCols) {
        pageCtx.strokeStyle = '#E2E8F0';
        pageCtx.lineWidth = 1.5;
        pageCtx.beginPath();
        pageCtx.moveTo(dividerX, p.colStartY);
        pageCtx.lineTo(dividerX, FOOTER_TOP - 12);
        pageCtx.stroke();
      }

      pageCtx.strokeStyle = '#E2E8F0';
      pageCtx.lineWidth = 1;
      pageCtx.beginPath();
      pageCtx.moveTo(MARGIN, PAGE_H - 52);
      pageCtx.lineTo(MARGIN + CONTENT_W, PAGE_H - 52);
      pageCtx.stroke();

      pageCtx.fillStyle = '#64748B';
      pageCtx.font = `400 14px ${FONT_FAMILY}`;
      pageCtx.fillText(
        tr(
          `Звіт про прийом ліків · ${formatFullDateDot(report.fromDate)} — ${formatFullDateDot(report.toDate)} · Вказано фактичний час прийому`,
          `Medication Intake Report · ${formatFullDateDot(report.fromDate)} — ${formatFullDateDot(report.toDate)} · Actual intake times`
        ),
        MARGIN,
        PAGE_H - 26
      );
      const pageNumLabel = tr(
        `Сторінка ${idx + 1} з ${totalPages}`,
        `Page ${idx + 1} of ${totalPages}`
      );
      const numWidth = pageCtx.measureText(pageNumLabel).width;
      pageCtx.fillText(pageNumLabel, MARGIN + CONTENT_W - numWidth, PAGE_H - 26);
    }

    if (idx > 0) doc.addPage();
    const imgData = p.canvas.toDataURL('image/jpeg', 0.92);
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
  return { shared: false, filename, location: tr('Завантаження (Downloads)', 'Downloads') };
}

export async function exportMedicationReport(params: {
  report: MedicationReportData;
  format: ReportFormat;
  mode: ReportDeliveryMode;
}): Promise<{ shared: boolean; filename: string; location?: string }> {
  const { report, format, mode } = params;
  const dateSuffix = `${report.fromDate}_${report.toDate}`;
  const title = tr(
    `Звіт про прийом ліків (${formatFullDateDot(report.fromDate)} — ${formatFullDateDot(report.toDate)})`,
    `Medication Intake Report (${formatFullDateDot(report.fromDate)} — ${formatFullDateDot(report.toDate)})`
  );

  if (format === 'excel') {
    const workbook = buildMedicationReportXlsxWorkbook(report);
    const out = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
    return deliverBinaryReport({
      bytes: new Uint8Array(out),
      filename: tr(`Таблетки-звіт-${dateSuffix}.xlsx`, `Tabletky-report-${dateSuffix}.xlsx`),
      mimeType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      title,
      mode,
    });
  }

  const pdfBytes = await buildMedicationReportPdfBytes(report);
  return deliverBinaryReport({
    bytes: pdfBytes,
    filename: tr(`Таблетки-звіт-${dateSuffix}.pdf`, `Tabletky-report-${dateSuffix}.pdf`),
    mimeType: 'application/pdf',
    title,
    mode,
  });
}
