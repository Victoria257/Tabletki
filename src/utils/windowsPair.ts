import { AppBackupData } from './backup';
import { isNativeAndroidApp, sendNativeLocalLanPair } from './nativeNotifications';

export interface WindowsPairInfo {
  urls: string[];
  token: string;
  deviceName?: string;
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

export function parseWindowsPairQR(rawText: string): WindowsPairInfo {
  const text = rawText.trim();
  if (!text) {
    throw new Error('Порожній QR-код.');
  }

  // 1. Custom URI scheme: tabletky://pair?u=http://192.168.1.10:47890&a=...&t=...&n=...
  if (text.toLowerCase().startsWith('tabletky://')) {
    const queryIdx = text.indexOf('?');
    if (queryIdx === -1) {
      throw new Error('QR-код не містить параметрів підключення.');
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

    if (urls.length === 0 || !token) {
      throw new Error('У QR-коді відсутня адреса комп’ютера або одноразовий ключ.');
    }

    return {
      urls,
      token,
      deviceName: params.get('n')?.trim() || undefined,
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
        return { urls: [base], token };
      }
    } catch {
      // ignore
    }
  }

  throw new Error(
    'Це не QR-код віджета «Таблетки» для Windows. Відкрийте віджет на комп’ютері та відскануйте код із нього.'
  );
}

export async function sendBackupToWindowsWidget(
  pairInfo: WindowsPairInfo,
  backup: AppBackupData
): Promise<{ url: string; deviceName?: string }> {
  const payloadObj = {
    token: pairInfo.token,
    data: backup,
  };
  const payloadJson = JSON.stringify(payloadObj);

  // On Android Capacitor, use native Java HttpURLConnection so HTTPS WebView never blocks http://192.168.x.x LAN transfer
  if (isNativeAndroidApp()) {
    const res = await sendNativeLocalLanPair(pairInfo.urls, payloadJson);
    if (res.ok) {
      return {
        url: res.url || pairInfo.urls[0],
        deviceName: res.deviceName || pairInfo.deviceName,
      };
    }
    throw new Error(
      res.error ||
        'Не вдалося підключитися до комп’ютера через Wi-Fi. Переконайтеся, що телефон і ПК в одній мережі Wi-Fi, а Windows Firewall не блокує віджет.'
    );
  }

  let lastError = 'Не вдалося з’єднатися з комп’ютером у локальній мережі.';

  for (const baseUrl of pairInfo.urls) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4500);
    try {
      const response = await fetch(`${baseUrl}/api/pair`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: payloadJson,
        signal: controller.signal,
      });

      if (response.ok) {
        let deviceName = pairInfo.deviceName;
        try {
          const json = (await response.json()) as { deviceName?: string; ok?: boolean };
          if (json?.deviceName) deviceName = json.deviceName;
        } catch {}
        return { url: baseUrl, deviceName };
      }

      if (response.status === 401 || response.status === 403) {
        lastError =
          'Ключ QR-коду застарів або віджет уже активовано. Натисніть «Оновити QR» на комп’ютері.';
      } else {
        lastError = `Комп’ютер повернув помилку (${response.status}).`;
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        lastError =
          'Час очікування вийшов. Перевірте, чи телефон і комп’ютер підключені до одного Wi-Fi.';
      } else if (typeof window !== 'undefined' && window.location.protocol === 'https:') {
        lastError =
          'Браузер заблокував локальне підключення з HTTPS-сторінки. Використовуйте Android-додаток або встановіть віджет через файл копії.';
      }
    } finally {
      window.clearTimeout(timer);
    }
  }

  throw new Error(lastError);
}
