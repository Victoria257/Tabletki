import { useSyncExternalStore } from 'react';
import {
  MealTiming,
  MedicationForm,
  NotificationMelodyId,
  Profile,
  ProfileColor,
  ProfileRelation,
} from '../types/medication';
import type { TimePeriod } from '../utils/schedule';

export type AppLanguage = 'uk' | 'en';

export const LANGUAGE_STORAGE_KEY = 'vchasno_lang_v1';

const listeners = new Set<() => void>();

function readInitialLanguage(): AppLanguage {
  if (typeof window === 'undefined') return 'uk';
  try {
    const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved === 'en' || saved === 'uk') return saved;
    const rawSettings = localStorage.getItem('vchasno_notif_settings_v1');
    if (rawSettings) {
      const parsed = JSON.parse(rawSettings) as { language?: unknown };
      if (parsed?.language === 'en' || parsed?.language === 'uk') {
        return parsed.language;
      }
    }
  } catch {
    // ignore storage errors
  }
  return 'uk';
}

let currentLanguage: AppLanguage = readInitialLanguage();

function syncDocumentLanguage(lang: AppLanguage): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = lang;
  document.title =
    lang === 'en'
      ? 'Tabletky — Medication Reminders & Home Medicine Cabinet'
      : 'Таблетки — Нагадування про прийом ліків';
}

syncDocumentLanguage(currentLanguage);

export function isValidLanguage(value: unknown): value is AppLanguage {
  return value === 'uk' || value === 'en';
}

export function getAppLanguage(): AppLanguage {
  return currentLanguage;
}

export function setAppLanguage(lang: AppLanguage): void {
  if (!isValidLanguage(lang)) return;
  const changed = currentLanguage !== lang;
  currentLanguage = lang;
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  } catch {
    // ignore
  }
  syncDocumentLanguage(lang);
  if (changed) {
    listeners.forEach((fn) => fn());
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function tr(uk: string, en: string, lang: AppLanguage = currentLanguage): string {
  return lang === 'en' ? en : uk;
}

export function useI18n() {
  const lang = useSyncExternalStore(subscribe, getAppLanguage, () => 'uk' as AppLanguage);
  const isEn = lang === 'en';
  const t = (uk: string, en: string): string => (isEn ? en : uk);
  return {
    lang,
    isEn,
    t,
    setLang: setAppLanguage,
  };
}

export function getAppBrandName(lang: AppLanguage = currentLanguage): string {
  return lang === 'en' ? 'Tabletky' : 'Таблетки';
}

export function pluralEn(n: number, singular: string, plural: string): string {
  return Math.abs(n) === 1 ? singular : plural;
}

const EN_FORM_META: Record<
  MedicationForm,
  { label: string; shortUnit: string; singular: string; plural: string }
> = {
  tablet: { label: 'Tablets', shortUnit: 'pcs', singular: 'tablet', plural: 'tablets' },
  capsule: { label: 'Capsules', shortUnit: 'pcs', singular: 'capsule', plural: 'capsules' },
  syrup: { label: 'Syrup / solution', shortUnit: 'ml', singular: 'ml', plural: 'ml' },
  drops: { label: 'Drops', shortUnit: 'drops', singular: 'drop', plural: 'drops' },
  powder: { label: 'Powder / sachet', shortUnit: 'sachet', singular: 'sachet', plural: 'sachets' },
  spray: { label: 'Spray', shortUnit: 'sprays', singular: 'spray', plural: 'sprays' },
  ointment: {
    label: 'Ointment / cream',
    shortUnit: 'appl.',
    singular: 'application',
    plural: 'applications',
  },
  other: { label: 'Other', shortUnit: 'units', singular: 'unit', plural: 'units' },
};

const UK_FORM_LABELS: Record<MedicationForm, string> = {
  tablet: 'Таблетки',
  capsule: 'Капсули',
  syrup: 'Сироп / розчин',
  drops: 'Краплі',
  powder: 'Порошок / саше',
  spray: 'Спрей',
  ointment: 'Мазь / крем',
  other: 'Інше',
};

const UK_FORM_SHORT_UNITS: Record<MedicationForm, string> = {
  tablet: 'шт.',
  capsule: 'шт.',
  syrup: 'мл',
  drops: 'крап.',
  powder: 'саше',
  spray: 'вприск.',
  ointment: 'нанес.',
  other: 'од.',
};

export function getLocalizedFormLabel(
  form: MedicationForm,
  customForm?: string,
  lang: AppLanguage = currentLanguage
): string {
  if (form === 'other' && customForm?.trim()) {
    return customForm.trim();
  }
  if (lang === 'en') {
    return EN_FORM_META[form]?.label || 'Other';
  }
  return UK_FORM_LABELS[form] || 'Інше';
}

export function getLocalizedFormShortUnit(
  form: MedicationForm,
  lang: AppLanguage = currentLanguage
): string {
  if (lang === 'en') {
    return EN_FORM_META[form]?.shortUnit || 'units';
  }
  return UK_FORM_SHORT_UNITS[form] || 'од.';
}

export function getEnglishFormUnit(form: MedicationForm, amount: number): string {
  const meta = EN_FORM_META[form] || EN_FORM_META.other;
  return pluralEn(amount, meta.singular, meta.plural);
}

const EN_UNIT_MAP: Record<string, [string, string]> = {
  'шт': ['pc', 'pcs'],
  'шт.': ['pc', 'pcs'],
  'штука': ['pc', 'pcs'],
  'штуки': ['pc', 'pcs'],
  'штук': ['pc', 'pcs'],
  'табл': ['tab.', 'tabs'],
  'табл.': ['tab.', 'tabs'],
  'таблетка': ['tablet', 'tablets'],
  'таблетки': ['tablet', 'tablets'],
  'таблеток': ['tablet', 'tablets'],
  'капс': ['cap.', 'caps'],
  'капс.': ['cap.', 'caps'],
  'капсула': ['capsule', 'capsules'],
  'капсули': ['capsule', 'capsules'],
  'капсул': ['capsule', 'capsules'],
  'мл': ['ml', 'ml'],
  'мг': ['mg', 'mg'],
  'г': ['g', 'g'],
  'мкг': ['mcg', 'mcg'],
  'крап': ['drop', 'drops'],
  'крап.': ['drop', 'drops'],
  'крапля': ['drop', 'drops'],
  'краплі': ['drop', 'drops'],
  'крапель': ['drop', 'drops'],
  'саше': ['sachet', 'sachets'],
  'пакет': ['packet', 'packets'],
  'пакетик': ['sachet', 'sachets'],
  'пакетики': ['sachet', 'sachets'],
  'пакетиків': ['sachet', 'sachets'],
  'вприск': ['spray', 'sprays'],
  'вприск.': ['spray', 'sprays'],
  'вприскування': ['spray', 'sprays'],
  'вприскувань': ['spray', 'sprays'],
  'нанес': ['appl.', 'appl.'],
  'нанес.': ['appl.', 'appl.'],
  'нанесення': ['application', 'applications'],
  'нанесень': ['application', 'applications'],
  'од': ['unit', 'units'],
  'од.': ['unit', 'units'],
  'одиниця': ['unit', 'units'],
  'одиниці': ['unit', 'units'],
  'одиниць': ['unit', 'units'],
  'флакон': ['bottle', 'bottles'],
  'флакони': ['bottle', 'bottles'],
  'флаконів': ['bottle', 'bottles'],
  'ампула': ['ampoule', 'ampoules'],
  'ампули': ['ampoule', 'ampoules'],
  'ампул': ['ampoule', 'ampoules'],
  'свічка': ['suppository', 'suppositories'],
  'свічки': ['suppository', 'suppositories'],
  'свічок': ['suppository', 'suppositories'],
  'упаковка': ['pack', 'packs'],
  'упаковки': ['pack', 'packs'],
  'упаковок': ['pack', 'packs'],
  'уп.': ['pack', 'packs'],
  'пластир': ['patch', 'patches'],
  'пластирі': ['patch', 'patches'],
  'пластирів': ['patch', 'patches'],
  'доза': ['dose', 'doses'],
  'дози': ['dose', 'doses'],
  'доз': ['dose', 'doses'],
  "ін'єкція": ['injection', 'injections'],
  "ін'єкції": ['injection', 'injections'],
  "ін'єкцій": ['injection', 'injections'],
};

export function formatEnglishUnit(quantity: number, rawUnit?: string): string {
  const trimmed = rawUnit?.trim();
  if (!trimmed) return pluralEn(quantity, 'pc', 'pcs');
  const lower = trimmed.toLowerCase().replace(/[’`]/g, "'");
  const mapped = EN_UNIT_MAP[lower];
  if (mapped) {
    return pluralEn(quantity, mapped[0], mapped[1]);
  }
  return trimmed;
}

const UK_MEAL_LABELS: Record<MealTiming, string> = {
  any: 'Незалежно від їжі',
  before: 'До їжі',
  during: 'Під час їжі',
  after: 'Після їжі',
};

const EN_MEAL_LABELS: Record<MealTiming, string> = {
  any: 'Regardless of meals',
  before: 'Before meals',
  during: 'With meals',
  after: 'After meals',
};

export function getMealTimingLabel(
  timing: MealTiming,
  lang: AppLanguage = currentLanguage
): string {
  return lang === 'en' ? EN_MEAL_LABELS[timing] : UK_MEAL_LABELS[timing];
}

const UK_RELATION_LABELS: Record<ProfileRelation, string> = {
  self: 'Особистий профіль',
  child: 'Дитина',
  parent: 'Батьки',
  partner: 'Партнер',
  other: 'Близька людина',
};

const EN_RELATION_LABELS: Record<ProfileRelation, string> = {
  self: 'Personal profile',
  child: 'Child',
  parent: 'Parents',
  partner: 'Partner',
  other: 'Loved one',
};

export function getRelationLabel(
  relation: ProfileRelation,
  lang: AppLanguage = currentLanguage
): string {
  return lang === 'en' ? EN_RELATION_LABELS[relation] : UK_RELATION_LABELS[relation];
}

const UK_COLOR_LABELS: Record<ProfileColor, string> = {
  teal: 'Бірюзовий',
  sky: 'Блакитний',
  amber: 'Медовий',
  rose: 'Кораловий',
  indigo: 'Синій',
};

const EN_COLOR_LABELS: Record<ProfileColor, string> = {
  teal: 'Teal',
  sky: 'Sky blue',
  amber: 'Amber',
  rose: 'Coral',
  indigo: 'Indigo',
};

export function getProfileColorLabel(
  color: ProfileColor,
  lang: AppLanguage = currentLanguage
): string {
  return lang === 'en' ? EN_COLOR_LABELS[color] : UK_COLOR_LABELS[color];
}

const UK_PERIOD_LABELS: Record<TimePeriod, string> = {
  night: 'Ніч',
  morning: 'Ранок',
  afternoon: 'День',
  evening: 'Вечір',
};

const EN_PERIOD_LABELS: Record<TimePeriod, string> = {
  night: 'Night',
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening',
};

export function getPeriodLabel(
  period: TimePeriod,
  lang: AppLanguage = currentLanguage
): string {
  return lang === 'en' ? EN_PERIOD_LABELS[period] : UK_PERIOD_LABELS[period];
}

const EN_MELODY_META: Record<NotificationMelodyId, { label: string; description: string }> = {
  bell: { label: 'Soft bell', description: 'Warm double chime' },
  marimba: { label: 'Marimba', description: 'Calm wooden melody' },
  crystal: { label: 'Crystal', description: 'Clear sparkling arpeggio' },
  morning: { label: 'Morning note', description: 'Gentle rising chord' },
  alert: { label: 'Crisp signal', description: 'Distinct short double tone' },
};

const UK_MELODY_META: Record<NotificationMelodyId, { label: string; description: string }> = {
  bell: { label: "М'який дзвіночок", description: 'Теплий подвійний передзвін' },
  marimba: { label: 'Марімба', description: 'Спокійна дерев’яна мелодія' },
  crystal: { label: 'Кришталь', description: 'Дзвінкий прозорий перелив' },
  morning: { label: 'Ранкова нота', description: 'Ніжний висхідний акорд' },
  alert: { label: 'Чіткий сигнал', description: 'Виразний короткий подвійний тон' },
};

export function getMelodyMeta(
  id: NotificationMelodyId,
  lang: AppLanguage = currentLanguage
): { label: string; description: string } {
  if (lang === 'en') {
    return EN_MELODY_META[id] || EN_MELODY_META.bell;
  }
  return UK_MELODY_META[id] || UK_MELODY_META.bell;
}

const DEFAULT_CATEGORY_EN_MAP: Record<string, string> = {
  'дітям': 'For kids',
  'від болю': 'Pain relief',
  'антибіотики': 'Antibiotics',
  'від температури': 'Fever & cold',
};

export function getCategoryDisplayLabel(
  category: string,
  lang: AppLanguage = currentLanguage
): string {
  const trimmed = category.trim();
  if (!trimmed) return '';
  if (lang === 'en') {
    const mapped = DEFAULT_CATEGORY_EN_MAP[trimmed.toLocaleLowerCase('uk')];
    if (mapped) return mapped;
  }
  return trimmed;
}

export function getProfileDisplayName(
  profile: Pick<Profile, 'id' | 'name' | 'relation'>,
  lang: AppLanguage = currentLanguage
): string {
  if (lang === 'en') {
    if (profile.id === 'profile-self' && profile.name === 'Мені') return 'Me';
    if (profile.id === 'profile-child' && profile.name === 'Дитині') return 'Child';
  }
  if (lang === 'uk') {
    if (profile.id === 'profile-self' && profile.name === 'Me') return 'Мені';
    if (profile.id === 'profile-child' && profile.name === 'Child') return 'Дитині';
  }
  return profile.name;
}
