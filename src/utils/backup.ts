import { isValidLanguage, tr } from '../i18n';
import {
  CabinetChangeEvent,
  CabinetItem,
  DoseLog,
  MEDICATION_FORMS,
  MealTiming,
  Medication,
  MedicationForm,
  NotificationSettings,
  PROFILE_COLOR_STYLES,
  Profile,
  ProfileColor,
  ProfileRelation,
  ScheduleMode,
} from '../types/medication';
import { sanitizeCabinetItems } from './cabinet';
import { sanitizeCabinetChangelog } from './cabinetSync';
import { DEFAULT_MELODY_ID, isValidMelodyId } from './melodies';
import {
  isNativeAndroidApp,
  saveNativeBackupFile,
  shareNativeFile,
} from './nativeNotifications';
import { getTodayKey } from './schedule';

export interface AppBackupData {
  version: 1;
  app: 'tabletky';
  exportedAt: string;
  profiles: Profile[];
  medications: Medication[];
  logs: Record<string, DoseLog>;
  cabinetItems?: CabinetItem[];
  cabinetChangelog?: CabinetChangeEvent[];
  notificationSettings?: NotificationSettings;
}

export interface ParsedBackupResult {
  data: AppBackupData;
  stats: {
    profilesCount: number;
    medicationsCount: number;
    logsCount: number;
    cabinetCount: number;
  };
}

const VALID_FORMS = new Set<string>(Object.keys(MEDICATION_FORMS));
const VALID_COLORS = new Set<string>(Object.keys(PROFILE_COLOR_STYLES));
const VALID_RELATIONS = new Set<ProfileRelation>(['self', 'child', 'parent', 'partner', 'other']);
const VALID_MEAL_TIMINGS = new Set<MealTiming>(['any', 'before', 'during', 'after']);
const VALID_SCHEDULE_MODES = new Set<ScheduleMode>(['fixed', 'interval', 'after_med']);

export function createBackupPayload(params: {
  profiles: Profile[];
  medications: Medication[];
  logs: Record<string, DoseLog>;
  cabinetItems?: CabinetItem[];
  cabinetChangelog?: CabinetChangeEvent[];
  notificationSettings: NotificationSettings;
}): AppBackupData {
  return {
    version: 1,
    app: 'tabletky',
    exportedAt: new Date().toISOString(),
    profiles: params.profiles,
    medications: params.medications,
    logs: params.logs,
    cabinetItems: params.cabinetItems,
    cabinetChangelog: params.cabinetChangelog,
    notificationSettings: params.notificationSettings,
  };
}

export async function downloadBackupJSON(
  backup: AppBackupData
): Promise<{ filename: string; location: string }> {
  const json = JSON.stringify(backup, null, 2);
  const filename = tr(
    `Таблетки-резервна-копія-${getTodayKey()}.txt`,
    `Tabletky-backup-${getTodayKey()}.txt`
  );

  if (isNativeAndroidApp()) {
    return await saveNativeBackupFile(filename, json, 'text/plain');
  }

  const blob = new Blob([json], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return { filename, location: tr('Завантаження (Downloads)', 'Downloads') };
}

export async function shareBackupFile(backup: AppBackupData): Promise<boolean> {
  const json = JSON.stringify(backup, null, 2);
  const filename = tr(
    `Таблетки-резервна-копія-${getTodayKey()}.txt`,
    `Tabletky-backup-${getTodayKey()}.txt`
  );
  const title = tr(
    `Резервна копія «Таблетки» (${getTodayKey()})`,
    `Tabletky Backup (${getTodayKey()})`
  );

  if (isNativeAndroidApp()) {
    return await shareNativeFile({
      title,
      filename,
      content: json,
      mimeType: 'text/plain',
    });
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([json], filename, { type: 'text/plain' });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({ title, files: [file] });
        return true;
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return true;
    }
  }

  await downloadBackupJSON(backup);
  return true;
}

export function parseAndValidateBackupJSON(rawText: string): ParsedBackupResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error(
      tr('Файл пошкоджено або це не коректний JSON.', 'The file is damaged or not valid JSON.')
    );
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error(
      tr('Невірний формат файлу резервної копії.', 'Invalid backup file format.')
    );
  }

  const obj = parsed as Record<string, unknown>;

  if (!Array.isArray(obj.profiles) || !Array.isArray(obj.medications)) {
    throw new Error(
      tr(
        'У файлі відсутні списки профілів або ліків.',
        'The file is missing profiles or medications lists.'
      )
    );
  }

  // Validate & sanitize profiles
  const profiles: Profile[] = [];
  const profileIds = new Set<string>();

  for (const item of obj.profiles) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    if (typeof p.id !== 'string' || !p.id.trim() || typeof p.name !== 'string' || !p.name.trim()) {
      continue;
    }
    const relation: ProfileRelation =
      typeof p.relation === 'string' && VALID_RELATIONS.has(p.relation as ProfileRelation)
        ? (p.relation as ProfileRelation)
        : 'other';
    const color: ProfileColor =
      typeof p.color === 'string' && VALID_COLORS.has(p.color)
        ? (p.color as ProfileColor)
        : 'teal';

    const avatarUrl =
      typeof p.avatarUrl === 'string' && p.avatarUrl.startsWith('data:image/')
        ? p.avatarUrl
        : undefined;

    profiles.push({
      id: p.id.trim(),
      name: p.name.trim().slice(0, 60),
      relation,
      color,
      avatarUrl,
      isDefault: Boolean(p.isDefault),
    });
    profileIds.add(p.id.trim());
  }

  if (profiles.length === 0) {
    throw new Error(
      tr(
        'У файлі не знайдено жодного коректного профілю.',
        'No valid profile was found in this file.'
      )
    );
  }

  const fallbackProfileId = profiles[0].id;

  // Validate & sanitize medications
  const medications: Medication[] = [];
  for (const item of obj.medications) {
    if (!item || typeof item !== 'object') continue;
    const m = item as Record<string, unknown>;
    if (typeof m.id !== 'string' || !m.id.trim() || typeof m.name !== 'string' || !m.name.trim()) {
      continue;
    }

    const isLegacyInjection = m.form === 'injection';
    const form: MedicationForm = isLegacyInjection
      ? 'other'
      : typeof m.form === 'string' && VALID_FORMS.has(m.form)
      ? (m.form as MedicationForm)
      : 'tablet';

    const customForm =
      form === 'other'
        ? typeof m.customForm === 'string' && m.customForm.trim()
          ? m.customForm.trim().slice(0, 60)
          : isLegacyInjection
          ? "Ін'єкція"
          : undefined
        : undefined;

    const rawTimes = Array.isArray(m.scheduleTimes)
      ? m.scheduleTimes.filter(
          (t): t is string => typeof t === 'string' && /^\d{2}:\d{2}$/.test(t)
        )
      : [];
    const scheduleTimes = rawTimes.length > 0 ? Array.from(new Set(rawTimes)).sort() : ['09:00'];

    const dosageAmount =
      typeof m.dosageAmount === 'number' && Number.isFinite(m.dosageAmount) && m.dosageAmount > 0
        ? m.dosageAmount
        : 1;

    const durationDays =
      m.durationDays === null
        ? null
        : typeof m.durationDays === 'number' && Number.isFinite(m.durationDays) && m.durationDays >= 1
        ? Math.round(m.durationDays)
        : null;

    const startDate =
      typeof m.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(m.startDate)
        ? m.startDate
        : getTodayKey();

    const mealTiming: MealTiming =
      typeof m.mealTiming === 'string' && VALID_MEAL_TIMINGS.has(m.mealTiming as MealTiming)
        ? (m.mealTiming as MealTiming)
        : 'any';

    const profileId =
      typeof m.profileId === 'string' && profileIds.has(m.profileId)
        ? m.profileId
        : fallbackProfileId;

    const scheduleMode: ScheduleMode | undefined =
      typeof m.scheduleMode === 'string' && VALID_SCHEDULE_MODES.has(m.scheduleMode as ScheduleMode)
        ? (m.scheduleMode as ScheduleMode)
        : undefined;

    medications.push({
      id: m.id.trim(),
      profileId,
      cabinetItemId:
        typeof m.cabinetItemId === 'string' && m.cabinetItemId.trim()
          ? m.cabinetItemId.trim()
          : undefined,
      name: m.name.trim().slice(0, 120),
      form,
      customForm,
      dosageAmount,
      strength: typeof m.strength === 'string' && m.strength.trim() ? m.strength.trim() : undefined,
      timesPerDay: scheduleTimes.length,
      scheduleTimes,
      scheduleMode,
      intervalHours:
        typeof m.intervalHours === 'number' && Number.isFinite(m.intervalHours) && m.intervalHours > 0
          ? m.intervalHours
          : undefined,
      intervalStartTime:
        typeof m.intervalStartTime === 'string' && /^\d{2}:\d{2}$/.test(m.intervalStartTime)
          ? m.intervalStartTime
          : undefined,
      intervalIncludeNight:
        typeof m.intervalIncludeNight === 'boolean' ? m.intervalIncludeNight : undefined,
      afterMedicationId:
        typeof m.afterMedicationId === 'string' && m.afterMedicationId.trim()
          ? m.afterMedicationId.trim()
          : undefined,
      afterMinutes:
        typeof m.afterMinutes === 'number' && Number.isFinite(m.afterMinutes) && m.afterMinutes > 0
          ? Math.round(m.afterMinutes)
          : undefined,
      minIntervalHours:
        typeof m.minIntervalHours === 'number' &&
        Number.isFinite(m.minIntervalHours) &&
        m.minIntervalHours > 0
          ? m.minIntervalHours
          : undefined,
      autoShiftOnDelay:
        typeof m.autoShiftOnDelay === 'boolean' ? m.autoShiftOnDelay : undefined,
      durationDays,
      startDate,
      mealTiming,
      notes: typeof m.notes === 'string' && m.notes.trim() ? m.notes.trim() : undefined,
      active: typeof m.active === 'boolean' ? m.active : true,
      archived: typeof m.archived === 'boolean' ? m.archived : undefined,
      archivedAt:
        typeof m.archivedAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(m.archivedAt)
          ? m.archivedAt
          : undefined,
      createdAt:
        typeof m.createdAt === 'string' && m.createdAt ? m.createdAt : new Date().toISOString(),
    });
  }

  // Validate & sanitize dose logs
  const logs: Record<string, DoseLog> = {};
  if (obj.logs && typeof obj.logs === 'object' && !Array.isArray(obj.logs)) {
    for (const [key, value] of Object.entries(obj.logs as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') continue;
      const entry = value as Record<string, unknown>;
      if (
        typeof entry.medicationId === 'string' &&
        typeof entry.date === 'string' &&
        typeof entry.scheduledTime === 'string' &&
        (entry.status === 'taken' || entry.status === 'skipped')
      ) {
        logs[key] = {
          doseKey: typeof entry.doseKey === 'string' ? entry.doseKey : key,
          medicationId: entry.medicationId,
          date: entry.date,
          scheduledTime: entry.scheduledTime,
          status: entry.status,
          recordedAt:
            typeof entry.recordedAt === 'string' ? entry.recordedAt : new Date().toISOString(),
        };
      }
    }
  }

  const cabinetItems = sanitizeCabinetItems(obj.cabinetItems);
  const cabinetChangelog = sanitizeCabinetChangelog(obj.cabinetChangelog);

  let notificationSettings: NotificationSettings | undefined;
  if (obj.notificationSettings && typeof obj.notificationSettings === 'object') {
    const ns = obj.notificationSettings as Record<string, unknown>;
    const rawScale =
      typeof ns.widgetFontScale === 'number' && Number.isFinite(ns.widgetFontScale)
        ? ns.widgetFontScale
        : 1;
    const widgetFontScale = Math.round(Math.max(0.85, Math.min(1.25, rawScale)) * 100) / 100;
    notificationSettings = {
      enabled: typeof ns.enabled === 'boolean' ? ns.enabled : true,
      soundEnabled: typeof ns.soundEnabled === 'boolean' ? ns.soundEnabled : true,
      vibrationEnabled: typeof ns.vibrationEnabled === 'boolean' ? ns.vibrationEnabled : true,
      melody: isValidMelodyId(ns.melody) ? ns.melody : DEFAULT_MELODY_ID,
      hideMedNameInTray: Boolean(ns.hideMedNameInTray),
      largeFont: Boolean(ns.largeFont),
      widgetFontScale,
      language: isValidLanguage(ns.language) ? ns.language : undefined,
    };
  }

  const data: AppBackupData = {
    version: 1,
    app: 'tabletky',
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    profiles,
    medications,
    logs,
    cabinetItems,
    cabinetChangelog,
    notificationSettings,
  };

  return {
    data,
    stats: {
      profilesCount: profiles.length,
      medicationsCount: medications.length,
      logsCount: Object.keys(logs).length,
      cabinetCount: cabinetItems.length,
    },
  };
}
