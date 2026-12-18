import { Capacitor, PluginListenerHandle, registerPlugin } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import {
  AppLanguage,
  getAppLanguage,
  getMealTimingLabel,
  getProfileDisplayName,
  tr,
} from '../i18n';
import {
  CabinetItem,
  DoseLog,
  Medication,
  NotificationMelodyId,
  NotificationSettings,
  Profile,
  SnoozedDose,
} from '../types/medication';
import { getCabinetStockInfo, getExpiryMilestones } from './cabinet';
import { DEFAULT_MELODY_ID } from './melodies';
import { NotificationPermissionState } from './notifications';
import {
  addDays,
  formatDaysUk,
  formatDosageUk,
  getTodayKey,
  isMedicationActiveOnDate,
  makeDoseKey,
  resolveMedicationDaySlots,
} from './schedule';

export interface NativeAlarmPayload {
  id: number;
  triggerAtMs: number;
  title: string;
  body: string;
  doseKey: string;
  medicationId: string;
  medName: string;
  profileName: string;
  dosageText: string;
  mealPart: string;
  date: string;
  scheduledTime: string;
  nominalTime?: string;
  melody: NotificationMelodyId;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  afterOneHourSnooze: boolean;
  isTest: boolean;
  isCabinetAlert?: boolean;
  hideMedName?: boolean;
  language?: AppLanguage;
}

export interface NativeBackgroundActionEvent {
  actionId: string;
  doseKey: string;
  medicationId: string;
  date: string;
  scheduledTime: string;
  recordedAt?: string;
  snoozeUntil?: number;
  afterOneHourSnooze?: boolean;
}

export interface NativeSoundStatus {
  notificationsEnabled: boolean;
  ringerMode: 'normal' | 'vibrate' | 'silent';
  notificationVolume: number;
  maxNotificationVolume: number;
  dndMuted: boolean;
  channelMuted: boolean;
  channelVibrationEnabled: boolean;
}

export interface NativeWidgetDoseItem {
  doseKey: string;
  medicationId: string;
  medName: string;
  profileName: string;
  dosageText: string;
  mealPart: string;
  form: string;
  scheduledTime: string;
  nominalTime: string;
  status: 'none' | 'taken' | 'skipped';
  recordedAt?: string;
  snoozeUntil?: number;
  afterOneHourSnooze?: boolean;
}

export interface NativeWidgetSnapshot {
  generatedAt: number;
  multipleProfiles: boolean;
  hideMedName: boolean;
  widgetFontScale: number;
  melody: NotificationMelodyId;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  language?: AppLanguage;
  days: Record<string, NativeWidgetDoseItem[]>;
}

interface TabletkyAlarmPluginInterface {
  initChannels(): Promise<void>;
  getSoundStatus(options?: { melody?: NotificationMelodyId }): Promise<NativeSoundStatus>;
  openSoundSettings(options?: {
    target?: 'sound' | 'notifications' | 'channel';
    melody?: NotificationMelodyId;
  }): Promise<void>;
  syncAlarms(options: { alarms: NativeAlarmPayload[] }): Promise<void>;
  scheduleSnooze(options: {
    alarm: NativeAlarmPayload;
    snoozeUntil: number;
    afterOneHourSnooze: boolean;
  }): Promise<void>;
  cancelDose(options: { doseKey: string }): Promise<void>;
  scheduleTest(options: { alarm: NativeAlarmPayload }): Promise<void>;
  consumePendingActions(): Promise<{ actions?: NativeBackgroundActionEvent[] }>;
  consumeTapPayload(): Promise<{ alarm?: Record<string, unknown> }>;
  saveBackupFile(options: {
    filename: string;
    content: string;
    mimeType?: string;
    isBase64?: boolean;
  }): Promise<{ saved: boolean; filename: string; location: string }>;
  shareFile(options: {
    title: string;
    filename: string;
    content: string;
    mimeType?: string;
    isBase64?: boolean;
  }): Promise<void>;
  consumeIncomingBackup(): Promise<{ content?: string }>;
  shareText(options: { title: string; text: string }): Promise<void>;
  showInfoNotification(options: { alarm: NativeAlarmPayload }): Promise<void>;
  updateWidgetData(options: { snapshot: NativeWidgetSnapshot }): Promise<void>;
  requestCameraPermission(): Promise<{ granted: boolean }>;
  sendLocalLanPair(options: {
    urls: string[];
    payload: string;
    path?: '/api/pair' | '/api/sync';
  }): Promise<{
    ok: boolean;
    status?: number;
    url?: string;
    deviceName?: string;
    responseText?: string;
    error?: string;
  }>;
  addListener(
    eventName: 'alarmTapped' | 'alarmReceivedInForeground',
    listenerFunc: (alarm: Record<string, unknown>) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'backgroundAction',
    listenerFunc: (event: NativeBackgroundActionEvent) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'backupFileOpened',
    listenerFunc: (event: { content?: string }) => void
  ): Promise<PluginListenerHandle>;
  exitApp(): Promise<void>;
  addListener(
    eventName: 'hardwareBackPressed',
    listenerFunc: () => void
  ): Promise<PluginListenerHandle>;
}

const TabletkyAlarm = registerPlugin<TabletkyAlarmPluginInterface>('TabletkyAlarm');

const AUTO_FOLLOWUP_OFFSETS_MIN = [0, 10, 20, 30]; // Auto-reminds every 10 min if swiped/ignored
const MAX_SCHEDULED_NOTIFICATIONS = 56;
const SCHEDULE_HORIZON_DAYS = 7;
const CABINET_HORIZON_DAYS = 100;

let legacyCleared = false;

export function isNativeAndroidApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function hashToBaseId(key: string): number {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ((Math.abs(hash) % 179999000) + 1000) * 10;
}

function getBaseAlarmIds(doseKey: string): number[] {
  const base = hashToBaseId(`base:${doseKey}`);
  return AUTO_FOLLOWUP_OFFSETS_MIN.map((_, idx) => base + idx);
}

export async function initNativeNotifications(): Promise<void> {
  if (!isNativeAndroidApp()) return;

  // Cancel any leftover notifications from the legacy plugin so there are zero duplicates
  if (!legacyCleared) {
    legacyCleared = true;
    try {
      const pending = await LocalNotifications.getPending();
      if (pending.notifications.length > 0) {
        await LocalNotifications.cancel({
          notifications: pending.notifications.map((n) => ({ id: n.id })),
        });
      }
    } catch {}
  }

  try {
    await TabletkyAlarm.initChannels();
  } catch {}
}

export async function checkNativeNotificationPermission(): Promise<NotificationPermissionState> {
  if (!isNativeAndroidApp()) return 'unsupported';
  try {
    const status = await LocalNotifications.checkPermissions();
    if (status.display === 'granted') return 'granted';
    if (status.display === 'denied') return 'denied';
    return 'default';
  } catch {
    return 'default';
  }
}

export async function requestNativeNotificationPermission(): Promise<NotificationPermissionState> {
  if (!isNativeAndroidApp()) return 'unsupported';
  try {
    await initNativeNotifications();
    const status = await LocalNotifications.requestPermissions();
    if (status.display === 'granted') return 'granted';
    if (status.display === 'denied') return 'denied';
    return 'default';
  } catch {
    return 'default';
  }
}

export async function getNativeSoundStatus(
  melody: NotificationMelodyId = DEFAULT_MELODY_ID
): Promise<NativeSoundStatus | null> {
  if (!isNativeAndroidApp()) return null;
  try {
    return await TabletkyAlarm.getSoundStatus({ melody });
  } catch {
    return null;
  }
}

export async function openNativeSoundSettings(
  target: 'sound' | 'notifications' | 'channel' = 'sound',
  melody: NotificationMelodyId = DEFAULT_MELODY_ID
): Promise<void> {
  if (!isNativeAndroidApp()) return;
  try {
    await TabletkyAlarm.openSoundSettings({ target, melody });
  } catch {}
}

export async function saveNativeBackupFile(
  filename: string,
  content: string,
  mimeType = 'text/plain',
  isBase64 = false
): Promise<{ filename: string; location: string }> {
  const res = await TabletkyAlarm.saveBackupFile({
    filename,
    content,
    mimeType,
    isBase64,
  });
  return {
    filename: res?.filename || filename,
    location: res?.location || tr('Завантаження (Downloads)', 'Downloads'),
  };
}

export async function shareNativeFile(params: {
  title: string;
  filename: string;
  content: string;
  mimeType?: string;
  isBase64?: boolean;
}): Promise<boolean> {
  if (!isNativeAndroidApp()) return false;
  try {
    await TabletkyAlarm.shareFile({
      title: params.title,
      filename: params.filename,
      content: params.content,
      mimeType: params.mimeType || 'text/plain',
      isBase64: Boolean(params.isBase64),
    });
    return true;
  } catch {
    return false;
  }
}

export async function consumeIncomingNativeBackup(): Promise<string | null> {
  if (!isNativeAndroidApp()) return null;
  try {
    const res = await TabletkyAlarm.consumeIncomingBackup();
    return typeof res?.content === 'string' && res.content.trim() ? res.content : null;
  } catch {
    return null;
  }
}

export async function shareNativeText(title: string, text: string): Promise<boolean> {
  if (!isNativeAndroidApp()) return false;
  try {
    await TabletkyAlarm.shareText({ title, text });
    return true;
  } catch {
    return false;
  }
}

export async function requestNativeCameraPermission(): Promise<boolean> {
  if (!isNativeAndroidApp()) return true;
  try {
    const res = await TabletkyAlarm.requestCameraPermission();
    return Boolean(res?.granted);
  } catch {
    return false;
  }
}

export async function sendNativeLocalLanPair(
  urls: string[],
  payload: string,
  path: '/api/pair' | '/api/sync' = '/api/pair'
): Promise<{
  ok: boolean;
  status?: number;
  url?: string;
  deviceName?: string;
  responseText?: string;
  error?: string;
}> {
  if (!isNativeAndroidApp()) {
    return {
      ok: false,
      error: tr('Не нативна платформа Android.', 'Not running on native Android.'),
    };
  }
  try {
    return await TabletkyAlarm.sendLocalLanPair({ urls, payload, path });
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : tr(
              'Помилка передачі даних по локальній мережі.',
              'Failed to send data over local Wi-Fi.'
            ),
    };
  }
}

export async function showNativeInfoNotification(params: {
  tagKey: string;
  title: string;
  body: string;
  settings: NotificationSettings;
}): Promise<void> {
  if (!isNativeAndroidApp()) return;
  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;
    await initNativeNotifications();

    const id = hashToBaseId(`info:${params.tagKey}`) + 7;
    await TabletkyAlarm.showInfoNotification({
      alarm: {
        id,
        triggerAtMs: Date.now(),
        title: params.title,
        body: params.body,
        doseKey: params.tagKey,
        medicationId: '',
        medName: params.title,
        profileName: '',
        dosageText: '',
        mealPart: '',
        date: getTodayKey(),
        scheduledTime: '',
        melody: params.settings.melody || DEFAULT_MELODY_ID,
        soundEnabled: params.settings.soundEnabled,
        vibrationEnabled: params.settings.vibrationEnabled,
        afterOneHourSnooze: false,
        isTest: false,
        isCabinetAlert: true,
        language: params.settings.language || getAppLanguage(),
      },
    });
  } catch {}
}

export async function cancelNativeDoseNotifications(doseKey: string): Promise<void> {
  if (!isNativeAndroidApp()) return;
  try {
    await TabletkyAlarm.cancelDose({ doseKey });
  } catch {}
}

export async function consumePendingNativeActions(): Promise<NativeBackgroundActionEvent[]> {
  if (!isNativeAndroidApp()) return [];
  try {
    const res = await TabletkyAlarm.consumePendingActions();
    return Array.isArray(res?.actions) ? res.actions : [];
  } catch {
    return [];
  }
}

export async function consumePendingNativeTap(): Promise<Record<string, unknown> | null> {
  if (!isNativeAndroidApp()) return null;
  try {
    const res = await TabletkyAlarm.consumeTapPayload();
    return res?.alarm || null;
  } catch {
    return null;
  }
}

export async function syncNativeWidgetSnapshot(
  medications: Medication[],
  profiles: Profile[],
  logs: Record<string, DoseLog>,
  snoozed: SnoozedDose[],
  settings: NotificationSettings
): Promise<void> {
  if (!isNativeAndroidApp()) return;

  try {
    const profileMap = new Map(profiles.map((p) => [p.id, p]));
    const medMap = new Map(medications.map((m) => [m.id, m]));
    const snoozedMap = new Map(snoozed.map((s) => [s.doseKey, s]));
    const todayKey = getTodayKey();
    const days: Record<string, NativeWidgetDoseItem[]> = {};

    const logsByDateMed = new Map<string, DoseLog[]>();
    for (const entry of Object.values(logs)) {
      const key = `${entry.date}|${entry.medicationId}`;
      const list = logsByDateMed.get(key);
      if (list) list.push(entry);
      else logsByDateMed.set(key, [entry]);
    }

    for (let dayOffset = 0; dayOffset < SCHEDULE_HORIZON_DAYS; dayOffset++) {
      const dateKey = addDays(todayKey, dayOffset);
      const dayItems: NativeWidgetDoseItem[] = [];

      for (const med of medications) {
        const isActiveOnDate = isMedicationActiveOnDate(med, dateKey);
        const dayLogs = logsByDateMed.get(`${dateKey}|${med.id}`) || [];
        if (!isActiveOnDate && dayLogs.length === 0) continue;

        const profile = profileMap.get(med.profileId);
        if (!profile) continue;

        const dosageText = formatDosageUk(med.dosageAmount, med.form, med.strength, med.customForm);
        const mealPart =
          med.mealTiming !== 'any' ? getMealTimingLabel(med.mealTiming) : '';
        const profileDisplayName = getProfileDisplayName(profile);

        const slots = resolveMedicationDaySlots(med, medMap, logs, dateKey);
        const matchedKeys = new Set<string>();

        for (const slot of slots) {
          const doseKey = makeDoseKey(med.id, dateKey, slot.nominalTime);
          const log = logs[doseKey];
          if (!isActiveOnDate && !log) continue;
          if (log) matchedKeys.add(doseKey);

          const snooze = snoozedMap.get(doseKey);

          dayItems.push({
            doseKey,
            medicationId: med.id,
            medName: med.name,
            profileName: profileDisplayName,
            dosageText,
            mealPart,
            form: med.form,
            scheduledTime: slot.effectiveTime,
            nominalTime: slot.nominalTime,
            status: log?.status === 'taken' ? 'taken' : log?.status === 'skipped' ? 'skipped' : 'none',
            recordedAt: log?.recordedAt,
            snoozeUntil: snooze?.snoozeUntil,
            afterOneHourSnooze: snooze?.afterOneHourSnooze,
          });
        }

        for (const orphanLog of dayLogs) {
          if (matchedKeys.has(orphanLog.doseKey)) continue;
          dayItems.push({
            doseKey: orphanLog.doseKey,
            medicationId: med.id,
            medName: med.name,
            profileName: profileDisplayName,
            dosageText,
            mealPart,
            form: med.form,
            scheduledTime: orphanLog.scheduledTime,
            nominalTime: orphanLog.scheduledTime,
            status: orphanLog.status === 'taken' ? 'taken' : 'skipped',
            recordedAt: orphanLog.recordedAt,
          });
        }
      }

      dayItems.sort((a, b) => {
        if (a.scheduledTime !== b.scheduledTime) {
          return a.scheduledTime.localeCompare(b.scheduledTime);
        }
        return a.medName.localeCompare(b.medName, getAppLanguage() === 'en' ? 'en' : 'uk');
      });

      days[dateKey] = dayItems;
    }

    const rawScale =
      typeof settings.widgetFontScale === 'number' && Number.isFinite(settings.widgetFontScale)
        ? settings.widgetFontScale
        : 1;
    const widgetFontScale = Math.round(Math.max(0.85, Math.min(1.25, rawScale)) * 100) / 100;
    const language = settings.language || getAppLanguage();

    await TabletkyAlarm.updateWidgetData({
      snapshot: {
        generatedAt: Date.now(),
        multipleProfiles: profiles.length > 1,
        hideMedName: Boolean(settings.hideMedNameInTray),
        widgetFontScale,
        melody: settings.melody || DEFAULT_MELODY_ID,
        soundEnabled: settings.soundEnabled,
        vibrationEnabled: settings.vibrationEnabled,
        language,
        days,
      },
    });
  } catch {
    // Ignore on unsupported platforms
  }
}

/**
 * Synchronizes upcoming doses + cabinet expiry/low-stock alerts into our native Android AlarmManager plugin
 * with the selected melody channel, silent BroadcastReceiver tray buttons (no app launch!),
 * and automatic +10/+20/+30 min unattended follow-ups when swiped/ignored.
 */
export async function syncNativeMedicationAlarms(
  medications: Medication[],
  profiles: Profile[],
  logs: Record<string, DoseLog>,
  snoozed: SnoozedDose[],
  settings: NotificationSettings,
  cabinetItems: CabinetItem[] = []
): Promise<void> {
  if (!isNativeAndroidApp()) return;

  try {
    if (!settings.enabled) {
      await TabletkyAlarm.syncAlarms({ alarms: [] });
      return;
    }

    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;

    await initNativeNotifications();

    const profileMap = new Map(profiles.map((p) => [p.id, p]));
    const medMap = new Map(medications.map((m) => [m.id, m]));
    const activeSnoozedKeys = new Set(
      snoozed.filter((s) => s.snoozeUntil > Date.now()).map((s) => s.doseKey)
    );
    const todayKey = getTodayKey();
    const nowMs = Date.now();
    const melody = settings.melody || DEFAULT_MELODY_ID;
    const language = settings.language || getAppLanguage();

    const candidates: NativeAlarmPayload[] = [];

    for (let dayOffset = 0; dayOffset < SCHEDULE_HORIZON_DAYS; dayOffset++) {
      const dateKey = addDays(todayKey, dayOffset);
      const [year, month, day] = dateKey.split('-').map(Number);

      for (const med of medications) {
        if (!isMedicationActiveOnDate(med, dateKey)) continue;
        const profile = profileMap.get(med.profileId);
        if (!profile) continue;

        const dosageText = formatDosageUk(med.dosageAmount, med.form, med.strength, med.customForm);
        const mealPart =
          med.mealTiming !== 'any' ? ` · ${getMealTimingLabel(med.mealTiming, language)}` : '';
        const profileDisplayName = getProfileDisplayName(profile, language);

        const slots = resolveMedicationDaySlots(med, medMap, logs, dateKey);
        for (const slot of slots) {
          const time = slot.effectiveTime;
          const [hh, mm] = time.split(':').map(Number);
          if (Number.isNaN(hh) || Number.isNaN(mm)) continue;

          const doseKey = makeDoseKey(med.id, dateKey, slot.nominalTime);
          if (logs[doseKey]) continue;
          if (activeSnoozedKeys.has(doseKey)) continue;

          const baseTriggerMs = new Date(year, month - 1, day, hh, mm, 0, 0).getTime();
          const ids = getBaseAlarmIds(doseKey);

          AUTO_FOLLOWUP_OFFSETS_MIN.forEach((offsetMin, idx) => {
            const triggerMs = baseTriggerMs + offsetMin * 60 * 1000;
            if (triggerMs <= nowMs + 1000) return;

            const hideMedName = Boolean(settings.hideMedNameInTray);
            candidates.push({
              id: ids[idx],
              triggerAtMs: triggerMs,
              title: hideMedName
                ? offsetMin === 0
                  ? tr('Час прийому ліків', 'Time to take medication', language)
                  : tr('Повторне нагадування про прийом', 'Follow-up medication reminder', language)
                : offsetMin === 0
                ? tr(`Час прийому: ${med.name}`, `Time to take: ${med.name}`, language)
                : tr(`Повторне нагадування: ${med.name}`, `Follow-up reminder: ${med.name}`, language),
              body: `${profileDisplayName} · ${dosageText}${mealPart}`,
              doseKey,
              medicationId: med.id,
              medName: med.name,
              profileName: profileDisplayName,
              dosageText,
              mealPart,
              date: dateKey,
              scheduledTime: time,
              nominalTime: slot.nominalTime,
              melody,
              soundEnabled: settings.soundEnabled,
              vibrationEnabled: settings.vibrationEnabled,
              afterOneHourSnooze: false,
              isTest: false,
              hideMedName,
              language,
            });
          });
        }
      }
    }

    // Schedule upcoming cabinet expiry milestones (1m, 1w, expired) & low-stock (5, 3, 1d) at 10:00
    const cabinetCutoffDate = addDays(todayKey, CABINET_HORIZON_DAYS);
    const cabinetAlarms: NativeAlarmPayload[] = [];

    for (const item of cabinetItems) {
      if (item.disposedAt) continue;
      const milestones = getExpiryMilestones(item);
      for (const m of milestones) {
        if (m.triggerDate < todayKey || m.triggerDate > cabinetCutoffDate) continue;
        const [y, mo, d] = m.triggerDate.split('-').map(Number);
        const triggerMs = new Date(y, mo - 1, d, 10, 0, 0, 0).getTime();
        if (triggerMs <= nowMs + 1000) continue;

        const key = `cab_exp_${item.id}_${m.kind}_${m.triggerDate}`;
        cabinetAlarms.push({
          id: hashToBaseId(key) + 5,
          triggerAtMs: triggerMs,
          title: m.title,
          body: m.body,
          doseKey: key,
          medicationId: '',
          medName: item.name,
          profileName: '',
          dosageText: '',
          mealPart: '',
          date: m.triggerDate,
          scheduledTime: '10:00',
          melody,
          soundEnabled: settings.soundEnabled,
          vibrationEnabled: settings.vibrationEnabled,
          afterOneHourSnooze: false,
          isTest: false,
          isCabinetAlert: true,
          language,
        });
      }

      const stockInfo = getCabinetStockInfo(item, medications, todayKey);
      if (stockInfo.daysRemaining !== null && stockInfo.dailyConsumption > 0) {
        for (const threshold of [5, 3, 1] as const) {
          const daysUntilThreshold = Math.floor(stockInfo.daysRemaining - threshold);
          if (daysUntilThreshold < 1 || daysUntilThreshold > CABINET_HORIZON_DAYS) continue;
          const targetDate = addDays(todayKey, daysUntilThreshold);
          const [y, mo, d] = targetDate.split('-').map(Number);
          const triggerMs = new Date(y, mo - 1, d, 10, 0, 0, 0).getTime();
          if (triggerMs <= nowMs + 1000) continue;

          const key = `cab_stock_${item.id}_${threshold}_${targetDate}`;
          cabinetAlarms.push({
            id: hashToBaseId(key) + 6,
            triggerAtMs: triggerMs,
            title: tr(`Закінчуються ліки: ${item.name}`, `Running low: ${item.name}`, language),
            body: tr(
              `Ліки майже закінчилися — їх залишилось на ${formatDaysUk(threshold)}.`,
              `Medication is running low — about ${formatDaysUk(threshold)} left.`,
              language
            ),
            doseKey: key,
            medicationId: '',
            medName: item.name,
            profileName: '',
            dosageText: '',
            mealPart: '',
            date: targetDate,
            scheduledTime: '10:00',
            melody,
            soundEnabled: settings.soundEnabled,
            vibrationEnabled: settings.vibrationEnabled,
            afterOneHourSnooze: false,
            isTest: false,
            isCabinetAlert: true,
            language,
          });
        }
      }
    }

    candidates.sort((a, b) => a.triggerAtMs - b.triggerAtMs);
    cabinetAlarms.sort((a, b) => a.triggerAtMs - b.triggerAtMs);
    const doseBatch = candidates.slice(0, MAX_SCHEDULED_NOTIFICATIONS - Math.min(16, cabinetAlarms.length));
    const cabinetBatch = cabinetAlarms.slice(0, 16);

    await TabletkyAlarm.syncAlarms({ alarms: [...doseBatch, ...cabinetBatch] });
  } catch {
    // Gracefully ignore scheduling errors on unsupported platforms
  }
}

export async function scheduleNativeSnoozeNotification(params: {
  doseKey: string;
  medicationId: string;
  medName: string;
  profileName: string;
  dosageText: string;
  mealPart?: string;
  date: string;
  scheduledTime: string;
  minutes: number;
  afterOneHourSnooze: boolean;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  melody: NotificationMelodyId;
  hideMedName?: boolean;
  language?: AppLanguage;
}): Promise<void> {
  if (!isNativeAndroidApp()) return;
  try {
    await initNativeNotifications();
    const snoozeUntil = Date.now() + params.minutes * 60 * 1000;
    const hideMedName = Boolean(params.hideMedName);
    const language = params.language || getAppLanguage();

    const alarm: NativeAlarmPayload = {
      id: 0, // assigned natively in scheduleSnoozeFamily
      triggerAtMs: snoozeUntil,
      title: hideMedName
        ? tr('Нагадування про прийом', 'Medication reminder', language)
        : tr(`Нагадування: ${params.medName}`, `Reminder: ${params.medName}`, language),
      body: `${params.profileName} · ${params.dosageText}${params.mealPart || ''}`,
      doseKey: params.doseKey,
      medicationId: params.medicationId,
      medName: params.medName,
      profileName: params.profileName,
      dosageText: params.dosageText,
      mealPart: params.mealPart || '',
      date: params.date,
      scheduledTime: params.scheduledTime,
      melody: params.melody || DEFAULT_MELODY_ID,
      soundEnabled: params.soundEnabled,
      vibrationEnabled: params.vibrationEnabled,
      afterOneHourSnooze: params.afterOneHourSnooze,
      isTest: false,
      hideMedName,
      language,
    };

    await TabletkyAlarm.scheduleSnooze({
      alarm,
      snoozeUntil,
      afterOneHourSnooze: params.afterOneHourSnooze,
    });
  } catch {}
}

export async function scheduleNativeTestNotification(
  med: Medication,
  profile: Profile,
  delaySeconds = 0,
  settings?: NotificationSettings
): Promise<boolean> {
  if (!isNativeAndroidApp()) return false;
  try {
    const perm = await requestNativeNotificationPermission();
    if (perm !== 'granted') return false;

    const language = settings?.language || getAppLanguage();
    const dosageText = formatDosageUk(med.dosageAmount, med.form, med.strength, med.customForm);
    const triggerAtMs = Date.now() + Math.max(1, delaySeconds) * 1000;
    const hideMedName = Boolean(settings?.hideMedNameInTray);
    const profileDisplayName = getProfileDisplayName(profile, language);

    await TabletkyAlarm.scheduleTest({
      alarm: {
        id: 2100000001,
        triggerAtMs,
        title: hideMedName
          ? tr('Тестове нагадування', 'Test reminder', language)
          : tr(`Тестове нагадування: ${med.name}`, `Test reminder: ${med.name}`, language),
        body: `${profileDisplayName} · ${dosageText}`,
        doseKey: `test_${med.id}`,
        medicationId: med.id,
        medName: med.name,
        profileName: profileDisplayName,
        dosageText,
        mealPart: '',
        date: getTodayKey(),
        scheduledTime: '',
        melody: settings?.melody || DEFAULT_MELODY_ID,
        soundEnabled: settings?.soundEnabled ?? true,
        vibrationEnabled: settings?.vibrationEnabled ?? true,
        afterOneHourSnooze: false,
        isTest: true,
        hideMedName,
        language,
      },
    });
    return true;
  } catch {
    return false;
  }
}

export interface NativeActionHandlers {
  onTap: (alarm: Record<string, unknown>) => void;
  onForegroundReceived: (alarm: Record<string, unknown>) => void;
  onBackgroundAction: (event: NativeBackgroundActionEvent) => void;
  onBackupFileOpened?: (content: string) => void;
}

export function attachNativeNotificationListeners(handlers: NativeActionHandlers): () => void {
  if (!isNativeAndroidApp()) return () => {};

  const handles: Promise<PluginListenerHandle>[] = [];

  handles.push(
    TabletkyAlarm.addListener('alarmTapped', (alarm) => {
      handlers.onTap(alarm);
    })
  );

  handles.push(
    TabletkyAlarm.addListener('alarmReceivedInForeground', (alarm) => {
      handlers.onForegroundReceived(alarm);
    })
  );

  handles.push(
    TabletkyAlarm.addListener('backgroundAction', (event) => {
      handlers.onBackgroundAction(event);
    })
  );

  if (handlers.onBackupFileOpened) {
    handles.push(
      TabletkyAlarm.addListener('backupFileOpened', (event) => {
        if (event?.content && handlers.onBackupFileOpened) {
          handlers.onBackupFileOpened(event.content);
        }
      })
    );
  }

  return () => {
    handles.forEach((p) => {
      p.then((h) => h.remove()).catch(() => {});
    });
  };
}

export async function exitNativeApp(): Promise<void> {
  if (!isNativeAndroidApp()) return;
  try {
    await TabletkyAlarm.exitApp();
  } catch {}
}

export function attachNativeBackListener(onBack: () => void): () => void {
  if (!isNativeAndroidApp()) return () => {};
  const handlePromise = TabletkyAlarm.addListener('hardwareBackPressed', () => {
    onBack();
  });
  return () => {
    handlePromise.then((h) => h.remove()).catch(() => {});
  };
}

