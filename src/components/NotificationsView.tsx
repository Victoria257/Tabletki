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
import { getAppBrandName, getMelodyMeta, useI18n } from '../i18n';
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
  const { lang, isEn, t } = useI18n();
  const brandName = getAppBrandName(lang);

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
              <h2 className="text-base font-bold text-slate-900">
                {t('Системні сповіщення', 'System notifications')}
              </h2>
              <div className="mt-1 flex items-center gap-1.5 text-xs font-semibold">
                {permission === 'granted' ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700">
                    <CheckCircle2 className="w-4 h-4" />
                    {t('Дозволено на цьому пристрої', 'Allowed on this device')}
                  </span>
                ) : permission === 'denied' ? (
                  <span className="inline-flex items-center gap-1 text-amber-700">
                    <AlertCircle className="w-4 h-4" />
                    {t('Заблоковано в налаштуваннях пристрою', 'Blocked in device settings')}
                  </span>
                ) : permission === 'unsupported' ? (
                  <span className="inline-flex items-center gap-1 text-slate-600">
                    <AlertCircle className="w-4 h-4" />
                    {t('Використовуються внутрішні сповіщення додатку', 'Using in-app alerts')}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[#0D7A72]">
                    <Bell className="w-4 h-4" />
                    {t('Потрібен дозвіл для сповіщень', 'Notification permission needed')}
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
            {t('Дозволити сповіщення на телефон', 'Allow phone notifications')}
          </button>
        )}

        {permission === 'denied' && (
          <p className="text-xs text-slate-600 leading-relaxed">
            {t(
              `Щоб увімкнути системні сповіщення, дозвольте їх для додатку «${brandName}» у налаштуваннях телефону або браузера.`,
              `To enable system notifications, allow them for ${brandName} in your phone or browser settings.`
            )}
          </p>
        )}

        {/* Test Buttons */}
        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onTestNow}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0D7A72] text-white text-xs font-semibold hover:bg-[#0A645D] active:scale-[0.98] transition"
          >
            {t('Перевірити сповіщення зараз', 'Test notification now')}
          </button>

          <button
            type="button"
            disabled={scheduledTestCountdown !== null}
            onClick={onTestDelayed}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold hover:bg-slate-200 disabled:opacity-60 transition tabular-nums"
          >
            {scheduledTestCountdown !== null
              ? isEn
                ? `Triggers in ${scheduledTestCountdown}s...`
                : `Спрацює через ${scheduledTestCountdown} с...`
              : t('Тест через 5 секунд', 'Test in 5 seconds')}
          </button>
        </div>

        <p className="text-xs text-slate-500 leading-relaxed">
          {isNativeAndroidApp()
            ? t(
                'Увімкнено нативні офлайн-сповіщення Android: будильники приходять зі звуком та вібрацією навіть коли додаток згорнутий або закритий.',
                'Native Android offline alarms are active: reminders ring with sound and vibration even when the app is minimized or closed.'
              )
            : t(
                'У браузері звук та сповіщення працюють, коли додаток відкритий або згорнутий у фоні. Для офлайн-сповіщень при закритому додатку використовуйте Android-версію (.apk).',
                'In the browser, sound and notifications work while the app is open or in the background. For offline alarms when closed, use the Android version (.apk).'
              )}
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
              <p className="text-sm font-semibold text-slate-900">
                {t('Нагадування за розкладом', 'Scheduled reminders')}
              </p>
              <p className="text-xs text-slate-500">
                {t('Автоматично нагадувати у вказаний час', 'Automatically remind at scheduled times')}
              </p>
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
                <p className="text-sm font-semibold text-slate-900">
                  {t('Звуковий сигнал', 'Sound alert')}
                </p>
                <p className="text-xs text-slate-500">
                  {t('Коротка мелодія під час нагадування', 'Short chime when a reminder fires')}
                </p>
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
                <span>
                  {t(
                    'Мелодія нагадування (натисніть, щоб прослухати)',
                    'Reminder melody (tap to preview)'
                  )}
                </span>
              </div>

              <div
                className="grid grid-cols-1 gap-2"
                role="radiogroup"
                aria-label={t('Мелодія нагадування', 'Reminder melody')}
              >
                {REMINDER_MELODIES.map((melody) => {
                  const isSelected = (settings.melody || 'bell') === melody.id;
                  const meta = getMelodyMeta(melody.id, lang);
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
                            {meta.label}
                          </span>
                          <span className="block text-xs text-slate-500 truncate">
                            {meta.description}
                          </span>
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSelect(melody.id)}
                        aria-label={
                          isEn ? `Preview melody ${meta.label}` : `Прослухати мелодію ${meta.label}`
                        }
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
              <p className="text-sm font-semibold text-slate-900">
                {t('Вібрація телефону', 'Phone vibration')}
              </p>
              <p className="text-xs text-slate-500">
                {t('Тактильний відгук на Android-смартфонах', 'Haptic feedback on Android phones')}
              </p>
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
                {t(
                  'Прибрати назву ліків у повідомленні в треї',
                  'Hide medication name in notification tray'
                )}
              </p>
              <p className="text-xs text-slate-500">
                {t(
                  'У шторці буде лише нагадування без назви — препарат видно після натискання',
                  'Shows only a generic reminder in the shade — medication name appears after tapping'
                )}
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
