const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tabletkyDesktop', {
  isElectron: true,
  platform: process.platform,
  getPairingState: () => ipcRenderer.invoke('tabletky:get-pairing-state'),
  getSyncState: () => ipcRenderer.invoke('tabletky:get-sync-state'),
  regeneratePairingToken: () => ipcRenderer.invoke('tabletky:regenerate-pairing-token'),
  setAcceptingPair: (accepting) => ipcRenderer.invoke('tabletky:set-accepting-pair', Boolean(accepting)),
  loadSavedData: () => ipcRenderer.invoke('tabletky:load-data'),
  saveData: (data) => ipcRenderer.invoke('tabletky:save-data', data),
  clearAllData: () => ipcRenderer.invoke('tabletky:clear-data'),
  getAlwaysOnTop: () => ipcRenderer.invoke('tabletky:get-always-on-top'),
  setAlwaysOnTop: (flag) => ipcRenderer.invoke('tabletky:set-always-on-top', Boolean(flag)),
  minimizeWindow: () => ipcRenderer.invoke('tabletky:minimize'),
  hideToTray: () => ipcRenderer.invoke('tabletky:hide-to-tray'),
  setLanguage: (lang) => ipcRenderer.invoke('tabletky:set-language', lang === 'en' ? 'en' : 'uk'),
  showDesktopNotification: (payload) => ipcRenderer.invoke('tabletky:show-notification', payload),
  onPairedData: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('tabletky:paired-data', listener);
    return () => ipcRenderer.removeListener('tabletky:paired-data', listener);
  },
  onNotificationAction: (callback) => {
    const listener = (_event, action) => callback(action);
    ipcRenderer.on('tabletky:notification-action', listener);
    return () => ipcRenderer.removeListener('tabletky:notification-action', listener);
  },
});
