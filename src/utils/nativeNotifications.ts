import { Capacitor } from '@capacitor/core';
import {
  ActionPerformed,
  LocalNotificationSchema,
  LocalNotifications,
} from '@capacitor/local-notifications';
import {
  DoseLog,
  MEAL_TIMING_LABELS,
  Medication,
  NotificationSettings,
  Profile,
  SnoozedDose,
} from '../types/medication';
import { NotificationPermissionState } from './notifications';
import {
  addDays,
  formatDosageUk,
  getTodayKey,
  isMedicationActiveOnDate,
  makeDoseKey,
} from './schedule';

// New channel ID forces Android 8+ to apply the bundled WAV sound & IMPORTANCE_HIGH
const CHANNEL_ID = 'tabletky-alarms-v2';
const LEGACY_CHANNEL_ID = 'tabletky-reminders';
const SOUND_FILE = 'reminder_chime.wav';

const ACTION_TYPE_INITIAL = 'MEDICATION_DOSE_INITIAL';
const ACTION_TYPE_AFTER_HOUR = 'MEDICATION_DOSE_AFTER_HOUR';

const AUTO_FOLLOWUP_OFFSETS_MIN = [0, 10, 20, 30]; // Auto-reminds every 10 min if swiped/ignored
const MAX_SCHEDULED_NOTIFICATIONS = 56;
const SCHEDULE_HORIZON_DAYS = 7;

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
  // Base ID aligned to multiples of 10 within 10000..1800000000
  return ((Math.abs(hash) % 179999000) + 1000) * 10;
}

function getBaseAlarmIds(doseKey: string): number[] {
  const base = hashToBaseId(`base:${doseKey}`);
  return AUTO_FOLLOWUP_OFFSETS_MIN.map((_, idx) => base + idx);
}

function getSnoozeAlarmIds(doseKey: string): number[] {
  const base = 1850000000 + (hashToBaseId(`snooze:${doseKey}`) % 200000000);
  return [0, 1, 2, 3].map((idx) => base + idx);
}

export async function initNativeNotifications(): Promise<void> {
  if (!isNativeAndroidApp()) return;

  // Clean up legacy silent channel if present
  try {
    await LocalNotifications.deleteChannel({ id: LEGACY_CHANNEL_ID });
  } catch {
    // Ignore if legacy channel doesn't exist
  }

  try {
    await LocalNotifications.createChannel({
      id: CHANNEL_ID,
      name: 'Нагадування про прийом ліків',
      description: 'Офлайн-сповіщення зі звуком та вібрацією про прийом ліків',
      importance: 4, // NotificationManager.IMPORTANCE_HIGH (heads-up + sound)
      visibility: 1, // VISIBILITY_PUBLIC (lock screen)
      sound: SOUND_FILE,
      vibration: true,
      lights: true,
      lightColor: '#16A34A',
    });
  } catch {
    // Channel creation optional on non-Android platforms
  }

  try {
    await LocalNotifications.registerActionTypes({
      types: [
        {
          id: ACTION_TYPE_INITIAL,
          actions: [
            { id: 'taken', title: 'Прийнято' },
            { id: 'snooze_10', title: 'Через 10 хв' },
            { id: 'snooze_60', title: 'Через 1 год' },
          ],
        },
        {
          id: ACTION_TYPE_AFTER_HOUR,
          actions: [
            { id: 'taken', title: 'Прийнято' },
            { id: 'snooze_10', title: 'Через 10 хв' },
            { id: 'skip', title: 'Пропустити' },
          ],
        },
      ],
    });
  } catch {
    // Action types registration optional
  }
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

export async function cancelNativeDoseNotifications(doseKey: string): Promise<void> {
  if (!isNativeAndroidApp()) return;
  const ids = [...getBaseAlarmIds(doseKey), ...getSnoozeAlarmIds(doseKey)];
  try {
    await LocalNotifications.cancel({
      notifications: ids.map((id) => ({ id })),
    });
  } catch {}
  try {
    await LocalNotifications.removeDeliveredNotifications({
      notifications: ids.map((id) => ({
        id,
        title: '',
        body: '',
      })),
    });
  } catch {}
}

/**
 * Synchronizes upcoming doses into Android's AlarmManager (allowWhileIdle: true)
 * WITH automatic +10/+20/+30 min unattended follow-ups so swiping away or ignoring
 * a tray notification automatically reminds again after 10 minutes — even while closed!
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
    const pending = await LocalNotifications.getPending();
    // Cancel base scheduled alarms (< 1850000000); preserve active explicit snoozes & test alarms
    const toCancel = pending.notifications.filter((n) => n.id < 1850000000);
    if (toCancel.length > 0) {
      await LocalNotifications.cancel({
        notifications: toCancel.map((n) => ({ id: n.id })),
      });
    }

    if (!settings.enabled) return;

    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;

    await initNativeNotifications();

    const profileMap = new Map(profiles.map((p) => [p.id, p]));
    const activeSnoozedKeys = new Set(
      snoozed.filter((s) => s.snoozeUntil > Date.now()).map((s) => s.doseKey)
    );
    const todayKey = getTodayKey();
    const nowMs = Date.now();

    interface CandidateAlarm {
      atMs: number;
      notification: LocalNotificationSchema;
    }

    const candidates: CandidateAlarm[] = [];

    for (let dayOffset = 0; dayOffset < SCHEDULE_HORIZON_DAYS; dayOffset++) {
      const dateKey = addDays(todayKey, dayOffset);
      const [year, month, day] = dateKey.split('-').map(Number);

      for (const med of medications) {
        if (!isMedicationActiveOnDate(med, dateKey)) continue;
        const profile = profileMap.get(med.profileId);
        if (!profile) continue;

        const dosageText = formatDosageUk(med.dosageAmount, med.form, med.strength);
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
              atMs: triggerMs,
              notification: {
                id: ids[idx],
                title:
                  offsetMin === 0
                    ? `Час прийому: ${med.name}`
                    : `Повторне нагадування: ${med.name}`,
                body: `${profile.name} · ${dosageText}${mealPart}`,
                channelId: CHANNEL_ID,
                sound: settings.soundEnabled ? SOUND_FILE : undefined,
                actionTypeId: ACTION_TYPE_INITIAL,
                schedule: {
                  at: new Date(triggerMs),
                  allowWhileIdle: true,
                },
                extra: {
                  doseKey,
                  medicationId: med.id,
                  medName: med.name,
                  profileName: profile.name,
                  dosageText,
                  mealPart,
                  date: dateKey,
                  scheduledTime: time,
                  afterOneHourSnooze: false,
                  isTest: false,
                },
              },
            });
          });
        }
      }
    }

    candidates.sort((a, b) => a.atMs - b.atMs);
    const batch = candidates.slice(0, MAX_SCHEDULED_NOTIFICATIONS).map((c) => c.notification);

    if (batch.length > 0) {
      await LocalNotifications.schedule({ notifications: batch });
    }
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
}): Promise<void> {
  if (!isNativeAndroidApp()) return;
  try {
    await initNativeNotifications();
    await cancelNativeDoseNotifications(params.doseKey);

    const baseSnoozeMs = Date.now() + params.minutes * 60 * 1000;
    const ids = getSnoozeAlarmIds(params.doseKey);
    const actionTypeId = params.afterOneHourSnooze
      ? ACTION_TYPE_AFTER_HOUR
      : ACTION_TYPE_INITIAL;

    // Schedule the snoozed alarm + automatic +10/+20 min follow-ups if swiped/ignored again
    const notifications: LocalNotificationSchema[] = [0, 10, 20].map((extraOffset, idx) => {
      const triggerMs = baseSnoozeMs + extraOffset * 60 * 1000;
      return {
        id: ids[idx],
        title: `Нагадування: ${params.medName}`,
        body: `${params.profileName} · ${params.dosageText}${params.mealPart || ''}`,
        channelId: CHANNEL_ID,
        sound: params.soundEnabled ? SOUND_FILE : undefined,
        actionTypeId,
        schedule: {
          at: new Date(triggerMs),
          allowWhileIdle: true,
        },
        extra: {
          doseKey: params.doseKey,
          medicationId: params.medicationId,
          medName: params.medName,
          profileName: params.profileName,
          dosageText: params.dosageText,
          mealPart: params.mealPart || '',
          date: params.date,
          scheduledTime: params.scheduledTime,
          afterOneHourSnooze: params.afterOneHourSnooze,
          isTest: false,
        },
      };
    });

    await LocalNotifications.schedule({ notifications });
  } catch {}
}

export async function scheduleNativeTestNotification(
  med: Medication,
  profile: Profile,
  delaySeconds = 0,
  soundEnabled = true
): Promise<boolean> {
  if (!isNativeAndroidApp()) return false;
  try {
    const perm = await requestNativeNotificationPermission();
    if (perm !== 'granted') return false;

    const dosageText = formatDosageUk(med.dosageAmount, med.form, med.strength);
    const triggerDate = new Date(Date.now() + Math.max(1, delaySeconds) * 1000);

    await LocalNotifications.schedule({
      notifications: [
        {
          id: 2100000001,
          title: `Тестове нагадування: ${med.name}`,
          body: `${profile.name} · ${dosageText}`,
          channelId: CHANNEL_ID,
          sound: soundEnabled ? SOUND_FILE : undefined,
          schedule: {
            at: triggerDate,
            allowWhileIdle: true,
          },
          extra: {
            isTest: true,
            medicationId: med.id,
          },
        },
      ],
    });
    return true;
  } catch {
    return false;
  }
}

export interface NativeActionHandlers {
  onAction: (actionId: string, extra: Record<string, unknown>) => void;
  onForegroundReceived: (extra: Record<string, unknown>) => void;
}

export function attachNativeNotificationListeners(handlers: NativeActionHandlers): () => void {
  if (!isNativeAndroidApp()) return () => {};

  const handles: Promise<{ remove: () => Promise<void> }>[] = [];

  handles.push(
    LocalNotifications.addListener('localNotificationActionPerformed', (event: ActionPerformed) => {
      const extra = (event.notification.extra || {}) as Record<string, unknown>;
      handlers.onAction(event.actionId, extra);
    })
  );

  handles.push(
    LocalNotifications.addListener('localNotificationReceived', (notification) => {
      const extra = (notification.extra || {}) as Record<string, unknown>;
      handlers.onForegroundReceived(extra);
    })
  );

  return () => {
    handles.forEach((p) => {
      p.then((h) => h.remove()).catch(() => {});
    });
  };
}
