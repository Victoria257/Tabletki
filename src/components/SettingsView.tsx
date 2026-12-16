import React, { useState } from 'react';
import { Bell, FileJson, LayoutGrid, Users } from 'lucide-react';
import {
  CabinetItem,
  DoseLog,
  Medication,
  NotificationSettings,
  Profile,
} from '../types/medication';
import { AppBackupData } from '../utils/backup';
import { NativeSoundStatus } from '../utils/nativeNotifications';
import { NotificationPermissionState } from '../utils/notifications';
import { BackupSettingsView } from './BackupSettingsView';
import { FamilyView } from './FamilyView';
import { NotificationsView } from './NotificationsView';
import { WidgetSettingsView } from './WidgetSettingsView';

interface SettingsViewProps {
  profiles: Profile[];
  medications: Medication[];
  logs: Record<string, DoseLog>;
  cabinetItems: CabinetItem[];
  now: Date;
  permission: NotificationPermissionState;
  settings: NotificationSettings;
  deviceSoundStatus: NativeSoundStatus | null;
  scheduledTestCountdown: number | null;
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
  onImportCabinetItems: (items: CabinetItem[], mode: 'merge' | 'replace') => void;
}

type SettingsSection = 'notifications' | 'family' | 'widget' | 'backup';

const SETTINGS_MENU_ITEMS: {
  id: SettingsSection;
  label: string;
  icon: typeof Bell;
}[] = [
  { id: 'notifications', label: 'Сповіщення', icon: Bell },
  { id: 'family', label: 'Родина', icon: Users },
  { id: 'widget', label: 'Віджет', icon: LayoutGrid },
  { id: 'backup', label: 'Дані / Бекап', icon: FileJson },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  profiles,
  medications,
  logs,
  cabinetItems,
  now,
  permission,
  settings,
  deviceSoundStatus,
  scheduledTestCountdown,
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
}) => {
  const [section, setSection] = useState<SettingsSection>('notifications');

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
          Налаштування
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Сповіщення, профілі родини, вигляд віджету та перенесення даних.
        </p>
      </div>

      {/* Structured 4-Section Submenu */}
      <nav
        aria-label="Розділи налаштувань"
        className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1.5 rounded-2xl bg-slate-200/70"
      >
        {SETTINGS_MENU_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`min-h-[44px] px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold transition flex items-center justify-center gap-2 whitespace-nowrap ${
                active
                  ? 'bg-[#0D7A72] text-white shadow-xs'
                  : 'text-slate-700 hover:text-slate-900 hover:bg-white/50'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {section === 'notifications' && (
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

      {section === 'family' && (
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

      {section === 'widget' && (
        <WidgetSettingsView
          settings={settings}
          onUpdateSettings={onUpdateSettings}
        />
      )}

      {section === 'backup' && (
        <BackupSettingsView
          profiles={profiles}
          medications={medications}
          logs={logs}
          cabinetItems={cabinetItems}
          settings={settings}
          onImportBackup={onImportBackup}
          onImportCabinetItems={onImportCabinetItems}
        />
      )}
    </div>
  );
};
