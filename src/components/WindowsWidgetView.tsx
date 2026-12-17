import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  LogOut,
  Minimize2,
  Pin,
  PinOff,
  Pill,
  QrCode,
  RefreshCw,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import { DesktopPairingState } from '../types/desktop';
import {
  AppLanguage,
  getAppBrandName,
  getMealTimingLabel,
  getProfileDisplayName,
  isValidLanguage,
  pluralEn,
  useI18n,
} from '../i18n';
import {
  DoseLog,
  NotificationSettings,
  SnoozedDose,
} from '../types/medication';
import { AppBackupData, parseAndValidateBackupJSON } from '../utils/backup';
import { DEFAULT_MELODY_ID } from '../utils/melodies';
import { playReminderChime } from '../utils/notifications';
import {
  buildDailyDoses,
  formatCountdownToTime,
  formatDosageUk,
  formatShortDate,
  getTodayKey,
  makeDoseKey,
  pluralUk,
  ScheduledDose,
} from '../utils/schedule';
import { buildWindowsPairQRString, buildWindowsSyncQRString } from '../utils/windowsPair';

const WIN_WIDGET_STORAGE_KEY = 'tabletky_win_widget_data_v1';
const WIN_WIDGET_SNOOZE_KEY = 'tabletky_win_widget_snoozed_v1';

interface WindowsWidgetViewProps {
  /** Optional backup snapshot from current browser/app only used when user explicitly clicks "Test in preview" */
  previewSourceBackup?: AppBackupData;
  /** When rendered inside an in-app preview modal rather than the standalone Electron window */
  isEmbeddedPreview?: boolean;
  onClosePreview?: () => void;
}

const UK_WEEKDAYS_FULL = [
  'Неділя',
  'Понеділок',
  'Вівторок',
  'Середа',
  'Четвер',
  'П’ятниця',
  'Субота',
];

const EN_WEEKDAYS_FULL = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

function roundQty(val: number): number {
  return Math.max(0, Math.round(val * 100) / 100);
}

function loadLocalWidgetBackup(): AppBackupData | null {
  try {
    const raw = localStorage.getItem(WIN_WIDGET_STORAGE_KEY);
    if (!raw) return null;
    return parseAndValidateBackupJSON(raw).data;
  } catch {
    return null;
  }
}

function loadLocalWidgetSnoozes(): SnoozedDose[] {
  try {
    const raw = localStorage.getItem(WIN_WIDGET_SNOOZE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SnoozedDose[];
    const today = getTodayKey();
    return Array.isArray(parsed) ? parsed.filter((s) => s.date >= today) : [];
  } catch {
    return [];
  }
}

function createDemoPairingState(): DesktopPairingState {
  const randomBytes = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(randomBytes);
  }
  const token = Array.from(randomBytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return {
    urls: ['http://192.168.1.100:47890'],
    primaryUrl: 'http://192.168.1.100:47890',
    port: 47890,
    token: token || 'demo1234567890abcdef',
    deviceName: 'Windows-PC',
    hasLocalIp: true,
  };
}

export const WindowsWidgetView: React.FC<WindowsWidgetViewProps> = ({
  previewSourceBackup,
  isEmbeddedPreview = false,
  onClosePreview,
}) => {
  const desktop = typeof window !== 'undefined' ? window.tabletkyDesktop : undefined;
  const isElectron = Boolean(desktop?.isElectron);
  const { lang, isEn, setLang, t } = useI18n();

  const [widgetData, setWidgetData] = useState<AppBackupData | null>(() =>
    loadLocalWidgetBackup()
  );
  const [snoozed, setSnoozed] = useState<SnoozedDose[]>(() => loadLocalWidgetSnoozes());
  const [pairingState, setPairingState] = useState<DesktopPairingState | null>(null);
  const [syncState, setSyncState] = useState<DesktopPairingState | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [syncQrDataUrl, setSyncQrDataUrl] = useState<string>('');
  const [alwaysOnTop, setAlwaysOnTop] = useState<boolean>(true);
  const [confirmLogout, setConfirmLogout] = useState<boolean>(false);
  const [showResyncQr, setShowResyncQr] = useState<boolean>(false);
  const [showSyncQr, setShowSyncQr] = useState<boolean>(false);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [syncToast, setSyncToast] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [now, setNow] = useState<Date>(() => new Date());

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const notifiedKeysRef = useRef<Set<string>>(new Set());
  const widgetDataRef = useRef(widgetData);
  widgetDataRef.current = widgetData;
  const langRef = useRef(lang);
  langRef.current = lang;

  useEffect(() => {
    if (desktop?.setLanguage) {
      void desktop.setLanguage(lang);
    }
  }, [desktop, lang]);

  const persistWidgetData = useCallback(
    async (next: AppBackupData | null) => {
      widgetDataRef.current = next;
      setWidgetData(next);
      try {
        if (next) {
          localStorage.setItem(WIN_WIDGET_STORAGE_KEY, JSON.stringify(next));
        } else {
          localStorage.removeItem(WIN_WIDGET_STORAGE_KEY);
          localStorage.removeItem(WIN_WIDGET_SNOOZE_KEY);
        }
      } catch {}

      if (desktop && next) {
        await desktop.saveData(next);
      }
    },
    [desktop]
  );

  useEffect(() => {
    try {
      localStorage.setItem(WIN_WIDGET_SNOOZE_KEY, JSON.stringify(snoozed));
    } catch {}
  }, [snoozed]);

  // Initialize from Electron (if running as Windows .exe) or create preview pairing state
  useEffect(() => {
    let cancelled = false;
    let toastTimer: number | undefined;

    if (desktop) {
      desktop.loadSavedData().then((saved) => {
        if (cancelled) return;
        if (saved) {
          try {
            const validated = parseAndValidateBackupJSON(JSON.stringify(saved)).data;
            if (isValidLanguage(validated.notificationSettings?.language)) {
              setLang(validated.notificationSettings.language);
            }
            persistWidgetData(validated);
          } catch {
            persistWidgetData(null);
          }
        }
      });

      desktop.getPairingState().then((st) => {
        if (!cancelled) setPairingState(st);
      });

      desktop.getAlwaysOnTop().then((pinned) => {
        if (!cancelled) setAlwaysOnTop(pinned);
      });

      const unsubPaired = desktop.onPairedData((incoming) => {
        try {
          const validated = parseAndValidateBackupJSON(JSON.stringify(incoming)).data;
          const incomingLang = validated.notificationSettings?.language;
          if (isValidLanguage(incomingLang)) {
            setLang(incomingLang);
          }
          const effectiveEn = isValidLanguage(incomingLang)
            ? incomingLang === 'en'
            : langRef.current === 'en';
          notifiedKeysRef.current.clear();
          setConfirmLogout(false);
          setShowResyncQr(false);
          setShowSyncQr(false);
          setErrorText(null);
          persistWidgetData(validated);
          setSyncToast(
            effectiveEn ? 'Data synced with phone' : 'Дані синхронізовано з телефоном'
          );
          if (toastTimer) window.clearTimeout(toastTimer);
          toastTimer = window.setTimeout(() => setSyncToast(null), 4000);
        } catch {
          setErrorText(
            langRef.current === 'en'
              ? 'Received corrupted data from phone.'
              : 'Отримано пошкоджені дані від телефону.'
          );
        }
      });

      return () => {
        cancelled = true;
        if (toastTimer) window.clearTimeout(toastTimer);
        unsubPaired();
      };
    } else {
      setPairingState(createDemoPairingState());
    }
    return () => {
      cancelled = true;
      if (toastTimer) window.clearTimeout(toastTimer);
    };
  }, [desktop, persistWidgetData, setLang]);

  // Generate Pairing QR image whenever pairingState changes
  const pairQrText = useMemo(() => {
    if (!pairingState) return '';
    return buildWindowsPairQRString({
      urls: pairingState.urls,
      token: pairingState.token,
      deviceName: pairingState.deviceName,
    });
  }, [pairingState]);

  useEffect(() => {
    if (!pairQrText) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(pairQrText, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0F172A',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [pairQrText]);

  // Generate Sync QR image when "Синхронізувати прийоми" is open
  const syncQrText = useMemo(() => {
    if (!showSyncQr || !syncState || !widgetData) return '';
    return buildWindowsSyncQRString(
      {
        urls: syncState.urls,
        token: syncState.token,
        deviceName: syncState.deviceName,
      },
      widgetData.logs || {}
    );
  }, [showSyncQr, syncState, widgetData]);

  useEffect(() => {
    if (!syncQrText) {
      setSyncQrDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(syncQrText, {
      width: 256,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0F172A',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (!cancelled) setSyncQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setSyncQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [syncQrText]);

  // Clock tick
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 10000);
    return () => window.clearInterval(id);
  }, []);

  // Dose actions inside the Windows Widget
  const handleLogDose = useCallback(
    (medicationId: string, date: string, nominalTime: string, status: 'taken' | 'skipped') => {
      const current = widgetDataRef.current;
      if (!current) return;

      const doseKey = makeDoseKey(medicationId, date, nominalTime);
      const prevStatus = current.logs[doseKey]?.status;
      const nextLogs: Record<string, DoseLog> = {
        ...current.logs,
        [doseKey]: {
          doseKey,
          medicationId,
          date,
          scheduledTime: nominalTime,
          status,
          recordedAt: new Date().toISOString(),
        },
      };

      let nextCabinet = current.cabinetItems || [];
      const med = current.medications.find((m) => m.id === medicationId);
      if (med?.cabinetItemId && prevStatus !== status) {
        const delta =
          status === 'taken'
            ? -med.dosageAmount
            : prevStatus === 'taken'
            ? med.dosageAmount
            : 0;
        if (delta !== 0) {
          const nowIso = new Date().toISOString();
          nextCabinet = nextCabinet.map((item) =>
            item.id === med.cabinetItemId
              ? { ...item, quantity: roundQty(item.quantity + delta), updatedAt: nowIso }
              : item
          );
        }
      }

      setSnoozed((prev) => prev.filter((s) => s.doseKey !== doseKey));
      persistWidgetData({
        ...current,
        logs: nextLogs,
        cabinetItems: nextCabinet,
      });
    },
    [persistWidgetData]
  );

  const handleSnoozeDose = useCallback(
    (medicationId: string, date: string, nominalTime: string, minutes: number) => {
      const doseKey = makeDoseKey(medicationId, date, nominalTime);
      const snoozeUntil = Date.now() + minutes * 60 * 1000;
      setSnoozed((prev) => [
        ...prev.filter((s) => s.doseKey !== doseKey),
        {
          doseKey,
          medicationId,
          date,
          scheduledTime: nominalTime,
          snoozeUntil,
          afterOneHourSnooze: minutes >= 60,
        },
      ]);
    },
    []
  );

  // Listen to Electron notification button actions ("Прийняти" / "Через 10 хв")
  useEffect(() => {
    if (!desktop) return;
    const unsub = desktop.onNotificationAction((action) => {
      if (action.action === 'taken') {
        handleLogDose(action.medicationId, action.date, action.scheduledTime, 'taken');
      } else if (action.action === 'snooze_10') {
        handleSnoozeDose(action.medicationId, action.date, action.scheduledTime, 10);
      }
    });
    return unsub;
  }, [desktop, handleLogDose, handleSnoozeDose]);

  // Desktop notification ticker while widget is active
  const todayKey = getTodayKey();
  const widgetSettings: NotificationSettings = widgetData?.notificationSettings || {
    enabled: true,
    soundEnabled: true,
    vibrationEnabled: true,
    melody: DEFAULT_MELODY_ID,
    hideMedNameInTray: false,
    largeFont: false,
    widgetFontScale: 1,
  };

  useEffect(() => {
    if (!widgetData || !widgetSettings.enabled) return;

    const nowMs = now.getTime();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const snoozedMap = new Map(snoozed.map((s) => [s.doseKey, s]));
    const dailyDoses = buildDailyDoses(
      widgetData.medications,
      widgetData.profiles,
      widgetData.logs,
      todayKey,
      'all',
      now
    );

    const expiredSnooze = snoozed.find((s) => s.snoozeUntil <= nowMs);
    if (expiredSnooze) {
      setSnoozed((prev) => prev.filter((s) => s.doseKey !== expiredSnooze.doseKey));
      const matched = dailyDoses.find((d) => d.doseKey === expiredSnooze.doseKey);
      if (matched && !matched.log) {
        const dosage = formatDosageUk(
          matched.medication.dosageAmount,
          matched.medication.form,
          matched.medication.strength,
          matched.medication.customForm
        );
        const title = widgetSettings.hideMedNameInTray
          ? t('Нагадування про прийом', 'Medication reminder')
          : isEn
          ? `Reminder: ${matched.medication.name}`
          : `Нагадування: ${matched.medication.name}`;
        const body = `${getProfileDisplayName(matched.profile, lang)} · ${dosage}`;

        if (widgetSettings.soundEnabled) {
          playReminderChime(widgetSettings.melody);
        }
        if (desktop) {
          desktop.showDesktopNotification({
            title,
            body,
            doseKey: matched.doseKey,
            medicationId: matched.medication.id,
            date: matched.date,
            scheduledTime: matched.nominalTime,
          });
        }
      }
      return;
    }

    for (const dose of dailyDoses) {
      if (dose.log) continue;
      const activeSnooze = snoozedMap.get(dose.doseKey);
      if (activeSnooze && activeSnooze.snoozeUntil > nowMs) continue;
      if (notifiedKeysRef.current.has(dose.doseKey)) continue;

      const [hh, mm] = dose.scheduledTime.split(':').map(Number);
      if (Number.isNaN(hh) || Number.isNaN(mm)) continue;
      const elapsed = nowMinutes - (hh * 60 + mm);
      if (elapsed >= 0 && elapsed <= 15) {
        notifiedKeysRef.current.add(dose.doseKey);
        const dosage = formatDosageUk(
          dose.medication.dosageAmount,
          dose.medication.form,
          dose.medication.strength,
          dose.medication.customForm
        );
        const title = widgetSettings.hideMedNameInTray
          ? t('Час прийому ліків', 'Time to take medication')
          : isEn
          ? `Time to take: ${dose.medication.name}`
          : `Час прийому: ${dose.medication.name}`;
        const body = `${getProfileDisplayName(dose.profile, lang)} · ${dosage}`;

        if (widgetSettings.soundEnabled) {
          playReminderChime(widgetSettings.melody);
        }
        if (desktop) {
          desktop.showDesktopNotification({
            title,
            body,
            doseKey: dose.doseKey,
            medicationId: dose.medication.id,
            date: dose.date,
            scheduledTime: dose.nominalTime,
          });
        }
        break;
      }
    }
  }, [now, widgetData, snoozed, todayKey, widgetSettings, desktop, isEn, lang, t]);

  // Actions: Logout ("Вийти") wipes all data from PC & returns to QR screen
  const handleConfirmLogout = async () => {
    notifiedKeysRef.current.clear();
    setSnoozed([]);
    setConfirmLogout(false);
    setShowResyncQr(false);
    setShowSyncQr(false);
    setSyncToast(null);
    setErrorText(null);
    await persistWidgetData(null);
    if (desktop) {
      const nextPair = await desktop.clearAllData();
      setPairingState(nextPair);
    } else {
      setPairingState(createDemoPairingState());
    }
  };

  const handleRefreshQr = async () => {
    setErrorText(null);
    if (desktop) {
      const next = await desktop.regeneratePairingToken();
      setPairingState(next);
    } else {
      setPairingState(createDemoPairingState());
    }
  };

  const handleToggleResyncQr = async () => {
    const nextOpen = !showResyncQr;
    setShowSyncQr(false);
    setShowResyncQr(nextOpen);
    if (desktop) {
      const st = await desktop.setAcceptingPair(nextOpen);
      setPairingState(st);
    }
  };

  const handleOpenSyncPanel = async () => {
    const nextOpen = !showSyncQr;
    setShowResyncQr(false);
    setConfirmLogout(false);
    setShowSyncQr(nextOpen);
    if (nextOpen) {
      if (desktop) {
        const st = await desktop.getSyncState();
        setSyncState(st);
      } else {
        setSyncState(createDemoPairingState());
      }
    }
  };

  const handleToggleLanguage = () => {
    const next: AppLanguage = lang === 'en' ? 'uk' : 'en';
    setLang(next);
    if (desktop?.setLanguage) {
      void desktop.setLanguage(next);
    }
    const current = widgetDataRef.current;
    if (current) {
      void persistWidgetData({
        ...current,
        notificationSettings: {
          enabled: true,
          soundEnabled: true,
          vibrationEnabled: true,
          melody: DEFAULT_MELODY_ID,
          hideMedNameInTray: false,
          largeFont: false,
          widgetFontScale: 1,
          ...current.notificationSettings,
          language: next,
        },
      });
    }
  };

  const handleTogglePin = async () => {
    const next = !alwaysOnTop;
    setAlwaysOnTop(next);
    if (desktop) {
      const actual = await desktop.setAlwaysOnTop(next);
      setAlwaysOnTop(actual);
    }
  };

  const handleCopyCode = async (text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {}
  };

  const handleManualFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorText(null);
    try {
      const text = await file.text();
      const parsed = parseAndValidateBackupJSON(text);
      if (isValidLanguage(parsed.data.notificationSettings?.language)) {
        setLang(parsed.data.notificationSettings.language);
      }
      notifiedKeysRef.current.clear();
      setShowResyncQr(false);
      setShowSyncQr(false);
      await persistWidgetData(parsed.data);
    } catch (err) {
      setErrorText(
        err instanceof Error
          ? err.message
          : t('Не вдалося прочитати файл копії.', 'Could not read backup file.')
      );
    }
  };

  // Computed Today's schedule for Active Widget
  const dailyDoses = useMemo(() => {
    if (!widgetData) return [];
    return buildDailyDoses(
      widgetData.medications,
      widgetData.profiles,
      widgetData.logs,
      todayKey,
      'all',
      now
    );
  }, [widgetData, todayKey, now]);

  const visibleScheduleDoses = useMemo(
    () => dailyDoses.filter((d) => d.state !== 'skipped'),
    [dailyDoses]
  );

  const takenCount = dailyDoses.filter((d) => d.state === 'taken').length;
  const totalCount = dailyDoses.length;
  const progressPercent = totalCount > 0 ? Math.round((takenCount / totalCount) * 100) : 0;
  const remainingCount = dailyDoses.filter((d) => !d.log).length;

  const snoozedMap = useMemo(
    () => new Map(snoozed.map((s) => [s.doseKey, s])),
    [snoozed]
  );

  // Pick next hero dose: overdue or due first, otherwise earliest upcoming
  const heroDose: ScheduledDose | null = useMemo(() => {
    const pending = dailyDoses.filter((d) => !d.log);
    if (pending.length === 0) return null;
    const nowMs = now.getTime();
    const activeNonSnoozed = pending.filter((d) => {
      const s = snoozedMap.get(d.doseKey);
      return !s || s.snoozeUntil <= nowMs;
    });
    const pool = activeNonSnoozed.length > 0 ? activeNonSnoozed : pending;
    const urgent = pool.find((d) => d.state === 'due' || d.state === 'overdue');
    return urgent || pool[0] || null;
  }, [dailyDoses, snoozedMap, now]);

  const multipleProfiles = (widgetData?.profiles.length || 0) > 1;
  const weekdayLabel = (isEn ? EN_WEEKDAYS_FULL : UK_WEEKDAYS_FULL)[now.getDay()];
  const shortDateLabel = formatShortDate(todayKey);

  // Font scale from phone settings (0.85..1.25)
  const fontScale = widgetSettings.widgetFontScale ?? 1;
  const scaleClass =
    fontScale >= 1.2
      ? 'text-[15px]'
      : fontScale >= 1.1
      ? 'text-[14px]'
      : fontScale <= 0.9
      ? 'text-[12px]'
      : 'text-[13px]';

  const dragStyle = isElectron
    ? ({ WebkitAppRegion: 'drag' } as React.CSSProperties)
    : undefined;
  const noDragStyle = isElectron
    ? ({ WebkitAppRegion: 'no-drag' } as React.CSSProperties)
    : undefined;

  return (
    <div
      className={`w-full ${
        isElectron
          ? 'h-screen overflow-hidden border border-slate-300/80'
          : 'max-w-[440px] max-h-[85dvh] mx-auto rounded-2xl border border-slate-200/90 shadow-xl overflow-hidden'
      } bg-[#F6FAF9] text-slate-900 flex flex-col ${scaleClass}`}
    >
      {/* Hidden file input for offline file fallback */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".txt,.json,text/plain,application/json,*/*"
        onChange={handleManualFileImport}
        className="hidden"
      />

      {/* Top Drag / Header Strip */}
      <div
        style={dragStyle}
        className="shrink-0 px-3.5 py-2.5 bg-white/95 border-b border-[#D9E7E5] flex items-center justify-between gap-2 select-none"
      >
        <div className="flex items-center gap-2 min-w-0">
          <img
            src="/pwa-192x192.png"
            alt=""
            className="w-8 h-8 rounded-xl bg-white border border-slate-200/80 shrink-0"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[15px] font-extrabold text-slate-900 leading-tight truncate">
                {getAppBrandName(lang)}
              </span>
              {!widgetData && (
                <span className="text-[11px] font-semibold text-slate-500 whitespace-nowrap">
                  · Windows
                </span>
              )}
            </div>
            {widgetData ? (
              <p className="text-[11px] font-semibold text-[#0D7A72] tabular-nums leading-tight">
                {isEn
                  ? `Today: ${takenCount} of ${totalCount}`
                  : `Сьогодні: ${takenCount} з ${totalCount}`}
              </p>
            ) : (
              <p className="text-[11px] text-slate-500 leading-tight">
                {t('Очікує підключення з телефону', 'Waiting for phone connection')}
              </p>
            )}
          </div>
        </div>

        <div style={noDragStyle} className="flex items-center gap-1 shrink-0">
          {widgetData && (
            <div className="flex items-center gap-1.5 mr-1">
              <div className="relative w-7 h-7 shrink-0">
                <svg className="w-7 h-7 -rotate-90" viewBox="0 0 36 36" aria-hidden="true">
                  <circle
                    cx="18"
                    cy="18"
                    r="14"
                    fill="#E6F4F2"
                    stroke="#D6E7E4"
                    strokeWidth="4"
                  />
                  <circle
                    cx="18"
                    cy="18"
                    r="14"
                    fill="none"
                    stroke="#0D7A72"
                    strokeWidth="4"
                    strokeLinecap="round"
                    strokeDasharray="88"
                    strokeDashoffset={88 - (88 * progressPercent) / 100}
                  />
                </svg>
                <Check
                  className="w-3 h-3 text-[#0D7A72] absolute inset-0 m-auto"
                  strokeWidth={2.5}
                />
              </div>
              <div className="text-right leading-none hidden min-[340px]:block">
                <p className="text-xs font-extrabold text-slate-900 tabular-nums">
                  {progressPercent}%
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5 whitespace-nowrap">
                  {shortDateLabel}
                </p>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleToggleLanguage}
            title={t(
              'Перемкнути мову (Українська / English)',
              'Switch language (Ukrainian / English)'
            )}
            aria-label={t('Перемкнути мову', 'Switch language')}
            className="h-8 px-1.5 rounded-lg text-[11px] font-extrabold tracking-wide text-slate-600 hover:bg-slate-100 hover:text-[#0D7A72] transition whitespace-nowrap shrink-0"
          >
            {isEn ? 'EN' : 'UA'}
          </button>

          {widgetData && (
            <button
              type="button"
              onClick={handleToggleResyncQr}
              title={t(
                'Оновити дані з телефону через QR',
                'Refresh data from phone via QR'
              )}
              aria-label={t(
                'Оновити дані з телефону через QR',
                'Refresh data from phone via QR'
              )}
              className={`w-8 h-8 rounded-lg flex items-center justify-center transition ${
                showResyncQr
                  ? 'bg-[#0D7A72] text-white'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-[#0D7A72]'
              }`}
            >
              <QrCode className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={handleTogglePin}
            title={
              alwaysOnTop
                ? t('Відкріпити поверх вікон', 'Unpin from top')
                : t('Закріпити поверх усіх вікон', 'Pin always on top')
            }
            aria-label={
              alwaysOnTop
                ? t('Відкріпити поверх вікон', 'Unpin from top')
                : t('Закріпити поверх усіх вікон', 'Pin always on top')
            }
            className={`w-8 h-8 rounded-lg flex items-center justify-center transition ${
              alwaysOnTop
                ? 'bg-[#E6F4F2] text-[#0D7A72]'
                : 'text-slate-500 hover:bg-slate-100'
            }`}
          >
            {alwaysOnTop ? <Pin className="w-4 h-4" /> : <PinOff className="w-4 h-4" />}
          </button>

          {isElectron && desktop && (
            <button
              type="button"
              onClick={() => desktop.hideToTray()}
              title={t('Згорнути в трей Windows', 'Minimize to Windows tray')}
              aria-label={t('Згорнути в трей Windows', 'Minimize to Windows tray')}
              className="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 flex items-center justify-center transition"
            >
              <Minimize2 className="w-4 h-4" />
            </button>
          )}

          {isEmbeddedPreview && onClosePreview && (
            <button
              type="button"
              onClick={onClosePreview}
              aria-label={t('Закрити передогляд', 'Close preview')}
              className="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 flex items-center justify-center transition"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* SYNC PANEL: TRANSFER TAKEN DOSES FROM PC TO PHONE */}
      {widgetData && showSyncQr && !showResyncQr && (
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 bg-[#E6F4F2] px-3 py-2 rounded-xl text-xs text-[#0D7A72] font-semibold">
            <span>
              {t('Передати прийняті прийоми на телефон', 'Send logged doses to phone')}
            </span>
            <button
              type="button"
              onClick={() => setShowSyncQr(false)}
              className="underline hover:no-underline shrink-0"
            >
              {t('Назад до віджета', 'Back to widget')}
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-col items-center text-center space-y-3">
            {syncQrDataUrl ? (
              <div className="p-2 rounded-2xl bg-white border border-slate-200 shadow-2xs">
                <img
                  src={syncQrDataUrl}
                  alt={t(
                    'QR-код для синхронізації прийомів із телефоном',
                    'QR code for syncing doses with phone'
                  )}
                  className="w-44 h-44 block"
                />
              </div>
            ) : (
              <div className="w-44 h-44 rounded-2xl bg-slate-100 flex items-center justify-center text-xs text-slate-500">
                {t('Підготовка QR-коду...', 'Preparing QR code...')}
              </div>
            )}

            <div className="space-y-1.5 text-left w-full">
              <p className="text-sm font-bold text-slate-900 text-center">
                {t('Синхронізація прийомів із телефоном', 'Sync doses with your phone')}
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                {isEn ? (
                  <>
                    1. If your phone and PC are on the same Wi-Fi, just tap{' '}
                    <strong>“Sync doses”</strong> on your phone.
                  </>
                ) : (
                  <>
                    1. Якщо телефон і ПК у одному Wi-Fi, просто натисніть на телефоні кнопку{' '}
                    <strong>«Синхронізувати прийоми»</strong>.
                  </>
                )}
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                {t(
                  '2. Або відскануйте цей QR-код камерою в додатку на телефоні — прийоми перенесуться навіть без Wi-Fi.',
                  '2. Or scan this QR code in the phone app — doses will transfer even without Wi-Fi.'
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 pt-1 w-full">
              <button
                type="button"
                onClick={() => handleCopyCode(syncQrText)}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold hover:bg-slate-200 transition inline-flex items-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>
                  {copiedCode
                    ? t('Скопійовано', 'Copied')
                    : t('Копіювати код', 'Copy code')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setShowSyncQr(false)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#0D7A72] text-white text-xs font-semibold hover:bg-[#0A645D] transition"
              >
                {t('Повернутись', 'Back')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* INACTIVE STATE OR RE-SYNC OVERLAY: QR CODE PAIRING */}
      {(!widgetData || showResyncQr) && (
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3.5 flex flex-col justify-between">
          {showResyncQr && widgetData && (
            <div className="flex items-center justify-between gap-2 bg-[#E6F4F2] px-3 py-2 rounded-xl text-xs text-[#0D7A72] font-semibold">
              <span>{t('Оновлення даних із телефону', 'Refresh data from phone')}</span>
              <button
                type="button"
                onClick={handleToggleResyncQr}
                className="underline hover:no-underline"
              >
                {t('Повернутись до віджета', 'Back to widget')}
              </button>
            </div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-col items-center text-center space-y-3">
            {pairingState && !pairingState.hasLocalIp ? (
              <div className="py-6 px-3 space-y-2 text-amber-800">
                <WifiOff className="w-10 h-10 mx-auto text-amber-600" />
                <p className="text-sm font-bold">
                  {t('Немає локального Wi-Fi підключення', 'No local Wi-Fi connection')}
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {t(
                    'Підключіть комп’ютер та телефон до одного роутера Wi-Fi, щоб передати дані без інтернету.',
                    'Connect your computer and phone to the same Wi-Fi router to transfer data offline.'
                  )}
                </p>
              </div>
            ) : qrDataUrl ? (
              <div className="p-2 rounded-2xl bg-white border border-slate-200 shadow-2xs">
                <img
                  src={qrDataUrl}
                  alt={t(
                    'QR-код для підключення телефону',
                    'QR code for connecting phone'
                  )}
                  className="w-44 h-44 block"
                />
              </div>
            ) : (
              <div className="w-44 h-44 rounded-2xl bg-slate-100 flex items-center justify-center text-xs text-slate-500">
                {t('Генерація QR-коду...', 'Generating QR code...')}
              </div>
            )}

            <div className="space-y-1">
              <p className="text-sm font-bold text-slate-900">
                {t(
                  'Відскануйте QR-код у додатку на телефоні',
                  'Scan the QR code in the phone app'
                )}
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                {isEn ? (
                  <>
                    On your phone, open <strong>Settings → Widget → Scan PC QR</strong>. Data
                    transfers directly over your home Wi-Fi.
                  </>
                ) : (
                  <>
                    У телефоні відкрийте <strong>Налаштування → Віджет → Сканувати QR на ПК</strong>.
                    Дані передадуться напряму через домашній Wi-Fi.
                  </>
                )}
              </p>
            </div>

            {pairingState && (
              <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                {pairingState.primaryUrl.replace(/^https?:\/\//, '')} · {t('ключ', 'key')}{' '}
                {pairingState.token.slice(0, 6)}…
              </p>
            )}

            <div className="flex flex-wrap items-center justify-center gap-2 pt-1 w-full">
              <button
                type="button"
                onClick={handleRefreshQr}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold hover:bg-slate-200 transition inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{t('Оновити QR', 'Refresh QR')}</span>
              </button>

              <button
                type="button"
                onClick={() => handleCopyCode(pairQrText)}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold hover:bg-slate-200 transition inline-flex items-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>
                  {copiedCode
                    ? t('Скопійовано', 'Copied')
                    : t('Копіювати код', 'Copy code')}
                </span>
              </button>
            </div>
          </div>

          {errorText && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorText}</span>
            </div>
          )}

          {/* Offline File Fallback & Browser Preview Demo Shortcut */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="text-slate-600 hover:text-[#0D7A72] font-semibold inline-flex items-center gap-1.5 py-1"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{t('Відкрити файл копії (.txt)', 'Open backup file (.txt)')}</span>
            </button>

            {!isElectron && previewSourceBackup && (
              <button
                type="button"
                onClick={() => {
                  if (isValidLanguage(previewSourceBackup.notificationSettings?.language)) {
                    setLang(previewSourceBackup.notificationSettings.language);
                  }
                  notifiedKeysRef.current.clear();
                  setShowResyncQr(false);
                  setShowSyncQr(false);
                  persistWidgetData(previewSourceBackup);
                }}
                className="px-3 py-1.5 rounded-xl bg-[#0D7A72] text-white font-semibold hover:bg-[#0A645D] transition"
              >
                {t('Перевірити з даними цього пристрою', 'Test with this device’s data')}
              </button>
            )}
          </div>
        </div>
      )}

      {/* ACTIVE STATE: ADAPTIVE REMINDER WIDGET */}
      {widgetData && !showResyncQr && !showSyncQr && (
        <div className="flex-1 min-h-0 p-3.5 flex flex-col gap-2.5">
          {/* Date strip + optional sync toast */}
          <div className="shrink-0 flex items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="truncate">
              {weekdayLabel}, {shortDateLabel}
            </span>
            {syncToast ? (
              <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold whitespace-nowrap">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{syncToast}</span>
              </span>
            ) : (
              <span className="font-mono tabular-nums font-semibold text-slate-700 whitespace-nowrap">
                {progressPercent}% {t('виконано', 'done')}
              </span>
            )}
          </div>

          {/* Hero Card: Next Dose */}
          <div className="shrink-0 space-y-1.5">
            <p className="text-xs font-bold text-slate-900">
              {t('Наступний прийом:', 'Next dose:')}
            </p>

            {heroDose ? (
              (() => {
                const activeSnooze = snoozedMap.get(heroDose.doseKey);
                const isSnoozed =
                  Boolean(activeSnooze && activeSnooze.snoozeUntil > now.getTime());
                const snoozeLabel = activeSnooze
                  ? new Date(activeSnooze.snoozeUntil).toLocaleTimeString(
                      isEn ? 'en-US' : 'uk-UA',
                      {
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: false,
                      }
                    )
                  : '';

                const statusText = isSnoozed
                  ? isEn
                    ? `Snoozed until ${snoozeLabel}`
                    : `Відкладено до ${snoozeLabel}`
                  : heroDose.state === 'overdue'
                  ? t('Прострочено', 'Overdue')
                  : heroDose.state === 'due'
                  ? t('Зараз', 'Now')
                  : formatCountdownToTime(heroDose.scheduledTime, now);

                const statusClass = isSnoozed
                  ? 'bg-sky-50 text-sky-700'
                  : heroDose.state === 'overdue'
                  ? 'bg-amber-100 text-amber-800'
                  : heroDose.state === 'due'
                  ? 'bg-[#E6F4F2] text-[#16A34A]'
                  : 'bg-slate-100 text-slate-700';

                const dosage = formatDosageUk(
                  heroDose.medication.dosageAmount,
                  heroDose.medication.form,
                  heroDose.medication.strength,
                  heroDose.medication.customForm
                );
                const meal =
                  heroDose.medication.mealTiming !== 'any'
                    ? ` · ${getMealTimingLabel(heroDose.medication.mealTiming, lang)}`
                    : '';

                return (
                  <div className="rounded-xl bg-white border border-slate-200/80 p-3 flex items-center justify-between gap-2.5 shadow-2xs">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5">
                        <Pill className="w-4 h-4 text-[#0D7A72] shrink-0" />
                        <span className="text-[22px] font-bold text-slate-900 leading-none tabular-nums">
                          {heroDose.scheduledTime}
                        </span>
                      </div>

                      <div>
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold leading-none whitespace-nowrap ${statusClass}`}
                        >
                          {statusText}
                        </span>
                      </div>

                      <p className="text-sm font-bold text-slate-900 truncate leading-tight">
                        {heroDose.medication.name}
                      </p>
                      <p className="text-[11px] text-slate-500 leading-snug">
                        {dosage}
                        {meal}
                        {multipleProfiles
                          ? ` · ${getProfileDisplayName(heroDose.profile, lang)}`
                          : ''}
                      </p>
                    </div>

                    <div className="w-[116px] min-[360px]:w-[126px] shrink-0 space-y-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          handleLogDose(
                            heroDose.medication.id,
                            heroDose.date,
                            heroDose.nominalTime,
                            'taken'
                          )
                        }
                        className="w-full min-h-[36px] py-1.5 px-2.5 rounded-lg bg-[#0D7A72] text-white text-xs font-bold hover:bg-[#0A645D] active:scale-[0.97] transition flex items-center justify-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2.5} />
                        <span>{t('Прийняти', 'Take')}</span>
                      </button>

                      <p className="text-center text-[10px] font-bold text-slate-500 leading-none">
                        {t('Відкласти на:', 'Snooze for:')}
                      </p>

                      <div className="grid grid-cols-2 gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            handleSnoozeDose(
                              heroDose.medication.id,
                              heroDose.date,
                              heroDose.nominalTime,
                              10
                            )
                          }
                          className="min-h-[30px] py-1 px-1 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 text-[11px] font-bold hover:border-[#0D7A72] hover:text-[#0D7A72] active:scale-[0.97] transition flex items-center justify-center gap-0.5"
                        >
                          <Clock className="w-2.5 h-2.5 shrink-0 text-slate-500" />
                          <span>{t('10 хв', '10 min')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleSnoozeDose(
                              heroDose.medication.id,
                              heroDose.date,
                              heroDose.nominalTime,
                              60
                            )
                          }
                          className="min-h-[30px] py-1 px-1 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 text-[11px] font-bold hover:border-[#0D7A72] hover:text-[#0D7A72] active:scale-[0.97] transition flex items-center justify-center gap-0.5"
                        >
                          <Clock className="w-2.5 h-2.5 shrink-0 text-slate-500" />
                          <span>{t('1 год', '1 hr')}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })()
            ) : (
              <div className="rounded-xl bg-white border border-slate-200/80 p-3.5 text-center space-y-1">
                <p className="text-sm font-bold text-[#0D7A72]">
                  {totalCount > 0
                    ? t('На сьогодні всі ліки прийнято', 'All medications taken for today')
                    : t('Сьогодні прийомів не заплановано', 'No doses scheduled for today')}
                </p>
                <p className="text-xs text-slate-500">
                  {totalCount > 0
                    ? isEn
                      ? `Completed ${takenCount} of ${totalCount} scheduled`
                      : `Виконано ${takenCount} із ${totalCount} за розкладом`
                    : t(
                        'Дані збережено локально на комп’ютері',
                        'Data is stored locally on your PC'
                      )}
                </p>
              </div>
            )}
          </div>

          {/* Today's Schedule — Dynamically expands to use all available vertical & horizontal window space */}
          {visibleScheduleDoses.length > 0 ? (
            <div className="flex-1 min-h-0 flex flex-col gap-1.5">
              <div className="shrink-0 flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-900">
                  {t('Розклад на сьогодні', "Today's schedule")}
                </p>
                <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                  {takenCount}/{totalCount}
                </span>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
                <div className="grid grid-cols-[repeat(auto-fill,minmax(106px,1fr))] gap-1.5 content-start">
                  {visibleScheduleDoses.map((dose) => {
                    const isTaken = dose.state === 'taken';
                    const isDue = dose.state === 'due';
                    const isOverdue = dose.state === 'overdue';
                    const activeSnooze = snoozedMap.get(dose.doseKey);
                    const isSnoozed = Boolean(
                      activeSnooze && activeSnooze.snoozeUntil > now.getTime()
                    );

                    const cardStyle = isTaken
                      ? 'bg-emerald-50/75 border-emerald-200/90'
                      : isDue
                      ? 'bg-[#E6F4F2]/80 border-[#0D7A72]/45'
                      : isOverdue && !isSnoozed
                      ? 'bg-amber-50/75 border-amber-200'
                      : 'bg-white border-slate-200';

                    const timeColor = isTaken
                      ? 'text-emerald-700'
                      : isDue
                      ? 'text-[#0D7A72]'
                      : isOverdue && !isSnoozed
                      ? 'text-amber-700'
                      : 'text-slate-900';

                    const statusLabel = isTaken
                      ? t('✓ Прийнято', '✓ Taken')
                      : isSnoozed
                      ? t('Відкладено', 'Snoozed')
                      : isDue
                      ? t('Зараз', 'Now')
                      : isOverdue
                      ? t('Очікує', 'Overdue')
                      : t('Заплановано', 'Scheduled');

                    return (
                      <button
                        key={dose.doseKey}
                        type="button"
                        disabled={isTaken}
                        onClick={() => {
                          if (!isTaken) {
                            handleLogDose(
                              dose.medication.id,
                              dose.date,
                              dose.nominalTime,
                              'taken'
                            );
                          }
                        }}
                        title={
                          isTaken
                            ? t('Вже прийнято', 'Already taken')
                            : isEn
                            ? `Mark taken: ${dose.medication.name}`
                            : `Відмітити прийом: ${dose.medication.name}`
                        }
                        className={`rounded-lg border p-2 text-left space-y-0.5 min-w-0 transition ${cardStyle} ${
                          !isTaken ? 'hover:border-[#0D7A72] active:scale-[0.98]' : 'opacity-90'
                        }`}
                      >
                        <p className={`text-[11px] font-bold tabular-nums leading-none ${timeColor}`}>
                          {dose.scheduledTime}
                        </p>
                        <p className="text-[10.5px] font-bold text-slate-800 leading-tight line-clamp-2 min-h-[2.2em]">
                          {dose.medication.name}
                        </p>
                        <p className={`text-[9.5px] font-bold leading-none ${timeColor}`}>
                          {statusLabel}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex-1" />
          )}

          {/* Footer: Remaining + "Sync doses" + "Log out" */}
          <div className="shrink-0 pt-2 border-t border-[#D9E7E5] space-y-2">
            {confirmLogout ? (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-rose-900 leading-tight">
                  {t('Прибрати всі дані з комп’ютера?', 'Remove all data from this PC?')}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleConfirmLogout}
                    className="min-h-[30px] px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold hover:bg-rose-700 transition"
                  >
                    {t('Так, вийти', 'Yes, log out')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmLogout(false)}
                    className="min-h-[30px] px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 text-[11px] font-semibold hover:bg-slate-50 transition"
                  >
                    {t('Ні', 'No')}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] text-slate-600 truncate tabular-nums">
                    {isEn
                      ? `Remaining: ${remainingCount} ${pluralEn(
                          remainingCount,
                          'dose',
                          'doses'
                        )}`
                      : `Залишилось: ${remainingCount} ${pluralUk(remainingCount, [
                          'прийом',
                          'прийоми',
                          'прийомів',
                        ])}`}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleOpenSyncPanel}
                    className="flex-1 min-h-[34px] px-2.5 py-1.5 rounded-lg bg-[#E6F4F2] border border-[#0D7A72]/25 text-[#0D7A72] text-xs font-bold hover:bg-[#d7eeea] active:scale-[0.98] transition inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {t('Синхронізувати прийоми', 'Sync doses')}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setConfirmLogout(true)}
                    className="min-h-[34px] px-3 py-1.5 rounded-lg bg-white border border-rose-200 text-rose-700 text-xs font-bold hover:bg-rose-50 active:scale-[0.98] transition inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{t('Вийти', 'Log out')}</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
