import React, { useState } from 'react';
import { Bell, Users } from 'lucide-react';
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
import { FamilyView } from './FamilyView';
import { NotificationsView } from './NotificationsView';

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
}

type SettingsSection = 'family' | 'notifications';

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
}) => {
  const [section, setSection] = useState<SettingsSection>('family');

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
          Налаштування
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Профілі родини, сповіщення, мелодії та резервні копії.
        </p>
      </div>

      {/* Combined Switcher: Родина | Сповіщення */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-slate-200/70">
        <button
          type="button"
          onClick={() => setSection('family')}
          className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold transition flex items-center justify-center gap-2 whitespace-nowrap ${
            section === 'family'
              ? 'bg-[#0D7A72] text-white shadow-xs'
              : 'text-slate-700 hover:text-slate-900'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Родина</span>
        </button>

        <button
          type="button"
          onClick={() => setSection('notifications')}
          className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold transition flex items-center justify-center gap-2 whitespace-nowrap ${
            section === 'notifications'
              ? 'bg-[#0D7A72] text-white shadow-xs'
              : 'text-slate-700 hover:text-slate-900'
          }`}
        >
          <Bell className="w-4 h-4" />
          <span>Сповіщення</span>
        </button>
      </div>

      {section === 'family' ? (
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
      ) : (
        <NotificationsView
          permission={permission}
          settings={settings}
          deviceSoundStatus={deviceSoundStatus}
          medications={medications}
          profiles={profiles}
          logs={logs}
          cabinetItems={cabinetItems}
          scheduledTestCountdown={scheduledTestCountdown}
          onEnableNotifications={onEnableNotifications}
          onUpdateSettings={onUpdateSettings}
          onOpenDeviceSettings={onOpenDeviceSettings}
          onRefreshSoundStatus={onRefreshSoundStatus}
          onTestNow={onTestNow}
          onTestDelayed={onTestDelayed}
          onImportBackup={onImportBackup}
        />
      )}
    </div>
  );
};
