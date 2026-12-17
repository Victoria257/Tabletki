export type ProfileRelation = 'self' | 'child' | 'parent' | 'partner' | 'other';

export type ProfileColor = 'teal' | 'sky' | 'amber' | 'rose' | 'indigo';

export interface Profile {
  id: string;
  name: string;
  relation: ProfileRelation;
  color: ProfileColor;
  avatarUrl?: string;
  isDefault?: boolean;
}

export type MedicationForm =
  | 'tablet'
  | 'capsule'
  | 'syrup'
  | 'drops'
  | 'powder'
  | 'spray'
  | 'ointment'
  | 'other';

export type MealTiming = 'any' | 'before' | 'during' | 'after';

export type ScheduleMode = 'fixed' | 'interval' | 'after_med';

export interface Medication {
  id: string;
  profileId: string;
  cabinetItemId?: string;
  name: string;
  form: MedicationForm;
  customForm?: string;
  dosageAmount: number;
  strength?: string;
  timesPerDay: number;
  scheduleTimes: string[]; // ['08:00', '20:00']
  scheduleMode?: ScheduleMode;
  intervalHours?: number; // for 'interval' mode (e.g. every 8 hours)
  intervalStartTime?: string; // HH:MM for 'interval' mode
  intervalIncludeNight?: boolean; // whether 'interval' wraps across 24h night hours
  afterMedicationId?: string; // for 'after_med' mode
  afterMinutes?: number; // for 'after_med' mode (minutes after parent med)
  minIntervalHours?: number; // minimum gap in hours between doses
  autoShiftOnDelay?: boolean; // shift remaining doses of the day if taken late
  durationDays: number | null; // null means ongoing / постійно
  startDate: string; // YYYY-MM-DD
  mealTiming: MealTiming;
  notes?: string;
  active: boolean;
  archived?: boolean;
  archivedAt?: string; // YYYY-MM-DD when marked completed
  createdAt: string;
}

export type DoseLogStatus = 'taken' | 'skipped';

export interface DoseLog {
  doseKey: string; // `${medicationId}_${date}_${scheduledTime}`
  medicationId: string;
  date: string; // YYYY-MM-DD
  scheduledTime: string; // HH:MM
  status: DoseLogStatus;
  recordedAt: string; // ISO string
}

export interface SnoozedDose {
  doseKey: string;
  medicationId: string;
  date: string;
  scheduledTime: string;
  snoozeUntil: number; // epoch ms
  afterOneHourSnooze?: boolean;
}

export type NotificationMelodyId = 'bell' | 'marimba' | 'crystal' | 'morning' | 'alert';

export interface NotificationSettings {
  enabled: boolean;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  melody: NotificationMelodyId;
  hideMedNameInTray?: boolean;
  largeFont?: boolean;
  widgetFontScale?: number;
  language?: 'uk' | 'en';
}

export interface ActiveAlert {
  id: string;
  doseKey: string;
  medication: Medication;
  profile: Profile;
  date: string;
  scheduledTime: string;
  nominalTime?: string;
  isTest?: boolean;
  afterOneHourSnooze?: boolean;
}

export interface FormMeta {
  id: MedicationForm;
  label: string;
  shortUnit: string;
  defaultAmount: number;
  step: number;
  min: number;
  max: number;
  forms: [string, string, string]; // [1, 2-4, 5+] e.g. ['таблетка', 'таблетки', 'таблеток']
}

export const MEDICATION_FORMS: Record<MedicationForm, FormMeta> = {
  tablet: {
    id: 'tablet',
    label: 'Таблетки',
    shortUnit: 'шт.',
    defaultAmount: 1,
    step: 0.5,
    min: 0.25,
    max: 12,
    forms: ['таблетка', 'таблетки', 'таблеток'],
  },
  capsule: {
    id: 'capsule',
    label: 'Капсули',
    shortUnit: 'шт.',
    defaultAmount: 1,
    step: 1,
    min: 1,
    max: 12,
    forms: ['капсула', 'капсули', 'капсул'],
  },
  syrup: {
    id: 'syrup',
    label: 'Сироп / розчин',
    shortUnit: 'мл',
    defaultAmount: 5,
    step: 2.5,
    min: 0.5,
    max: 100,
    forms: ['мл', 'мл', 'мл'],
  },
  drops: {
    id: 'drops',
    label: 'Краплі',
    shortUnit: 'крап.',
    defaultAmount: 5,
    step: 1,
    min: 1,
    max: 60,
    forms: ['крапля', 'краплі', 'крапель'],
  },
  powder: {
    id: 'powder',
    label: 'Порошок / саше',
    shortUnit: 'саше',
    defaultAmount: 1,
    step: 0.5,
    min: 0.5,
    max: 6,
    forms: ['саше', 'саше', 'саше'],
  },
  spray: {
    id: 'spray',
    label: 'Спрей',
    shortUnit: 'вприск.',
    defaultAmount: 2,
    step: 1,
    min: 1,
    max: 10,
    forms: ['вприскування', 'вприскування', 'вприскувань'],
  },
  ointment: {
    id: 'ointment',
    label: 'Мазь / крем',
    shortUnit: 'нанес.',
    defaultAmount: 1,
    step: 1,
    min: 1,
    max: 5,
    forms: ['нанесення', 'нанесення', 'нанесень'],
  },
  other: {
    id: 'other',
    label: 'Інше',
    shortUnit: 'од.',
    defaultAmount: 1,
    step: 1,
    min: 0.25,
    max: 50,
    forms: ['од.', 'од.', 'од.'],
  },
};

export const MEDICATION_FORM_LIST: FormMeta[] = Object.values(MEDICATION_FORMS);

export const MEAL_TIMING_LABELS: Record<MealTiming, string> = {
  any: 'Незалежно від їжі',
  before: 'До їжі',
  during: 'Під час їжі',
  after: 'Після їжі',
};

export const RELATION_LABELS: Record<ProfileRelation, string> = {
  self: 'Особистий профіль',
  child: 'Дитина',
  parent: 'Батьки',
  partner: 'Партнер',
  other: 'Близька людина',
};

export const PROFILE_COLOR_STYLES: Record<
  ProfileColor,
  { bg: string; text: string; ring: string; dot: string; label: string }
> = {
  teal: {
    bg: 'bg-[#E6F4F2]',
    text: 'text-[#0D7A72]',
    ring: 'ring-[#0D7A72]/25',
    dot: 'bg-[#0D7A72]',
    label: 'Бірюзовий',
  },
  sky: {
    bg: 'bg-sky-100',
    text: 'text-sky-800',
    ring: 'ring-sky-600/25',
    dot: 'bg-sky-600',
    label: 'Блакитний',
  },
  amber: {
    bg: 'bg-amber-100',
    text: 'text-amber-800',
    ring: 'ring-amber-600/25',
    dot: 'bg-amber-600',
    label: 'Медовий',
  },
  rose: {
    bg: 'bg-rose-100',
    text: 'text-rose-800',
    ring: 'ring-rose-600/25',
    dot: 'bg-rose-600',
    label: 'Кораловий',
  },
  indigo: {
    bg: 'bg-indigo-100',
    text: 'text-indigo-800',
    ring: 'ring-indigo-600/25',
    dot: 'bg-indigo-600',
    label: 'Синій',
  },
};

export type AfterOpeningUnit = 'days' | 'months';

export type CabinetCategory = 'child' | 'partner' | 'parent' | 'family';

export type CabinetAudience =
  | { kind: 'profile'; profileId: string }
  | { kind: 'adults' }
  | { kind: 'category'; category: CabinetCategory };

export const DEFAULT_CABINET_CATEGORIES: string[] = [
  'Дітям',
  'Від болю',
  'Антибіотики',
  'Від температури',
];

export interface CabinetItem {
  id: string;
  name: string;
  purpose: string;
  quantity: number;
  unit: string;
  form?: MedicationForm;
  customForm?: string;
  expiryDate?: string; // YYYY-MM-DD (термін споживання до)
  afterOpeningValue?: number; // e.g. 30
  afterOpeningUnit?: AfterOpeningUnit; // 'days' | 'months'
  openedAt?: string; // YYYY-MM-DD when marked "розпаковано"
  warnings?: string; // Застереження (highlighted in red)
  notes?: string; // Примітки
  category?: string; // e.g. 'Дітям', 'Від болю', 'Антибіотики', 'Від температури', or custom
  audience?: CabinetAudience; // Legacy field kept optional for backwards compatibility
  photos: string[]; // up to 3 compressed data URLs
  disposedAt?: string; // YYYY-MM-DD when marked disposed (утилізовано)
  createdAt: string;
  updatedAt?: string; // ISO string of last local edit
  syncAliases?: string[]; // Legacy/cross-device IDs merged into this item
}

export type CabinetChangeKind = 'create' | 'delta' | 'update' | 'dispose' | 'delete';

export interface CabinetChangeEvent {
  id: string;
  itemId: string;
  itemName?: string;
  unit?: string;
  kind: CabinetChangeKind;
  delta?: number;
  quantity?: number;
  disposedAt?: string;
  timestamp: string;
}

export interface CabinetAlert {
  id: string;
  cabinetItemId: string;
  itemName: string;
  kind: 'expiry_1m' | 'expiry_1w' | 'expired' | 'low_stock';
  severity: 'danger' | 'warning' | 'info';
  title: string;
  body: string;
}

export const CABINET_CATEGORY_LABELS: Record<CabinetCategory, string> = {
  child: 'Дитина',
  partner: 'Партнер',
  parent: 'Батьки',
  family: 'Для всієї родини',
};

