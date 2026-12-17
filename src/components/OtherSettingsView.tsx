import React from 'react';
import { Languages, ShieldCheck, Smartphone, Type } from 'lucide-react';
import { getAppBrandName, useI18n } from '../i18n';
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
  const { lang, t } = useI18n();
  const brandName = getAppBrandName(lang);
  const isNative = isNativeAndroidApp();

  return (
    <div className="space-y-4">
      {/* Language Switcher */}
      <section className="rounded-2xl bg-white border border-slate-200/80 p-5 space-y-3.5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center shrink-0">
            <Languages className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900">
              {t('Мова інтерфейсу', 'Interface language')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              {t(
                'Змінює мову додатку, сповіщень, звітів, віджету Android та віджету Windows.',
                'Changes the language of the app, notifications, reports, Android widget, and Windows widget.'
              )}
            </p>
          </div>
        </div>

        <div
          role="radiogroup"
          aria-label={t('Оберіть мову', 'Choose language')}
          className="grid grid-cols-2 gap-2"
        >
          <button
            type="button"
            role="radio"
            aria-checked={lang === 'uk'}
            onClick={() => onUpdateSettings({ language: 'uk' })}
            className={`min-h-[46px] px-4 py-2 rounded-xl text-sm font-semibold transition border ${
              lang === 'uk'
                ? 'bg-[#0D7A72] border-[#0D7A72] text-white shadow-xs'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
            }`}
          >
            Українська
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={lang === 'en'}
            onClick={() => onUpdateSettings({ language: 'en' })}
            className={`min-h-[46px] px-4 py-2 rounded-xl text-sm font-semibold transition border ${
              lang === 'en'
                ? 'bg-[#0D7A72] border-[#0D7A72] text-white shadow-xs'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
            }`}
          >
            English
          </button>
        </div>
      </section>

      {/* Large Font Inside App */}
      <section className="rounded-2xl bg-white border border-slate-200/80 p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center shrink-0">
              <Type className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900">
                {t('Великий шрифт у додатку', 'Large app font')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                {t(
                  `Збільшує текст, заголовки та кнопки на всіх сторінках «${brandName}» для легшого читання.`,
                  `Enlarges text, headings, and buttons across all pages of ${brandName} for easier reading.`
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={Boolean(settings.largeFont)}
            aria-label={t('Увімкнути великий шрифт у додатку', 'Enable large font in the app')}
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
            {t('Приклад тексту у додатку', 'In-app text preview')}
          </p>
          <p
            className={`font-bold text-slate-900 transition-all ${
              settings.largeFont ? 'text-lg' : 'text-base'
            }`}
          >
            {t('08:30 · Вітамін D3', '08:30 · Vitamin D3')}
          </p>
          <p
            className={`text-slate-600 transition-all ${
              settings.largeFont ? 'text-sm' : 'text-xs'
            }`}
          >
            {t(
              '1 капсула · Під час їжі · Залишок в аптечці: 24 шт.',
              '1 capsule · With meals · In cabinet: 24 pcs'
            )}
          </p>
        </div>
      </section>

      {/* PWA Install Card (hidden inside native Android APK) */}
      {!isNative && (
        <section className="rounded-2xl bg-white border border-slate-200/80 p-5 space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <h2 className="text-base font-bold text-slate-900">
                {t('Встановити додаток на телефон', 'Install app on your phone')}
              </h2>
              <p className="text-xs text-slate-500 leading-relaxed">
                {t(
                  `Додайте «${brandName}» на головний екран смартфона, щоб відкривати розклад і аптечку в один дотик без інтернету.`,
                  `Add ${brandName} to your phone home screen to open your schedule and medicine cabinet in one tap offline.`
                )}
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
              {t('Локальне зберігання та приватність', 'Local storage & privacy')}
            </h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              {t(
                'Усі курси ліків, аптечка та профілі родини зберігаються лише на вашому пристрої та працюють без інтернету. Обмін даними відбувається тільки тоді, коли ви самі надсилаєте файл аптечки або резервної копії.',
                'All medication courses, medicine cabinet items, and family profiles are stored only on your device and work completely offline. Data is shared only when you explicitly send a cabinet or backup file.'
              )}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
