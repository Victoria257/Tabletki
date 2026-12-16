import React from 'react';
import { ShieldCheck, Smartphone, Type } from 'lucide-react';
import { NotificationSettings } from '../types/medication';
import { isNativeAndroidApp } from '../utils/nativeNotifications';
import { PWAInstallButton } from './PWAInstallButton';

interface OtherSettingsViewProps {
  settings: NotificationSettings;
  onUpdateSettings: (updates: Partial<NotificationSettings>) => void;
}

export const OtherSettingsView: React.FC<OtherSettingsViewProps> = ({
  settings,
  onUpdateSettings,
}) => {
  const isNative = isNativeAndroidApp();

  return (
    <div className="space-y-4">
      {/* Large Font Inside App (moved here from Widget settings) */}
      <section className="rounded-2xl bg-white border border-slate-200/80 p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center shrink-0">
              <Type className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900">
                Великий шрифт у додатку
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                Збільшує текст, заголовки та кнопки на всіх сторінках «Таблетки» для легшого читання.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={Boolean(settings.largeFont)}
            aria-label="Увімкнути великий шрифт у додатку"
            onClick={() => onUpdateSettings({ largeFont: !settings.largeFont })}
            className={`relative w-12 h-7 rounded-full transition shrink-0 mt-0.5 ${
              settings.largeFont ? 'bg-[#0D7A72]' : 'bg-slate-200'
            }`}
          >
            <span
              className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                settings.largeFont ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* Live app readability preview */}
        <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3.5 space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            Приклад тексту у додатку
          </p>
          <p
            className={`font-bold text-slate-900 transition-all ${
              settings.largeFont ? 'text-lg' : 'text-base'
            }`}
          >
            08:30 · Вітамін D3
          </p>
          <p
            className={`text-slate-600 transition-all ${
              settings.largeFont ? 'text-sm' : 'text-xs'
            }`}
          >
            1 капсула · Під час їжі · Залишок в аптечці: 24 шт.
          </p>
        </div>
      </section>

      {/* PWA Install Card (moved here from Backup settings; hidden inside native Android APK) */}
      {!isNative && (
        <section className="rounded-2xl bg-white border border-slate-200/80 p-5 space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <h2 className="text-base font-bold text-slate-900">
                Встановити додаток на телефон
              </h2>
              <p className="text-xs text-slate-500 leading-relaxed">
                Додайте «Таблетки» на головний екран смартфона, щоб відкривати розклад і аптечку в один дотик без інтернету.
              </p>
            </div>
          </div>

          <PWAInstallButton variant="primary" showFallbackGuide />
        </section>
      )}

      {/* Offline Storage & Privacy Info */}
      <section className="rounded-2xl bg-white border border-slate-200/80 p-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="space-y-1 min-w-0">
            <h2 className="text-base font-bold text-slate-900">
              Локальне зберігання та приватність
            </h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Усі курси ліків, аптечка та профілі родини зберігаються лише на вашому пристрої та працюють без інтернету. Обмін даними відбувається тільки тоді, коли ви самі надсилаєте файл аптечки або резервної копії.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
