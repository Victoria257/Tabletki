import React, { useEffect, useState } from 'react';
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  FileJson,
  FileSpreadsheet,
  LayoutGrid,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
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
    title: string;
    icon: typeof Bell;
  }
> = {
  notifications: { title: 'Сповіщення', icon: Bell },
  family: { title: 'Родина', icon: Users },
  widget: { title: 'Віджет', icon: LayoutGrid },
  report: { title: 'Звіт про ліки', icon: FileSpreadsheet },
  backup: { title: 'Дані / Бекап', icon: FileJson },
  other: { title: 'Інші налаштування', icon: SlidersHorizontal },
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
      title: 'Сповіщення',
      subtitle: settings.enabled
        ? 'Нагадування увімкнено · звук, мелодія та вібрація'
        : 'Нагадування вимкнено · налаштувати звук і дозволи',
      icon: Bell,
    },
    {
      id: 'family',
      title: 'Родина',
      subtitle: `Профілів: ${profiles.length} · фото та окремі розклади`,
      icon: Users,
    },
    {
      id: 'widget',
      title: 'Віджет',
      subtitle: `Шрифт віджету: ${widgetPercent}% та передогляд на екрані`,
      icon: LayoutGrid,
    },
    {
      id: 'report',
      title: 'Звіт про ліки',
      subtitle: 'Вибірка за датами для лікаря у форматі PDF або Excel',
      icon: FileSpreadsheet,
    },
    {
      id: 'backup',
      title: 'Дані / Бекап',
      subtitle: `Спільна аптечка (${activeCabinetCount}), Excel та резервні копії`,
      icon: FileJson,
    },
    {
      id: 'other',
      title: 'Інші налаштування',
      subtitle: `Шрифт у додатку: ${settings.largeFont ? 'великий' : 'звичайний'} · приватність та інтерфейс`,
      icon: SlidersHorizontal,
    },
  ];

  // Root Settings List Page
  if (activeSection === null) {
    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Налаштування
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Оберіть потрібний розділ для керування додатком.
          </p>
        </div>

        <nav
          aria-label="Список розділів налаштувань"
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
          onClick={() => setActiveSection(null)}
          className="min-h-[42px] px-3 py-2 -ml-1 rounded-xl bg-white border border-slate-200/90 text-slate-700 hover:bg-slate-50 hover:text-slate-900 active:scale-[0.98] transition inline-flex items-center gap-1.5 text-sm font-semibold shadow-2xs shrink-0"
        >
          <ChevronLeft className="w-4 h-4 shrink-0" />
          <span>Налаштування</span>
        </button>

        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center shrink-0">
            <CurrentIcon className="w-4 h-4" />
          </div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 truncate">
            {currentMeta.title}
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
