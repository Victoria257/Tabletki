import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getAppLanguage,
  getMealTimingLabel,
  getProfileDisplayName,
  isValidLanguage,
  setAppLanguage,
  tr,
  useI18n,
} from '../i18n';
import {
  ActiveAlert,
  CabinetAlert,
  CabinetChangeEvent,
  CabinetItem,
  DEFAULT_CABINET_CATEGORIES,
  DoseLog,
  DoseLogStatus,
  Medication,
  NotificationSettings,
  Profile,
  SnoozedDose,
} from '../types/medication';
import {
  AppBackupData,
  parseAndValidateBackupJSON,
  ParsedBackupResult,
} from '../utils/backup';
import {
  formatQuantityWithUnit,
  getCabinetStockInfo,
  getEffectiveExpiryInfo,
  getExpiryMilestones,
  mergeCabinetCategories,
  parseAndValidateCabinetJSON,
} from '../utils/cabinet';
import { sanitizeCabinetChangelog } from '../utils/cabinetSync';
import { DEFAULT_MELODY_ID, isValidMelodyId } from '../utils/melodies';
import {
  dispatchPhoneNotification,
  getNotificationPermission,
  initAudioUnlock,
  NotificationPermissionState,
  playReminderChime,
  requestNotificationPermission,
  unlockNotificationAudio,
} from '../utils/notifications';
import {
  attachNativeNotificationListeners,
  cancelNativeDoseNotifications,
  checkNativeNotificationPermission,
  consumeIncomingNativeBackup,
  consumePendingNativeActions,
  consumePendingNativeTap,
  getNativeSoundStatus,
  initNativeNotifications,
  isNativeAndroidApp,
  NativeBackgroundActionEvent,
  NativeSoundStatus,
  openNativeSoundSettings,
  requestNativeNotificationPermission,
  scheduleNativeSnoozeNotification,
  scheduleNativeTestNotification,
  showNativeInfoNotification,
  syncNativeMedicationAlarms,
  syncNativeWidgetSnapshot,
} from '../utils/nativeNotifications';
import {
  formatDaysUk,
  formatDosageUk,
  getCurrentTimeHHMM,
  getTodayKey,
  isMedicationActiveOnDate,
  makeDoseKey,
  resolveMedicationDaySlots,
} from '../utils/schedule';

const STORAGE_KEYS = {
  profiles: 'vchasno_profiles_v1',
  medications: 'vchasno_medications_v1',
  logs: 'vchasno_dose_logs_v1',
  snoozed: 'vchasno_snoozed_v1',
  settings: 'vchasno_notif_settings_v1',
  notified: 'vchasno_notified_keys_v1',
  cabinet: 'vchasno_cabinet_v1',
  cabinetChangelog: 'vchasno_cabinet_changelog_v1',
  cabinetCategories: 'vchasno_cabinet_categories_v1',
};

const DEFAULT_PROFILES: Profile[] = [
  {
    id: 'profile-self',
    name: 'Мені',
    relation: 'self',
    color: 'teal',
    isDefault: true,
  },
  {
    id: 'profile-child',
    name: 'Дитині',
    relation: 'child',
    color: 'sky',
    isDefault: true,
  },
];

const LEGACY_STARTER_IDS = new Set([
  'med-starter-1',
  'med-starter-2',
  'med-starter-3',
]);

function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function roundQty(value: number): number {
  return Math.max(0, Math.round(value * 100) / 100);
}

export function useMedicationStore() {
  const [profiles, setProfiles] = useState<Profile[]>(() =>
    loadJSON<Profile[]>(STORAGE_KEYS.profiles, DEFAULT_PROFILES)
  );

  const [medications, setMedications] = useState<Medication[]>(() => {
    const stored = loadJSON<Medication[]>(STORAGE_KEYS.medications, []);
    return stored.filter((m) => !LEGACY_STARTER_IDS.has(m.id));
  });

  const [logs, setLogs] = useState<Record<string, DoseLog>>(() => {
    const stored = loadJSON<Record<string, DoseLog>>(STORAGE_KEYS.logs, {});
    const cleaned: Record<string, DoseLog> = {};
    for (const [key, entry] of Object.entries(stored)) {
      if (!LEGACY_STARTER_IDS.has(entry.medicationId)) {
        cleaned[key] = entry;
      }
    }
    return cleaned;
  });

  const [cabinetItems, setCabinetItems] = useState<CabinetItem[]>(() =>
    loadJSON<CabinetItem[]>(STORAGE_KEYS.cabinet, [])
  );

  const [cabinetChangelog, setCabinetChangelog] = useState<CabinetChangeEvent[]>(() =>
    sanitizeCabinetChangelog(loadJSON<unknown>(STORAGE_KEYS.cabinetChangelog, []))
  );

  const [customCabinetCategories, setCustomCabinetCategories] = useState<string[]>(() => {
    const stored = loadJSON<unknown>(STORAGE_KEYS.cabinetCategories, []);
    if (!Array.isArray(stored)) return [];
    return stored
      .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
      .map((c) => c.trim().slice(0, 60));
  });

  const [notificationSettings, setNotificationSettings] = useState<NotificationSettings>(() => {
    const stored = loadJSON<Partial<NotificationSettings>>(STORAGE_KEYS.settings, {});
    const rawScale = typeof stored.widgetFontScale === 'number' && Number.isFinite(stored.widgetFontScale)
      ? stored.widgetFontScale
      : 1;
    const widgetFontScale = Math.round(Math.max(0.85, Math.min(1.25, rawScale)) * 100) / 100;
    const language = isValidLanguage(stored.language) ? stored.language : getAppLanguage();
    return {
      enabled: typeof stored.enabled === 'boolean' ? stored.enabled : true,
      soundEnabled: typeof stored.soundEnabled === 'boolean' ? stored.soundEnabled : true,
      vibrationEnabled:
        typeof stored.vibrationEnabled === 'boolean' ? stored.vibrationEnabled : true,
      melody: isValidMelodyId(stored.melody) ? stored.melody : DEFAULT_MELODY_ID,
      hideMedNameInTray: Boolean(stored.hideMedNameInTray),
      largeFont: Boolean(stored.largeFont),
      widgetFontScale,
      language,
    };
  });

  const { lang } = useI18n();

  useEffect(() => {
    if (notificationSettings.language && notificationSettings.language !== getAppLanguage()) {
      setAppLanguage(notificationSettings.language);
    }
  }, [notificationSettings.language]);

  const [permission, setPermission] = useState<NotificationPermissionState>(() =>
    getNotificationPermission()
  );

  const [snoozed, setSnoozed] = useState<SnoozedDose[]>(() => {
    const stored = loadJSON<SnoozedDose[]>(STORAGE_KEYS.snoozed, []);
    const todayKey = getTodayKey();
    return stored.filter((s) => s.date >= todayKey);
  });

  const [activeAlert, setActiveAlert] = useState<ActiveAlert | null>(null);
  const [now, setNow] = useState<Date>(() => new Date());
  const [scheduledTestCountdown, setScheduledTestCountdown] = useState<number | null>(null);
  const [deviceSoundStatus, setDeviceSoundStatus] = useState<NativeSoundStatus | null>(null);
  const [incomingFileImport, setIncomingFileImport] = useState<
    | { kind: 'full'; parsed: ParsedBackupResult }
    | { kind: 'cabinet'; items: CabinetItem[]; changelog: CabinetChangeEvent[]; count: number }
    | null
  >(null);

  const notifiedKeysRef = useRef<Set<string>>(
    new Set(loadJSON<string[]>(STORAGE_KEYS.notified, []))
  );

  // Refs for synchronous reads inside callbacks
  const medicationsRef = useRef(medications);
  medicationsRef.current = medications;
  const logsRef = useRef(logs);
  logsRef.current = logs;
  const cabinetRef = useRef(cabinetItems);
  cabinetRef.current = cabinetItems;
  const cabinetChangelogRef = useRef(cabinetChangelog);
  cabinetChangelogRef.current = cabinetChangelog;
  const settingsRef = useRef(notificationSettings);
  settingsRef.current = notificationSettings;

  // Sync to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.profiles, JSON.stringify(profiles));
    } catch {}
  }, [profiles]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.medications, JSON.stringify(medications));
    } catch {}
  }, [medications]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.logs, JSON.stringify(logs));
    } catch {}
  }, [logs]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.cabinet, JSON.stringify(cabinetItems));
    } catch {}
  }, [cabinetItems]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.cabinetChangelog, JSON.stringify(cabinetChangelog));
    } catch {}
  }, [cabinetChangelog]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.cabinetCategories,
        JSON.stringify(customCabinetCategories)
      );
    } catch {}
  }, [customCabinetCategories]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.snoozed, JSON.stringify(snoozed));
    } catch {}
  }, [snoozed]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(notificationSettings));
    } catch {}
  }, [notificationSettings]);

  const markKeyNotified = useCallback((key: string) => {
    notifiedKeysRef.current.add(key);
    try {
      const recent = Array.from(notifiedKeysRef.current).slice(-350);
      localStorage.setItem(STORAGE_KEYS.notified, JSON.stringify(recent));
    } catch {}
  }, []);

  // Unlock audio on first user interaction so scheduled chimes are audible
  useEffect(() => {
    return initAudioUnlock();
  }, []);

  const refreshSoundStatus = useCallback(async () => {
    if (!isNativeAndroidApp()) return;
    const [perm, status] = await Promise.all([
      checkNativeNotificationPermission(),
      getNativeSoundStatus(notificationSettings.melody),
    ]);
    setPermission(perm);
    if (status) {
      setDeviceSoundStatus(status);
    }
  }, [notificationSettings.melody]);

  const openDeviceSoundSettings = useCallback(
    (target: 'sound' | 'notifications' | 'channel' = 'sound') => {
      openNativeSoundSettings(target, notificationSettings.melody);
    },
    [notificationSettings.melody]
  );

  // Initialize native Android notification channel, permission & sound/vibration status on launch and resume
  useEffect(() => {
    if (!isNativeAndroidApp()) return;
    initNativeNotifications().then(() => {
      refreshSoundStatus();
    });

    const handleResumeCheck = () => {
      if (document.visibilityState === 'visible') {
        refreshSoundStatus();
      }
    };

    document.addEventListener('visibilitychange', handleResumeCheck);
    window.addEventListener('focus', refreshSoundStatus);
    return () => {
      document.removeEventListener('visibilitychange', handleResumeCheck);
      window.removeEventListener('focus', refreshSoundStatus);
    };
  }, [refreshSoundStatus]);

  // Automatically sync upcoming medication + cabinet expiry/stock alarms into Android AlarmManager
  // and keep the native Android home-screen widget updated
  useEffect(() => {
    if (!isNativeAndroidApp()) return;
    syncNativeWidgetSnapshot(
      medications,
      profiles,
      logs,
      snoozed,
      notificationSettings
    );
    syncNativeMedicationAlarms(
      medications,
      profiles,
      logs,
      snoozed,
      notificationSettings,
      cabinetItems
    );
  }, [medications, profiles, logs, snoozed, notificationSettings, cabinetItems, permission]);

  // Helper to dispatch an informational cabinet/stock notification once per key
  const dispatchCabinetAlertOnce = useCallback(
    (dedupeKey: string, title: string, body: string) => {
      if (!settingsRef.current.enabled) return;
      if (notifiedKeysRef.current.has(dedupeKey)) return;
      markKeyNotified(dedupeKey);

      if (isNativeAndroidApp()) {
        showNativeInfoNotification({
          tagKey: dedupeKey,
          title,
          body,
          settings: settingsRef.current,
        });
      } else {
        dispatchPhoneNotification({
          title,
          body,
          tag: dedupeKey,
          soundEnabled: settingsRef.current.soundEnabled,
          vibrationEnabled: settingsRef.current.vibrationEnabled,
          melody: settingsRef.current.melody,
        });
      }
    },
    [markKeyNotified]
  );

  // Compute live cabinet alerts (expiry milestones & 5/3/1-day low stock) for UI banners
  const todayKey = getTodayKey();
  const cabinetAlerts = useMemo<CabinetAlert[]>(() => {
    const alerts: CabinetAlert[] = [];

    for (const item of cabinetItems) {
      if (item.disposedAt) continue;
      const expiryInfo = getEffectiveExpiryInfo(item, todayKey);
      if (expiryInfo.effectiveExpiryDate && expiryInfo.daysLeft !== null) {
        if (expiryInfo.isExpired) {
          alerts.push({
            id: `exp-expired-${item.id}`,
            cabinetItemId: item.id,
            itemName: item.name,
            kind: 'expired',
            severity: 'danger',
            title: tr(`${item.name} — протерміновано`, `${item.name} — expired`, lang),
            body: tr(
              'Термін придатності минув. Потрібно утилізувати.',
              'This medication has expired and should be disposed of.',
              lang
            ),
          });
        } else if (expiryInfo.daysLeft <= 7) {
          alerts.push({
            id: `exp-1w-${item.id}`,
            cabinetItemId: item.id,
            itemName: item.name,
            kind: 'expiry_1w',
            severity: 'warning',
            title: tr(
              `${item.name} — залишився тиждень або менше`,
              `${item.name} — 1 week or less left`,
              lang
            ),
            body:
              expiryInfo.daysLeft === 0
                ? tr(
                    'Термін придатності закінчується сьогодні.',
                    'Expires today.',
                    lang
                  )
                : tr(
                    `До кінця терміну дії залишилось ${formatDaysUk(expiryInfo.daysLeft)}.`,
                    `Expires in ${formatDaysUk(expiryInfo.daysLeft)}.`,
                    lang
                  ),
          });
        } else if (expiryInfo.daysLeft <= 31) {
          alerts.push({
            id: `exp-1m-${item.id}`,
            cabinetItemId: item.id,
            itemName: item.name,
            kind: 'expiry_1m',
            severity: 'warning',
            title: tr(
              `${item.name} — залишився 1 місяць або менше`,
              `${item.name} — 1 month or less left`,
              lang
            ),
            body: tr(
              `До кінця терміну дії залишилось ${formatDaysUk(expiryInfo.daysLeft)}.`,
              `Expires in ${formatDaysUk(expiryInfo.daysLeft)}.`,
              lang
            ),
          });
        }
      }

      const stockInfo = getCabinetStockInfo(item, medications, todayKey);
      if (stockInfo.lowStockMilestone !== null) {
        if (stockInfo.lowStockMilestone === 0) {
          alerts.push({
            id: `stock-0-${item.id}`,
            cabinetItemId: item.id,
            itemName: item.name,
            kind: 'low_stock',
            severity: 'danger',
            title: tr(`${item.name} — закінчилися в аптечці`, `${item.name} — out of stock`, lang),
            body: tr(
              'Запас в аптечці вичерпано (0). Поповніть препарат.',
              'Medicine cabinet stock is empty (0). Time to restock.',
              lang
            ),
          });
        } else {
          const threshold = stockInfo.lowStockMilestone;
          alerts.push({
            id: `stock-${threshold}-${item.id}`,
            cabinetItemId: item.id,
            itemName: item.name,
            kind: 'low_stock',
            severity: threshold === 1 ? 'danger' : 'warning',
            title: tr(
              `${item.name} — залишилось на ${formatDaysUk(threshold)}`,
              `${item.name} — ${formatDaysUk(threshold)} of supply left`,
              lang
            ),
            body: tr(
              `Ліки майже закінчилися: за поточним курсом їх вистачить орієнтовно на ${formatDaysUk(threshold)}.`,
              `Running low: at the current regimen, stock will last about ${formatDaysUk(threshold)}.`,
              lang
            ),
          });
        }
      }
    }

    const rank = { danger: 0, warning: 1, info: 2 };
    return alerts.sort((a, b) => rank[a.severity] - rank[b.severity]);
  }, [cabinetItems, medications, todayKey, lang]);

  // Fire cabinet expiry & low-stock notifications when milestones are reached today
  useEffect(() => {
    if (!notificationSettings.enabled) return;

    for (const item of cabinetItems) {
      if (item.disposedAt) continue;
      const milestones = getExpiryMilestones(item);
      for (const m of milestones) {
        if (m.triggerDate === todayKey) {
          const key = `cab_exp_${item.id}_${m.kind}_${m.triggerDate}`;
          dispatchCabinetAlertOnce(key, m.title, m.body);
        } else if (m.kind === 'expired' && m.triggerDate < todayKey) {
          // Also notify once if user opens the app after the first expired day
          const key = `cab_exp_${item.id}_expired_${m.triggerDate}`;
          dispatchCabinetAlertOnce(key, m.title, m.body);
        }
      }

      const stockInfo = getCabinetStockInfo(item, medications, todayKey);
      if (stockInfo.lowStockMilestone === 5 || stockInfo.lowStockMilestone === 3 || stockInfo.lowStockMilestone === 1) {
        const threshold = stockInfo.lowStockMilestone;
        const key = `cab_stock_${item.id}_${threshold}_${todayKey}`;
        dispatchCabinetAlertOnce(
          key,
          tr(`Закінчуються ліки: ${item.name}`, `Running low: ${item.name}`),
          tr(
            `Препарату в аптечці залишилось на ${formatDaysUk(threshold)} (залишок: ${formatQuantityWithUnit(item.quantity, item.unit)}).`,
            `About ${formatDaysUk(threshold)} of supply left in cabinet (${formatQuantityWithUnit(item.quantity, item.unit)} remaining).`
          )
        );
      } else if (stockInfo.lowStockMilestone === 0) {
        const key = `cab_stock_${item.id}_0_${todayKey}`;
        dispatchCabinetAlertOnce(
          key,
          tr(`Закінчилися ліки: ${item.name}`, `Out of stock: ${item.name}`),
          tr(
            `В аптечці більше не залишилось препарату «${item.name}».`,
            `There is no "${item.name}" left in your medicine cabinet.`
          )
        );
      }
    }
  }, [cabinetItems, medications, todayKey, notificationSettings.enabled, dispatchCabinetAlertOnce]);

  // Trigger a reminder alert (both OS phone notification and in-app alarm modal)
  const fireReminder = useCallback(
    (
      med: Medication,
      profile: Profile,
      date: string,
      scheduledTime: string,
      isTest = false,
      afterOneHourSnooze = false,
      nominalTime?: string
    ) => {
      const slotKeyTime = nominalTime || scheduledTime;
      const doseKey = makeDoseKey(med.id, date, slotKeyTime);
      const dosageText = formatDosageUk(med.dosageAmount, med.form, med.strength, med.customForm);
      const mealPart =
        med.mealTiming !== 'any' ? ` · ${getMealTimingLabel(med.mealTiming)}` : '';
      const hideMedName = Boolean(notificationSettings.hideMedNameInTray);
      const title = hideMedName
        ? isTest
          ? tr('Тестове нагадування', 'Test reminder')
          : tr('Час прийому ліків', 'Time to take medication')
        : isTest
        ? tr(`Тестове нагадування: ${med.name}`, `Test reminder: ${med.name}`)
        : tr(`Час прийому: ${med.name}`, `Time to take: ${med.name}`);
      const body = `${getProfileDisplayName(profile)} · ${dosageText}${mealPart}`;

      setActiveAlert({
        id: `${doseKey}_${Date.now()}`,
        doseKey,
        medication: med,
        profile,
        date,
        scheduledTime,
        nominalTime: slotKeyTime,
        isTest,
        afterOneHourSnooze,
      });

      if (isNativeAndroidApp()) {
        if (notificationSettings.soundEnabled) {
          playReminderChime(notificationSettings.melody);
        }
        return;
      }

      dispatchPhoneNotification({
        title,
        body,
        tag: isTest ? `test-${Date.now()}` : doseKey,
        soundEnabled: notificationSettings.soundEnabled,
        vibrationEnabled: notificationSettings.vibrationEnabled,
        melody: notificationSettings.melody,
        data: {
          doseKey,
          medicationId: med.id,
          date,
          scheduledTime: slotKeyTime,
          isTest,
          afterOneHourSnooze,
        },
      });
    },
    [
      notificationSettings.soundEnabled,
      notificationSettings.vibrationEnabled,
      notificationSettings.melody,
      notificationSettings.hideMedNameInTray,
    ]
  );

  // Resilient reminder checker: main interval + Web Worker ticker + visibility/focus catch-up
  useEffect(() => {
    const checkReminders = () => {
      const current = new Date();
      setNow(current);

      if (!notificationSettings.enabled) return;

      if (isNativeAndroidApp()) return;

      const currentTodayKey = getTodayKey();
      const nowMinutes = current.getHours() * 60 + current.getMinutes();
      const profileMap = new Map(profiles.map((p) => [p.id, p]));
      const medMap = new Map(medications.map((m) => [m.id, m]));

      // 1. Check snoozed reminders first
      const dueSnoozes = snoozed.filter((s) => s.snoozeUntil <= current.getTime());
      if (dueSnoozes.length > 0) {
        const dueSet = new Set(dueSnoozes.map((s) => s.doseKey));
        setSnoozed((prev) => prev.filter((s) => !dueSet.has(s.doseKey)));
        const first = dueSnoozes[0];
        const med = medications.find((m) => m.id === first.medicationId);
        const profile = med ? profileMap.get(med.profileId) : undefined;
        if (med && profile && !logs[first.doseKey]) {
          const slots = resolveMedicationDaySlots(med, medMap, logs, first.date);
          const matchedSlot = slots.find((s) => s.nominalTime === first.scheduledTime);
          fireReminder(
            med,
            profile,
            first.date,
            matchedSlot?.effectiveTime || first.scheduledTime,
            false,
            Boolean(first.afterOneHourSnooze),
            first.scheduledTime
          );
          return;
        }
      }

      // 2. Check scheduled reminders for today with a 15-minute catch-up window
      const activeSnoozedKeys = new Set(
        snoozed.filter((s) => s.snoozeUntil > current.getTime()).map((s) => s.doseKey)
      );

      for (const med of medications) {
        if (!isMedicationActiveOnDate(med, currentTodayKey)) continue;
        const profile = profileMap.get(med.profileId);
        if (!profile) continue;

        const slots = resolveMedicationDaySlots(med, medMap, logs, currentTodayKey);
        for (const slot of slots) {
          const time = slot.effectiveTime;
          const [hh, mm] = time.split(':').map(Number);
          if (Number.isNaN(hh) || Number.isNaN(mm)) continue;
          const schedMinutes = hh * 60 + mm;
          const elapsed = nowMinutes - schedMinutes;
          if (elapsed < 0 || elapsed > 15) continue;

          const doseKey = makeDoseKey(med.id, currentTodayKey, slot.nominalTime);
          if (logs[doseKey]) continue;
          if (activeSnoozedKeys.has(doseKey)) continue;
          if (notifiedKeysRef.current.has(doseKey)) continue;

          markKeyNotified(doseKey);
          fireReminder(
            med,
            profile,
            currentTodayKey,
            slot.effectiveTime,
            false,
            false,
            slot.nominalTime
          );
          return;
        }
      }
    };

    checkReminders();

    const interval = window.setInterval(checkReminders, 10000);

    let worker: Worker | null = null;
    let workerUrl: string | null = null;
    try {
      const workerCode = `setInterval(() => postMessage('tick'), 5000);`;
      const blob = new Blob([workerCode], { type: 'application/javascript' });
      workerUrl = URL.createObjectURL(blob);
      worker = new Worker(workerUrl);
      worker.onmessage = () => checkReminders();
    } catch {
      // Fallback to standard setInterval
    }

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        checkReminders();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      if (worker) worker.terminate();
      if (workerUrl) URL.revokeObjectURL(workerUrl);
    };
  }, [
    medications,
    profiles,
    logs,
    snoozed,
    notificationSettings.enabled,
    fireReminder,
    markKeyNotified,
  ]);

  const appendCabinetEvents = useCallback(
    (events: Omit<CabinetChangeEvent, 'id' | 'timestamp'>[]) => {
      if (events.length === 0) return;
      const nowIso = new Date().toISOString();
      const created: CabinetChangeEvent[] = events.map((ev) => ({
        ...ev,
        id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        timestamp: nowIso,
      }));
      setCabinetChangelog((prev) => [...prev, ...created].slice(-2000));
    },
    []
  );

  // Helper: apply delta to linked cabinet item when dose log status changes
  const adjustLinkedCabinetForDoseChange = useCallback(
    (medicationId: string, prevStatus: DoseLogStatus | undefined, nextStatus: DoseLogStatus | undefined) => {
      const med = medicationsRef.current.find((m) => m.id === medicationId);
      if (!med?.cabinetItemId) return;

      const wasTaken = prevStatus === 'taken';
      const isTaken = nextStatus === 'taken';
      if (wasTaken === isTaken) return;

      const delta = isTaken ? -med.dosageAmount : med.dosageAmount;
      const target = cabinetRef.current.find((item) => item.id === med.cabinetItemId);
      if (!target) return;

      const nextQty = roundQty(target.quantity + delta);
      const effectiveDelta = Math.round((nextQty - target.quantity) * 100) / 100;
      if (effectiveDelta === 0) return;

      const nowIso = new Date().toISOString();
      const nextCabinet = cabinetRef.current.map((item) =>
        item.id === med.cabinetItemId ? { ...item, quantity: nextQty, updatedAt: nowIso } : item
      );
      cabinetRef.current = nextCabinet;
      setCabinetItems(nextCabinet);

      appendCabinetEvents([
        {
          itemId: target.id,
          itemName: target.name,
          unit: target.unit,
          kind: 'delta',
          delta: effectiveDelta,
        },
      ]);
    },
    [appendCabinetEvents]
  );

  // CRUD: Profiles
  const addProfile = useCallback((profileData: Omit<Profile, 'id'>): Profile => {
    const newProfile: Profile = {
      ...profileData,
      id: `profile-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    setProfiles((prev) => [...prev, newProfile]);
    return newProfile;
  }, []);

  const updateProfile = useCallback((id: string, updates: Partial<Omit<Profile, 'id'>>) => {
    setProfiles((prev) => prev.map((p) => (p.id === id ? { ...p, ...updates } : p)));
  }, []);

  const deleteProfile = useCallback((id: string) => {
    setProfiles((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((p) => p.id !== id);
    });
    setMedications((prev) => prev.filter((m) => m.profileId !== id));
    setCabinetItems((prev) =>
      prev.map((item) =>
        item.audience?.kind === 'profile' && item.audience.profileId === id
          ? { ...item, audience: undefined }
          : item
      )
    );
  }, []);

  // CRUD: Medications
  const addMedication = useCallback(
    (medData: Omit<Medication, 'id' | 'createdAt' | 'active'>): Medication => {
      const newMed: Medication = {
        ...medData,
        id: `med-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        active: true,
        createdAt: new Date().toISOString(),
      };
      setMedications((prev) => [newMed, ...prev]);
      return newMed;
    },
    []
  );

  const updateMedication = useCallback((id: string, updates: Partial<Omit<Medication, 'id'>>) => {
    setMedications((prev) => prev.map((m) => (m.id === id ? { ...m, ...updates } : m)));
  }, []);

  const deleteMedication = useCallback((id: string) => {
    setMedications((prev) => prev.filter((m) => m.id !== id));
    setLogs((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((key) => {
        if (next[key].medicationId === id) {
          delete next[key];
        }
      });
      return next;
    });
    setSnoozed((prev) => {
      prev
        .filter((s) => s.medicationId === id)
        .forEach((s) => cancelNativeDoseNotifications(s.doseKey));
      return prev.filter((s) => s.medicationId !== id);
    });
  }, []);

  const completeMedication = useCallback((id: string) => {
    const currentToday = getTodayKey();
    setMedications((prev) =>
      prev.map((m) =>
        m.id === id
          ? { ...m, active: false, archived: true, archivedAt: currentToday }
          : m
      )
    );
    setSnoozed((prev) => {
      prev
        .filter((s) => s.medicationId === id)
        .forEach((s) => cancelNativeDoseNotifications(s.doseKey));
      return prev.filter((s) => s.medicationId !== id);
    });
    setActiveAlert((curr) => (curr?.medication.id === id ? null : curr));
  }, []);

  const repeatCourse = useCallback((id: string) => {
    const currentToday = getTodayKey();
    setMedications((prev) =>
      prev.map((m) =>
        m.id === id
          ? {
              ...m,
              active: true,
              archived: false,
              archivedAt: undefined,
              startDate: currentToday,
            }
          : m
      )
    );
  }, []);

  // CRUD: Cabinet (Аптечка)
  const addCabinetItem = useCallback(
    (itemData: Omit<CabinetItem, 'id' | 'createdAt'>): CabinetItem => {
      const nowIso = new Date().toISOString();
      const newItem: CabinetItem = {
        ...itemData,
        quantity: roundQty(itemData.quantity),
        id: `cab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const nextCabinet = [newItem, ...cabinetRef.current];
      cabinetRef.current = nextCabinet;
      setCabinetItems(nextCabinet);
      appendCabinetEvents([
        {
          itemId: newItem.id,
          itemName: newItem.name,
          unit: newItem.unit,
          kind: 'create',
          quantity: newItem.quantity,
        },
      ]);
      return newItem;
    },
    [appendCabinetEvents]
  );

  const updateCabinetItem = useCallback(
    (id: string, updates: Partial<Omit<CabinetItem, 'id' | 'createdAt'>>) => {
      const existing = cabinetRef.current.find((i) => i.id === id);
      const nowIso = new Date().toISOString();
      const nextCabinet = cabinetRef.current.map((item) => {
        if (item.id !== id) return item;
        const next = {
          ...item,
          ...updates,
          quantity:
            updates.quantity !== undefined ? roundQty(updates.quantity) : item.quantity,
          updatedAt: nowIso,
        };
        if (!next.afterOpeningValue || next.afterOpeningValue <= 0) {
          next.openedAt = undefined;
        }
        return next;
      });
      cabinetRef.current = nextCabinet;
      setCabinetItems(nextCabinet);

      if (existing) {
        const eventsToAdd: Omit<CabinetChangeEvent, 'id' | 'timestamp'>[] = [];
        const nextName = updates.name ?? existing.name;
        const nextUnit = updates.unit ?? existing.unit;
        if (updates.quantity !== undefined) {
          const nextQty = roundQty(updates.quantity);
          const diff = Math.round((nextQty - existing.quantity) * 100) / 100;
          if (diff !== 0) {
            eventsToAdd.push({
              itemId: id,
              itemName: nextName,
              unit: nextUnit,
              kind: 'delta',
              delta: diff,
            });
          }
        }
        eventsToAdd.push({
          itemId: id,
          itemName: nextName,
          unit: nextUnit,
          kind: 'update',
        });
        appendCabinetEvents(eventsToAdd);
      }
    },
    [appendCabinetEvents]
  );

  const adjustCabinetQuantity = useCallback(
    (id: string, delta: number) => {
      const existing = cabinetRef.current.find((i) => i.id === id);
      if (!existing) return;
      const nextQty = roundQty(existing.quantity + delta);
      const effectiveDelta = Math.round((nextQty - existing.quantity) * 100) / 100;
      const nowIso = new Date().toISOString();
      const nextCabinet = cabinetRef.current.map((item) =>
        item.id === id ? { ...item, quantity: nextQty, updatedAt: nowIso } : item
      );
      cabinetRef.current = nextCabinet;
      setCabinetItems(nextCabinet);

      if (effectiveDelta !== 0) {
        appendCabinetEvents([
          {
            itemId: id,
            itemName: existing.name,
            unit: existing.unit,
            kind: 'delta',
            delta: effectiveDelta,
          },
        ]);
      }
    },
    [appendCabinetEvents]
  );

  const markCabinetItemOpened = useCallback(
    (id: string, openedAt?: string) => {
      const existing = cabinetRef.current.find((i) => i.id === id);
      const nowIso = new Date().toISOString();
      const nextCabinet = cabinetRef.current.map((item) =>
        item.id === id ? { ...item, openedAt, updatedAt: nowIso } : item
      );
      cabinetRef.current = nextCabinet;
      setCabinetItems(nextCabinet);
      if (existing) {
        appendCabinetEvents([
          {
            itemId: id,
            itemName: existing.name,
            unit: existing.unit,
            kind: 'update',
          },
        ]);
      }
    },
    [appendCabinetEvents]
  );

  const disposeCabinetItem = useCallback(
    (id: string) => {
      const existing = cabinetRef.current.find((i) => i.id === id);
      const today = getTodayKey();
      const nowIso = new Date().toISOString();
      const nextCabinet = cabinetRef.current.map((item) =>
        item.id === id ? { ...item, disposedAt: today, updatedAt: nowIso } : item
      );
      cabinetRef.current = nextCabinet;
      setCabinetItems(nextCabinet);
      setMedications((prev) =>
        prev.map((m) => (m.cabinetItemId === id ? { ...m, cabinetItemId: undefined } : m))
      );
      if (existing) {
        appendCabinetEvents([
          {
            itemId: id,
            itemName: existing.name,
            unit: existing.unit,
            kind: 'dispose',
            disposedAt: today,
          },
        ]);
      }
    },
    [appendCabinetEvents]
  );

  const deleteCabinetItem = useCallback(
    (id: string) => {
      const existing = cabinetRef.current.find((i) => i.id === id);
      const nextCabinet = cabinetRef.current.filter((item) => item.id !== id);
      cabinetRef.current = nextCabinet;
      setCabinetItems(nextCabinet);
      setMedications((prev) =>
        prev.map((m) => (m.cabinetItemId === id ? { ...m, cabinetItemId: undefined } : m))
      );
      if (existing) {
        appendCabinetEvents([
          {
            itemId: id,
            itemName: existing.name,
            unit: existing.unit,
            kind: 'delete',
          },
        ]);
      }
    },
    [appendCabinetEvents]
  );

  const cabinetCategories = useMemo(
    () => mergeCabinetCategories(customCabinetCategories, cabinetItems),
    [customCabinetCategories, cabinetItems]
  );

  const addCabinetCategory = useCallback((rawName: string): string | null => {
    const trimmed = rawName.trim().slice(0, 60);
    if (!trimmed) return null;
    const lower = trimmed.toLocaleLowerCase('uk');
    const existingDefault = DEFAULT_CABINET_CATEGORIES.find(
      (c) => c.toLocaleLowerCase('uk') === lower
    );
    if (existingDefault) return existingDefault;

    let resolved = trimmed;
    setCustomCabinetCategories((prev) => {
      const existingCustom = prev.find((c) => c.toLocaleLowerCase('uk') === lower);
      if (existingCustom) {
        resolved = existingCustom;
        return prev;
      }
      return [...prev, trimmed];
    });
    return resolved;
  }, []);

  const deleteCabinetCategory = useCallback((name: string) => {
    const lower = name.trim().toLocaleLowerCase('uk');
    if (DEFAULT_CABINET_CATEGORIES.some((c) => c.toLocaleLowerCase('uk') === lower)) {
      return;
    }
    setCustomCabinetCategories((prev) =>
      prev.filter((c) => c.toLocaleLowerCase('uk') !== lower)
    );
    const nextCabinet = cabinetRef.current.map((item) =>
      item.category && item.category.trim().toLocaleLowerCase('uk') === lower
        ? { ...item, category: undefined }
        : item
    );
    cabinetRef.current = nextCabinet;
    setCabinetItems(nextCabinet);
  }, []);

  const applyCabinetSmartMerge = useCallback(
    (mergedItems: CabinetItem[], mergedChangelog: CabinetChangeEvent[]) => {
      cabinetRef.current = mergedItems;
      setCabinetItems(mergedItems);
      setCabinetChangelog(sanitizeCabinetChangelog(mergedChangelog));
    },
    []
  );

  const importCabinetItems = useCallback(
    (items: CabinetItem[], mode: 'merge' | 'replace', incomingChangelog?: CabinetChangeEvent[]) => {
      if (mode === 'replace') {
        cabinetRef.current = items;
        setCabinetItems(items);
        setCabinetChangelog(sanitizeCabinetChangelog(incomingChangelog || []));
      } else {
        const existingIds = new Set(cabinetRef.current.map((i) => i.id));
        const additions = items.map((item) =>
          existingIds.has(item.id)
            ? {
                ...item,
                id: `cab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              }
            : item
        );
        const nextCabinet = [...additions, ...cabinetRef.current];
        cabinetRef.current = nextCabinet;
        setCabinetItems(nextCabinet);
      }
    },
    []
  );

  // Dose tracking (with automatic cabinet stock deduction/restore)
  const logDose = useCallback(
    (medicationId: string, date: string, scheduledTime: string, status: DoseLogStatus) => {
      const doseKey = makeDoseKey(medicationId, date, scheduledTime);
      const prevStatus = logsRef.current[doseKey]?.status;
      const nextLogs: Record<string, DoseLog> = {
        ...logsRef.current,
        [doseKey]: {
          doseKey,
          medicationId,
          date,
          scheduledTime,
          status,
          recordedAt: new Date().toISOString(),
        },
      };
      logsRef.current = nextLogs;
      setLogs(nextLogs);
      adjustLinkedCabinetForDoseChange(medicationId, prevStatus, status);
      setSnoozed((prev) => prev.filter((s) => s.doseKey !== doseKey));
      setActiveAlert((curr) => (curr?.doseKey === doseKey ? null : curr));
      cancelNativeDoseNotifications(doseKey);
    },
    [adjustLinkedCabinetForDoseChange]
  );

  const clearDoseLog = useCallback(
    (medicationId: string, date: string, scheduledTime: string) => {
      const doseKey = makeDoseKey(medicationId, date, scheduledTime);
      const prevStatus = logsRef.current[doseKey]?.status;
      const nextLogs = { ...logsRef.current };
      delete nextLogs[doseKey];
      logsRef.current = nextLogs;
      setLogs(nextLogs);
      adjustLinkedCabinetForDoseChange(medicationId, prevStatus, undefined);
    },
    [adjustLinkedCabinetForDoseChange]
  );

  const syncRemoteDoseLogs = useCallback(
    (
      remoteLogs: Record<string, DoseLog>
    ): {
      addedOrUpdatedCount: number;
      nextLogs: Record<string, DoseLog>;
      nextCabinetItems: CabinetItem[];
      nextCabinetChangelog: CabinetChangeEvent[];
    } => {
      const nextLogs: Record<string, DoseLog> = { ...logsRef.current };
      let workingCabinet = [...cabinetRef.current];
      const addedEvents: CabinetChangeEvent[] = [];
      const changedKeys: string[] = [];
      let addedOrUpdatedCount = 0;

      for (const remoteEntry of Object.values(remoteLogs)) {
        if (
          !remoteEntry ||
          typeof remoteEntry.medicationId !== 'string' ||
          typeof remoteEntry.date !== 'string' ||
          typeof remoteEntry.scheduledTime !== 'string' ||
          (remoteEntry.status !== 'taken' && remoteEntry.status !== 'skipped')
        ) {
          continue;
        }

        const med = medicationsRef.current.find((m) => m.id === remoteEntry.medicationId);
        if (!med) continue;

        const doseKey = makeDoseKey(
          remoteEntry.medicationId,
          remoteEntry.date,
          remoteEntry.scheduledTime
        );
        const existing = nextLogs[doseKey];

        if (existing) {
          const existingMs = Date.parse(existing.recordedAt || '') || 0;
          const remoteMs = Date.parse(remoteEntry.recordedAt || '') || 0;
          if (remoteMs <= existingMs) continue;
          if (existing.status === remoteEntry.status && Math.abs(remoteMs - existingMs) < 1000) {
            continue;
          }
        }

        const prevStatus = existing?.status;
        nextLogs[doseKey] = {
          doseKey,
          medicationId: remoteEntry.medicationId,
          date: remoteEntry.date,
          scheduledTime: remoteEntry.scheduledTime,
          status: remoteEntry.status,
          recordedAt: remoteEntry.recordedAt || new Date().toISOString(),
        };
        addedOrUpdatedCount++;
        changedKeys.push(doseKey);

        if (med.cabinetItemId && prevStatus !== remoteEntry.status) {
          const wasTaken = prevStatus === 'taken';
          const isTaken = remoteEntry.status === 'taken';
          if (wasTaken !== isTaken) {
            const delta = isTaken ? -med.dosageAmount : med.dosageAmount;
            const target = workingCabinet.find((item) => item.id === med.cabinetItemId);
            if (target) {
              const nextQty = roundQty(target.quantity + delta);
              const effectiveDelta = Math.round((nextQty - target.quantity) * 100) / 100;
              if (effectiveDelta !== 0) {
                const nowIso = new Date().toISOString();
                workingCabinet = workingCabinet.map((item) =>
                  item.id === target.id
                    ? { ...item, quantity: nextQty, updatedAt: nowIso }
                    : item
                );
                addedEvents.push({
                  id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                  itemId: target.id,
                  itemName: target.name,
                  unit: target.unit,
                  kind: 'delta',
                  delta: effectiveDelta,
                  timestamp: nowIso,
                });
              }
            }
          }
        }
      }

      let nextCabinetChangelog = cabinetChangelogRef.current;

      if (addedOrUpdatedCount > 0) {
        logsRef.current = nextLogs;
        setLogs(nextLogs);

        const changedSet = new Set(changedKeys);
        setSnoozed((prev) => prev.filter((s) => !changedSet.has(s.doseKey)));
        setActiveAlert((curr) => (curr && changedSet.has(curr.doseKey) ? null : curr));
        changedKeys.forEach((key) => {
          markKeyNotified(key);
          cancelNativeDoseNotifications(key);
        });

        if (addedEvents.length > 0) {
          cabinetRef.current = workingCabinet;
          setCabinetItems(workingCabinet);
          nextCabinetChangelog = [...cabinetChangelogRef.current, ...addedEvents].slice(-2000);
          cabinetChangelogRef.current = nextCabinetChangelog;
          setCabinetChangelog(nextCabinetChangelog);
        }
      }

      return {
        addedOrUpdatedCount,
        nextLogs,
        nextCabinetItems: workingCabinet,
        nextCabinetChangelog,
      };
    },
    [markKeyNotified]
  );

  const snoozeDose = useCallback(
    (
      medicationId: string,
      date: string,
      scheduledTime: string,
      minutes = 10,
      afterOneHourSnooze?: boolean,
      fallbackMeta?: {
        medName?: string;
        profileName?: string;
        dosageText?: string;
        mealPart?: string;
      }
    ) => {
      const doseKey = makeDoseKey(medicationId, date, scheduledTime);
      const snoozeUntil = Date.now() + minutes * 60 * 1000;
      const nextAfterHour = afterOneHourSnooze ?? minutes >= 60;

      setSnoozed((prev) => {
        const existing = prev.find((s) => s.doseKey === doseKey);
        const resolvedAfterHour =
          afterOneHourSnooze !== undefined
            ? afterOneHourSnooze
            : minutes >= 60 || Boolean(existing?.afterOneHourSnooze);

        return [
          ...prev.filter((s) => s.doseKey !== doseKey),
          {
            doseKey,
            medicationId,
            date,
            scheduledTime,
            snoozeUntil,
            afterOneHourSnooze: resolvedAfterHour,
          },
        ];
      });
      setActiveAlert((curr) => (curr?.doseKey === doseKey ? null : curr));

      if (isNativeAndroidApp()) {
        const med = medications.find((m) => m.id === medicationId);
        const profile = med ? profiles.find((p) => p.id === med.profileId) : undefined;
        const medName = med?.name || fallbackMeta?.medName || tr('Ліки', 'Medication');
        const profileName = profile
          ? getProfileDisplayName(profile)
          : fallbackMeta?.profileName || '';
        const dosageText = med
          ? formatDosageUk(med.dosageAmount, med.form, med.strength, med.customForm)
          : fallbackMeta?.dosageText || '';
        const mealPart = med
          ? med.mealTiming !== 'any'
            ? ` · ${getMealTimingLabel(med.mealTiming)}`
            : ''
          : fallbackMeta?.mealPart || '';

        scheduleNativeSnoozeNotification({
          doseKey,
          medicationId,
          medName,
          profileName,
          dosageText,
          mealPart,
          date,
          scheduledTime,
          minutes,
          afterOneHourSnooze: nextAfterHour,
          soundEnabled: notificationSettings.soundEnabled,
          vibrationEnabled: notificationSettings.vibrationEnabled,
          melody: notificationSettings.melody,
          hideMedName: Boolean(notificationSettings.hideMedNameInTray),
          language: notificationSettings.language || getAppLanguage(),
        });
      }
    },
    [
      medications,
      profiles,
      notificationSettings.soundEnabled,
      notificationSettings.vibrationEnabled,
      notificationSettings.melody,
      notificationSettings.hideMedNameInTray,
      notificationSettings.language,
    ]
  );

  // Closing/dismissing an active real reminder without choosing an action treats it as +10 min snooze
  const dismissAlert = useCallback(() => {
    const curr = activeAlert;
    if (!curr) return;
    setActiveAlert(null);
    if (!curr.isTest) {
      snoozeDose(
        curr.medication.id,
        curr.date,
        curr.nominalTime || curr.scheduledTime,
        10,
        Boolean(curr.afterOneHourSnooze)
      );
    }
  }, [activeAlert, snoozeDose]);

  // Handle Taken / Snooze actions clicked directly in web SW notification banner
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      const msg = event.data;
      if (!msg || msg.type !== 'NOTIFICATION_ACTION' || !msg.data) return;
      const { medicationId, date, scheduledTime, isTest, afterOneHourSnooze } = msg.data;
      if (isTest) {
        setActiveAlert(null);
        return;
      }
      if (!medicationId || !date || !scheduledTime) return;
      if (msg.action === 'taken') {
        logDose(medicationId, date, scheduledTime, 'taken');
      } else if (msg.action === 'snooze' || msg.action === 'snooze_10') {
        snoozeDose(medicationId, date, scheduledTime, 10, Boolean(afterOneHourSnooze));
      } else if (msg.action === 'snooze_60') {
        snoozeDose(medicationId, date, scheduledTime, 60, true);
      } else if (msg.action === 'skip') {
        logDose(medicationId, date, scheduledTime, 'skipped');
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, [logDose, snoozeDose]);

  // Apply silent background actions performed from Android tray buttons (including cabinet stock deduction!)
  const applyNativeBackgroundAction = useCallback(
    (event: NativeBackgroundActionEvent) => {
      const { actionId, medicationId, date, scheduledTime } = event;
      if (!medicationId || !date || !scheduledTime) return;
      const doseKey = event.doseKey || makeDoseKey(medicationId, date, scheduledTime);
      markKeyNotified(doseKey);

      if (actionId === 'taken' || actionId === 'skip') {
        const status: DoseLogStatus = actionId === 'taken' ? 'taken' : 'skipped';
        const prevStatus = logsRef.current[doseKey]?.status;
        const nextLogs: Record<string, DoseLog> = {
          ...logsRef.current,
          [doseKey]: {
            doseKey,
            medicationId,
            date,
            scheduledTime,
            status,
            recordedAt: event.recordedAt || new Date().toISOString(),
          },
        };
        logsRef.current = nextLogs;
        setLogs(nextLogs);
        adjustLinkedCabinetForDoseChange(medicationId, prevStatus, status);
        setSnoozed((prev) => prev.filter((s) => s.doseKey !== doseKey));
        setActiveAlert((curr) => (curr?.doseKey === doseKey ? null : curr));
      } else if (actionId === 'snooze_10' || actionId === 'snooze_60') {
        const fallbackMinutes = actionId === 'snooze_60' ? 60 : 10;
        const snoozeUntil = event.snoozeUntil || Date.now() + fallbackMinutes * 60 * 1000;
        const afterOneHourSnooze =
          actionId === 'snooze_60' || Boolean(event.afterOneHourSnooze);

        setSnoozed((prev) => [
          ...prev.filter((s) => s.doseKey !== doseKey),
          {
            doseKey,
            medicationId,
            date,
            scheduledTime,
            snoozeUntil,
            afterOneHourSnooze,
          },
        ]);
        setActiveAlert((curr) => (curr?.doseKey === doseKey ? null : curr));
      }
    },
    [markKeyNotified, adjustLinkedCabinetForDoseChange]
  );

  const openAlertFromNativePayload = useCallback(
    (extra: Record<string, unknown>) => {
      if (extra.isCabinetAlert) {
        return;
      }
      const isTest = Boolean(extra.isTest);
      const medicationId = typeof extra.medicationId === 'string' ? extra.medicationId : '';
      const date =
        typeof extra.date === 'string' && extra.date ? extra.date : getTodayKey();
      const scheduledTime =
        typeof extra.scheduledTime === 'string' && extra.scheduledTime
          ? extra.scheduledTime
          : getCurrentTimeHHMM();
      const afterOneHourSnooze = Boolean(extra.afterOneHourSnooze);

      const matchedMed = medications.find((m) => m.id === medicationId);
      const matchedProfile = matchedMed
        ? profiles.find((p) => p.id === matchedMed.profileId)
        : undefined;

      if (!isTest) {
        if (!matchedMed || !matchedProfile) return;
        const nominalTime =
          typeof extra.nominalTime === 'string' && extra.nominalTime
            ? extra.nominalTime
            : scheduledTime;
        const doseKey =
          typeof extra.doseKey === 'string' && extra.doseKey
            ? extra.doseKey
            : makeDoseKey(matchedMed.id, date, nominalTime);
        markKeyNotified(doseKey);
        setActiveAlert({
          id: `${doseKey}_${Date.now()}`,
          doseKey,
          medication: matchedMed,
          profile: matchedProfile,
          date,
          scheduledTime,
          nominalTime,
          isTest: false,
          afterOneHourSnooze,
        });
        return;
      }

      const fallbackMed: Medication = matchedMed || {
        id: medicationId || 'test-med',
        profileId: profiles[0]?.id || 'profile-self',
        name:
          typeof extra.medName === 'string' && extra.medName.trim()
            ? extra.medName.trim()
            : tr('Вітамін D3', 'Vitamin D3'),
        form: 'tablet',
        dosageAmount: 1,
        strength: tr('2000 МО', '2000 IU'),
        timesPerDay: 1,
        scheduleTimes: [scheduledTime],
        durationDays: 14,
        startDate: date,
        mealTiming: 'after',
        active: true,
        createdAt: new Date().toISOString(),
      };
      const fallbackProfile: Profile =
        matchedProfile ||
        profiles.find((p) => p.name === extra.profileName) ||
        profiles[0] ||
        DEFAULT_PROFILES[0];
      const doseKey =
        typeof extra.doseKey === 'string' && extra.doseKey
          ? extra.doseKey
          : `test_${fallbackMed.id}`;

      setActiveAlert({
        id: `${doseKey}_${Date.now()}`,
        doseKey,
        medication: fallbackMed,
        profile: fallbackProfile,
        date,
        scheduledTime,
        isTest: true,
        afterOneHourSnooze: false,
      });
    },
    [medications, profiles, markKeyNotified]
  );

  const handleIncomingBackupText = useCallback((rawText: string) => {
    if (!rawText || !rawText.trim()) return;
    try {
      const obj = JSON.parse(rawText) as Record<string, unknown>;
      if (obj && obj.app === 'tabletky-cabinet') {
        const parsedCab = parseAndValidateCabinetJSON(rawText);
        setIncomingFileImport({
          kind: 'cabinet',
          items: parsedCab.items,
          changelog: parsedCab.changelog,
          count: parsedCab.count,
        });
        return;
      }
      const parsedFull = parseAndValidateBackupJSON(rawText);
      setIncomingFileImport({ kind: 'full', parsed: parsedFull });
    } catch {
      try {
        const parsedCab = parseAndValidateCabinetJSON(rawText);
        setIncomingFileImport({
          kind: 'cabinet',
          items: parsedCab.items,
          changelog: parsedCab.changelog,
          count: parsedCab.count,
        });
      } catch {}
    }
  }, []);

  const clearIncomingFileImport = useCallback(() => {
    setIncomingFileImport(null);
  }, []);

  // Handle native Android tray notification taps, foreground alarms, silent background buttons & opened backup files
  useEffect(() => {
    if (!isNativeAndroidApp()) return;

    const drainQueuedNativeEvents = () => {
      consumePendingNativeActions().then((actions) => {
        actions.forEach(applyNativeBackgroundAction);
      });
      consumePendingNativeTap().then((alarm) => {
        if (alarm) openAlertFromNativePayload(alarm);
      });
      consumeIncomingNativeBackup().then((rawContent) => {
        if (rawContent) handleIncomingBackupText(rawContent);
      });
    };

    drainQueuedNativeEvents();

    const detach = attachNativeNotificationListeners({
      onTap: openAlertFromNativePayload,
      onForegroundReceived: openAlertFromNativePayload,
      onBackgroundAction: (event) => {
        applyNativeBackgroundAction(event);
        consumePendingNativeActions();
      },
      onBackupFileOpened: handleIncomingBackupText,
    });

    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        drainQueuedNativeEvents();
      }
    };
    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('focus', drainQueuedNativeEvents);

    return () => {
      detach();
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('focus', drainQueuedNativeEvents);
    };
  }, [applyNativeBackgroundAction, openAlertFromNativePayload, handleIncomingBackupText]);

  // Notification Permissions & Testing
  const enablePhoneNotifications = useCallback(async () => {
    const perm = isNativeAndroidApp()
      ? await requestNativeNotificationPermission()
      : await requestNotificationPermission();
    setPermission(perm);
    setNotificationSettings((prev) => ({ ...prev, enabled: true }));
    return perm;
  }, []);

  const updateNotificationSettings = useCallback((updates: Partial<NotificationSettings>) => {
    if (updates.language && isValidLanguage(updates.language)) {
      setAppLanguage(updates.language);
    }
    setNotificationSettings((prev) => ({ ...prev, ...updates }));
  }, []);

  const importBackup = useCallback((backup: AppBackupData) => {
    setProfiles(backup.profiles);
    setMedications(backup.medications);
    setLogs(backup.logs);
    if (Array.isArray(backup.cabinetItems)) {
      setCabinetItems(backup.cabinetItems);
    }
    if (Array.isArray(backup.cabinetChangelog)) {
      setCabinetChangelog(sanitizeCabinetChangelog(backup.cabinetChangelog));
    } else {
      setCabinetChangelog([]);
    }
    if (backup.notificationSettings) {
      if (backup.notificationSettings.language && isValidLanguage(backup.notificationSettings.language)) {
        setAppLanguage(backup.notificationSettings.language);
      }
      setNotificationSettings(backup.notificationSettings);
    }
    setSnoozed([]);
    setActiveAlert(null);
  }, []);

  const triggerTestReminder = useCallback(
    (delaySeconds = 0) => {
      unlockNotificationAudio();
      const sampleMed: Medication = medications[0] || {
        id: 'test-med',
        profileId: profiles[0]?.id || 'profile-self',
        name: tr('Вітамін D3', 'Vitamin D3'),
        form: 'tablet',
        dosageAmount: 1,
        strength: tr('2000 МО', '2000 IU'),
        timesPerDay: 1,
        scheduleTimes: [getCurrentTimeHHMM()],
        durationDays: 14,
        startDate: getTodayKey(),
        mealTiming: 'after',
        active: true,
        createdAt: new Date().toISOString(),
      };
      const sampleProfile =
        profiles.find((p) => p.id === sampleMed.profileId) || profiles[0] || DEFAULT_PROFILES[0];

      if (isNativeAndroidApp()) {
        if (delaySeconds <= 0) {
          fireReminder(sampleMed, sampleProfile, getTodayKey(), getCurrentTimeHHMM(), true, false);
          return;
        }
        scheduleNativeTestNotification(
          sampleMed,
          sampleProfile,
          delaySeconds,
          notificationSettings
        );
      } else if (delaySeconds <= 0) {
        fireReminder(sampleMed, sampleProfile, getTodayKey(), getCurrentTimeHHMM(), true, false);
        return;
      }

      setScheduledTestCountdown(delaySeconds);
      let remaining = delaySeconds;
      const timer = window.setInterval(() => {
        remaining -= 1;
        if (remaining <= 0) {
          window.clearInterval(timer);
          setScheduledTestCountdown(null);
          if (!isNativeAndroidApp()) {
            fireReminder(
              sampleMed,
              sampleProfile,
              getTodayKey(),
              getCurrentTimeHHMM(),
              true,
              false
            );
          }
        } else {
          setScheduledTestCountdown(remaining);
        }
      }, 1000);
    },
    [medications, profiles, fireReminder, notificationSettings]
  );

  return {
    profiles,
    medications,
    logs,
    cabinetItems,
    cabinetChangelog,
    cabinetCategories,
    cabinetAlerts,
    snoozed,
    now,
    permission,
    notificationSettings,
    deviceSoundStatus,
    activeAlert,
    scheduledTestCountdown,
    addProfile,
    updateProfile,
    deleteProfile,
    addMedication,
    updateMedication,
    deleteMedication,
    completeMedication,
    repeatCourse,
    addCabinetItem,
    updateCabinetItem,
    adjustCabinetQuantity,
    markCabinetItemOpened,
    disposeCabinetItem,
    deleteCabinetItem,
    addCabinetCategory,
    deleteCabinetCategory,
    importCabinetItems,
    applyCabinetSmartMerge,
    logDose,
    clearDoseLog,
    syncRemoteDoseLogs,
    snoozeDose,
    dismissAlert,
    enablePhoneNotifications,
    updateNotificationSettings,
    refreshSoundStatus,
    openDeviceSoundSettings,
    triggerTestReminder,
    importBackup,
    incomingFileImport,
    clearIncomingFileImport,
  };
}
