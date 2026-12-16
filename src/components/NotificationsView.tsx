import React from 'react';
import {
  AlertCircle,
  Bell,
  BellRing,
  Check,
  CheckCircle2,
  EyeOff,
  Music,
  Play,
  Vibrate,
  Volume2,
} from 'lucide-react';
import {
  NotificationMelodyId,
  NotificationSettings,
} from '../types/medication';
import { REMINDER_MELODIES } from '../utils/melodies';
import { NativeSoundStatus, isNativeAndroidApp } from '../utils/nativeNotifications';
import {
  NotificationPermissionState,
  playReminderChime,
  unlockNotificationAudio,
} from '../utils/notifications';
import { SoundCheckBanner } from './SoundCheckBanner';

interface NotificationsViewProps {
  permission: NotificationPermissionState;
  settings: NotificationSettings;
  deviceSoundStatus: NativeSoundStatus | null;
  scheduledTestCountdown: number | null;
  onEnableNotifications: () => void;
  onUpdateSettings: (updates: Partial<NotificationSettings>) => void;
  onOpenDeviceSettings: (target: 'sound' | 'notifications' | 'channel') => void;
  onRefreshSoundStatus: () => void;
  onTestNow: () => void;
  onTestDelayed: () => void;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  permission,
  settings,
  deviceSoundStatus,
  scheduledTestCountdown,
  onEnableNotifications,
  onUpdateSettings,
  onOpenDeviceSettings,
  onRefreshSoundStatus,
  onTestNow,
  onTestDelayed,
}) => {
  return (
    <div className="space-y-5">
      <SoundCheckBanner
        permission={permission}
        settings={settings}
        deviceSoundStatus={deviceSoundStatus}
        onEnableAppSoundAndVibration={() =>
          onUpdateSettings({ enabled: true, soundEnabled: true, vibrationEnabled: true })
        }
        onOpenDeviceSettings={onOpenDeviceSettings}
        onRefreshStatus={onRefreshSoundStatus}
      />

      {/* System Notification Permission Card */}
      <div className="rounded-2xl bg-white border border-slate-200/80 p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center shrink-0">
              <BellRing className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Системні сповіщення</h2>
              <div className="mt-1 flex items-center gap-1.5 text-xs font-semibold">
                {permission === 'granted' ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700">
                    <CheckCircle2 className="w-4 h-4" />
                    Дозволено на цьому пристрої
                  </span>
                ) : permission === 'denied' ? (
                  <span className="inline-flex items-center gap-1 text-amber-700">
                    <AlertCircle className="w-4 h-4" />
                    Заблоковано в налаштуваннях пристрою
                  </span>
                ) : permission === 'unsupported' ? (
                  <span className="inline-flex items-center gap-1 text-slate-600">
                    <AlertCircle className="w-4 h-4" />
                    Використовуються внутрішні сповіщення додатку
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[#0D7A72]">
                    <Bell className="w-4 h-4" />
                    Потрібен дозвіл для сповіщень
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {permission === 'default' && (
          <button
            type="button"
            onClick={onEnableNotifications}
            className="w-full sm:w-auto min-h-[48px] px-5 py-2.5 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] active:scale-[0.98] transition"
          >
            Дозволити сповіщення на телефон
          </button>
        )}

        {permission === 'denied' && (
          <p className="text-xs text-slate-600 leading-relaxed">
            Щоб увімкнути системні сповіщення, дозвольте їх для додатку «Таблетки» у налаштуваннях телефону або браузера.
          </p>
        )}

        {/* Test Buttons */}
        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onTestNow}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0D7A72] text-white text-xs font-semibold hover:bg-[#0A645D] active:scale-[0.98] transition"
          >
            Перевірити сповіщення зараз
          </button>

          <button
            type="button"
            disabled={scheduledTestCountdown !== null}
            onClick={onTestDelayed}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold hover:bg-slate-200 disabled:opacity-60 transition tabular-nums"
          >
            {scheduledTestCountdown !== null
              ? `Спрацює через ${scheduledTestCountdown} с...`
              : 'Тест через 5 секунд'}
          </button>
        </div>

        <p className="text-xs text-slate-500 leading-relaxed">
          {isNativeAndroidApp()
            ? 'Увімкнено нативні офлайн-сповіщення Android: будильники приходять зі звуком та вібрацією навіть коли додаток згорнутий або закритий.'
            : 'У браузері звук та сповіщення працюють, коли додаток відкритий або згорнутий у фоні. Для офлайн-сповіщень при закритому додатку використовуйте Android-версію (.apk).'}
        </p>
      </div>

      {/* Sound, Melody, Vibration & Privacy Settings */}
      <div className="rounded-2xl bg-white border border-slate-200/80 divide-y divide-slate-100">
        <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900">Нагадування за розкладом</p>
              <p className="text-xs text-slate-500">Автоматично нагадувати у вказаний час</p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.enabled}
            onClick={() => onUpdateSettings({ enabled: !settings.enabled })}
            className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
              settings.enabled ? 'bg-[#0D7A72]' : 'bg-slate-200'
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                settings.enabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                <Volume2 className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">Звуковий сигнал</p>
                <p className="text-xs text-slate-500">Коротка мелодія під час нагадування</p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.soundEnabled}
              onClick={() => onUpdateSettings({ soundEnabled: !settings.soundEnabled })}
              className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
                settings.soundEnabled ? 'bg-[#0D7A72]' : 'bg-slate-200'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                  settings.soundEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {settings.soundEnabled && (
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                <Music className="w-3.5 h-3.5 text-[#0D7A72]" />
                <span>Мелодія нагадування (натисніть, щоб прослухати)</span>
              </div>

              <div className="grid grid-cols-1 gap-2" role="radiogroup" aria-label="Мелодія нагадування">
                {REMINDER_MELODIES.map((melody) => {
                  const isSelected = (settings.melody || 'bell') === melody.id;
                  const handleSelect = (id: NotificationMelodyId) => {
                    unlockNotificationAudio();
                    onUpdateSettings({ melody: id });
                    playReminderChime(id);
                  };
                  return (
                    <div
                      key={melody.id}
                      className={`flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 transition border ${
                        isSelected
                          ? 'bg-emerald-50/70 border-[#16A34A]'
                          : 'bg-slate-50/70 border-slate-200/80 hover:border-slate-300'
                      }`}
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => handleSelect(melody.id)}
                        className="flex-1 min-w-0 min-h-[40px] flex items-center gap-3 text-left"
                      >
                        <span
                          className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition ${
                            isSelected
                              ? 'bg-[#16A34A] text-white'
                              : 'bg-white border-2 border-slate-300 text-transparent'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" strokeWidth={3} />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-slate-900 truncate">
                            {melody.label}
                          </span>
                          <span className="block text-xs text-slate-500 truncate">
                            {melody.description}
                          </span>
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSelect(melody.id)}
                        aria-label={`Прослухати мелодію ${melody.label}`}
                        className={`min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center transition shrink-0 ${
                          isSelected
                            ? 'bg-[#16A34A] text-white hover:bg-[#15803D]'
                            : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Play className="w-4 h-4 fill-current" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
              <Vibrate className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900">Вібрація телефону</p>
              <p className="text-xs text-slate-500">Тактильний відгук на Android-смартфонах</p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.vibrationEnabled}
            onClick={() => onUpdateSettings({ vibrationEnabled: !settings.vibrationEnabled })}
            className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
              settings.vibrationEnabled ? 'bg-[#0D7A72]' : 'bg-slate-200'
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                settings.vibrationEnabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
              <EyeOff className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Прибрати назву ліків у повідомленні в треї
              </p>
              <p className="text-xs text-slate-500">
                У шторці буде лише нагадування без назви — препарат видно після натискання
              </p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(settings.hideMedNameInTray)}
            onClick={() =>
              onUpdateSettings({ hideMedNameInTray: !Boolean(settings.hideMedNameInTray) })
            }
            className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
              settings.hideMedNameInTray ? 'bg-[#0D7A72]' : 'bg-slate-200'
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                settings.hideMedNameInTray ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>
    </div>
  );
};
