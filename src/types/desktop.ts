import { AppBackupData } from '../utils/backup';

export interface DesktopPairingState {
  urls: string[];
  primaryUrl: string;
  port: number;
  token: string;
  deviceName: string;
  hasLocalIp: boolean;
}

export interface DesktopNotificationAction {
  action: 'taken' | 'snooze_10' | 'focus';
  doseKey: string;
  medicationId: string;
  date: string;
  scheduledTime: string;
}

export interface TabletkyDesktopBridge {
  isElectron: true;
  platform: string;
  getPairingState: () => Promise<DesktopPairingState>;
  getSyncState: () => Promise<DesktopPairingState>;
  regeneratePairingToken: () => Promise<DesktopPairingState>;
  setAcceptingPair: (accepting: boolean) => Promise<DesktopPairingState>;
  loadSavedData: () => Promise<AppBackupData | null>;
  saveData: (data: AppBackupData) => Promise<boolean>;
  clearAllData: () => Promise<DesktopPairingState>;
  getAlwaysOnTop: () => Promise<boolean>;
  setAlwaysOnTop: (flag: boolean) => Promise<boolean>;
  setLanguage?: (lang: 'uk' | 'en') => Promise<'uk' | 'en'>;
  minimizeWindow: () => Promise<void>;
  hideToTray: () => Promise<void>;
  showDesktopNotification: (payload: {
    title: string;
    body: string;
    doseKey: string;
    medicationId: string;
    date: string;
    scheduledTime: string;
  }) => Promise<boolean>;
  onPairedData: (callback: (data: AppBackupData) => void) => () => void;
  onNotificationAction: (callback: (action: DesktopNotificationAction) => void) => () => void;
}

declare global {
  interface Window {
    tabletkyDesktop?: TabletkyDesktopBridge;
  }
}
