import { Capacitor } from '@capacitor/core';
import {
  LocalNotifications,
  LocalNotificationSchema,
  ActionPerformed,
} from '@capacitor/local-notifications';
import {
  DoseLog,
  MEAL_TIMING_LABELS,
  Medication,
  NotificationSettings,
  Profile,
} from '../types/medication';
import {
  addDays,
  formatDosageUk,
  getTodayKey,
  isMedicationActiveOnDate,
  makeDoseKey,
} from './schedule';
import { NotificationPermissionState } from './notifications';

const CHANNEL_ID = 'tabletky-reminders';
const ACTION_TYPE_ID = 'MEDICATION_DOSE';
const MAX_SCHEDULED_NOTIFICATIONS = 60;
const SCHEDULE_HORIZON_DAYS = 14;

export function isNativeAndroidApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function hashToNotificationId(key: string): number {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  // Keep within safe positive 32-bit signed int range (1000..2000000000)
  return (Math.abs(hash) % 1999999000) + 1000;
}

export async function initNativeNotifications(): Promise<void> {
  if (!isNativeAndroidApp()) return;

  try {
    await LocalNotifications.createChannel({
      id: CHANNEL_ID,
      name: 'Нагадування про прийом ліків',
      description: 'Точні офлайн-сповіщення зі звуком та вібрацією про прийом ліків',
      importance: 5, // IMPORTANCE_HIGH -> heads-up popup + sound
      visibility: 1, // VISIBILITY_PUBLIC -> visible on lock screen
      vibration: true,
      lights: true,
      lightColor: '#16A34A',
    });
  } catch {
    // Channel may already exist or platform doesn't use channels
  }

  try {
    await LocalNotifications.registerActionTypes({
      types: [
        {
          id: ACTION_TYPE_ID,
          actions: [
            {
              id: 'taken',
              title: 'Прийнято',
            },
            {
              id: 'snooze',
              title: 'Через 10 хв',
            },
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

/**
 * Synchronizes all upcoming doses for the next 14 days directly into Android's
 * native AlarmManager (allowWhileIdle: true), so alarms fire offline with sound
 * even when the app is completely closed or swiped away.
 */
export async function syncNativeMedicationAlarms(
  medications: Medication[],
  profiles: Profile[],
  logs: Record<string, DoseLog>,
  settings: NotificationSettings
): Promise<void> {
  if (!isNativeAndroidApp()) return;

  try {
    // 1. Cancel previously pending scheduled medication notifications (preserve snooze/test > 2000000000)
    const pending = await LocalNotifications.getPending();
    const toCancel = pending.notifications.filter((n) => n.id < 2000000000);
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

          const triggerDate = new Date(year, month - 1, day, hh, mm, 0, 0);
          if (triggerDate.getTime() <= nowMs + 1000) continue;

          candidates.push({
            atMs: triggerDate.getTime(),
            notification: {
              id: hashToNotificationId(doseKey),
              title: `Час прийому: ${med.name}`,
              body: `${profile.name} · ${dosageText}${mealPart}`,
              channelId: CHANNEL_ID,
              actionTypeId: ACTION_TYPE_ID,
              schedule: {
                at: triggerDate,
                allowWhileIdle: true,
              },
              extra: {
                doseKey,
                medicationId: med.id,
                date: dateKey,
                scheduledTime: time,
                isTest: false,
              },
            },
          });
        }
      }
    }

    // Sort chronologically and cap to safe Android AlarmManager batch size
    candidates.sort((a, b) => a.atMs - b.atMs);
    const batch = candidates.slice(0, MAX_SCHEDULED_NOTIFICATIONS).map((c) => c.notification);

    if (batch.length > 0) {
      await LocalNotifications.schedule({ notifications: batch });
    }
  } catch {
    // Gracefully ignore scheduling errors on unsupported platforms
  }
}

export async function scheduleNativeSnoozeNotification(
  med: Medication,
  profile: Profile,
  date: string,
  scheduledTime: string,
  minutes = 10
): Promise<void> {
  if (!isNativeAndroidApp()) return;
  try {
    await initNativeNotifications();
    const doseKey = makeDoseKey(med.id, date, scheduledTime);
    const dosageText = formatDosageUk(med.dosageAmount, med.form, med.strength);
    const triggerDate = new Date(Date.now() + minutes * 60 * 1000);
    const id = 2000001000 + (hashToNotificationId(doseKey) % 100000);

    await LocalNotifications.schedule({
      notifications: [
        {
          id,
          title: `Нагадування: ${med.name}`,
          body: `${profile.name} · ${dosageText}`,
          channelId: CHANNEL_ID,
          actionTypeId: ACTION_TYPE_ID,
          schedule: {
            at: triggerDate,
            allowWhileIdle: true,
          },
          extra: {
            doseKey,
            medicationId: med.id,
            date,
            scheduledTime,
            isTest: false,
          },
        },
      ],
    });
  } catch {}
}

export async function scheduleNativeTestNotification(
  med: Medication,
  profile: Profile,
  delaySeconds = 0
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
