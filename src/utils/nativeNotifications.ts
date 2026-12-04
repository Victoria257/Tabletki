import { Capacitor, PluginListenerHandle, registerPlugin } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import {
  DoseLog,
  MEAL_TIMING_LABELS,
  Medication,
  NotificationMelodyId,
  NotificationSettings,
  Profile,
  SnoozedDose,
} from '../types/medication';
import { DEFAULT_MELODY_ID } from './melodies';
import { NotificationPermissionState } from './notifications';
import {
  addDays,
  formatDosageUk,
  getTodayKey,
  isMedicationActiveOnDate,
  makeDoseKey,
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
  melody: NotificationMelodyId;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  afterOneHourSnooze: boolean;
  isTest: boolean;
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
  }): Promise<{ saved: boolean; filename: string; location: string }>;
  addListener(
    eventName: 'alarmTapped' | 'alarmReceivedInForeground',
    listenerFunc: (alarm: Record<string, unknown>) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'backgroundAction',
    listenerFunc: (event: NativeBackgroundActionEvent) => void
  ): Promise<PluginListenerHandle>;
}

const TabletkyAlarm = registerPlugin<TabletkyAlarmPluginInterface>('TabletkyAlarm');

const AUTO_FOLLOWUP_OFFSETS_MIN = [0, 10, 20, 30]; // Auto-reminds every 10 min if swiped/ignored
const MAX_SCHEDULED_NOTIFICATIONS = 56;
const SCHEDULE_HORIZON_DAYS = 7;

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
  content: string
): Promise<{ filename: string; location: string }> {
  const res = await TabletkyAlarm.saveBackupFile({ filename, content });
  return {
    filename: res?.filename || filename,
    location: res?.location || 'Завантаження (Downloads)',
  };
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

/**
 * Synchronizes upcoming doses into our native Android AlarmManager plugin (allowWhileIdle)
 * with the selected melody channel, silent BroadcastReceiver tray buttons (no app launch!),
 * and automatic +10/+20/+30 min unattended follow-ups when swiped/ignored.
 */
export async function syncNativeMedicationAlarms(
  medications: Medication[],
  profiles: Profile[],
  logs: Record<string, DoseLog>,
  snoozed: SnoozedDose[],
  settings: NotificationSettings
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
    const activeSnoozedKeys = new Set(
      snoozed.filter((s) => s.snoozeUntil > Date.now()).map((s) => s.doseKey)
    );
    const todayKey = getTodayKey();
    const nowMs = Date.now();
    const melody = settings.melody || DEFAULT_MELODY_ID;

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
          med.mealTiming !== 'any' ? ` · ${MEAL_TIMING_LABELS[med.mealTiming]}` : '';

        const uniqueTimes = Array.from(new Set(med.scheduleTimes)).sort();
        for (const time of uniqueTimes) {
          const [hh, mm] = time.split(':').map(Number);
          if (Number.isNaN(hh) || Number.isNaN(mm)) continue;

          const doseKey = makeDoseKey(med.id, dateKey, time);
          if (logs[doseKey]) continue;
          if (activeSnoozedKeys.has(doseKey)) continue;

          const baseTriggerMs = new Date(year, month - 1, day, hh, mm, 0, 0).getTime();
          const ids = getBaseAlarmIds(doseKey);

          AUTO_FOLLOWUP_OFFSETS_MIN.forEach((offsetMin, idx) => {
            const triggerMs = baseTriggerMs + offsetMin * 60 * 1000;
            if (triggerMs <= nowMs + 1000) return;

            candidates.push({
              id: ids[idx],
              triggerAtMs: triggerMs,
              title:
                offsetMin === 0
                  ? `Час прийому: ${med.name}`
                  : `Повторне нагадування: ${med.name}`,
              body: `${profile.name} · ${dosageText}${mealPart}`,
              doseKey,
              medicationId: med.id,
              medName: med.name,
              profileName: profile.name,
              dosageText,
              mealPart,
              date: dateKey,
              scheduledTime: time,
              melody,
              soundEnabled: settings.soundEnabled,
              vibrationEnabled: settings.vibrationEnabled,
              afterOneHourSnooze: false,
              isTest: false,
            });
          });
        }
      }
    }

    candidates.sort((a, b) => a.triggerAtMs - b.triggerAtMs);
    const batch = candidates.slice(0, MAX_SCHEDULED_NOTIFICATIONS);

    await TabletkyAlarm.syncAlarms({ alarms: batch });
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
}): Promise<void> {
  if (!isNativeAndroidApp()) return;
  try {
    await initNativeNotifications();
    const snoozeUntil = Date.now() + params.minutes * 60 * 1000;

    const alarm: NativeAlarmPayload = {
      id: 0, // assigned natively in scheduleSnoozeFamily
      triggerAtMs: snoozeUntil,
      title: `Нагадування: ${params.medName}`,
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

    const dosageText = formatDosageUk(med.dosageAmount, med.form, med.strength, med.customForm);
    const triggerAtMs = Date.now() + Math.max(1, delaySeconds) * 1000;

    await TabletkyAlarm.scheduleTest({
      alarm: {
        id: 2100000001,
        triggerAtMs,
        title: `Тестове нагадування: ${med.name}`,
        body: `${profile.name} · ${dosageText}`,
        doseKey: `test_${med.id}`,
        medicationId: med.id,
        medName: med.name,
        profileName: profile.name,
        dosageText,
        mealPart: '',
        date: getTodayKey(),
        scheduledTime: '',
        melody: settings?.melody || DEFAULT_MELODY_ID,
        soundEnabled: settings?.soundEnabled ?? true,
        vibrationEnabled: settings?.vibrationEnabled ?? true,
        afterOneHourSnooze: false,
        isTest: true,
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

  return () => {
    handles.forEach((p) => {
      p.then((h) => h.remove()).catch(() => {});
    });
  };
}
