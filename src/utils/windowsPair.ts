import { tr } from '../i18n';
import { CabinetChangeEvent, CabinetItem, DoseLog } from '../types/medication';
import { AppBackupData, parseAndValidateBackupJSON } from './backup';
import { isNativeAndroidApp, sendNativeLocalLanPair } from './nativeNotifications';
import { getTodayKey, makeDoseKey } from './schedule';

export interface WindowsPairInfo {
  urls: string[];
  token: string;
  deviceName?: string;
}

export interface ParsedWindowsQR extends WindowsPairInfo {
  kind: 'pair' | 'sync';
  embeddedLogs?: Record<string, DoseLog>;
}

export interface PairedWindowsDevice {
  urls: string[];
  syncToken: string;
  deviceName: string;
  pairedAt: string;
  lastSyncedAt?: string;
}

const PAIRED_WINDOWS_STORAGE_KEY = 'vchasno_paired_windows_pc_v1';
export const PAIRED_WINDOWS_EVENT = 'tabletky-paired-pc-changed';

function notifyPairedDeviceChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(PAIRED_WINDOWS_EVENT));
  }
}

export function loadPairedWindowsDevice(): PairedWindowsDevice | null {
  try {
    const raw = localStorage.getItem(PAIRED_WINDOWS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PairedWindowsDevice>;
    if (
      !parsed ||
      !Array.isArray(parsed.urls) ||
      parsed.urls.length === 0 ||
      typeof parsed.syncToken !== 'string' ||
      !parsed.syncToken
    ) {
      return null;
    }
    return {
      urls: parsed.urls.filter((u): u is string => typeof u === 'string' && Boolean(u)),
      syncToken: parsed.syncToken,
      deviceName:
        typeof parsed.deviceName === 'string' && parsed.deviceName
          ? parsed.deviceName
          : tr('Комп’ютер Windows', 'Windows PC'),
      pairedAt:
        typeof parsed.pairedAt === 'string' ? parsed.pairedAt : new Date().toISOString(),
      lastSyncedAt:
        typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : undefined,
    };
  } catch {
    return null;
  }
}

export function savePairedWindowsDevice(device: PairedWindowsDevice): void {
  try {
    localStorage.setItem(PAIRED_WINDOWS_STORAGE_KEY, JSON.stringify(device));
    notifyPairedDeviceChanged();
  } catch {}
}

export function clearPairedWindowsDevice(): void {
  try {
    localStorage.removeItem(PAIRED_WINDOWS_STORAGE_KEY);
    notifyPairedDeviceChanged();
  } catch {}
}

function normalizeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (!u.hostname) return null;
    return `${u.protocol}//${u.host}`;
  } catch {
    return null;
  }
}

export function buildWindowsPairQRString(info: WindowsPairInfo): string {
  const primary = info.urls[0] || '';
  const alts = info.urls.slice(1);
  const params = new URLSearchParams();
  if (primary) params.set('u', primary);
  if (alts.length > 0) params.set('a', alts.join(','));
  params.set('t', info.token);
  if (info.deviceName) params.set('n', info.deviceName.slice(0, 40));
  return `tabletky://pair?${params.toString()}`;
}

export function encodeCompactDoseLogs(
  logs: Record<string, DoseLog>,
  maxChars = 850
): string {
  const today = getTodayKey();
  const entries = Object.values(logs).filter(
    (entry) =>
      entry &&
      entry.medicationId &&
      entry.date &&
      entry.scheduledTime &&
      (entry.status === 'taken' || entry.status === 'skipped')
  );

  // Prioritize today's doses first, then most recently recorded
  entries.sort((a, b) => {
    const aToday = a.date === today ? 1 : 0;
    const bToday = b.date === today ? 1 : 0;
    if (aToday !== bToday) return bToday - aToday;
    const aMs = Date.parse(a.recordedAt || '') || 0;
    const bMs = Date.parse(b.recordedAt || '') || 0;
    return bMs - aMs;
  });

  const parts: string[] = [];
  let totalLen = 0;

  for (const log of entries) {
    const sec = Math.max(0, Math.floor((Date.parse(log.recordedAt || '') || Date.now()) / 1000));
    const statusCode = log.status === 'taken' ? '1' : '0';
    const item = `${encodeURIComponent(log.medicationId)}~${log.date}~${log.scheduledTime}~${statusCode}~${sec}`;
    const nextLen = totalLen + (parts.length > 0 ? 1 : 0) + item.length;
    if (nextLen > maxChars) break;
    parts.push(item);
    totalLen = nextLen;
    if (parts.length >= 16) break;
  }

  return parts.join(';');
}

export function decodeCompactDoseLogs(raw: string): Record<string, DoseLog> {
  const out: Record<string, DoseLog> = {};
  if (!raw || !raw.trim()) return out;

  const chunks = raw.split(';');
  for (const chunk of chunks) {
    const fields = chunk.split('~');
    if (fields.length < 4) continue;
    try {
      const medicationId = decodeURIComponent(fields[0] || '').trim();
      const date = (fields[1] || '').trim();
      const scheduledTime = (fields[2] || '').trim();
      const status = fields[3] === '1' ? 'taken' : fields[3] === '0' ? 'skipped' : null;
      const sec = Number(fields[4] || '0');
      if (!medicationId || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !scheduledTime || !status) {
        continue;
      }
      const recordedAt =
        Number.isFinite(sec) && sec > 0
          ? new Date(sec * 1000).toISOString()
          : new Date().toISOString();
      const doseKey = makeDoseKey(medicationId, date, scheduledTime);
      out[doseKey] = {
        doseKey,
        medicationId,
        date,
        scheduledTime,
        status,
        recordedAt,
      };
    } catch {
      continue;
    }
  }

  return out;
}

export function buildWindowsSyncQRString(
  info: WindowsPairInfo,
  logs: Record<string, DoseLog>
): string {
  const primary = info.urls[0] || '';
  const alts = info.urls.slice(1);
  const params = new URLSearchParams();
  if (primary) params.set('u', primary);
  if (alts.length > 0) params.set('a', alts.join(','));
  params.set('t', info.token);
  if (info.deviceName) params.set('n', info.deviceName.slice(0, 40));
  const compact = encodeCompactDoseLogs(logs);
  if (compact) params.set('d', compact);
  return `tabletky://sync?${params.toString()}`;
}

export function parseWindowsQR(rawText: string): ParsedWindowsQR {
  const text = rawText.trim();
  if (!text) {
    throw new Error(tr('Порожній QR-код.', 'Empty QR code.'));
  }

  // 1. Custom URI scheme: tabletky://pair?... or tabletky://sync?...
  const lower = text.toLowerCase();
  if (lower.startsWith('tabletky://pair') || lower.startsWith('tabletky://sync')) {
    const kind: 'pair' | 'sync' = lower.startsWith('tabletky://sync') ? 'sync' : 'pair';
    const queryIdx = text.indexOf('?');
    if (queryIdx === -1) {
      throw new Error(
        tr('QR-код не містить параметрів підключення.', 'QR code is missing connection parameters.')
      );
    }
    const params = new URLSearchParams(text.slice(queryIdx + 1));
    const token = (params.get('t') || params.get('token') || '').trim();
    const rawPrimary = params.get('u') || params.get('url') || '';
    const rawAlts = (params.get('a') || params.get('alts') || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const urls = Array.from(
      new Set(
        [rawPrimary, ...rawAlts]
          .map(normalizeHttpUrl)
          .filter((u): u is string => Boolean(u))
      )
    );

    const rawDoses = params.get('d') || '';
    const embeddedLogs = rawDoses ? decodeCompactDoseLogs(rawDoses) : undefined;

    if (kind === 'pair' && (urls.length === 0 || !token)) {
      throw new Error(
        tr(
          'У QR-коді відсутня адреса комп’ютера або одноразовий ключ.',
          'QR code is missing PC address or one-time token.'
        )
      );
    }
    if (kind === 'sync' && urls.length === 0 && !embeddedLogs) {
      throw new Error(
        tr(
          'У QR-коді синхронізації немає даних про прийоми.',
          'Sync QR code does not contain dose data.'
        )
      );
    }

    return {
      kind,
      urls,
      token,
      deviceName: params.get('n')?.trim() || undefined,
      embeddedLogs,
    };
  }

  // 2. JSON format fallback
  if (text.startsWith('{')) {
    try {
      const obj = JSON.parse(text) as Record<string, unknown>;
      const rawUrls: string[] = [];
      if (typeof obj.u === 'string') rawUrls.push(obj.u);
      if (typeof obj.url === 'string') rawUrls.push(obj.url);
      if (Array.isArray(obj.urls)) {
        for (const u of obj.urls) {
          if (typeof u === 'string') rawUrls.push(u);
        }
      }
      const urls = Array.from(
        new Set(rawUrls.map(normalizeHttpUrl).filter((u): u is string => Boolean(u)))
      );
      const token =
        typeof obj.t === 'string'
          ? obj.t.trim()
          : typeof obj.token === 'string'
          ? obj.token.trim()
          : '';
      if (urls.length > 0 && token) {
        return {
          kind: 'pair',
          urls,
          token,
          deviceName: typeof obj.deviceName === 'string' ? obj.deviceName.trim() : undefined,
        };
      }
    } catch {
      // Fall through to URL parser
    }
  }

  // 3. Direct HTTP URL fallback: http://192.168.1.42:47890?t=TOKEN
  if (/^https?:\/\//i.test(text)) {
    try {
      const u = new URL(text);
      const token = (u.searchParams.get('t') || u.searchParams.get('token') || '').trim();
      const base = normalizeHttpUrl(text);
      if (base && token) {
        return { kind: 'pair', urls: [base], token };
      }
    } catch {
      // ignore
    }
  }

  throw new Error(
    tr(
      'Це не QR-код віджета «Таблетки» для Windows. Відкрийте віджет на комп’ютері та відскануйте код із нього.',
      'This is not a Tabletky Windows Widget QR code. Open the widget on your PC and scan its QR code.'
    )
  );
}

export function parseWindowsPairQR(rawText: string): WindowsPairInfo {
  const parsed = parseWindowsQR(rawText);
  return {
    urls: parsed.urls,
    token: parsed.token,
    deviceName: parsed.deviceName,
  };
}

interface LanResponse {
  ok: boolean;
  status?: number;
  url?: string;
  deviceName?: string;
  json?: Record<string, unknown>;
  error?: string;
}

async function postToWindowsLan(
  urls: string[],
  path: '/api/pair' | '/api/sync',
  payloadObj: Record<string, unknown>
): Promise<LanResponse> {
  const payloadJson = JSON.stringify(payloadObj);

  if (isNativeAndroidApp()) {
    const res = await sendNativeLocalLanPair(urls, payloadJson, path);
    let parsedJson: Record<string, unknown> | undefined;
    if (res.responseText) {
      try {
        parsedJson = JSON.parse(res.responseText) as Record<string, unknown>;
      } catch {}
    }
    return {
      ok: res.ok,
      status: res.status,
      url: res.url || urls[0],
      deviceName:
        res.deviceName ||
        (typeof parsedJson?.deviceName === 'string' ? parsedJson.deviceName : undefined),
      json: parsedJson,
      error: res.error,
    };
  }

  let lastError = tr(
    'Не вдалося з’єднатися з комп’ютером у локальній мережі.',
    'Could not connect to the PC on the local network.'
  );
  let lastStatus: number | undefined;

  for (const baseUrl of urls) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4500);
    try {
      const response = await fetch(`${baseUrl}${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: payloadJson,
        signal: controller.signal,
      });

      lastStatus = response.status;
      let json: Record<string, unknown> | undefined;
      try {
        json = (await response.json()) as Record<string, unknown>;
      } catch {}

      if (response.ok) {
        const deviceName =
          typeof json?.deviceName === 'string' ? json.deviceName : undefined;
        return {
          ok: true,
          status: response.status,
          url: baseUrl,
          deviceName,
          json,
        };
      }

      if (response.status === 401 || response.status === 403) {
        lastError =
          path === '/api/sync'
            ? tr(
                'Ключ синхронізації застарів або дані на ПК було очищено. Відскануйте QR-код з віджета ще раз.',
                'Sync token expired or PC data was cleared. Scan the widget QR code again.'
              )
            : tr(
                'Ключ QR-коду застарів або віджет уже активовано. Натисніть «Оновити QR» на комп’ютері.',
                'QR token expired or widget is already active. Click "Refresh QR" on your PC.'
              );
        return { ok: false, status: response.status, error: lastError };
      }

      lastError = tr(
        `Комп’ютер повернув помилку (${response.status}).`,
        `PC returned an error (${response.status}).`
      );
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        lastError = tr(
          'Час очікування вийшов. Перевірте, чи телефон і комп’ютер підключені до одного Wi-Fi.',
          'Connection timed out. Make sure your phone and PC are on the same Wi-Fi.'
        );
      } else if (typeof window !== 'undefined' && window.location.protocol === 'https:') {
        lastError = tr(
          'Браузер заблокував локальне підключення з HTTPS-сторінки. Використовуйте Android-додаток або скануйте QR-код синхронізації.',
          'Browser blocked local network access from HTTPS. Use the Android app or scan the sync QR code.'
        );
      }
    } finally {
      window.clearTimeout(timer);
    }
  }

  return { ok: false, status: lastStatus, error: lastError };
}

export async function sendBackupToWindowsWidget(
  pairInfo: WindowsPairInfo,
  backup: AppBackupData
): Promise<{ url: string; deviceName?: string }> {
  const res = await postToWindowsLan(pairInfo.urls, '/api/pair', {
    token: pairInfo.token,
    data: backup,
  });

  if (res.ok && res.url) {
    const deviceName =
      res.deviceName || pairInfo.deviceName || tr('Комп’ютер Windows', 'Windows PC');
    const syncToken =
      typeof res.json?.syncToken === 'string' ? res.json.syncToken : '';
    if (syncToken) {
      const orderedUrls = Array.from(new Set([res.url, ...pairInfo.urls]));
      savePairedWindowsDevice({
        urls: orderedUrls,
        syncToken,
        deviceName,
        pairedAt: new Date().toISOString(),
        lastSyncedAt: new Date().toISOString(),
      });
    }
    return { url: res.url, deviceName };
  }

  throw new Error(
    res.error ||
      tr(
        'Не вдалося підключитися до комп’ютера через Wi-Fi. Переконайтеся, що телефон і ПК в одній мережі Wi-Fi, а Windows Firewall не блокує віджет.',
        'Could not connect to your PC over Wi-Fi. Ensure both devices are on the same Wi-Fi and Windows Firewall allows the widget.'
      )
  );
}

export interface SyncMergeInput {
  addedOrUpdatedCount: number;
  nextLogs: Record<string, DoseLog>;
  nextCabinetItems: CabinetItem[];
  nextCabinetChangelog: CabinetChangeEvent[];
}

export async function syncWithWindowsWidget(params: {
  urls: string[];
  syncToken: string;
  deviceName?: string;
  onMergeRemoteLogs: (remoteLogs: Record<string, DoseLog>) => SyncMergeInput;
  buildBackupSnapshot: (overrides: {
    logs: Record<string, DoseLog>;
    cabinetItems: CabinetItem[];
    cabinetChangelog: CabinetChangeEvent[];
  }) => AppBackupData;
}): Promise<{
  ok: boolean;
  authFailed?: boolean;
  addedOrUpdatedCount: number;
  deviceName: string;
  error?: string;
}> {
  const { urls, syncToken, deviceName, onMergeRemoteLogs, buildBackupSnapshot } = params;

  const pullRes = await postToWindowsLan(urls, '/api/sync', {
    token: syncToken,
    mode: 'pull',
  });

  if (!pullRes.ok || !pullRes.json?.data) {
    const authFailed = pullRes.status === 401 || pullRes.status === 403 || pullRes.status === 404;
    return {
      ok: false,
      authFailed,
      addedOrUpdatedCount: 0,
      deviceName: deviceName || tr('Комп’ютер Windows', 'Windows PC'),
      error:
        pullRes.error ||
        tr(
          'Не вдалося отримати дані з комп’ютера по Wi-Fi.',
          'Could not fetch data from PC over Wi-Fi.'
        ),
    };
  }

  let pcBackup: AppBackupData;
  try {
    pcBackup = parseAndValidateBackupJSON(JSON.stringify(pullRes.json.data)).data;
  } catch {
    return {
      ok: false,
      addedOrUpdatedCount: 0,
      deviceName: pullRes.deviceName || deviceName || tr('Комп’ютер Windows', 'Windows PC'),
      error: tr(
        'Отримано пошкоджені дані синхронізації з комп’ютера.',
        'Received corrupted sync data from PC.'
      ),
    };
  }

  const merged = onMergeRemoteLogs(pcBackup.logs || {});
  const updatedSnapshot = buildBackupSnapshot({
    logs: merged.nextLogs,
    cabinetItems: merged.nextCabinetItems,
    cabinetChangelog: merged.nextCabinetChangelog,
  });

  const activeUrl = pullRes.url || urls[0];
  const orderedUrls = Array.from(new Set([activeUrl, ...urls]));

  const pushRes = await postToWindowsLan(orderedUrls, '/api/sync', {
    token: syncToken,
    mode: 'push',
    data: updatedSnapshot,
  });

  const resolvedName =
    pushRes.deviceName ||
    pullRes.deviceName ||
    deviceName ||
    tr('Комп’ютер Windows', 'Windows PC');
  const existingPaired = loadPairedWindowsDevice();
  savePairedWindowsDevice({
    urls: orderedUrls,
    syncToken,
    deviceName: resolvedName,
    pairedAt: existingPaired?.pairedAt || new Date().toISOString(),
    lastSyncedAt: new Date().toISOString(),
  });

  return {
    ok: true,
    addedOrUpdatedCount: merged.addedOrUpdatedCount,
    deviceName: resolvedName,
  };
}
