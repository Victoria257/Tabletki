import React, { useEffect, useState } from 'react';
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  FileJson,
  FileSpreadsheet,
  Languages,
  LayoutGrid,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { BACK_PRIORITY, useBackHandler } from '../hooks/useBackHandler';
import { useI18n } from '../i18n';
import {
  CabinetChangeEvent,
  CabinetItem,
  DoseLog,
  Medication,
  NotificationSettings,
  Profile,
} from '../types/medication';
import { AppBackupData } from '../utils/backup';
import { NativeSoundStatus } from '../utils/nativeNotifications';
import { NotificationPermissionState } from '../utils/notifications';
import { PairedWindowsDevice } from '../utils/windowsPair';
import { BackupSettingsView } from './BackupSettingsView';
import { FamilyView } from './FamilyView';
import { MedicationReportView } from './MedicationReportView';
import { NotificationsView } from './NotificationsView';
import { OtherSettingsView } from './OtherSettingsView';
import { WidgetSettingsView } from './WidgetSettingsView';

interface SettingsViewProps {
  profiles: Profile[];
  medications: Medication[];
  logs: Record<string, DoseLog>;
  cabinetItems: CabinetItem[];
  cabinetChangelog: CabinetChangeEvent[];
  now: Date;
  permission: NotificationPermissionState;
  settings: NotificationSettings;
  deviceSoundStatus: NativeSoundStatus | null;
  scheduledTestCountdown: number | null;
  resetSignal?: number;
  onAddProfile: () => void;
  onEditProfile: (profile: Profile) => void;
  onDeleteProfile: (id: string) => void;
  onAddMedicationForProfile: (profileId: string) => void;
  onOpenScheduleForProfile: (profileId: string) => void;
  onEnableNotifications: () => void;
  onUpdateSettings: (updates: Partial<NotificationSettings>) => void;
  onOpenDeviceSettings: (target: 'sound' | 'notifications' | 'channel') => void;
  onRefreshSoundStatus: () => void;
  onTestNow: () => void;
  onTestDelayed: () => void;
  onImportBackup: (backup: AppBackupData) => void;
  onImportCabinetItems: (
    items: CabinetItem[],
    mode: 'merge' | 'replace',
    changelog?: CabinetChangeEvent[]
  ) => void;
  onApplyCabinetSmartMerge: (
    mergedItems: CabinetItem[],
    mergedChangelog: CabinetChangeEvent[]
  ) => void;
  pairedWindowsDevice: PairedWindowsDevice | null;
  winSyncBusy: boolean;
  winSyncBanner: { ok: boolean; text: string } | null;
  onOpenWinPairModal: (mode: 'pair' | 'sync', hint?: string | null) => void;
  onSyncWindowsDoses: () => void;
  onClearPairedWindowsDevice: () => void;
  onDismissWinSyncBanner: () => void;
}

type SettingsSection = 'notifications' | 'family' | 'widget' | 'report' | 'backup' | 'other';

const SECTION_META: Record<
  SettingsSection,
  {
    titleUk: string;
    titleEn: string;
    icon: typeof Bell;
  }
> = {
  notifications: { titleUk: 'Сповіщення', titleEn: 'Notifications', icon: Bell },
  family: { titleUk: 'Родина', titleEn: 'Family', icon: Users },
  widget: { titleUk: 'Віджет', titleEn: 'Widget', icon: LayoutGrid },
  report: { titleUk: 'Звіт про ліки', titleEn: 'Medication report', icon: FileSpreadsheet },
  backup: { titleUk: 'Дані / Бекап', titleEn: 'Data & Backup', icon: FileJson },
  other: { titleUk: 'Інші налаштування', titleEn: 'Other settings', icon: SlidersHorizontal },
};

export const SettingsView: React.FC<SettingsViewProps> = ({
  profiles,
  medications,
  logs,
  cabinetItems,
  cabinetChangelog,
  now,
  permission,
  settings,
  deviceSoundStatus,
  scheduledTestCountdown,
  resetSignal = 0,
  onAddProfile,
  onEditProfile,
  onDeleteProfile,
  onAddMedicationForProfile,
  onOpenScheduleForProfile,
  onEnableNotifications,
  onUpdateSettings,
  onOpenDeviceSettings,
  onRefreshSoundStatus,
  onTestNow,
  onTestDelayed,
  onImportBackup,
  onImportCabinetItems,
  onApplyCabinetSmartMerge,
  pairedWindowsDevice,
  winSyncBusy,
  winSyncBanner,
  onOpenWinPairModal,
  onSyncWindowsDoses,
  onClearPairedWindowsDevice,
  onDismissWinSyncBanner,
}) => {
  const { lang, isEn, t } = useI18n();
  const [activeSection, setActiveSection] = useState<SettingsSection | null>(null);

  useEffect(() => {
    setActiveSection(null);
  }, [resetSignal]);

  const openSection = (section: SettingsSection) => {
    setActiveSection(section);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const closeSection = () => {
    setActiveSection(null);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  useBackHandler(activeSection !== null, closeSection, BACK_PRIORITY.SECTION);

  const widgetPercent = Math.round((settings.widgetFontScale ?? 1) * 100);
  const activeCabinetCount = cabinetItems.filter((item) => !item.disposedAt).length;

  const listItems: {
    id: SettingsSection;
    title: string;
    subtitle: string;
    icon: typeof Bell;
  }[] = [
    {
      id: 'notifications',
      title: t('Сповіщення', 'Notifications'),
      subtitle: settings.enabled
        ? t(
            'Нагадування увімкнено · звук, мелодія та вібрація',
            'Reminders enabled · sound, melody & vibration'
          )
        : t(
            'Нагадування вимкнено · налаштувати звук і дозволи',
            'Reminders off · configure sound & permissions'
          ),
      icon: Bell,
    },
    {
      id: 'family',
      title: t('Родина', 'Family'),
      subtitle: isEn
        ? `Profiles: ${profiles.length} · photos & separate schedules`
        : `Профілів: ${profiles.length} · фото та окремі розклади`,
      icon: Users,
    },
    {
      id: 'widget',
      title: t('Віджет', 'Widget'),
      subtitle: isEn
        ? `Widget font: ${widgetPercent}% · Android & Windows PC`
        : `Шрифт віджету: ${widgetPercent}% · Android та Windows ПК`,
      icon: LayoutGrid,
    },
    {
      id: 'report',
      title: t('Звіт про ліки', 'Medication report'),
      subtitle: t(
        'Вибірка за датами для лікаря у форматі PDF або Excel',
        'Date range report for your doctor in PDF or Excel'
      ),
      icon: FileSpreadsheet,
    },
    {
      id: 'backup',
      title: t('Дані / Бекап', 'Data & Backup'),
      subtitle: isEn
        ? `Shared cabinet (${activeCabinetCount}), Excel & backups`
        : `Спільна аптечка (${activeCabinetCount}), Excel та резервні копії`,
      icon: FileJson,
    },
    {
      id: 'other',
      title: t('Інші налаштування', 'Other settings'),
      subtitle: isEn
        ? `App font: ${settings.largeFont ? 'large' : 'standard'} · language & privacy`
        : `Шрифт у додатку: ${settings.largeFont ? 'великий' : 'звичайний'} · мова та приватність`,
      icon: SlidersHorizontal,
    },
  ];

  // Root Settings List Page
  if (activeSection === null) {
    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            {t('Налаштування', 'Settings')}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {t(
              'Оберіть потрібний розділ для керування додатком.',
              'Choose a section to manage the app.'
            )}
          </p>
        </div>

        {/* Quick Language Switcher */}
        <div className="rounded-2xl bg-white border border-slate-200/80 px-4 py-3.5 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center shrink-0">
              <Languages className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 leading-snug">
                {t('Мова додатку та віджетів', 'App & widgets language')}
              </p>
              <p className="text-xs text-slate-500 leading-snug">
                {t('Українська / English', 'Ukrainian / English')}
              </p>
            </div>
          </div>

          <div
            role="radiogroup"
            aria-label={t('Мова інтерфейсу', 'Interface language')}
            className="inline-grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 shrink-0"
          >
            <button
              type="button"
              role="radio"
              aria-checked={lang === 'uk'}
              onClick={() => onUpdateSettings({ language: 'uk' })}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                lang === 'uk'
                  ? 'bg-[#0D7A72] text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Українська
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={lang === 'en'}
              onClick={() => onUpdateSettings({ language: 'en' })}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                lang === 'en'
                  ? 'bg-[#0D7A72] text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              English
            </button>
          </div>
        </div>

        <nav
          aria-label={t('Список розділів налаштувань', 'Settings sections')}
          className="rounded-2xl bg-white border border-slate-200/80 divide-y divide-slate-100 overflow-hidden shadow-xs"
        >
          {listItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => openSection(item.id)}
                className="w-full min-h-[72px] px-4 py-3.5 flex items-center gap-3.5 text-left hover:bg-slate-50/90 active:bg-slate-100/80 transition"
              >
                <div className="w-11 h-11 rounded-xl bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[15px] font-bold text-slate-900 leading-snug">
                    {item.title}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 leading-snug truncate">
                    {item.subtitle}
                  </p>
                </div>
                <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
              </button>
            );
          })}
        </nav>
      </div>
    );
  }

  // Detail Section View with Back Header
  const currentMeta = SECTION_META[activeSection];
  const CurrentIcon = currentMeta.icon;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={closeSection}
          className="min-h-[42px] px-3 py-2 -ml-1 rounded-xl bg-white border border-slate-200/90 text-slate-700 hover:bg-slate-50 hover:text-slate-900 active:scale-[0.98] transition inline-flex items-center gap-1.5 text-sm font-semibold shadow-2xs shrink-0 whitespace-nowrap"
        >
          <ChevronLeft className="w-4 h-4 shrink-0" />
          <span>{t('Налаштування', 'Settings')}</span>
        </button>

        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center shrink-0">
            <CurrentIcon className="w-4 h-4" />
          </div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 truncate">
            {isEn ? currentMeta.titleEn : currentMeta.titleUk}
          </h1>
        </div>
      </div>

      {activeSection === 'notifications' && (
        <NotificationsView
          permission={permission}
          settings={settings}
          deviceSoundStatus={deviceSoundStatus}
          scheduledTestCountdown={scheduledTestCountdown}
          onEnableNotifications={onEnableNotifications}
          onUpdateSettings={onUpdateSettings}
          onOpenDeviceSettings={onOpenDeviceSettings}
          onRefreshSoundStatus={onRefreshSoundStatus}
          onTestNow={onTestNow}
          onTestDelayed={onTestDelayed}
        />
      )}

      {activeSection === 'family' && (
        <FamilyView
          profiles={profiles}
          medications={medications}
          logs={logs}
          now={now}
          onAddProfile={onAddProfile}
          onEditProfile={onEditProfile}
          onDeleteProfile={onDeleteProfile}
          onAddMedicationForProfile={onAddMedicationForProfile}
          onOpenScheduleForProfile={onOpenScheduleForProfile}
        />
      )}

      {activeSection === 'widget' && (
        <WidgetSettingsView
          profiles={profiles}
          medications={medications}
          logs={logs}
          cabinetItems={cabinetItems}
          cabinetChangelog={cabinetChangelog}
          settings={settings}
          pairedWindowsDevice={pairedWindowsDevice}
          winSyncBusy={winSyncBusy}
          winSyncBanner={winSyncBanner}
          onUpdateSettings={onUpdateSettings}
          onOpenWinPairModal={onOpenWinPairModal}
          onSyncWindowsDoses={onSyncWindowsDoses}
          onClearPairedWindowsDevice={onClearPairedWindowsDevice}
          onDismissWinSyncBanner={onDismissWinSyncBanner}
        />
      )}

      {activeSection === 'report' && (
        <MedicationReportView
          profiles={profiles}
          medications={medications}
          logs={logs}
          now={now}
        />
      )}

      {activeSection === 'backup' && (
        <BackupSettingsView
          profiles={profiles}
          medications={medications}
          logs={logs}
          cabinetItems={cabinetItems}
          cabinetChangelog={cabinetChangelog}
          settings={settings}
          onImportBackup={onImportBackup}
          onImportCabinetItems={onImportCabinetItems}
          onApplyCabinetSmartMerge={onApplyCabinetSmartMerge}
        />
      )}

      {activeSection === 'other' && (
        <OtherSettingsView
          settings={settings}
          onUpdateSettings={onUpdateSettings}
        />
      )}
    </div>
  );
};
