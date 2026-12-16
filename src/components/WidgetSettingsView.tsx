import React, { useState } from 'react';
import { Check, Clock, LayoutGrid, Pill, Type } from 'lucide-react';
import { NotificationSettings } from '../types/medication';

interface WidgetSettingsViewProps {
  settings: NotificationSettings;
  onUpdateSettings: (updates: Partial<NotificationSettings>) => void;
}

const FONT_SCALE_PRESETS = [
  { scale: 0.85, label: 'Дрібний', percent: '85%' },
  { scale: 1, label: 'Стандарт', percent: '100%' },
  { scale: 1.15, label: 'Великий', percent: '115%' },
  { scale: 1.25, label: 'Максимум', percent: '125%' },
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
  settings,
  onUpdateSettings,
}) => {
  const [previewState, setPreviewState] = useState<'now' | 'overdue'>('now');

  const currentScale =
    typeof settings.widgetFontScale === 'number' && Number.isFinite(settings.widgetFontScale)
      ? Math.round(Math.max(0.85, Math.min(1.25, settings.widgetFontScale)) * 100) / 100
      : 1;
  const scaleKey = normalizeScaleKey(currentScale);
  const sz = PREVIEW_SIZE_CLASSES[scaleKey] || PREVIEW_SIZE_CLASSES['1'];
  const currentPercent = Math.round(currentScale * 100);

  return (
    <div className="space-y-5">
      {/* Widget Font Size + Live Home Screen Preview */}
      <div className="rounded-2xl bg-white border border-slate-200/80 p-5 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center shrink-0">
              <LayoutGrid className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Шрифт віджету</h2>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                Підберіть зручний розмір тексту для віджету на головному екрані телефону.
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
              <span>Розмір шрифту віджету</span>
            </span>
            <span className="font-mono text-slate-800 tabular-nums">{currentPercent}%</span>
          </div>

          <input
            type="range"
            min={0.85}
            max={1.25}
            step={0.05}
            value={currentScale}
            onChange={(e) => {
              const next = Math.round(parseFloat(e.target.value) * 100) / 100;
              onUpdateSettings({ widgetFontScale: next });
            }}
            aria-label="Розмір шрифту віджету"
            className="w-full h-2.5 rounded-full accent-[#0D7A72] bg-slate-200 cursor-pointer"
          />

          <div className="grid grid-cols-4 gap-1.5">
            {FONT_SCALE_PRESETS.map((preset) => {
              const active = Math.abs(currentScale - preset.scale) < 0.01;
              return (
                <button
                  key={preset.scale}
                  type="button"
                  onClick={() => onUpdateSettings({ widgetFontScale: preset.scale })}
                  className={`min-h-[42px] px-2 py-1.5 rounded-xl text-xs font-semibold transition flex flex-col items-center justify-center leading-tight ${
                    active
                      ? 'bg-[#0D7A72] text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <span>{preset.label}</span>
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
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-500">
              Передогляд на головному екрані:
            </p>
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setPreviewState('now')}
                className={`px-2 py-1 rounded-md transition ${
                  previewState === 'now'
                    ? 'bg-white text-[#0D7A72] shadow-2xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                Зараз
              </button>
              <button
                type="button"
                onClick={() => setPreviewState('overdue')}
                className={`px-2 py-1 rounded-md transition ${
                  previewState === 'overdue'
                    ? 'bg-white text-amber-700 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                Прострочено
              </button>
            </div>
          </div>

          <div className="rounded-3xl bg-gradient-to-br from-[#0B3B3A] via-[#0F4D49] to-[#133A53] p-3.5 sm:p-4 shadow-inner space-y-2.5">
            {/* Mock Phone Status Bar */}
            <div className="flex items-center justify-between px-1 text-[11px] font-semibold text-white/80 tabular-nums">
              <span>18:25</span>
              <span className="text-[10px] text-white/65">Головний екран</span>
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
                      Таблетки
                    </p>
                    <span
                      className={`inline-block mt-0.5 px-2 py-0.5 rounded-full bg-[#E6F4F2] text-[#0D7A72] ${sz.badge} font-bold leading-none whitespace-nowrap`}
                    >
                      Сьогодні: 1 з 3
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
                      16 груд.
                    </p>
                  </div>
                </div>
              </div>

              <div className="h-px bg-[#D9E7E5]" />

              {/* Hero Card (Badge placed cleanly underneath time so it never clips) */}
              <div className="space-y-1.5">
                <p className={`${sz.sectionLabel} font-bold text-slate-900 leading-tight`}>
                  Наступний прийом:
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
                        {previewState === 'overdue' ? 'Прострочено' : 'Зараз'}
                      </span>
                    </div>

                    <p className={`${sz.heroName} font-bold text-slate-900 truncate leading-tight`}>
                      Омепразол
                    </p>
                    <p className={`${sz.heroDetails} text-slate-500 leading-snug`}>
                      1 капсула · До їжі
                    </p>
                  </div>

                  <div className="w-[116px] sm:w-[128px] shrink-0 space-y-1">
                    <div
                      className={`w-full py-1.5 px-2 rounded-lg bg-[#0D7A72] text-white ${sz.btnPrimary} font-bold flex items-center justify-center gap-1 leading-tight`}
                    >
                      <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2.5} />
                      <span>Прийняти</span>
                    </div>
                    <p
                      className={`text-center ${sz.snoozeLabel} font-bold text-slate-500 leading-none`}
                    >
                      Відкласти на:
                    </p>
                    <div className="grid grid-cols-2 gap-1">
                      <div
                        className={`py-1 px-1 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 ${sz.btnSnooze} font-bold flex items-center justify-center gap-0.5 leading-tight`}
                      >
                        <Clock className="w-2.5 h-2.5 shrink-0 text-slate-500" />
                        <span>10 хв</span>
                      </div>
                      <div
                        className={`py-1 px-1 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 ${sz.btnSnooze} font-bold flex items-center justify-center gap-0.5 leading-tight`}
                      >
                        <Clock className="w-2.5 h-2.5 shrink-0 text-slate-500" />
                        <span>1 год</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Today's Schedule Strip Preview */}
              <div className="space-y-1">
                <p className={`${sz.sectionLabel} font-bold text-slate-900 leading-tight`}>
                  Розклад на сьогодні
                </p>

                <div className="grid grid-cols-3 gap-1.5">
                  <div className="rounded-lg bg-emerald-50/70 border border-emerald-200/80 p-1.5 space-y-0.5 min-w-0">
                    <p className={`${sz.chipTime} font-bold text-emerald-700 leading-none`}>
                      08:30
                    </p>
                    <p
                      className={`${sz.chipTitle} font-bold text-slate-800 leading-tight line-clamp-2 min-h-[2em]`}
                    >
                      Вітамін D3
                    </p>
                    <p className={`${sz.chipStatus} font-bold text-emerald-700 leading-none`}>
                      ✓ Прийнято
                    </p>
                  </div>

                  <div className="rounded-lg bg-[#E6F4F2]/75 border border-[#0D7A72]/40 p-1.5 space-y-0.5 min-w-0">
                    <p className={`${sz.chipTime} font-bold text-[#0D7A72] leading-none`}>
                      18:30
                    </p>
                    <p
                      className={`${sz.chipTitle} font-bold text-slate-800 leading-tight line-clamp-2 min-h-[2em]`}
                    >
                      Омепразол
                    </p>
                    <p
                      className={`${sz.chipStatus} font-bold leading-none ${
                        previewState === 'overdue' ? 'text-amber-700' : 'text-[#0D7A72]'
                      }`}
                    >
                      {previewState === 'overdue' ? 'Очікує' : 'Зараз'}
                    </p>
                  </div>

                  <div className="rounded-lg bg-white border border-slate-200 p-1.5 space-y-0.5 min-w-0">
                    <p className={`${sz.chipTime} font-bold text-slate-900 leading-none`}>
                      21:30
                    </p>
                    <p
                      className={`${sz.chipTitle} font-bold text-slate-800 leading-tight line-clamp-2 min-h-[2em]`}
                    >
                      Магній B6
                    </p>
                    <p className={`${sz.chipStatus} font-bold text-slate-500 leading-none`}>
                      Заплановано
                    </p>
                  </div>
                </div>
              </div>

              <div className="h-px bg-[#D9E7E5]" />

              {/* Footer */}
              <div className="flex items-center justify-between gap-2">
                <span className={`${sz.footer} text-slate-600 truncate`}>
                  Залишилось: 2 прийоми
                </span>
                <span
                  className={`${sz.footer} font-bold whitespace-nowrap ${
                    previewState === 'overdue' ? 'text-amber-700' : 'text-[#0D7A72]'
                  }`}
                >
                  {previewState === 'overdue' ? 'Очікує відмітки' : 'Нагадування зараз'}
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
    </div>
  );
};
