import {
  DoseLog,
  MEDICATION_FORMS,
  MEAL_TIMING_LABELS,
  Medication,
  MedicationForm,
  Profile,
} from '../types/medication';

export function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDays(dateKey: string, delta: number): string {
  const d = parseDateKey(dateKey);
  d.setDate(d.getDate() + delta);
  return formatDateKey(d);
}

export function diffDays(fromKey: string, toKey: string): number {
  const a = parseDateKey(fromKey);
  const b = parseDateKey(toKey);
  a.setHours(0, 0, 0, 0);
  b.setHours(0, 0, 0, 0);
  return Math.round((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24));
}

export function getTodayKey(): string {
  return formatDateKey(new Date());
}

export function getCurrentTimeHHMM(date: Date = new Date()): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function getWeekStripDates(centerDateKey: string): string[] {
  const dates: string[] = [];
  for (let offset = -3; offset <= 7; offset++) {
    dates.push(addDays(centerDateKey, offset));
  }
  return dates;
}

const UK_WEEKDAYS_SHORT = ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const UK_MONTHS_GENITIVE = [
  'січня',
  'лютого',
  'березня',
  'квітня',
  'травня',
  'червня',
  'липня',
  'серпня',
  'вересня',
  'жовтня',
  'листопада',
  'грудня',
];
const UK_MONTHS_SHORT = [
  'січ.',
  'лют.',
  'бер.',
  'квіт.',
  'трав.',
  'черв.',
  'лип.',
  'серп.',
  'вер.',
  'жовт.',
  'лист.',
  'груд.',
];

export function formatWeekdayShort(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return UK_WEEKDAYS_SHORT[d.getDay()];
}

export function formatDayNumber(dateKey: string): number {
  return parseDateKey(dateKey).getDate();
}

export function formatUkrainianFullDate(dateKey: string): string {
  const d = parseDateKey(dateKey);
  const today = getTodayKey();
  const base = `${d.getDate()} ${UK_MONTHS_GENITIVE[d.getMonth()]}`;
  if (dateKey === today) return `Сьогодні, ${base}`;
  if (dateKey === addDays(today, 1)) return `Завтра, ${base}`;
  if (dateKey === addDays(today, -1)) return `Вчора, ${base}`;
  return `${UK_WEEKDAYS_SHORT[d.getDay()]}, ${base}`;
}

export function formatShortDate(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return `${d.getDate()} ${UK_MONTHS_SHORT[d.getMonth()]}`;
}

export function pluralUk(n: number, forms: [string, string, string]): string {
  if (!Number.isInteger(n)) {
    return forms[1]; // e.g. 0.5 таблетки, 1.5 таблетки
  }
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return forms[2];
  if (last > 1 && last < 5) return forms[1];
  if (last === 1) return forms[0];
  return forms[2];
}

export function formatDaysUk(days: number): string {
  return `${days} ${pluralUk(days, ['день', 'дні', 'днів'])}`;
}

export function formatTimesPerDayUk(times: number): string {
  return `${times} ${pluralUk(times, ['раз', 'рази', 'разів'])} на день`;
}

export function getFormDisplayLabel(form: MedicationForm, customForm?: string): string {
  if (form === 'other' && customForm?.trim()) {
    return customForm.trim();
  }
  return MEDICATION_FORMS[form]?.label || 'Інше';
}

export function formatDosageUk(
  amount: number,
  form: MedicationForm,
  strength?: string,
  customForm?: string
): string {
  const meta = MEDICATION_FORMS[form] || MEDICATION_FORMS.other;
  const amountStr = Number.isInteger(amount) ? String(amount) : String(amount).replace('.', ',');
  const unitWord =
    form === 'other' && customForm?.trim()
      ? customForm.trim()
      : pluralUk(amount, meta.forms);
  const base = `${amountStr} ${unitWord}`;
  return strength?.trim() ? `${base} (${strength.trim()})` : base;
}

export function getDefaultTimesForFrequency(timesPerDay: number): string[] {
  switch (timesPerDay) {
    case 1:
      return ['09:00'];
    case 2:
      return ['09:00', '21:00'];
    case 3:
      return ['08:00', '14:00', '20:00'];
    case 4:
      return ['08:00', '12:00', '16:00', '20:00'];
    case 5:
      return ['08:00', '11:00', '14:00', '17:00', '21:00'];
    case 6:
      return ['07:00', '10:00', '13:00', '16:00', '19:00', '22:00'];
    default: {
      const clamped = Math.max(1, Math.min(8, timesPerDay));
      const startHour = 8;
      const span = 14;
      const step = clamped > 1 ? span / (clamped - 1) : 0;
      return Array.from({ length: clamped }, (_, i) => {
        const totalMins = Math.round((startHour + i * step) * 60);
        const hh = Math.floor(totalMins / 60) % 24;
        const mm = totalMins % 60;
        return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
      });
    }
  }
}

export function isMedicationActiveOnDate(med: Medication, dateKey: string): boolean {
  if (!med.active || med.archived) return false;
  const elapsed = diffDays(med.startDate, dateKey);
  if (elapsed < 0) return false;
  if (med.durationDays === null) return true;
  return elapsed < med.durationDays;
}

export function isMedicationArchived(
  med: Medication,
  referenceDateKey: string = getTodayKey()
): boolean {
  if (med.archived) return true;
  return getCourseProgress(med, referenceDateKey).isCompleted;
}

export function getMedicationArchiveStats(
  med: Medication,
  logs: Record<string, DoseLog>
): {
  takenCount: number;
  skippedCount: number;
  plannedTotal: number | null;
  finishedDate: string | null;
  reason: 'manual' | 'course_ended';
} {
  let takenCount = 0;
  let skippedCount = 0;

  for (const log of Object.values(logs)) {
    if (log.medicationId !== med.id) continue;
    if (log.status === 'taken') takenCount += 1;
    else if (log.status === 'skipped') skippedCount += 1;
  }

  const progress = getCourseProgress(med);
  const plannedTotal =
    med.durationDays !== null ? med.durationDays * med.scheduleTimes.length : null;
  const finishedDate = med.archivedAt || progress.endDate;
  const reason: 'manual' | 'course_ended' = med.archived ? 'manual' : 'course_ended';

  return {
    takenCount,
    skippedCount,
    plannedTotal,
    finishedDate,
    reason,
  };
}

export function getCourseProgress(
  med: Medication,
  referenceDateKey: string = getTodayKey()
): {
  currentDay: number;
  totalDays: number | null;
  remainingDays: number | null;
  endDate: string | null;
  isCompleted: boolean;
  isNotStarted: boolean;
  percent: number;
} {
  const elapsed = diffDays(med.startDate, referenceDateKey);
  if (med.durationDays === null) {
    return {
      currentDay: Math.max(1, elapsed + 1),
      totalDays: null,
      remainingDays: null,
      endDate: null,
      isCompleted: false,
      isNotStarted: elapsed < 0,
      percent: 100,
    };
  }

  const endDate = addDays(med.startDate, Math.max(0, med.durationDays - 1));
  const isNotStarted = elapsed < 0;
  const isCompleted = elapsed >= med.durationDays;
  const currentDay = isNotStarted ? 0 : Math.min(med.durationDays, elapsed + 1);
  const remainingDays = isCompleted ? 0 : Math.max(0, med.durationDays - currentDay);
  const percent = Math.min(100, Math.max(0, Math.round((currentDay / med.durationDays) * 100)));

  return {
    currentDay,
    totalDays: med.durationDays,
    remainingDays,
    endDate,
    isCompleted,
    isNotStarted,
    percent,
  };
}

export type TimePeriod = 'night' | 'morning' | 'afternoon' | 'evening';

export function getTimePeriod(timeHHMM: string): TimePeriod {
  const hour = parseInt(timeHHMM.split(':')[0] || '0', 10);
  if (hour >= 0 && hour < 5) return 'night';
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 18) return 'afternoon';
  return 'evening';
}

export const PERIOD_LABELS: Record<TimePeriod, string> = {
  night: 'Ніч',
  morning: 'Ранок',
  afternoon: 'День',
  evening: 'Вечір',
};

export interface ScheduledDose {
  doseKey: string;
  medication: Medication;
  profile: Profile;
  date: string;
  scheduledTime: string;
  period: TimePeriod;
  log?: DoseLog;
  state: 'taken' | 'skipped' | 'overdue' | 'due' | 'upcoming';
}

export function makeDoseKey(medicationId: string, date: string, time: string): string {
  return `${medicationId}_${date}_${time}`;
}

export function buildDailyDoses(
  medications: Medication[],
  profiles: Profile[],
  logs: Record<string, DoseLog>,
  dateKey: string,
  profileFilterId: string | 'all' = 'all',
  now: Date = new Date()
): ScheduledDose[] {
  const profileMap = new Map(profiles.map((p) => [p.id, p]));
  const todayKey = formatDateKey(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const items: ScheduledDose[] = [];

  for (const med of medications) {
    if (profileFilterId !== 'all' && med.profileId !== profileFilterId) continue;
    if (!isMedicationActiveOnDate(med, dateKey)) continue;

    const profile = profileMap.get(med.profileId);
    if (!profile) continue;

    const uniqueTimes = Array.from(new Set(med.scheduleTimes)).sort();
    for (const scheduledTime of uniqueTimes) {
      const doseKey = makeDoseKey(med.id, dateKey, scheduledTime);
      const log = logs[doseKey];

      let state: ScheduledDose['state'] = 'upcoming';
      if (log?.status === 'taken') {
        state = 'taken';
      } else if (log?.status === 'skipped') {
        state = 'skipped';
      } else if (dateKey < todayKey) {
        state = 'overdue';
      } else if (dateKey === todayKey) {
        const [h, m] = scheduledTime.split(':').map(Number);
        const schedMinutes = h * 60 + m;
        if (nowMinutes - schedMinutes > 30) {
          state = 'overdue';
        } else if (nowMinutes >= schedMinutes - 5 && nowMinutes <= schedMinutes + 30) {
          state = 'due';
        } else {
          state = 'upcoming';
        }
      }

      items.push({
        doseKey,
        medication: med,
        profile,
        date: dateKey,
        scheduledTime,
        period: getTimePeriod(scheduledTime),
        log,
        state,
      });
    }
  }

  return items.sort((a, b) => {
    if (a.scheduledTime !== b.scheduledTime) {
      return a.scheduledTime.localeCompare(b.scheduledTime);
    }
    return a.medication.name.localeCompare(b.medication.name, 'uk');
  });
}

export function formatCountdownToTime(scheduledTime: string, now: Date = new Date()): string {
  const [h, m] = scheduledTime.split(':').map(Number);
  const targetMins = h * 60 + m;
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const diff = targetMins - nowMins;

  if (diff <= 0) return 'Зараз';
  const hours = Math.floor(diff / 60);
  const mins = diff % 60;
  if (hours === 0) return `через ${mins} хв`;
  if (mins === 0) return `через ${hours} год`;
  return `через ${hours} год ${mins} хв`;
}

export function generateMedicationICS(medications: Medication[], profiles: Profile[]): string {
  const profileMap = new Map(profiles.map((p) => [p.id, p]));
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Vchasno//Medication Reminder//UK',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Таблетки — Прийом ліків',
  ];

  const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

  for (const med of medications) {
    if (!med.active || isMedicationArchived(med)) continue;
    const profile = profileMap.get(med.profileId);
    const dosage = formatDosageUk(med.dosageAmount, med.form, med.strength, med.customForm);
    const meal = med.mealTiming !== 'any' ? ` (${MEAL_TIMING_LABELS[med.mealTiming]})` : '';
    const startParts = med.startDate.split('-');
    const ymd = `${startParts[0]}${startParts[1]}${startParts[2]}`;

    med.scheduleTimes.forEach((time, idx) => {
      const [hh, mm] = time.split(':');
      const dtStart = `${ymd}T${hh}${mm}00`;
      const endDateObj = new Date(
        Number(startParts[0]),
        Number(startParts[1]) - 1,
        Number(startParts[2]),
        Number(hh),
        Number(mm) + 15
      );
      const dtEnd =
        `${endDateObj.getFullYear()}${String(endDateObj.getMonth() + 1).padStart(2, '0')}${String(
          endDateObj.getDate()
        ).padStart(2, '0')}T${String(endDateObj.getHours()).padStart(2, '0')}${String(
          endDateObj.getMinutes()
        ).padStart(2, '0')}00`;

      const summary = `${med.name} — ${dosage}${profile ? ` (${profile.name})` : ''}`;
      const description = `Прийом ліків: ${med.name}. Дозування: ${dosage}${meal}.${
        med.notes ? ` Примітка: ${med.notes}` : ''
      }`;
      const rrule =
        med.durationDays !== null
          ? `RRULE:FREQ=DAILY;COUNT=${med.durationDays}`
          : 'RRULE:FREQ=DAILY';

      lines.push(
        'BEGIN:VEVENT',
        `UID:vchasno-${med.id}-${idx}@vchasno.app`,
        `DTSTAMP:${stamp}`,
        `DTSTART:${dtStart}`,
        `DTEND:${dtEnd}`,
        rrule,
        `SUMMARY:${summary}`,
        `DESCRIPTION:${description}`,
        'BEGIN:VALARM',
        'TRIGGER:PT0M',
        'ACTION:DISPLAY',
        `DESCRIPTION:${summary}`,
        'END:VALARM',
        'END:VEVENT'
      );
    });
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function downloadICSFile(medications: Medication[], profiles: Profile[], filename = 'tabletky-liky.ics'): void {
  const content = generateMedicationICS(medications, profiles);
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
