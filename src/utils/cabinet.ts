import {
  CABINET_CATEGORY_LABELS,
  CabinetAudience,
  CabinetCategory,
  CabinetItem,
  MEDICATION_FORMS,
  Medication,
  MedicationForm,
  Profile,
} from '../types/medication';
import {
  isNativeAndroidApp,
  saveNativeBackupFile,
  shareNativeFile,
} from './nativeNotifications';
import {
  addDays,
  diffDays,
  formatDateKey,
  formatDaysUk,
  formatShortDate,
  getTodayKey,
  isMedicationArchived,
  parseDateKey,
} from './schedule';

export type ExpiryMilestoneKind = '3m' | '1m' | '1w' | '1d' | 'expired';

export interface EffectiveExpiryInfo {
  generalExpiryDate: string | null;
  afterOpeningExpiryDate: string | null;
  effectiveExpiryDate: string | null;
  source: 'general' | 'after_opening' | 'both' | null;
  daysLeft: number | null; // negative means expired (e.g. -1 is first day expired)
  isExpired: boolean;
  isExpiringSoon: boolean; // within 90 days
  urgency: 'expired' | 'critical' | 'warning' | 'soon' | 'ok' | 'none';
}

export interface CabinetExpiryMilestone {
  kind: ExpiryMilestoneKind;
  triggerDate: string; // YYYY-MM-DD
  title: string;
  body: string;
  severity: 'danger' | 'warning' | 'info';
}

export interface CabinetStockInfo {
  dailyConsumption: number;
  daysRemaining: number | null; // exact float or null if not linked to active courses
  wholeDaysRemaining: number | null;
  lowStockMilestone: 5 | 3 | 1 | 0 | null;
}

export function addMonthsToDateKey(dateKey: string, months: number): string {
  const d = parseDateKey(dateKey);
  const originalDay = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const lastDayOfTargetMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(originalDay, lastDayOfTargetMonth));
  return formatDateKey(d);
}

export function formatFullDateDot(dateKey: string): string {
  const [y, m, d] = dateKey.split('-');
  if (!y || !m || !d) return dateKey;
  return `${d}.${m}.${y}`;
}

export function getAfterOpeningLabel(item: Pick<CabinetItem, 'afterOpeningValue' | 'afterOpeningUnit'>): string | null {
  if (!item.afterOpeningValue || item.afterOpeningValue <= 0) return null;
  const val = item.afterOpeningValue;
  const unit = item.afterOpeningUnit || 'days';
  if (unit === 'months') {
    const abs = Math.abs(val) % 100;
    const last = abs % 10;
    const word = abs > 10 && abs < 20 ? 'місяців' : last === 1 ? 'місяць' : last >= 2 && last <= 4 ? 'місяці' : 'місяців';
    return `${val} ${word}`;
  }
  return formatDaysUk(val);
}

export function getEffectiveExpiryInfo(
  item: CabinetItem,
  todayKey: string = getTodayKey()
): EffectiveExpiryInfo {
  const generalExpiryDate =
    item.expiryDate && /^\d{4}-\d{2}-\d{2}$/.test(item.expiryDate) ? item.expiryDate : null;

  let afterOpeningExpiryDate: string | null = null;
  if (
    item.openedAt &&
    /^\d{4}-\d{2}-\d{2}$/.test(item.openedAt) &&
    item.afterOpeningValue &&
    item.afterOpeningValue > 0
  ) {
    const unit = item.afterOpeningUnit || 'days';
    afterOpeningExpiryDate =
      unit === 'months'
        ? addMonthsToDateKey(item.openedAt, item.afterOpeningValue)
        : addDays(item.openedAt, item.afterOpeningValue);
  }

  let effectiveExpiryDate: string | null = null;
  let source: EffectiveExpiryInfo['source'] = null;

  if (generalExpiryDate && afterOpeningExpiryDate) {
    if (afterOpeningExpiryDate < generalExpiryDate) {
      effectiveExpiryDate = afterOpeningExpiryDate;
      source = 'after_opening';
    } else if (generalExpiryDate < afterOpeningExpiryDate) {
      effectiveExpiryDate = generalExpiryDate;
      source = 'general';
    } else {
      effectiveExpiryDate = generalExpiryDate;
      source = 'both';
    }
  } else if (afterOpeningExpiryDate) {
    effectiveExpiryDate = afterOpeningExpiryDate;
    source = 'after_opening';
  } else if (generalExpiryDate) {
    effectiveExpiryDate = generalExpiryDate;
    source = 'general';
  }

  if (!effectiveExpiryDate) {
    return {
      generalExpiryDate,
      afterOpeningExpiryDate,
      effectiveExpiryDate: null,
      source: null,
      daysLeft: null,
      isExpired: false,
      isExpiringSoon: false,
      urgency: 'none',
    };
  }

  const daysLeft = diffDays(todayKey, effectiveExpiryDate);
  const isExpired = daysLeft < 0;
  const isExpiringSoon = !isExpired && daysLeft <= 92;

  let urgency: EffectiveExpiryInfo['urgency'] = 'ok';
  if (isExpired) urgency = 'expired';
  else if (daysLeft <= 1) urgency = 'critical';
  else if (daysLeft <= 7) urgency = 'warning';
  else if (daysLeft <= 92) urgency = 'soon';

  return {
    generalExpiryDate,
    afterOpeningExpiryDate,
    effectiveExpiryDate,
    source,
    daysLeft,
    isExpired,
    isExpiringSoon,
    urgency,
  };
}

/**
 * Returns the 5 reminder milestones for a cabinet item based strictly on the earlier expiry date:
 * 3 months before, 1 month before, 1 week before, 1 day before, and 1st day after expiry (disposal).
 */
export function getExpiryMilestones(item: CabinetItem): CabinetExpiryMilestone[] {
  const info = getEffectiveExpiryInfo(item);
  if (!info.effectiveExpiryDate) return [];

  const eff = info.effectiveExpiryDate;
  const datePretty = formatFullDateDot(eff);
  const sourceHint =
    info.source === 'after_opening' ? ' (після розпакування)' : '';

  return [
    {
      kind: '3m',
      triggerDate: addMonthsToDateKey(eff, -3),
      title: `Аптечка: ${item.name} — залишилось 3 місяці`,
      body: `Термін придатності до ${datePretty}${sourceHint}. Перевірте запас заздалегідь.`,
      severity: 'info',
    },
    {
      kind: '1m',
      triggerDate: addMonthsToDateKey(eff, -1),
      title: `Аптечка: ${item.name} — залишився 1 місяць`,
      body: `Термін придатності закінчується ${datePretty}${sourceHint}.`,
      severity: 'warning',
    },
    {
      kind: '1w',
      triggerDate: addDays(eff, -7),
      title: `Аптечка: ${item.name} — залишився 1 тиждень`,
      body: `Термін придатності до ${datePretty}${sourceHint}.`,
      severity: 'warning',
    },
    {
      kind: '1d',
      triggerDate: addDays(eff, -1),
      title: `Аптечка: ${item.name} — залишився 1 день`,
      body: `Завтра (${datePretty}) закінчується термін дії препарату${sourceHint}.`,
      severity: 'danger',
    },
    {
      kind: 'expired',
      triggerDate: addDays(eff, 1),
      title: `Протерміновано: ${item.name}`,
      body: `Термін придатності минув (${datePretty}${sourceHint}). Ці ліки потрібно утилізувати.`,
      severity: 'danger',
    },
  ];
}

export function getCabinetStockInfo(
  item: CabinetItem,
  medications: Medication[],
  todayKey: string = getTodayKey()
): CabinetStockInfo {
  const linkedActive = medications.filter(
    (m) => m.cabinetItemId === item.id && m.active && !isMedicationArchived(m, todayKey)
  );

  let dailyConsumption = 0;
  for (const med of linkedActive) {
    const slots = Math.max(1, med.scheduleTimes.length);
    dailyConsumption += med.dosageAmount * slots;
  }

  if (dailyConsumption <= 0) {
    return {
      dailyConsumption: 0,
      daysRemaining: null,
      wholeDaysRemaining: null,
      lowStockMilestone: null,
    };
  }

  const daysRemaining = item.quantity / dailyConsumption;
  const wholeDaysRemaining = Math.max(0, Math.floor(daysRemaining));

  let lowStockMilestone: CabinetStockInfo['lowStockMilestone'] = null;
  if (item.quantity <= 0) {
    lowStockMilestone = 0;
  } else if (daysRemaining <= 1) {
    lowStockMilestone = 1;
  } else if (daysRemaining <= 3) {
    lowStockMilestone = 3;
  } else if (daysRemaining <= 5) {
    lowStockMilestone = 5;
  }

  return {
    dailyConsumption,
    daysRemaining,
    wholeDaysRemaining,
    lowStockMilestone,
  };
}

export function formatAudienceLabel(
  audience: CabinetAudience,
  profiles: Profile[]
): string {
  if (audience.kind === 'adults') {
    return 'Для дорослих';
  }
  if (audience.kind === 'profile') {
    const found = profiles.find((p) => p.id === audience.profileId);
    return found ? found.name : 'Член родини';
  }
  return CABINET_CATEGORY_LABELS[audience.category] || 'Для всієї родини';
}

export function formatQuantityWithUnit(quantity: number, unit?: string): string {
  const qStr = Number.isInteger(quantity)
    ? String(quantity)
    : String(Math.round(quantity * 100) / 100).replace('.', ',');
  return `${qStr} ${unit?.trim() || 'шт.'}`;
}

export function formatExpiryCountdownLabel(info: EffectiveExpiryInfo): string | null {
  if (!info.effectiveExpiryDate || info.daysLeft === null) return null;
  if (info.isExpired) {
    return 'Протерміновано · Потрібно утилізувати';
  }
  if (info.daysLeft === 0) {
    return 'Останній день придатності';
  }
  if (info.daysLeft === 1) {
    return 'Залишився 1 день';
  }
  if (info.daysLeft <= 14) {
    return `Залишилось ${formatDaysUk(info.daysLeft)}`;
  }
  if (info.daysLeft <= 92) {
    const months = Math.round(info.daysLeft / 30);
    if (months >= 2) return `До ${formatShortDate(info.effectiveExpiryDate)} (~${months} міс.)`;
    return `До ${formatShortDate(info.effectiveExpiryDate)} (${formatDaysUk(info.daysLeft)})`;
  }
  return `Придатний до ${formatFullDateDot(info.effectiveExpiryDate)}`;
}

/**
 * Compresses an uploaded image file so it fits mobile screen nicely and uses minimal storage.
 */
export async function compressCabinetPhoto(file: File, maxDimension = 840): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Не вдалося прочитати фото.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Непідтримуваний формат зображення.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Помилка обробки зображення.'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Formats the cabinet list into a neat, readable text message for Telegram / Viber / WhatsApp.
 */
export function formatCabinetShareText(
  items: CabinetItem[],
  profiles: Profile[],
  filterTitle?: string
): string {
  const header = filterTitle && filterTitle !== 'Усі'
    ? `Аптечка (${filterTitle}) — ${items.length} поз.`
    : `Домашня аптечка — ${items.length} поз.`;

  if (items.length === 0) {
    return `${header}\nСписок порожній.`;
  }

  const lines: string[] = [header, ''];
  items.forEach((item, index) => {
    const expiry = getEffectiveExpiryInfo(item);
    const audience = formatAudienceLabel(item.audience, profiles);
    const parts: string[] = [`${index + 1}. ${item.name}`];
    if (item.purpose.trim()) {
      parts[0] += ` — ${item.purpose.trim()}`;
    }
    const details: string[] = [
      `Кількість: ${formatQuantityWithUnit(item.quantity, item.unit)}`,
      `Для кого: ${audience}`,
    ];
    if (expiry.effectiveExpiryDate) {
      details.push(
        expiry.isExpired
          ? `ПРОТЕРМІНОВАНО (до ${formatFullDateDot(expiry.effectiveExpiryDate)})`
          : `До: ${formatFullDateDot(expiry.effectiveExpiryDate)}`
      );
    }
    if (item.openedAt) {
      details.push(`Розпаковано: ${formatFullDateDot(item.openedAt)}`);
    }
    parts.push(`   ${details.join(' · ')}`);
    if (item.warnings?.trim()) {
      parts.push(`   УВАГА: ${item.warnings.trim()}`);
    }
    if (item.notes?.trim()) {
      parts.push(`   Примітка: ${item.notes.trim()}`);
    }
    lines.push(parts.join('\n'));
  });

  return lines.join('\n');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates an Excel-compatible spreadsheet (.xls) with styled columns, colors for expired/warnings,
 * and UTF-8 encoding so it opens cleanly in Excel, Google Sheets, WPS Office, or any phone viewer.
 */
export function buildCabinetExcelContent(
  items: CabinetItem[],
  profiles: Profile[],
  filterTitle?: string
): string {
  const todayKey = getTodayKey();
  const titleText =
    filterTitle && filterTitle !== 'Усі'
      ? `Домашня аптечка (${filterTitle}) — станом на ${formatFullDateDot(todayKey)}`
      : `Домашня аптечка — станом на ${formatFullDateDot(todayKey)}`;

  const rowsHtml = items
    .map((item, idx) => {
      const expiry = getEffectiveExpiryInfo(item, todayKey);
      const audience = formatAudienceLabel(item.audience, profiles);
      const qty = formatQuantityWithUnit(item.quantity, item.unit);
      const generalExp = expiry.generalExpiryDate
        ? formatFullDateDot(expiry.generalExpiryDate)
        : '—';
      const afterOpenRule = getAfterOpeningLabel(item);
      const openedInfo = item.openedAt
        ? `Розпаковано ${formatFullDateDot(item.openedAt)}${
            expiry.afterOpeningExpiryDate
              ? ` (до ${formatFullDateDot(expiry.afterOpeningExpiryDate)})`
              : ''
          }`
        : afterOpenRule
        ? `Після відкриття: ${afterOpenRule}`
        : '—';
      const effectiveExp = expiry.effectiveExpiryDate
        ? `${formatFullDateDot(expiry.effectiveExpiryDate)}${
            expiry.isExpired ? ' (ПРОТЕРМІНОВАНО)' : ''
          }`
        : '—';

      const expStyle = expiry.isExpired
        ? 'color:#b91c1c;font-weight:bold;background-color:#fee2e2;'
        : expiry.urgency === 'critical' || expiry.urgency === 'warning'
        ? 'color:#b45309;font-weight:bold;background-color:#fef3c7;'
        : '';

      const warnStyle = item.warnings?.trim()
        ? 'color:#b91c1c;font-weight:bold;background-color:#fef2f2;'
        : '';

      return `<tr>
        <td style="border:1px solid #cbd5e1;padding:6px;text-align:center;">${idx + 1}</td>
        <td style="border:1px solid #cbd5e1;padding:6px;font-weight:bold;">${escapeHtml(item.name)}</td>
        <td style="border:1px solid #cbd5e1;padding:6px;">${escapeHtml(item.purpose || '—')}</td>
        <td style="border:1px solid #cbd5e1;padding:6px;text-align:center;font-weight:bold;">${escapeHtml(qty)}</td>
        <td style="border:1px solid #cbd5e1;padding:6px;">${escapeHtml(audience)}</td>
        <td style="border:1px solid #cbd5e1;padding:6px;text-align:center;${expStyle}">${escapeHtml(effectiveExp)}</td>
        <td style="border:1px solid #cbd5e1;padding:6px;">${escapeHtml(generalExp)}</td>
        <td style="border:1px solid #cbd5e1;padding:6px;">${escapeHtml(openedInfo)}</td>
        <td style="border:1px solid #cbd5e1;padding:6px;${warnStyle}">${escapeHtml(item.warnings || '—')}</td>
        <td style="border:1px solid #cbd5e1;padding:6px;">${escapeHtml(item.notes || '—')}</td>
      </tr>`;
    })
    .join('\n');

  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta http-equiv="Content-Type" content="text/html; charset=utf-8" />
<style>
  body { font-family: Arial, sans-serif; font-size: 11pt; }
  table { border-collapse: collapse; width: 100%; }
  th { background-color: #0D7A72; color: #ffffff; font-weight: bold; border: 1px solid #0A645D; padding: 8px; text-align: left; }
</style>
</head>
<body>
  <table>
    <tr>
      <td colspan="10" style="font-size:13pt;font-weight:bold;padding:10px 6px;color:#0D7A72;">${escapeHtml(titleText)}</td>
    </tr>
    <thead>
      <tr>
        <th>№</th>
        <th>Назва препарату</th>
        <th>Призначення</th>
        <th>Кількість</th>
        <th>Для кого</th>
        <th>Дійсний до (раніший)</th>
        <th>Термін на упаковці</th>
        <th>Після розпечатування</th>
        <th>Застереження</th>
        <th>Примітки</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>
</body>
</html>`;
}

export async function shareCabinetExcelFile(
  items: CabinetItem[],
  profiles: Profile[],
  filterTitle?: string
): Promise<{ shared: boolean; filename: string; location?: string }> {
  const excelHtml = buildCabinetExcelContent(items, profiles, filterTitle);
  const filename = `Аптечка-${getTodayKey()}.xls`;
  const title =
    filterTitle && filterTitle !== 'Усі'
      ? `Домашня аптечка (${filterTitle})`
      : 'Домашня аптечка';

  if (isNativeAndroidApp()) {
    const ok = await shareNativeFile({
      title,
      filename,
      content: excelHtml,
      mimeType: 'application/vnd.ms-excel',
    });
    if (ok) {
      return { shared: true, filename };
    }
    const saved = await saveNativeBackupFile(filename, excelHtml, 'application/vnd.ms-excel');
    return { shared: false, filename: saved.filename, location: saved.location };
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([excelHtml], filename, { type: 'application/vnd.ms-excel' });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({ title, files: [file] });
        return { shared: true, filename };
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return { shared: true, filename };
      }
    }
  }

  const blob = new Blob(['\uFEFF', excelHtml], {
    type: 'application/vnd.ms-excel;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return { shared: false, filename, location: 'Завантаження (Downloads)' };
}

// --- Separate Cabinet JSON Export / Import ---

export interface CabinetBackupData {
  version: 1;
  app: 'tabletky-cabinet';
  exportedAt: string;
  items: CabinetItem[];
}

const VALID_FORMS = new Set<string>(Object.keys(MEDICATION_FORMS));
const VALID_CATEGORIES = new Set<CabinetCategory>(['child', 'partner', 'parent', 'family']);

export function sanitizeCabinetItems(rawItems: unknown): CabinetItem[] {
  if (!Array.isArray(rawItems)) return [];
  const result: CabinetItem[] = [];

  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    if (typeof item.name !== 'string' || !item.name.trim()) continue;

    const id =
      typeof item.id === 'string' && item.id.trim()
        ? item.id.trim()
        : `cab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const quantity =
      typeof item.quantity === 'number' && Number.isFinite(item.quantity) && item.quantity >= 0
        ? Math.round(item.quantity * 100) / 100
        : 0;

    let audience: CabinetAudience = { kind: 'adults' };
    if (item.audience && typeof item.audience === 'object') {
      const a = item.audience as Record<string, unknown>;
      if (a.kind === 'profile' && typeof a.profileId === 'string' && a.profileId.trim()) {
        audience = { kind: 'profile', profileId: a.profileId.trim() };
      } else if (
        a.kind === 'category' &&
        typeof a.category === 'string' &&
        VALID_CATEGORIES.has(a.category as CabinetCategory)
      ) {
        audience = { kind: 'category', category: a.category as CabinetCategory };
      } else {
        audience = { kind: 'adults' };
      }
    }

    const form: MedicationForm | undefined =
      typeof item.form === 'string' && VALID_FORMS.has(item.form)
        ? (item.form as MedicationForm)
        : undefined;

    const afterOpeningValue =
      typeof item.afterOpeningValue === 'number' &&
      Number.isFinite(item.afterOpeningValue) &&
      item.afterOpeningValue > 0
        ? Math.round(item.afterOpeningValue)
        : undefined;

    const afterOpeningUnit: 'days' | 'months' | undefined =
      afterOpeningValue
        ? item.afterOpeningUnit === 'months'
          ? 'months'
          : 'days'
        : undefined;

    const photos = Array.isArray(item.photos)
      ? item.photos
          .filter((p): p is string => typeof p === 'string' && p.startsWith('data:image/'))
          .slice(0, 3)
      : [];

    result.push({
      id,
      name: item.name.trim().slice(0, 120),
      purpose: typeof item.purpose === 'string' ? item.purpose.trim().slice(0, 200) : '',
      quantity,
      unit: typeof item.unit === 'string' && item.unit.trim() ? item.unit.trim().slice(0, 30) : 'шт.',
      form,
      customForm:
        form === 'other' && typeof item.customForm === 'string' && item.customForm.trim()
          ? item.customForm.trim().slice(0, 60)
          : undefined,
      expiryDate:
        typeof item.expiryDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.expiryDate)
          ? item.expiryDate
          : undefined,
      afterOpeningValue,
      afterOpeningUnit,
      openedAt:
        afterOpeningValue &&
        typeof item.openedAt === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(item.openedAt)
          ? item.openedAt
          : undefined,
      warnings:
        typeof item.warnings === 'string' && item.warnings.trim()
          ? item.warnings.trim().slice(0, 400)
          : undefined,
      notes:
        typeof item.notes === 'string' && item.notes.trim()
          ? item.notes.trim().slice(0, 500)
          : undefined,
      audience,
      photos,
      createdAt:
        typeof item.createdAt === 'string' && item.createdAt
          ? item.createdAt
          : new Date().toISOString(),
    });
  }

  return result;
}

export function createCabinetBackupPayload(items: CabinetItem[]): CabinetBackupData {
  return {
    version: 1,
    app: 'tabletky-cabinet',
    exportedAt: new Date().toISOString(),
    items,
  };
}

export async function downloadCabinetBackupJSON(
  items: CabinetItem[]
): Promise<{ filename: string; location: string }> {
  const payload = createCabinetBackupPayload(items);
  const json = JSON.stringify(payload, null, 2);
  const filename = `Таблетки-аптечка-${getTodayKey()}.txt`;

  if (isNativeAndroidApp()) {
    return await saveNativeBackupFile(filename, json, 'text/plain');
  }

  const blob = new Blob([json], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return { filename, location: 'Завантаження (Downloads)' };
}

export async function shareCabinetBackupFile(items: CabinetItem[]): Promise<boolean> {
  const payload = createCabinetBackupPayload(items);
  const json = JSON.stringify(payload, null, 2);
  const filename = `Таблетки-аптечка-${getTodayKey()}.txt`;
  const title = `Копія аптечки «Таблетки» (${getTodayKey()})`;

  if (isNativeAndroidApp()) {
    return await shareNativeFile({
      title,
      filename,
      content: json,
      mimeType: 'text/plain',
    });
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([json], filename, { type: 'text/plain' });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({ title, files: [file] });
        return true;
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return true;
    }
  }

  await downloadCabinetBackupJSON(items);
  return true;
}

export function parseAndValidateCabinetJSON(rawText: string): {
  items: CabinetItem[];
  count: number;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Файл пошкоджено або це не коректний JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Невірний формат файлу аптечки.');
  }

  const obj = parsed as Record<string, unknown>;
  const rawList = Array.isArray(obj.items)
    ? obj.items
    : Array.isArray(obj.cabinetItems)
    ? obj.cabinetItems
    : null;

  if (!rawList) {
    throw new Error('У файлі не знайдено списку ліків аптечки.');
  }

  const items = sanitizeCabinetItems(rawList);
  if (items.length === 0) {
    throw new Error('У файлі не знайдено жодного коректного препарату.');
  }

  return {
    items,
    count: items.length,
  };
}
