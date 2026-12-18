import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { BACK_PRIORITY, useBackHandler } from '../hooks/useBackHandler';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { getAppBrandName, useI18n } from '../i18n';

interface PWAInstallButtonProps {
  variant?: 'primary' | 'compact';
  showFallbackGuide?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'primary',
  showFallbackGuide = false,
}) => {
  const { lang, t } = useI18n();
  const brand = getAppBrandName(lang);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  useBodyScrollLock(showGuide);
  useBackHandler(showGuide, () => setShowGuide(false), BACK_PRIORITY.MODAL);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          variant === 'compact'
            ? 'min-h-[40px] px-3 py-1.5 rounded-xl bg-[#E6F4F2] text-[#0D7A72] text-xs font-semibold hover:bg-[#d7eeea] transition inline-flex items-center gap-1.5 whitespace-nowrap shrink-0'
            : 'min-h-[48px] w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] active:scale-[0.98] transition inline-flex items-center justify-center gap-2 whitespace-nowrap'
        }
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{t('Встановити на телефон', 'Install on phone')}</span>
      </button>
    );
  }

  if (isIOS || showFallbackGuide) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className={
            variant === 'compact'
              ? 'min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition inline-flex items-center gap-1.5 whitespace-nowrap shrink-0'
              : 'min-h-[48px] w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] active:scale-[0.98] transition inline-flex items-center justify-center gap-2 whitespace-nowrap'
          }
        >
          <Smartphone className="w-4 h-4 shrink-0" />
          <span>
            {isIOS
              ? t('Додати на екран iPhone', 'Add to iPhone Home Screen')
              : t('Як встановити на телефон', 'How to install on phone')}
          </span>
        </button>

        {showGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4 overscroll-none touch-none"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-guide-title"
          >
            <div className="fixed inset-0" onClick={() => setShowGuide(false)} aria-hidden="true" />
            <div className="relative z-10 w-full sm:max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain touch-auto rounded-t-3xl sm:rounded-3xl bg-white p-6 shadow-2xl space-y-4">
              <div className="flex items-center justify-between">
                <h3 id="pwa-guide-title" className="text-lg font-bold text-slate-900">
                  {t('Встановлення на телефон', 'Install on your phone')}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label={t('Закрити', 'Close')}
                  className="min-w-[44px] min-h-[44px] -mr-2 rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-3 text-sm text-slate-600 leading-relaxed">
                <div className="rounded-2xl bg-slate-50 p-4 space-y-1.5">
                  <p className="font-bold text-slate-900 flex items-center gap-1.5">
                    <Share className="w-4 h-4 text-[#0D7A72]" />
                    {t('Для iPhone / iPad (Safari)', 'For iPhone / iPad (Safari)')}
                  </p>
                  <p>
                    {t(
                      '1. Натисніть кнопку «Поділитися» внизу екрана Safari.',
                      '1. Tap the "Share" button at the bottom of Safari.'
                    )}
                  </p>
                  <p>
                    {t(
                      '2. Оберіть «На екран «Додому» та натисніть «Додати».',
                      '2. Choose "Add to Home Screen" and tap "Add".'
                    )}
                  </p>
                  <p>
                    {t(
                      '3. Відкрийте «Таблетки» з домашнього екрана та дозвольте сповіщення.',
                      `3. Open ${brand} from your Home Screen and allow notifications.`
                    )}
                  </p>
                </div>

                <div className="rounded-2xl bg-slate-50 p-4 space-y-1.5">
                  <p className="font-bold text-slate-900 flex items-center gap-1.5">
                    <Download className="w-4 h-4 text-[#0D7A72]" />
                    {t('Для Android (Chrome)', 'For Android (Chrome)')}
                  </p>
                  <p>
                    {t(
                      '1. Натисніть меню браузера (три крапки у правому верхньому куті).',
                      '1. Tap the browser menu (three dots in the top-right corner).'
                    )}
                  </p>
                  <p>
                    {t(
                      '2. Оберіть «Додати на головний екран» або «Встановити додаток».',
                      '2. Choose "Add to Home screen" or "Install app".'
                    )}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full min-h-[48px] rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] transition"
              >
                {t('Зрозуміло', 'Got it')}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
