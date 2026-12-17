const {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  Notification,
  screen,
  Tray,
  nativeImage,
} = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const APP_ID = 'ua.tabletky.widget';
const PREFERRED_PAIR_PORT = 47890;
const PREFERRED_UI_PORT = 47891;
const MAX_PAIR_BODY_BYTES = 12 * 1024 * 1024; // 12 MB cap

if (process.platform === 'win32') {
  app.setAppUserModelId(APP_ID);
}

const singleInstanceLock = app.requestSingleInstanceLock();
if (!singleInstanceLock) {
  app.quit();
}

let mainWindow = null;
let tray = null;
let uiServer = null;
let pairServer = null;
let uiPort = PREFERRED_UI_PORT;
let pairPort = PREFERRED_PAIR_PORT;
let alwaysOnTop = true;
let isQuitting = false;
let currentLanguage = 'uk';

let pairingToken = generateToken();
let syncToken = generateToken();
let acceptingPair = true;

function normalizeLanguage(lang) {
  return lang === 'en' ? 'en' : 'uk';
}

function getWidgetWindowTitle() {
  return currentLanguage === 'en' ? 'Tabletky — Widget' : 'Таблетки — Віджет';
}

function applyLanguage(lang) {
  currentLanguage = normalizeLanguage(lang);
  const title = getWidgetWindowTitle();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setTitle(title);
  }
  if (tray) {
    tray.setToolTip(title);
    updateTrayMenu();
  }
  return currentLanguage;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

function generateToken() {
  return crypto.randomBytes(16).toString('hex');
}

function getDataFilePath() {
  return path.join(app.getPath('userData'), 'tabletky-widget-data.json');
}

function getWindowBoundsPath() {
  return path.join(app.getPath('userData'), 'widget-bounds.json');
}

function getSyncTokenPath() {
  return path.join(app.getPath('userData'), 'tabletky-widget-sync.json');
}

function loadSyncTokenFromDisk() {
  try {
    const file = getSyncTokenPath();
    if (!fs.existsSync(file)) return null;
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    return typeof raw?.syncToken === 'string' && raw.syncToken.length >= 16
      ? raw.syncToken
      : null;
  } catch {
    return null;
  }
}

function saveSyncTokenToDisk(token) {
  try {
    const file = getSyncTokenPath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ syncToken: token }), 'utf8');
  } catch {}
}

function deleteSyncTokenFromDisk() {
  try {
    const file = getSyncTokenPath();
    if (fs.existsSync(file)) {
      fs.unlinkSync(file);
    }
  } catch {}
}

function loadSavedDataFromDisk() {
  try {
    const file = getDataFilePath();
    if (!fs.existsSync(file)) return null;
    const raw = fs.readFileSync(file, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.profiles) || !Array.isArray(parsed.medications)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function saveDataToDisk(data) {
  const file = getDataFilePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data), 'utf8');
}

function deleteDataFromDisk() {
  try {
    const file = getDataFilePath();
    if (fs.existsSync(file)) {
      fs.unlinkSync(file);
    }
  } catch {}
}

function isRectVisibleOnAnyDisplay(bounds) {
  try {
    const displays = screen.getAllDisplays();
    return displays.some((d) => {
      const area = d.workArea;
      return (
        bounds.x + 80 > area.x &&
        bounds.x < area.x + area.width - 80 &&
        bounds.y + 80 > area.y &&
        bounds.y < area.y + area.height - 80
      );
    });
  } catch {
    return false;
  }
}

function loadWindowBounds() {
  try {
    const file = getWindowBoundsPath();
    if (!fs.existsSync(file)) return null;
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (typeof raw?.x === 'number' && typeof raw?.y === 'number') {
      const candidate = {
        x: raw.x,
        y: raw.y,
        width: typeof raw.width === 'number' ? Math.max(300, Math.min(1000, raw.width)) : 400,
        height: typeof raw.height === 'number' ? Math.max(360, Math.min(2400, raw.height)) : 560,
      };
      if (isRectVisibleOnAnyDisplay(candidate)) {
        return candidate;
      }
    }
  } catch {}
  return null;
}

function saveWindowBounds(win) {
  if (!win || win.isDestroyed()) return;
  try {
    const bounds = win.getBounds();
    fs.writeFileSync(getWindowBoundsPath(), JSON.stringify(bounds), 'utf8');
  } catch {}
}

function isVirtualInterfaceName(name) {
  return /vEthernet|VirtualBox|VMware|Hyper-V|WSL|Loopback|Tailscale|ZeroTier|Bluetooth/i.test(
    name
  );
}

function isPrivateLanIp(ip) {
  if (ip.startsWith('192.168.')) return 3;
  if (ip.startsWith('10.')) return 2;
  const parts = ip.split('.').map(Number);
  if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return 1;
  return 0;
}

function getLocalLanUrls() {
  const interfaces = os.networkInterfaces();
  const candidates = [];

  for (const [ifaceName, addrs] of Object.entries(interfaces)) {
    if (!addrs) continue;
    const isVirtual = isVirtualInterfaceName(ifaceName);
    const isWifiOrEth = /wi-fi|wlan|wireless|ethernet|бездротов|локальн/i.test(ifaceName);

    for (const addr of addrs) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      const privateScore = isPrivateLanIp(addr.address);
      if (privateScore === 0) continue;

      let score = privateScore * 10;
      if (isWifiOrEth) score += 20;
      if (isVirtual) score -= 50;

      candidates.push({ ip: addr.address, score });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const uniqueIps = Array.from(new Set(candidates.map((c) => c.ip)));
  return uniqueIps.map((ip) => `http://${ip}:${pairPort}`);
}

function getPairingState() {
  const urls = getLocalLanUrls();
  return {
    urls: urls.length > 0 ? urls : [`http://127.0.0.1:${pairPort}`],
    primaryUrl: urls[0] || `http://127.0.0.1:${pairPort}`,
    port: pairPort,
    token: pairingToken,
    deviceName: os.hostname() || 'Windows-PC',
    hasLocalIp: urls.length > 0,
  };
}

function getSyncState() {
  const urls = getLocalLanUrls();
  return {
    urls: urls.length > 0 ? urls : [`http://127.0.0.1:${pairPort}`],
    primaryUrl: urls[0] || `http://127.0.0.1:${pairPort}`,
    port: pairPort,
    token: syncToken,
    deviceName: os.hostname() || 'Windows-PC',
    hasLocalIp: urls.length > 0,
  };
}

function safeTokenEquals(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function startLocalUiServer() {
  return new Promise((resolve) => {
    const webDir = path.resolve(__dirname, 'web');
    const server = http.createServer((req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        let pathname = decodeURIComponent(reqUrl.pathname);
        if (pathname === '/') pathname = '/index.html';

        const targetPath = path.resolve(webDir, '.' + pathname);
        if (!targetPath.startsWith(webDir)) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }

        let fileToServe = targetPath;
        if (!fs.existsSync(fileToServe) || fs.statSync(fileToServe).isDirectory()) {
          fileToServe = path.join(webDir, 'index.html');
        }

        const ext = path.extname(fileToServe).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Cache-Control': 'no-cache',
        });
        fs.createReadStream(fileToServe).pipe(res);
      } catch {
        res.writeHead(500);
        res.end('Internal Error');
      }
    });

    server.on('error', () => {
      server.listen(0, '127.0.0.1', () => {
        uiPort = server.address().port;
        uiServer = server;
        resolve();
      });
    });

    server.listen(PREFERRED_UI_PORT, '127.0.0.1', () => {
      uiPort = server.address().port;
      uiServer = server;
      resolve();
    });
  });
}

function startLanPairingServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      const reqPath = (req.url || '').split('?')[0];

      if (req.method === 'GET' && reqPath === '/api/ping') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(
          JSON.stringify({
            ok: true,
            app: 'tabletky-windows-widget',
            waiting: acceptingPair,
            deviceName: os.hostname() || 'Windows-PC',
          })
        );
        return;
      }

      if (req.method === 'POST' && reqPath === '/api/pair') {
        if (!acceptingPair) {
          res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: false, error: 'Widget already paired' }));
          return;
        }

        let totalBytes = 0;
        const chunks = [];
        let aborted = false;

        req.on('data', (chunk) => {
          totalBytes += chunk.length;
          if (totalBytes > MAX_PAIR_BODY_BYTES) {
            aborted = true;
            res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ ok: false, error: 'Payload too large' }));
            req.destroy();
            return;
          }
          chunks.push(chunk);
        });

        req.on('end', () => {
          if (aborted) return;
          try {
            const rawBody = Buffer.concat(chunks).toString('utf8');
            const parsed = JSON.parse(rawBody);
            if (!parsed || !safeTokenEquals(parsed.token, pairingToken)) {
              res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' });
              res.end(JSON.stringify({ ok: false, error: 'Invalid or expired token' }));
              return;
            }

            const data = parsed.data;
            if (!data || !Array.isArray(data.profiles) || !Array.isArray(data.medications)) {
              res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
              res.end(JSON.stringify({ ok: false, error: 'Invalid backup data' }));
              return;
            }

            saveDataToDisk(data);
            if (data?.notificationSettings?.language) {
              applyLanguage(data.notificationSettings.language);
            }
            acceptingPair = false;
            pairingToken = generateToken();
            syncToken = generateToken();
            saveSyncTokenToDisk(syncToken);

            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send('tabletky:paired-data', data);
              if (!mainWindow.isVisible()) mainWindow.show();
              if (mainWindow.isMinimized()) mainWindow.restore();
              mainWindow.focus();
            }

            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(
              JSON.stringify({
                ok: true,
                deviceName: os.hostname() || 'Windows-PC',
                syncToken,
              })
            );
          } catch {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ ok: false, error: 'Malformed JSON' }));
          }
        });
        return;
      }

      if (req.method === 'POST' && reqPath === '/api/sync') {
        let totalBytes = 0;
        const chunks = [];
        let aborted = false;

        req.on('data', (chunk) => {
          totalBytes += chunk.length;
          if (totalBytes > MAX_PAIR_BODY_BYTES) {
            aborted = true;
            res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ ok: false, error: 'Payload too large' }));
            req.destroy();
            return;
          }
          chunks.push(chunk);
        });

        req.on('end', () => {
          if (aborted) return;
          try {
            const rawBody = Buffer.concat(chunks).toString('utf8');
            const parsed = JSON.parse(rawBody);
            if (!parsed || !safeTokenEquals(parsed.token, syncToken)) {
              res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' });
              res.end(JSON.stringify({ ok: false, error: 'Invalid or expired sync token' }));
              return;
            }

            const mode = parsed.mode === 'push' ? 'push' : 'pull';
            if (mode === 'pull') {
              const current = loadSavedDataFromDisk();
              if (!current) {
                res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
                res.end(JSON.stringify({ ok: false, error: 'No active widget data on PC' }));
                return;
              }
              res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
              res.end(
                JSON.stringify({
                  ok: true,
                  deviceName: os.hostname() || 'Windows-PC',
                  data: current,
                })
              );
              return;
            }

            const data = parsed.data;
            if (!data || !Array.isArray(data.profiles) || !Array.isArray(data.medications)) {
              res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
              res.end(JSON.stringify({ ok: false, error: 'Invalid sync backup data' }));
              return;
            }

            saveDataToDisk(data);
            if (data?.notificationSettings?.language) {
              applyLanguage(data.notificationSettings.language);
            }
            acceptingPair = false;
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send('tabletky:paired-data', data);
            }

            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(
              JSON.stringify({
                ok: true,
                deviceName: os.hostname() || 'Windows-PC',
              })
            );
          } catch {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ ok: false, error: 'Malformed JSON' }));
          }
        });
        return;
      }

      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: 'Not found' }));
    });

    server.on('error', () => {
      server.listen(0, '0.0.0.0', () => {
        pairPort = server.address().port;
        pairServer = server;
        resolve();
      });
    });

    server.listen(PREFERRED_PAIR_PORT, '0.0.0.0', () => {
      pairPort = server.address().port;
      pairServer = server;
      resolve();
    });
  });
}

function resolveIconPath() {
  const localIcon = path.join(__dirname, 'icon.png');
  if (fs.existsSync(localIcon)) return localIcon;
  const webIcon = path.join(__dirname, 'web', 'pwa-192x192.png');
  if (fs.existsSync(webIcon)) return webIcon;
  return null;
}

function updateTrayMenu() {
  if (!tray) return;
  const isEn = currentLanguage === 'en';
  const menu = Menu.buildFromTemplate([
    {
      label: isEn ? 'Show widget' : 'Показати віджет',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    {
      label: isEn ? 'Always on top' : 'Поверх усіх вікон',
      type: 'checkbox',
      checked: alwaysOnTop,
      click: (item) => {
        alwaysOnTop = item.checked;
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.setAlwaysOnTop(alwaysOnTop);
        }
      },
    },
    { type: 'separator' },
    {
      label: isEn ? 'Quit' : 'Закрити програму',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

function createWindow() {
  const savedBounds = loadWindowBounds();
  const iconPath = resolveIconPath();

  let defaultX;
  let defaultY;
  if (!savedBounds) {
    try {
      const workArea = screen.getPrimaryDisplay().workArea;
      defaultX = Math.max(workArea.x + 16, workArea.x + workArea.width - 420);
      defaultY = Math.max(workArea.y + 16, workArea.y + 24);
    } catch {}
  }

  mainWindow = new BrowserWindow({
    width: savedBounds?.width || 400,
    height: savedBounds?.height || 560,
    x: savedBounds ? savedBounds.x : defaultX,
    y: savedBounds ? savedBounds.y : defaultY,
    minWidth: 300,
    minHeight: 360,
    maxWidth: 1000,
    frame: false,
    show: true,
    resizable: true,
    alwaysOnTop,
    backgroundColor: '#F6FAF9',
    icon: iconPath || undefined,
    title: getWidgetWindowTitle(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  mainWindow.loadURL(`http://127.0.0.1:${uiPort}/?mode=desktop-widget`);

  mainWindow.on('move', () => saveWindowBounds(mainWindow));
  mainWindow.on('resize', () => saveWindowBounds(mainWindow));
  mainWindow.on('close', (event) => {
    if (!isQuitting && tray) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  if (iconPath) {
    try {
      const img = nativeImage.createFromPath(iconPath);
      if (!img.isEmpty()) {
        tray = new Tray(img.resize({ width: 16, height: 16 }));
        tray.setToolTip(getWidgetWindowTitle());
        tray.on('click', () => {
          if (!mainWindow) return;
          if (mainWindow.isVisible()) {
            mainWindow.focus();
          } else {
            mainWindow.show();
            mainWindow.focus();
          }
        });
        updateTrayMenu();
      }
    } catch {
      tray = null;
    }
  }
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (!mainWindow.isVisible()) mainWindow.show();
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.on('window-all-closed', () => {
  if (!tray) {
    app.quit();
  }
});

app.whenReady()
  .then(async () => {
    const existing = loadSavedDataFromDisk();
    acceptingPair = !existing;
    if (existing) {
      if (existing?.notificationSettings?.language) {
        currentLanguage = normalizeLanguage(existing.notificationSettings.language);
      }
      const storedSync = loadSyncTokenFromDisk();
      if (storedSync) {
        syncToken = storedSync;
      } else {
        syncToken = generateToken();
        saveSyncTokenToDisk(syncToken);
      }
    }

    await startLocalUiServer();
    await startLanPairingServer();
    createWindow();

    ipcMain.handle('tabletky:get-pairing-state', () => getPairingState());

    ipcMain.handle('tabletky:get-sync-state', () => getSyncState());

    ipcMain.handle('tabletky:regenerate-pairing-token', () => {
      pairingToken = generateToken();
      return getPairingState();
    });

    ipcMain.handle('tabletky:set-accepting-pair', (_event, accepting) => {
      acceptingPair = Boolean(accepting);
      if (acceptingPair) {
        pairingToken = generateToken();
      }
      return getPairingState();
    });

    ipcMain.handle('tabletky:load-data', () => loadSavedDataFromDisk());

    ipcMain.handle('tabletky:save-data', (_event, data) => {
      if (data && Array.isArray(data.profiles) && Array.isArray(data.medications)) {
        saveDataToDisk(data);
        if (data?.notificationSettings?.language) {
          applyLanguage(data.notificationSettings.language);
        }
        return true;
      }
      return false;
    });

    ipcMain.handle('tabletky:set-language', (_event, lang) => applyLanguage(lang));

    ipcMain.handle('tabletky:clear-data', async () => {
      deleteDataFromDisk();
      deleteSyncTokenFromDisk();
      if (mainWindow && !mainWindow.isDestroyed()) {
        try {
          await mainWindow.webContents.session.clearStorageData({
            storages: ['localstorage', 'indexdb', 'cachestorage'],
          });
        } catch {}
      }
      acceptingPair = true;
      pairingToken = generateToken();
      syncToken = generateToken();
      return getPairingState();
    });

    ipcMain.handle('tabletky:get-always-on-top', () => alwaysOnTop);

    ipcMain.handle('tabletky:set-always-on-top', (_event, flag) => {
      alwaysOnTop = Boolean(flag);
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setAlwaysOnTop(alwaysOnTop);
      }
      updateTrayMenu();
      return alwaysOnTop;
    });

    ipcMain.handle('tabletky:minimize', () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.minimize();
      }
    });

    ipcMain.handle('tabletky:hide-to-tray', () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (tray) {
          mainWindow.hide();
        } else {
          mainWindow.minimize();
        }
      }
    });

    ipcMain.handle('tabletky:show-notification', (_event, payload) => {
      if (!Notification.isSupported()) return false;
      const isEn = currentLanguage === 'en';
      const iconPath = resolveIconPath();
      const opts = {
        title: String(payload?.title || (isEn ? 'Time to take medication' : 'Час прийому ліків')),
        body: String(payload?.body || ''),
        icon: iconPath || undefined,
        silent: false,
      };
      if (process.platform === 'darwin') {
        opts.actions = [
          { type: 'button', text: isEn ? 'Taken' : 'Прийнято' },
          { type: 'button', text: isEn ? '+10 min' : '+10 хв' },
        ];
      }
      const notif = new Notification(opts);

      notif.on('click', () => {
        if (mainWindow) {
          if (!mainWindow.isVisible()) mainWindow.show();
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.focus();
        }
      });

      notif.on('action', (_ev, index) => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        const actionType = index === 0 ? 'taken' : 'snooze_10';
        mainWindow.webContents.send('tabletky:notification-action', {
          action: actionType,
          doseKey: String(payload?.doseKey || ''),
          medicationId: String(payload?.medicationId || ''),
          date: String(payload?.date || ''),
          scheduledTime: String(payload?.scheduledTime || ''),
        });
      });

      notif.show();
      return true;
    });
  })
  .catch((err) => {
    try {
      dialog.showErrorBox(
        currentLanguage === 'en' ? 'Tabletky — Startup Error' : 'Таблетки — помилка запуску',
        err instanceof Error ? err.message : String(err)
      );
    } catch {}
    app.quit();
  });

app.on('before-quit', () => {
  isQuitting = true;
  try {
    if (uiServer) uiServer.close();
    if (pairServer) pairServer.close();
  } catch {}
});
