import {
  formatEnglishUnit,
  getAppLanguage,
  getEnglishFormUnit,
  getLocalizedFormLabel,
  getMealTimingLabel,
  getProfileDisplayName,
  pluralEn,
  tr,
} from '../i18n';
import {
  DoseLog,
  MEDICATION_FORMS,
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
const EN_WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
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
const EN_MONTHS_FULL = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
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
const EN_MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function formatWeekdayShort(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return getAppLanguage() === 'en' ? EN_WEEKDAYS_SHORT[d.getDay()] : UK_WEEKDAYS_SHORT[d.getDay()];
}

export function formatDayNumber(dateKey: string): number {
  return parseDateKey(dateKey).getDate();
}

export function formatUkrainianFullDate(dateKey: string): string {
  const d = parseDateKey(dateKey);
  const today = getTodayKey();
  if (getAppLanguage() === 'en') {
    const base = `${EN_MONTHS_FULL[d.getMonth()]} ${d.getDate()}`;
    if (dateKey === today) return `Today, ${base}`;
    if (dateKey === addDays(today, 1)) return `Tomorrow, ${base}`;
    if (dateKey === addDays(today, -1)) return `Yesterday, ${base}`;
    return `${EN_WEEKDAYS_SHORT[d.getDay()]}, ${base}`;
  }
  const base = `${d.getDate()} ${UK_MONTHS_GENITIVE[d.getMonth()]}`;
  if (dateKey === today) return `Сьогодні, ${base}`;
  if (dateKey === addDays(today, 1)) return `Завтра, ${base}`;
  if (dateKey === addDays(today, -1)) return `Вчора, ${base}`;
  return `${UK_WEEKDAYS_SHORT[d.getDay()]}, ${base}`;
}

export function formatShortDate(dateKey: string): string {
  const d = parseDateKey(dateKey);
  if (getAppLanguage() === 'en') {
    return `${EN_MONTHS_SHORT[d.getMonth()]} ${d.getDate()}`;
  }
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
  if (getAppLanguage() === 'en') {
    return `${days} ${pluralEn(days, 'day', 'days')}`;
  }
  return `${days} ${pluralUk(days, ['день', 'дні', 'днів'])}`;
}

export function formatTimesPerDayUk(times: number): string {
  if (getAppLanguage() === 'en') {
    return `${times} ${pluralEn(times, 'time', 'times')}/day`;
  }
  return `${times} ${pluralUk(times, ['раз', 'рази', 'разів'])} на день`;
}

const UK_UNIT_DECLENSIONS: [string, string, string][] = [
  ['таблетка', 'таблетки', 'таблеток'],
  ['пігулка', 'пігулки', 'пігулок'],
  ['капсула', 'капсули', 'капсул'],
  ['суспензія', 'суспензії', 'суспензій'],
  ['емульсія', 'емульсії', 'емульсій'],
  ['мікстура', 'мікстури', 'мікстур'],
  ['крапля', 'краплі', 'крапель'],
  ['свічка', 'свічки', 'свічок'],
  ['супозиторій', 'супозиторії', 'супозиторіїв'],
  ['ампула', 'ампули', 'ампул'],
  ["ін'єкція", "ін'єкції", "ін'єкцій"],
  ['інєкція', 'інєкції', 'інєкцій'],
  ['укол', 'уколи', 'уколів'],
  ['льодяник', 'льодяники', 'льодяників'],
  ['пастилка', 'пастилки', 'пастилок'],
  ['пластир', 'пластирі', 'пластирів'],
  ['пакет', 'пакети', 'пакетів'],
  ['пакетик', 'пакетики', 'пакетиків'],
  ['порошок', 'порошки', 'порошків'],
  ['флакон', 'флакони', 'флаконів'],
  ['бутилочка', 'бутилочки', 'бутилочок'],
  ['пляшка', 'пляшки', 'пляшок'],
  ['туба', 'туби', 'туб'],
  ['тюбик', 'тюбики', 'тюбиків'],
  ['упаковка', 'упаковки', 'упаковок'],
  ['пачка', 'пачки', 'пачок'],
  ['блістер', 'блістери', 'блістерів'],
  ['доза', 'дози', 'доз'],
  ['вприскування', 'вприскування', 'вприскувань'],
  ['вприск', 'вприски', 'вприсків'],
  ['нанесення', 'нанесення', 'нанесень'],
  ['змащування', 'змащування', 'змащувань'],
  ['закапування', 'закапування', 'закапувань'],
  ['чайна ложка', 'чайні ложки', 'чайних ложок'],
  ['столова ложка', 'столові ложки', 'столових ложок'],
  ['мірна ложка', 'мірні ложки', 'мірних ложок'],
  ['ложка', 'ложки', 'ложок'],
  ['гранула', 'гранули', 'гранул'],
  ['мазь', 'мазі', 'мазей'],
  ['крем', 'креми', 'кремів'],
  ['гель', 'гелі', 'гелів'],
  ['бальзам', 'бальзами', 'бальзамів'],
  ['сироп', 'сиропи', 'сиропів'],
  ['спрей', 'спреї', 'спреїв'],
  ['аерозоль', 'аерозолі', 'аерозолів'],
  ['розчин', 'розчини', 'розчинів'],
  ['настоянка', 'настоянки', 'настоянок'],
  ['відвар', 'відвари', 'відварів'],
  ['шприц', 'шприци', 'шприців'],
  ['шприц-ручка', 'шприц-ручки', 'шприц-ручок'],
  ['інгаляція', 'інгаляції', 'інгаляцій'],
  ['клізма', 'клізми', 'клізм'],
  ['тампон', 'тампони', 'тампонів'],
  ["пов'язка", "пов'язки", "пов'язок"],
  ['одиниця', 'одиниці', 'одиниць'],
  ['штука', 'штуки', 'штук'],
  ['порція', 'порції', 'порцій'],
  ['склянка', 'склянки', 'склянок'],
  ['чашка', 'чашки', 'чашок'],
  ['ковток', 'ковтки', 'ковтків'],
  ['пшик', 'пшики', 'пшиків'],
];

const UK_UNIT_LOOKUP = new Map<string, [string, string, string]>();
for (const forms of UK_UNIT_DECLENSIONS) {
  for (const f of forms) {
    if (!UK_UNIT_LOOKUP.has(f)) {
      UK_UNIT_LOOKUP.set(f, forms);
    }
  }
}

const UK_INVARIANT_UNITS = new Set([
  'саше',
  'драже',
  'мл',
  'мг',
  'г',
  'кг',
  'л',
  'мкг',
  'мо',
  'шт',
  'ml',
  'mg',
  'g',
  'kg',
  'mcg',
  'iu',
]);

function applyInitialCap(result: string, source: string): string {
  if (!result || !source) return result;
  const first = source[0];
  if (first !== first.toLowerCase() && first === first.toUpperCase()) {
    return result[0].toUpperCase() + result.slice(1);
  }
  return result;
}

export function inflectUkrainianUnit(quantity: number, rawUnit?: string): string {
  const trimmed = rawUnit?.trim();
  if (!trimmed) return 'шт.';

  // Keep abbreviations (ending with dot) and metric/invariant units unchanged
  if (trimmed.endsWith('.')) return trimmed;
  const lower = trimmed.toLowerCase().replace(/[’`]/g, "'");
  if (UK_INVARIANT_UNITS.has(lower)) return trimmed;

  const exactForms = UK_UNIT_LOOKUP.get(lower);
  if (exactForms) {
    return applyInitialCap(pluralUk(quantity, exactForms), trimmed);
  }

  // Fallback morphological rules for arbitrary singular Ukrainian words
  if (!/^[а-яіїєґ'\-\s]+$/i.test(lower) || lower.length < 3) {
    return trimmed;
  }

  let guessed: [string, string, string] | null = null;
  if (lower.endsWith('ія')) {
    const stem = lower.slice(0, -2);
    guessed = [stem + 'ія', stem + 'ії', stem + 'ій'];
  } else if (lower.endsWith('ння')) {
    const stem = lower.slice(0, -1);
    guessed = [lower, lower, stem.slice(0, -2) + 'нь'];
  } else if (lower.endsWith('ка')) {
    const stem = lower.slice(0, -2);
    const prev = stem[stem.length - 1] || '';
    const isVowel = /[аеиіоуюяєї]/.test(prev);
    guessed = isVowel
      ? [lower, stem + 'ки', stem + 'ок']
      : [lower, stem + 'ки', stem + 'ок'];
  } else if (lower.endsWith('а')) {
    const stem = lower.slice(0, -1);
    guessed = [lower, stem + 'и', stem];
  } else if (lower.endsWith('я')) {
    const stem = lower.slice(0, -1);
    guessed = [lower, stem + 'і', stem + 'ь'];
  } else if (lower.endsWith('ок')) {
    const stem = lower.slice(0, -2);
    guessed = [lower, stem + 'ки', stem + 'ків'];
  } else if (lower.endsWith('ик')) {
    guessed = [lower, lower + 'и', lower + 'ів'];
  } else if (lower.endsWith('ей')) {
    const stem = lower.slice(0, -2);
    guessed = [lower, stem + 'еї', stem + 'еїв'];
  } else if (lower.endsWith('ій')) {
    const stem = lower.slice(0, -2);
    guessed = [lower, stem + 'ії', stem + 'іїв'];
  } else if (/[бвгґджзклмнпрстфхцчшщ]$/.test(lower)) {
    guessed = [lower, lower + 'и', lower + 'ів'];
  }

  if (guessed) {
    return applyInitialCap(pluralUk(quantity, guessed), trimmed);
  }
  return trimmed;
}

export function getFormDisplayLabel(form: MedicationForm, customForm?: string): string {
  return getLocalizedFormLabel(form, customForm);
}

export function formatDosageUk(
  amount: number,
  form: MedicationForm,
  strength?: string,
  customForm?: string
): string {
  const isEn = getAppLanguage() === 'en';
  const meta = MEDICATION_FORMS[form] || MEDICATION_FORMS.other;
  const amountStr = Number.isInteger(amount)
    ? String(amount)
    : isEn
    ? String(amount)
    : String(amount).replace('.', ',');
  const unitWord = isEn
    ? form === 'other' && customForm?.trim()
      ? formatEnglishUnit(amount, customForm.trim())
      : getEnglishFormUnit(form, amount)
    : form === 'other' && customForm?.trim()
    ? inflectUkrainianUnit(amount, customForm.trim())
    : pluralUk(amount, meta.forms);
  const base = `${amountStr} ${unitWord}`;
  return strength?.trim() ? `${base} (${strength.trim()})` : base;
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

export function minutesToTime(totalMinutes: number): string {
  const clamped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hh = Math.floor(clamped / 60);
  const mm = clamped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function addMinutesToTime(
  hhmm: string,
  deltaMinutes: number,
  clampWithinDay = true
): string {
  const mins = timeToMinutes(hhmm) + Math.round(deltaMinutes);
  if (clampWithinDay) {
    const clamped = Math.max(0, Math.min(23 * 60 + 59, mins));
    const hh = Math.floor(clamped / 60);
    const mm = clamped % 60;
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }
  return minutesToTime(mins);
}

export function getIntervalScheduleTimes(
  startTime: string,
  intervalHours: number,
  includeNight = true,
  endTime = '23:59'
): string[] {
  const stepMins = Math.max(
    30,
    Math.round((Number.isFinite(intervalHours) && intervalHours > 0 ? intervalHours : 8) * 60)
  );
  const startMins = /^\d{2}:\d{2}$/.test(startTime) ? timeToMinutes(startTime) : 8 * 60;
  const times: string[] = [];

  if (includeNight) {
    for (let offset = 0; offset < 1440; offset += stepMins) {
      times.push(minutesToTime(startMins + offset));
      if (times.length >= 24) break;
    }
  } else {
    const endMins = /^\d{2}:\d{2}$/.test(endTime) ? timeToMinutes(endTime) : 23 * 60 + 59;
    const limitMins = Math.max(startMins, endMins);
    for (let m = startMins; m <= limitMins; m += stepMins) {
      times.push(minutesToTime(m));
      if (times.length >= 24) break;
    }
  }

  return Array.from(new Set(times)).sort();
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
  scheduledTime: string; // effective/displayed time (may be shifted)
  nominalTime: string; // base slot key time used for DoseLog/SnoozedDose
  shiftedFrom?: string;
  afterMedName?: string;
  afterMedTakenTime?: string;
  period: TimePeriod;
  log?: DoseLog;
  state: 'taken' | 'skipped' | 'overdue' | 'due' | 'upcoming';
}

export function makeDoseKey(medicationId: string, date: string, time: string): string {
  return `${medicationId}_${date}_${time}`;
}

export interface ResolvedDoseSlot {
  nominalTime: string;
  effectiveTime: string;
  shiftedFrom?: string;
  afterMedName?: string;
  afterMedTakenTime?: string;
}

export function resolveMedicationDaySlots(
  med: Medication,
  medMap: Map<string, Medication>,
  logs: Record<string, DoseLog>,
  dateKey: string,
  visited: Set<string> = new Set()
): ResolvedDoseSlot[] {
  if (visited.has(med.id)) {
    const fallbackTimes = Array.from(new Set(med.scheduleTimes)).sort();
    return fallbackTimes.map((t) => ({ nominalTime: t, effectiveTime: t }));
  }

  const nextVisited = new Set(visited);
  nextVisited.add(med.id);

  type RawSlot = {
    nominalTime: string;
    baseEffectiveTime: string;
    afterMedName?: string;
    afterMedTakenTime?: string;
  };

  let rawSlots: RawSlot[] = [];

  if (med.scheduleMode === 'after_med' && med.afterMedicationId) {
    const parentMed = medMap.get(med.afterMedicationId);
    const delayMins = Math.max(1, med.afterMinutes ?? 30);

    if (parentMed && isMedicationActiveOnDate(parentMed, dateKey)) {
      const parentSlots = resolveMedicationDaySlots(parentMed, medMap, logs, dateKey, nextVisited);
      rawSlots = parentSlots.map((pSlot) => {
        const nominalTime = addMinutesToTime(pSlot.nominalTime, delayMins, false);
        const childDoseKey = makeDoseKey(med.id, dateKey, nominalTime);
        const childLog = logs[childDoseKey];

        const parentDoseKey = makeDoseKey(parentMed.id, dateKey, pSlot.nominalTime);
        const parentLog = logs[parentDoseKey];

        let baseEffectiveTime = addMinutesToTime(pSlot.effectiveTime, delayMins, false);
        let afterMedTakenTime: string | undefined;

        if (!childLog && parentLog?.status === 'taken') {
          const recDate = new Date(parentLog.recordedAt);
          if (!Number.isNaN(recDate.getTime()) && formatDateKey(recDate) === dateKey) {
            const takenHHMM = getCurrentTimeHHMM(recDate);
            afterMedTakenTime = takenHHMM;
            baseEffectiveTime = addMinutesToTime(takenHHMM, delayMins, false);
          }
        }

        return {
          nominalTime,
          baseEffectiveTime,
          afterMedName: parentMed.name,
          afterMedTakenTime,
        };
      });
    } else {
      const fallbackTimes = Array.from(new Set(med.scheduleTimes)).sort();
      rawSlots = fallbackTimes.map((t) => ({
        nominalTime: t,
        baseEffectiveTime: t,
        afterMedName: parentMed?.name,
      }));
    }
  } else if (med.scheduleMode === 'interval') {
    const intervalTimes = getIntervalScheduleTimes(
      med.intervalStartTime || med.scheduleTimes[0] || '08:00',
      med.intervalHours || 8,
      med.intervalIncludeNight ?? true
    );
    rawSlots = intervalTimes.map((t) => ({
      nominalTime: t,
      baseEffectiveTime: t,
    }));
  } else {
    const uniqueTimes = Array.from(new Set(med.scheduleTimes)).sort();
    rawSlots = uniqueTimes.map((t) => ({
      nominalTime: t,
      baseEffectiveTime: t,
    }));
  }

  // Deduplicate by nominalTime just in case
  const seenNominal = new Set<string>();
  const dedupedSlots = rawSlots.filter((s) => {
    if (seenNominal.has(s.nominalTime)) return false;
    seenNominal.add(s.nominalTime);
    return true;
  });

  dedupedSlots.sort((a, b) => timeToMinutes(a.nominalTime) - timeToMinutes(b.nominalTime));

  const minGapHours = med.minIntervalHours && med.minIntervalHours > 0 ? med.minIntervalHours : 0;
  const minGapMins = Math.round(minGapHours * 60);
  const autoShift = Boolean(minGapHours > 0 && med.autoShiftOnDelay !== false);

  let cumulativeShift = 0;
  let prevAnchorMinutes: number | null = null;

  return dedupedSlots.map((slot) => {
    const doseKey = makeDoseKey(med.id, dateKey, slot.nominalTime);
    const log = logs[doseKey];

    let expectedMins = timeToMinutes(slot.baseEffectiveTime);
    if (autoShift && !log) {
      expectedMins = Math.min(23 * 60 + 59, expectedMins + cumulativeShift);
      if (prevAnchorMinutes !== null && minGapMins > 0) {
        expectedMins = Math.max(
          expectedMins,
          Math.min(23 * 60 + 59, prevAnchorMinutes + minGapMins)
        );
      }
    }

    const effectiveTime = minutesToTime(expectedMins);

    if (log?.status === 'taken') {
      const recDate = new Date(log.recordedAt);
      if (!Number.isNaN(recDate.getTime()) && formatDateKey(recDate) === dateKey) {
        const recMins = recDate.getHours() * 60 + recDate.getMinutes();
        const delay = recMins - expectedMins;
        if (autoShift && delay >= 15) {
          cumulativeShift += delay;
          prevAnchorMinutes = recMins;
        } else {
          prevAnchorMinutes = expectedMins;
        }
      } else {
        prevAnchorMinutes = expectedMins;
      }
    } else if (log?.status === 'skipped') {
      prevAnchorMinutes = null;
    } else {
      prevAnchorMinutes = expectedMins;
    }

    return {
      nominalTime: slot.nominalTime,
      effectiveTime,
      shiftedFrom: effectiveTime !== slot.nominalTime ? slot.nominalTime : undefined,
      afterMedName: slot.afterMedName,
      afterMedTakenTime: slot.afterMedTakenTime,
    };
  });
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
  const medMap = new Map(medications.map((m) => [m.id, m]));
  const todayKey = formatDateKey(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const items: ScheduledDose[] = [];
  const logsByMedForDate = new Map<string, DoseLog[]>();
  for (const entry of Object.values(logs)) {
    if (entry.date !== dateKey) continue;
    const list = logsByMedForDate.get(entry.medicationId);
    if (list) {
      list.push(entry);
    } else {
      logsByMedForDate.set(entry.medicationId, [entry]);
    }
  }

  for (const med of medications) {
    if (profileFilterId !== 'all' && med.profileId !== profileFilterId) continue;
    const isActiveOnDate = isMedicationActiveOnDate(med, dateKey);
    const dayLogs = logsByMedForDate.get(med.id) || [];
    if (!isActiveOnDate && dayLogs.length === 0) continue;

    const profile = profileMap.get(med.profileId);
    if (!profile) continue;

    const slots = resolveMedicationDaySlots(med, medMap, logs, dateKey);
    const matchedDoseKeys = new Set<string>();

    for (const slot of slots) {
      const doseKey = makeDoseKey(med.id, dateKey, slot.nominalTime);
      const log = logs[doseKey];
      if (!isActiveOnDate && !log) continue;
      if (log) {
        matchedDoseKeys.add(doseKey);
      }

      const scheduledTime = slot.effectiveTime;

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
        nominalTime: slot.nominalTime,
        shiftedFrom: slot.shiftedFrom,
        afterMedName: slot.afterMedName,
        afterMedTakenTime: slot.afterMedTakenTime,
        period: getTimePeriod(scheduledTime),
        log,
        state,
      });
    }

    for (const orphanLog of dayLogs) {
      if (matchedDoseKeys.has(orphanLog.doseKey)) continue;
      const scheduledTime = orphanLog.scheduledTime;
      items.push({
        doseKey: orphanLog.doseKey,
        medication: med,
        profile,
        date: dateKey,
        scheduledTime,
        nominalTime: scheduledTime,
        period: getTimePeriod(scheduledTime),
        log: orphanLog,
        state: orphanLog.status === 'taken' ? 'taken' : 'skipped',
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
  const isEn = getAppLanguage() === 'en';

  if (diff <= 0) return isEn ? 'Now' : 'Зараз';
  const hours = Math.floor(diff / 60);
  const mins = diff % 60;
  if (isEn) {
    if (hours === 0) return `in ${mins} min`;
    if (mins === 0) return `in ${hours} hr`;
    return `in ${hours} hr ${mins} min`;
  }
  if (hours === 0) return `через ${mins} хв`;
  if (mins === 0) return `через ${hours} год`;
  return `через ${hours} год ${mins} хв`;
}

export function generateMedicationICS(medications: Medication[], profiles: Profile[]): string {
  const profileMap = new Map(profiles.map((p) => [p.id, p]));
  const isEn = getAppLanguage() === 'en';
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//Tabletky//Medication Reminder//${isEn ? 'EN' : 'UK'}`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${tr('Таблетки — Прийом ліків', 'Tabletky — Medication Schedule')}`,
  ];

  const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

  for (const med of medications) {
    if (!med.active || isMedicationArchived(med)) continue;
    const profile = profileMap.get(med.profileId);
    const dosage = formatDosageUk(med.dosageAmount, med.form, med.strength, med.customForm);
    const meal = med.mealTiming !== 'any' ? ` (${getMealTimingLabel(med.mealTiming)})` : '';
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

      const profileLabel = profile ? getProfileDisplayName(profile) : '';
      const summary = `${med.name} — ${dosage}${profileLabel ? ` (${profileLabel})` : ''}`;
      const description = isEn
        ? `Medication: ${med.name}. Dosage: ${dosage}${meal}.${med.notes ? ` Note: ${med.notes}` : ''}`
        : `Прийом ліків: ${med.name}. Дозування: ${dosage}${meal}.${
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

export function downloadICSFile(
  medications: Medication[],
  profiles: Profile[],
  filename = tr('tabletky-liky.ics', 'tabletky-schedule.ics')
): void {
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
