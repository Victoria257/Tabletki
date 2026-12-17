import React from 'react';
import { RefreshCw, Settings, VolumeX, VibrateOff } from 'lucide-react';
import { getAppBrandName, useI18n } from '../i18n';
import { NotificationSettings } from '../types/medication';
import { NotificationPermissionState } from '../utils/notifications';
import { NativeSoundStatus, isNativeAndroidApp } from '../utils/nativeNotifications';

interface SoundCheckBannerProps {
  permission: NotificationPermissionState;
  settings: NotificationSettings;
  deviceSoundStatus: NativeSoundStatus | null;
  onEnableAppSoundAndVibration: () => void;
  onOpenDeviceSettings: (target: 'sound' | 'notifications' | 'channel') => void;
  onRefreshStatus: () => void;
}

interface SoundIssue {
  id: string;
  severity: 'critical' | 'warning';
  icon: 'sound' | 'vibrate';
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  showRefresh?: boolean;
}

export const SoundCheckBanner: React.FC<SoundCheckBannerProps> = ({
  permission,
  settings,
  deviceSoundStatus,
  onEnableAppSoundAndVibration,
  onOpenDeviceSettings,
  onRefreshStatus,
}) => {
  const { lang, t } = useI18n();
  const brand = getAppBrandName(lang);
  const native = isNativeAndroidApp();

  const resolveIssue = (): SoundIssue | null => {
    // 1. OS notifications completely blocked
    if (permission === 'denied' || (deviceSoundStatus && !deviceSoundStatus.notificationsEnabled)) {
      return {
        id: 'notifications-blocked',
        severity: 'critical',
        icon: 'sound',
        title: t('Сповіщення вимкнено на телефоні', 'Notifications are disabled on this device'),
        description: t(
          'Ви не отримаєте і не почуєте нагадування про прийом ліків. Дозвольте сповіщення для «Таблеток» у налаштуваннях.',
          `You will not receive or hear medication reminders. Allow notifications for ${brand} in system settings.`
        ),
        actionLabel: native ? t('Налаштування сповіщень', 'Notification settings') : undefined,
        onAction: native ? () => onOpenDeviceSettings('notifications') : undefined,
        showRefresh: native,
      };
    }

    // 2. Android device sound / ringer / volume / DND / channel checks
    if (deviceSoundStatus) {
      if (deviceSoundStatus.dndMuted || deviceSoundStatus.ringerMode === 'silent') {
        return {
          id: 'device-silent',
          severity: 'critical',
          icon: 'sound',
          title: t('На телефоні вимкнено звук і вібрацію', 'Sound and vibration are muted on phone'),
          description: t(
            'Телефон у беззвучному режимі або «Не турбувати» — ви не почуєте і не відчуєте нагадування про прийом ліків.',
            'Your phone is in silent or Do Not Disturb mode — you will not hear or feel medication reminders.'
          ),
          actionLabel: t('Налаштування звуку', 'Sound settings'),
          onAction: () => onOpenDeviceSettings('sound'),
          showRefresh: true,
        };
      }

      if (deviceSoundStatus.ringerMode === 'vibrate') {
        return {
          id: 'device-vibrate-only',
          severity: 'critical',
          icon: 'sound',
          title: t('На телефоні вимкнено звук (лише вібрація)', 'Phone is on vibrate only'),
          description: t(
            'Ви не почуєте звуковий сигнал нагадувань про ліки — спрацює лише вібрація. Увімкніть звук дзвінка та сповіщень.',
            'You will not hear reminder sounds — only vibration will trigger. Turn on notification sound.'
          ),
          actionLabel: t('Налаштування звуку', 'Sound settings'),
          onAction: () => onOpenDeviceSettings('sound'),
          showRefresh: true,
        };
      }

      if (deviceSoundStatus.notificationVolume === 0) {
        return {
          id: 'device-volume-zero',
          severity: 'critical',
          icon: 'sound',
          title: t('Гучність сповіщень на нулі', 'Notification volume is at zero'),
          description: t(
            'Звук сповіщень на телефоні викручено на мінімум — ви не почуєте нагадування про прийом ліків.',
            'Notification volume is turned all the way down — you will not hear medication reminders.'
          ),
          actionLabel: t('Налаштування звуку', 'Sound settings'),
          onAction: () => onOpenDeviceSettings('sound'),
          showRefresh: true,
        };
      }

      if (deviceSoundStatus.channelMuted) {
        return {
          id: 'channel-muted',
          severity: 'critical',
          icon: 'sound',
          title: t('Звук додатку вимкнено в системі', 'App sound is muted in Android settings'),
          description: t(
            'Для каналу нагадувань «Таблетки» вимкнено звук у системних налаштуваннях Android — ви не почуєте сигнал.',
            `Sound is muted for the ${brand} notification channel in Android settings — you will not hear alerts.`
          ),
          actionLabel: t('Увімкнути в системі', 'Enable in system'),
          onAction: () => onOpenDeviceSettings('channel'),
          showRefresh: true,
        };
      }

      if (!deviceSoundStatus.channelVibrationEnabled) {
        return {
          id: 'channel-no-vibrate',
          severity: 'warning',
          icon: 'vibrate',
          title: t('Вібрацію вимкнено в налаштуваннях телефону', 'Vibration is disabled in system settings'),
          description: t(
            'Увімкніть вібрацію для сповіщень «Таблетки», щоб не пропустити прийом ліків у шумному місці.',
            `Enable vibration for ${brand} notifications so you do not miss doses in noisy places.`
          ),
          actionLabel: t('Налаштування каналу', 'Channel settings'),
          onAction: () => onOpenDeviceSettings('channel'),
          showRefresh: true,
        };
      }
    }

    // 3. In-app notification settings checks (works on both Android APK and web/PWA)
    if (!settings.enabled) {
      return {
        id: 'app-disabled',
        severity: 'critical',
        icon: 'sound',
        title: t('Нагадування вимкнено в додатку', 'Reminders are turned off in the app'),
        description: t(
          'Ви не отримаєте і не почуєте нагадування, коли настане час прийому ліків.',
          'You will not receive or hear reminders when it is time to take medication.'
        ),
        actionLabel: t('Увімкнути нагадування', 'Enable reminders'),
        onAction: onEnableAppSoundAndVibration,
      };
    }

    if (!settings.soundEnabled && !settings.vibrationEnabled) {
      return {
        id: 'app-both-off',
        severity: 'critical',
        icon: 'sound',
        title: t('Вимкнено звук і вібрацію', 'Sound and vibration are turned off'),
        description: t(
          'У налаштуваннях додатку вимкнено звук та вібрацію — ви не почуєте нагадування про прийом ліків.',
          'Both sound and vibration are disabled in app settings — you may miss medication reminders.'
        ),
        actionLabel: t('Увімкнути звук і вібрацію', 'Enable sound & vibration'),
        onAction: onEnableAppSoundAndVibration,
      };
    }

    if (!settings.soundEnabled) {
      return {
        id: 'app-sound-off',
        severity: 'critical',
        icon: 'sound',
        title: t('Вимкнено звук нагадувань', 'Reminder sound is turned off'),
        description: t(
          'У налаштуваннях додатку вимкнено звук — ви можете не почути нагадування про прийом ліків.',
          'Sound is disabled in app settings — you may not hear medication reminders.'
        ),
        actionLabel: t('Увімкнути звук', 'Enable sound'),
        onAction: onEnableAppSoundAndVibration,
      };
    }

    if (!settings.vibrationEnabled) {
      return {
        id: 'app-vibration-off',
        severity: 'warning',
        icon: 'vibrate',
        title: t('Вимкнено вібрацію нагадувань', 'Reminder vibration is turned off'),
        description: t(
          'Увімкніть вібрацію, щоб відчути нагадування про ліки, навіть якщо телефон лежить у кишені чи сумці.',
          'Enable vibration to feel reminders even when your phone is in a pocket or bag.'
        ),
        actionLabel: t('Увімкнути вібрацію', 'Enable vibration'),
        onAction: onEnableAppSoundAndVibration,
      };
    }

    return null;
  };

  const issue = resolveIssue();
  if (!issue) return null;

  const isCritical = issue.severity === 'critical';

  return (
    <div
      role="alert"
      className={`rounded-2xl border p-4 space-y-3 ${
        isCritical
          ? 'bg-amber-50 border-amber-300/80 text-amber-950'
          : 'bg-slate-50 border-slate-200 text-slate-900'
      }`}
    >
      <div className="flex items-start gap-3">
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
            isCritical
              ? 'bg-amber-100 text-amber-800'
              : 'bg-white border border-slate-200 text-slate-700'
          }`}
        >
          {issue.icon === 'vibrate' ? (
            <VibrateOff className="w-5 h-5" />
          ) : (
            <VolumeX className="w-5 h-5" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold leading-snug">{issue.title}</p>
          <p
            className={`text-xs mt-0.5 leading-relaxed ${
              isCritical ? 'text-amber-900/85' : 'text-slate-600'
            }`}
          >
            {issue.description}
          </p>
        </div>
      </div>

      {(issue.actionLabel || issue.showRefresh) && (
        <div className="flex flex-wrap items-center gap-2">
          {issue.actionLabel && issue.onAction && (
            <button
              type="button"
              onClick={issue.onAction}
              className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold transition inline-flex items-center gap-1.5 active:scale-[0.98] ${
                isCritical
                  ? 'bg-amber-900 text-white hover:bg-amber-950'
                  : 'bg-[#0D7A72] text-white hover:bg-[#0A645D]'
              }`}
            >
              {issue.showRefresh && <Settings className="w-3.5 h-3.5" />}
              <span>{issue.actionLabel}</span>
            </button>
          )}
          {issue.showRefresh && (
            <button
              type="button"
              onClick={onRefreshStatus}
              className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-semibold transition inline-flex items-center gap-1.5 ${
                isCritical
                  ? 'bg-white/90 border border-amber-300 text-amber-950 hover:bg-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{t('Перевірити', 'Check again')}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
