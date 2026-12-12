import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'primary' | 'compact';
  showFallbackGuide?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'primary',
  showFallbackGuide = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  useBodyScrollLock(showGuide);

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
        <span>Встановити на телефон</span>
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
          <span>{isIOS ? 'Додати на екран iPhone' : 'Як встановити на телефон'}</span>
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
                  Встановлення на телефон
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Закрити"
                  className="min-w-[44px] min-h-[44px] -mr-2 rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-3 text-sm text-slate-600 leading-relaxed">
                <div className="rounded-2xl bg-slate-50 p-4 space-y-1.5">
                  <p className="font-bold text-slate-900 flex items-center gap-1.5">
                    <Share className="w-4 h-4 text-[#0D7A72]" />
                    Для iPhone / iPad (Safari)
                  </p>
                  <p>1. Натисніть кнопку «Поділитися» внизу екрана Safari.</p>
                  <p>2. Оберіть «На екран «Додому» та натисніть «Додати».</p>
                  <p>3. Відкрийте «Таблетки» з домашнього екрана та дозвольте сповіщення.</p>
                </div>

                <div className="rounded-2xl bg-slate-50 p-4 space-y-1.5">
                  <p className="font-bold text-slate-900 flex items-center gap-1.5">
                    <Download className="w-4 h-4 text-[#0D7A72]" />
                    Для Android (Chrome)
                  </p>
                  <p>1. Натисніть меню браузера (три крапки у правому верхньому куті).</p>
                  <p>2. Оберіть «Додати на головний екран» або «Встановити додаток».</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full min-h-[48px] rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] transition"
              >
                Зрозуміло
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
