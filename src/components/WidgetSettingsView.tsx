import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Info,
  LayoutGrid,
  Monitor,
  Pill,
  QrCode,
  RefreshCw,
  Type,
  Unlink,
  X,
} from 'lucide-react';
import { BACK_PRIORITY, useBackHandler } from '../hooks/useBackHandler';
import { getAppBrandName, useI18n } from '../i18n';
import {
  CabinetChangeEvent,
  CabinetItem,
  DoseLog,
  Medication,
  NotificationSettings,
  Profile,
} from '../types/medication';
import { createBackupPayload } from '../utils/backup';
import { PairedWindowsDevice } from '../utils/windowsPair';
import { WindowsWidgetView } from './WindowsWidgetView';

interface WidgetSettingsViewProps {
  profiles: Profile[];
  medications: Medication[];
  logs: Record<string, DoseLog>;
  cabinetItems: CabinetItem[];
  cabinetChangelog: CabinetChangeEvent[];
  settings: NotificationSettings;
  pairedWindowsDevice: PairedWindowsDevice | null;
  winSyncBusy: boolean;
  winSyncBanner: { ok: boolean; text: string } | null;
  onUpdateSettings: (updates: Partial<NotificationSettings>) => void;
  onOpenWinPairModal: (mode: 'pair' | 'sync', hint?: string | null) => void;
  onSyncWindowsDoses: () => void;
  onClearPairedWindowsDevice: () => void;
  onDismissWinSyncBanner: () => void;
}

const FONT_SCALE_PRESETS = [
  { scale: 0.85, labelUk: 'Дрібний', labelEn: 'Small', percent: '85%' },
  { scale: 1, labelUk: 'Стандарт', labelEn: 'Default', percent: '100%' },
  { scale: 1.15, labelUk: 'Великий', labelEn: 'Large', percent: '115%' },
  { scale: 1.25, labelUk: 'Максимум', labelEn: 'Max', percent: '125%' },
];

type ScaleKey = '0.85' | '0.9' | '0.95' | '1' | '1.05' | '1.1' | '1.15' | '1.2' | '1.25';

const PREVIEW_SIZE_CLASSES: Record<
  ScaleKey,
  {
    title: string;
    badge: string;
    heroBadge: string;
    date: string;
    sectionLabel: string;
    heroTime: string;
    heroName: string;
    heroDetails: string;
    btnPrimary: string;
    snoozeLabel: string;
    btnSnooze: string;
    chipTime: string;
    chipTitle: string;
    chipStatus: string;
    footer: string;
  }
> = {
  '0.85': {
    title: 'text-[13px]',
    badge: 'text-[9px]',
    heroBadge: 'text-[8.5px]',
    date: 'text-[9px]',
    sectionLabel: 'text-[11px]',
    heroTime: 'text-[18px]',
    heroName: 'text-[12px]',
    heroDetails: 'text-[10px]',
    btnPrimary: 'text-[10.5px]',
    snoozeLabel: 'text-[8px]',
    btnSnooze: 'text-[9.5px]',
    chipTime: 'text-[10px]',
    chipTitle: 'text-[9px]',
    chipStatus: 'text-[8px]',
    footer: 'text-[9.5px]',
  },
  '0.9': {
    title: 'text-[14px]',
    badge: 'text-[9.5px]',
    heroBadge: 'text-[9px]',
    date: 'text-[9.5px]',
    sectionLabel: 'text-[11.5px]',
    heroTime: 'text-[19px]',
    heroName: 'text-[13px]',
    heroDetails: 'text-[10.5px]',
    btnPrimary: 'text-[11px]',
    snoozeLabel: 'text-[8.5px]',
    btnSnooze: 'text-[10px]',
    chipTime: 'text-[10.5px]',
    chipTitle: 'text-[9.5px]',
    chipStatus: 'text-[8.5px]',
    footer: 'text-[10px]',
  },
  '0.95': {
    title: 'text-[15px]',
    badge: 'text-[10px]',
    heroBadge: 'text-[9.5px]',
    date: 'text-[10px]',
    sectionLabel: 'text-[12px]',
    heroTime: 'text-[20px]',
    heroName: 'text-[13.5px]',
    heroDetails: 'text-[11px]',
    btnPrimary: 'text-[11.5px]',
    snoozeLabel: 'text-[9px]',
    btnSnooze: 'text-[10.5px]',
    chipTime: 'text-[11px]',
    chipTitle: 'text-[10px]',
    chipStatus: 'text-[9px]',
    footer: 'text-[10.5px]',
  },
  '1': {
    title: 'text-[16px]',
    badge: 'text-[11px]',
    heroBadge: 'text-[10px]',
    date: 'text-[10.5px]',
    sectionLabel: 'text-[13px]',
    heroTime: 'text-[22px]',
    heroName: 'text-[14.5px]',
    heroDetails: 'text-[11.5px]',
    btnPrimary: 'text-[12.5px]',
    snoozeLabel: 'text-[9.5px]',
    btnSnooze: 'text-[11px]',
    chipTime: 'text-[11.5px]',
    chipTitle: 'text-[10.5px]',
    chipStatus: 'text-[9.5px]',
    footer: 'text-[11px]',
  },
  '1.05': {
    title: 'text-[17px]',
    badge: 'text-[11.5px]',
    heroBadge: 'text-[10.5px]',
    date: 'text-[11px]',
    sectionLabel: 'text-[13.5px]',
    heroTime: 'text-[23px]',
    heroName: 'text-[15px]',
    heroDetails: 'text-[12px]',
    btnPrimary: 'text-[13px]',
    snoozeLabel: 'text-[10px]',
    btnSnooze: 'text-[11.5px]',
    chipTime: 'text-[12px]',
    chipTitle: 'text-[11px]',
    chipStatus: 'text-[10px]',
    footer: 'text-[11.5px]',
  },
  '1.1': {
    title: 'text-[17.5px]',
    badge: 'text-[12px]',
    heroBadge: 'text-[11px]',
    date: 'text-[11.5px]',
    sectionLabel: 'text-[14px]',
    heroTime: 'text-[24px]',
    heroName: 'text-[16px]',
    heroDetails: 'text-[12.5px]',
    btnPrimary: 'text-[13.5px]',
    snoozeLabel: 'text-[10.5px]',
    btnSnooze: 'text-[12px]',
    chipTime: 'text-[12.5px]',
    chipTitle: 'text-[11.5px]',
    chipStatus: 'text-[10.5px]',
    footer: 'text-[12px]',
  },
  '1.15': {
    title: 'text-[18.5px]',
    badge: 'text-[12.5px]',
    heroBadge: 'text-[11.5px]',
    date: 'text-[12px]',
    sectionLabel: 'text-[15px]',
    heroTime: 'text-[25px]',
    heroName: 'text-[16.5px]',
    heroDetails: 'text-[13px]',
    btnPrimary: 'text-[14px]',
    snoozeLabel: 'text-[11px]',
    btnSnooze: 'text-[12.5px]',
    chipTime: 'text-[13px]',
    chipTitle: 'text-[12px]',
    chipStatus: 'text-[11px]',
    footer: 'text-[12.5px]',
  },
  '1.2': {
    title: 'text-[19px]',
    badge: 'text-[13px]',
    heroBadge: 'text-[12px]',
    date: 'text-[12.5px]',
    sectionLabel: 'text-[15.5px]',
    heroTime: 'text-[26px]',
    heroName: 'text-[17.5px]',
    heroDetails: 'text-[13.5px]',
    btnPrimary: 'text-[15px]',
    snoozeLabel: 'text-[11.5px]',
    btnSnooze: 'text-[13px]',
    chipTime: 'text-[13.5px]',
    chipTitle: 'text-[12.5px]',
    chipStatus: 'text-[11.5px]',
    footer: 'text-[13px]',
  },
  '1.25': {
    title: 'text-[20px]',
    badge: 'text-[13.5px]',
    heroBadge: 'text-[12.5px]',
    date: 'text-[13px]',
    sectionLabel: 'text-[16px]',
    heroTime: 'text-[27px]',
    heroName: 'text-[18px]',
    heroDetails: 'text-[14px]',
    btnPrimary: 'text-[15.5px]',
    snoozeLabel: 'text-[12px]',
    btnSnooze: 'text-[13.5px]',
    chipTime: 'text-[14px]',
    chipTitle: 'text-[13px]',
    chipStatus: 'text-[12px]',
    footer: 'text-[13.5px]',
  },
};

function normalizeScaleKey(raw: number | undefined): ScaleKey {
  const val = typeof raw === 'number' && Number.isFinite(raw) ? raw : 1;
  const clamped = Math.max(0.85, Math.min(1.25, val));
  const snapped = Math.round(clamped * 20) / 20;
  return String(Number(snapped.toFixed(2))) as ScaleKey;
}

export const WidgetSettingsView: React.FC<WidgetSettingsViewProps> = ({
  profiles,
  medications,
  logs,
  cabinetItems,
  cabinetChangelog,
  settings,
  pairedWindowsDevice,
  winSyncBusy,
  winSyncBanner,
  onUpdateSettings,
  onOpenWinPairModal,
  onSyncWindowsDoses,
  onClearPairedWindowsDevice,
  onDismissWinSyncBanner,
}) => {
  const { lang, isEn, t } = useI18n();
  const brandName = getAppBrandName(lang);
  const [previewState, setPreviewState] = useState<'now' | 'overdue'>('now');
  const [winPreviewOpen, setWinPreviewOpen] = useState(false);
  const [showWinGuide, setShowWinGuide] = useState(false);
  const preservedScrollYRef = useRef<number | null>(null);

  useBackHandler(winPreviewOpen, () => setWinPreviewOpen(false), BACK_PRIORITY.SUBMODAL);

  const backupPayload = useMemo(
    () =>
      winPreviewOpen
        ? createBackupPayload({
            profiles,
            medications,
            logs,
            cabinetItems,
            cabinetChangelog,
            notificationSettings: settings,
          })
        : undefined,
    [winPreviewOpen, profiles, medications, logs, cabinetItems, cabinetChangelog, settings]
  );

  const currentScale =
    typeof settings.widgetFontScale === 'number' && Number.isFinite(settings.widgetFontScale)
      ? Math.round(Math.max(0.85, Math.min(1.25, settings.widgetFontScale)) * 100) / 100
      : 1;
  const scaleKey = normalizeScaleKey(currentScale);
  const sz = PREVIEW_SIZE_CLASSES[scaleKey] || PREVIEW_SIZE_CLASSES['1'];
  const currentPercent = Math.round(currentScale * 100);

  const captureScrollPosition = () => {
    if (typeof window !== 'undefined') {
      preservedScrollYRef.current = window.scrollY;
    }
  };

  useLayoutEffect(() => {
    const targetY = preservedScrollYRef.current;
    if (targetY === null || typeof window === 'undefined') return;
    preservedScrollYRef.current = null;

    if (Math.abs(window.scrollY - targetY) > 1) {
      window.scrollTo({ top: targetY, behavior: 'auto' });
    }
    const rafId = window.requestAnimationFrame(() => {
      if (Math.abs(window.scrollY - targetY) > 1) {
        window.scrollTo({ top: targetY, behavior: 'auto' });
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [currentScale, previewState]);

  const handleScaleChange = (nextScale: number) => {
    if (Math.abs(nextScale - currentScale) < 0.001) return;
    captureScrollPosition();
    onUpdateSettings({ widgetFontScale: nextScale });
  };

  const handlePreviewStateChange = (nextState: 'now' | 'overdue') => {
    if (nextState === previewState) return;
    captureScrollPosition();
    setPreviewState(nextState);
  };

  return (
    <div className="space-y-5 [overflow-anchor:none]">
      {/* Widget Font Size + Live Home Screen Preview */}
      <div className="rounded-2xl bg-white border border-slate-200/80 p-5 space-y-5 [overflow-anchor:none]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center shrink-0">
              <LayoutGrid className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {t('Шрифт віджету', 'Widget font')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                {t(
                  'Підберіть зручний розмір тексту для віджету на головному екрані телефону.',
                  'Choose a comfortable text size for your phone home-screen widget.'
                )}
              </p>
            </div>
          </div>

          <span className="px-2.5 py-1 rounded-xl bg-[#E6F4F2] text-[#0D7A72] text-xs font-bold tabular-nums shrink-0">
            {currentPercent}%
          </span>
        </div>

        {/* Font scale slider */}
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <Type className="w-3.5 h-3.5 text-[#0D7A72]" />
              <span>{t('Розмір шрифту віджету', 'Widget font size')}</span>
            </span>
            <span className="font-mono text-slate-800 tabular-nums">{currentPercent}%</span>
          </div>

          <div className="py-1.5 touch-none">
            <input
              type="range"
              min={0.85}
              max={1.25}
              step={0.05}
              value={currentScale}
              onPointerDown={captureScrollPosition}
              onTouchStart={captureScrollPosition}
              onChange={(e) => {
                const next = Math.round(parseFloat(e.target.value) * 100) / 100;
                handleScaleChange(next);
              }}
              aria-label={t('Розмір шрифту віджету', 'Widget font size')}
              className="w-full h-2.5 rounded-full accent-[#0D7A72] bg-slate-200 cursor-pointer touch-none block"
            />
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {FONT_SCALE_PRESETS.map((preset) => {
              const active = Math.abs(currentScale - preset.scale) < 0.01;
              return (
                <button
                  key={preset.scale}
                  type="button"
                  onClick={() => handleScaleChange(preset.scale)}
                  className={`min-h-[42px] px-2 py-1.5 rounded-xl text-xs font-semibold transition flex flex-col items-center justify-center leading-tight ${
                    active
                      ? 'bg-[#0D7A72] text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <span>{isEn ? preset.labelEn : preset.labelUk}</span>
                  <span
                    className={`text-[10px] tabular-nums ${
                      active ? 'text-emerald-100' : 'text-slate-500'
                    }`}
                  >
                    {preset.percent}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Phone Screen Preview */}
        <div className="space-y-2.5 [overflow-anchor:none]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-500">
              {t('Передогляд на головному екрані:', 'Home screen preview:')}
            </p>
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => handlePreviewStateChange('now')}
                className={`px-2 py-1 rounded-md transition ${
                  previewState === 'now'
                    ? 'bg-white text-[#0D7A72] shadow-2xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {t('Зараз', 'Now')}
              </button>
              <button
                type="button"
                onClick={() => handlePreviewStateChange('overdue')}
                className={`px-2 py-1 rounded-md transition ${
                  previewState === 'overdue'
                    ? 'bg-white text-amber-700 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {t('Прострочено', 'Overdue')}
              </button>
            </div>
          </div>

          <div className="rounded-3xl bg-gradient-to-br from-[#0B3B3A] via-[#0F4D49] to-[#133A53] p-3.5 sm:p-4 shadow-inner space-y-2.5 [overflow-anchor:none]">
            {/* Mock Phone Status Bar */}
            <div className="flex items-center justify-between px-1 text-[11px] font-semibold text-white/80 tabular-nums">
              <span>18:25</span>
              <span className="text-[10px] text-white/65">
                {t('Головний екран', 'Home screen')}
              </span>
            </div>

            {/* Live Widget Preview Frame */}
            <div className="rounded-2xl bg-[#F6FAF9] border border-white/80 p-3 shadow-lg space-y-2.5">
              {/* Widget Header */}
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-2 min-w-0">
                  <img
                    src="/pwa-192x192.png"
                    alt=""
                    className="w-8 h-8 rounded-xl bg-white border border-slate-200/80 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className={`${sz.title} font-bold text-slate-900 leading-tight whitespace-nowrap`}>
                      {brandName}
                    </p>
                    <span
                      className={`inline-block mt-0.5 px-2 py-0.5 rounded-full bg-[#E6F4F2] text-[#0D7A72] ${sz.badge} font-bold leading-none whitespace-nowrap`}
                    >
                      {t('Сьогодні: 1 з 3', 'Today: 1 of 3')}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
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
                        strokeDashoffset="58"
                      />
                    </svg>
                    <Check
                      className="w-3 h-3 text-[#0D7A72] absolute inset-0 m-auto"
                      strokeWidth={2.5}
                    />
                  </div>
                  <div className="min-w-0">
                    <p className={`${sz.title} font-bold text-slate-900 leading-none tabular-nums`}>
                      33%
                    </p>
                    <p className={`${sz.date} text-slate-500 leading-tight mt-0.5 whitespace-nowrap`}>
                      {t('16 груд.', 'Dec 16')}
                    </p>
                  </div>
                </div>
              </div>

              <div className="h-px bg-[#D9E7E5]" />

              {/* Hero Card (Badge placed cleanly underneath time so it never clips) */}
              <div className="space-y-1.5">
                <p className={`${sz.sectionLabel} font-bold text-slate-900 leading-tight`}>
                  {t('Наступний прийом:', 'Next dose:')}
                </p>

                <div className="rounded-xl bg-white border border-slate-200/80 p-2.5 flex items-center justify-between gap-2.5 shadow-2xs">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <Pill className="w-4 h-4 text-[#0D7A72] shrink-0" />
                      <span
                        className={`${sz.heroTime} font-bold text-slate-900 leading-none tabular-nums`}
                      >
                        18:30
                      </span>
                    </div>

                    <div>
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full ${sz.heroBadge} font-bold leading-none whitespace-nowrap ${
                          previewState === 'overdue'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-[#E6F4F2] text-[#16A34A]'
                        }`}
                      >
                        {previewState === 'overdue'
                          ? t('Прострочено', 'Overdue')
                          : t('Зараз', 'Now')}
                      </span>
                    </div>

                    <p className={`${sz.heroName} font-bold text-slate-900 truncate leading-tight`}>
                      {t('Омепразол', 'Omeprazole')}
                    </p>
                    <p className={`${sz.heroDetails} text-slate-500 leading-snug`}>
                      {t('1 капсула · До їжі', '1 capsule · Before meals')}
                    </p>
                  </div>

                  <div className="w-[116px] sm:w-[128px] shrink-0 space-y-1">
                    <div
                      className={`w-full py-1.5 px-2 rounded-lg bg-[#0D7A72] text-white ${sz.btnPrimary} font-bold flex items-center justify-center gap-1 leading-tight`}
                    >
                      <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2.5} />
                      <span>{t('Прийняти', 'Take')}</span>
                    </div>
                    <p
                      className={`text-center ${sz.snoozeLabel} font-bold text-slate-500 leading-none`}
                    >
                      {t('Відкласти на:', 'Snooze for:')}
                    </p>
                    <div className="grid grid-cols-2 gap-1">
                      <div
                        className={`py-1 px-1 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 ${sz.btnSnooze} font-bold flex items-center justify-center gap-0.5 leading-tight`}
                      >
                        <Clock className="w-2.5 h-2.5 shrink-0 text-slate-500" />
                        <span>{t('10 хв', '10 min')}</span>
                      </div>
                      <div
                        className={`py-1 px-1 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 ${sz.btnSnooze} font-bold flex items-center justify-center gap-0.5 leading-tight`}
                      >
                        <Clock className="w-2.5 h-2.5 shrink-0 text-slate-500" />
                        <span>{t('1 год', '1 hr')}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Today's Schedule Strip Preview */}
              <div className="space-y-1">
                <p className={`${sz.sectionLabel} font-bold text-slate-900 leading-tight`}>
                  {t('Розклад на сьогодні', "Today's schedule")}
                </p>

                <div className="grid grid-cols-3 gap-1.5">
                  <div className="rounded-lg bg-emerald-50/70 border border-emerald-200/80 p-1.5 space-y-0.5 min-w-0">
                    <p className={`${sz.chipTime} font-bold text-emerald-700 leading-none`}>
                      08:30
                    </p>
                    <p
                      className={`${sz.chipTitle} font-bold text-slate-800 leading-tight line-clamp-2 min-h-[2em]`}
                    >
                      {t('Вітамін D3', 'Vitamin D3')}
                    </p>
                    <p className={`${sz.chipStatus} font-bold text-emerald-700 leading-none`}>
                      {t('✓ Прийнято', '✓ Taken')}
                    </p>
                  </div>

                  <div className="rounded-lg bg-[#E6F4F2]/75 border border-[#0D7A72]/40 p-1.5 space-y-0.5 min-w-0">
                    <p className={`${sz.chipTime} font-bold text-[#0D7A72] leading-none`}>
                      18:30
                    </p>
                    <p
                      className={`${sz.chipTitle} font-bold text-slate-800 leading-tight line-clamp-2 min-h-[2em]`}
                    >
                      {t('Омепразол', 'Omeprazole')}
                    </p>
                    <p
                      className={`${sz.chipStatus} font-bold leading-none ${
                        previewState === 'overdue' ? 'text-amber-700' : 'text-[#0D7A72]'
                      }`}
                    >
                      {previewState === 'overdue'
                        ? t('Очікує', 'Pending')
                        : t('Зараз', 'Now')}
                    </p>
                  </div>

                  <div className="rounded-lg bg-white border border-slate-200 p-1.5 space-y-0.5 min-w-0">
                    <p className={`${sz.chipTime} font-bold text-slate-900 leading-none`}>
                      21:30
                    </p>
                    <p
                      className={`${sz.chipTitle} font-bold text-slate-800 leading-tight line-clamp-2 min-h-[2em]`}
                    >
                      {t('Магній B6', 'Magnesium B6')}
                    </p>
                    <p className={`${sz.chipStatus} font-bold text-slate-500 leading-none`}>
                      {t('Заплановано', 'Scheduled')}
                    </p>
                  </div>
                </div>
              </div>

              <div className="h-px bg-[#D9E7E5]" />

              {/* Footer */}
              <div className="flex items-center justify-between gap-2">
                <span className={`${sz.footer} text-slate-600 truncate`}>
                  {t('Залишилось: 2 прийоми', 'Remaining: 2 doses')}
                </span>
                <span
                  className={`${sz.footer} font-bold whitespace-nowrap ${
                    previewState === 'overdue' ? 'text-amber-700' : 'text-[#0D7A72]'
                  }`}
                >
                  {previewState === 'overdue'
                    ? t('Очікує відмітки', 'Awaiting action')
                    : t('Нагадування зараз', 'Reminder now')}
                </span>
              </div>
            </div>

            {/* Mock App Dock Indicators */}
            <div className="flex items-center justify-center gap-4 pt-0.5 opacity-60">
              <span className="w-7 h-7 rounded-xl bg-white/15" />
              <span className="w-7 h-7 rounded-xl bg-white/15" />
              <span className="w-7 h-7 rounded-xl bg-white/15" />
              <span className="w-7 h-7 rounded-xl bg-white/15" />
            </div>
          </div>
        </div>
      </div>

      {/* Windows Desktop Widget Pairing & Sync */}
      <div className="rounded-2xl bg-white border border-slate-200/80 p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center shrink-0">
            <Monitor className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {t('Віджет для комп’ютера (Windows)', 'Desktop widget for Windows')}
            </h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              {t(
                'Окремий адаптивний віджет на робочий стіл Windows без інтернету. Відскануйте QR-код із віджета — і весь розклад через домашній Wi-Fi з’явиться на ПК, а прийняті там ліки можна синхронізувати назад на телефон.',
                'A standalone offline desktop widget for Windows. Scan the QR code on the widget to transfer your schedule over home Wi-Fi, and sync doses taken on your PC back to your phone.'
              )}
            </p>
          </div>
        </div>

        {pairedWindowsDevice && (
          <div className="rounded-xl bg-[#F6FAF9] border border-[#0D7A72]/20 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <p className="font-semibold text-slate-800 truncate">
                {t('Підключено:', 'Connected:')} {pairedWindowsDevice.deviceName}
              </p>
              {pairedWindowsDevice.lastSyncedAt && (
                <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                  {t('Остання синхронізація:', 'Last sync:')}{' '}
                  {new Date(pairedWindowsDevice.lastSyncedAt).toLocaleString(
                    isEn ? 'en-US' : 'uk-UA',
                    {
                      day: '2-digit',
                      month: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    }
                  )}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClearPairedWindowsDevice}
              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-rose-700 hover:border-rose-200 text-[11px] font-semibold transition inline-flex items-center gap-1 shrink-0"
            >
              <Unlink className="w-3 h-3" />
              <span>{t('Відв’язати', 'Unlink')}</span>
            </button>
          </div>
        )}

        {winSyncBanner && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-center justify-between gap-2 ${
              winSyncBanner.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span className="font-medium leading-snug">{winSyncBanner.text}</span>
            </div>
            <button
              type="button"
              onClick={onDismissWinSyncBanner}
              aria-label={t('Закрити повідомлення', 'Dismiss message')}
              className="text-slate-500 hover:text-slate-800 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={winSyncBusy}
            onClick={onSyncWindowsDoses}
            className="min-h-[46px] flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] active:scale-[0.98] disabled:opacity-60 transition inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${winSyncBusy ? 'animate-spin' : ''}`} />
            <span>
              {winSyncBusy
                ? t('Синхронізація...', 'Syncing...')
                : t('Синхронізувати прийоми', 'Sync doses')}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenWinPairModal('pair', null)}
            className="min-h-[46px] flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-[#E6F4F2] text-[#0D7A72] text-sm font-semibold hover:bg-[#d7eeea] active:scale-[0.98] transition inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <QrCode className="w-4 h-4" />
            <span>{t('Сканувати QR на ПК', 'Scan PC QR code')}</span>
          </button>

          <button
            type="button"
            onClick={() => setWinPreviewOpen(true)}
            className="min-h-[46px] flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-slate-100 text-slate-900 text-sm font-semibold hover:bg-slate-200 active:scale-[0.98] transition inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Monitor className="w-4 h-4" />
            <span>{t('Передогляд віджета ПК', 'Preview PC widget')}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowWinGuide((prev) => !prev)}
            aria-expanded={showWinGuide}
            className={`min-h-[46px] px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition inline-flex items-center gap-1.5 ${
              showWinGuide
                ? 'bg-[#E6F4F2] border-[#0D7A72] text-[#0D7A72]'
                : 'bg-white border-slate-200 text-slate-700 hover:border-[#0D7A72]'
            }`}
          >
            <Info className="w-4 h-4" />
            <span>{t('Де взяти .exe', 'Where to get .exe')}</span>
          </button>
        </div>

        {showWinGuide && (
          <div className="rounded-xl bg-[#F6FAF9] border border-[#0D7A72]/20 p-3.5 text-xs text-slate-700 space-y-1.5 leading-relaxed">
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-[#0D7A72]">
                {t('Як встановити віджет на Windows', 'How to install the Windows widget')}
              </p>
              <button
                type="button"
                onClick={() => setShowWinGuide(false)}
                aria-label={t('Закрити підказку', 'Close guide')}
                className="text-slate-500 hover:text-slate-800"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {isEn ? (
              <>
                <p>
                  1. Open the <strong>Actions → Build Android APK &amp; Windows Widget</strong> tab in your GitHub repository and download <strong>tabletky-windows-widget</strong> (contains <strong>Tabletky-Widget-Portable.exe</strong>).
                </p>
                <p>
                  2. Extract and run <strong>Tabletky-Widget-Portable.exe</strong> — no installation needed; the widget opens immediately with a QR code.
                </p>
                <p>
                  3. Make sure your phone and PC are on the same Wi-Fi, tap <strong>“Scan PC QR code”</strong>, and point your camera at the PC screen.
                </p>
              </>
            ) : (
              <>
                <p>
                  1. У вашому репозиторії на GitHub відкрийте вкладку <strong>Actions → Build Android APK &amp; Windows Widget</strong> і завантажте архів <strong>tabletky-windows-widget</strong> (усередині файл <strong>Tabletky-Widget-Portable.exe</strong>).
                </p>
                <p>
                  2. Розпакуйте та запустіть <strong>Tabletky-Widget-Portable.exe</strong> — нічого встановлювати не потрібно, одразу відкриється віджет із QR-кодом.
                </p>
                <p>
                  3. Переконайтеся, що телефон і комп’ютер у одному Wi-Fi, натисніть <strong>«Сканувати QR на ПК»</strong> та наведіть камеру на екран комп’ютера.
                </p>
              </>
            )}
          </div>
        )}
      </div>

      {winPreviewOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t('Передогляд віджета для Windows', 'Windows widget preview')}
        >
          <div
            className="fixed inset-0"
            onClick={() => setWinPreviewOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-[440px]">
            <WindowsWidgetView
              previewSourceBackup={backupPayload}
              isEmbeddedPreview
              onClosePreview={() => setWinPreviewOpen(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
};
