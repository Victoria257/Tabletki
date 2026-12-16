import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BriefcaseMedical,
  CheckCircle2,
  Download,
  FileJson,
  Info,
  Share2,
  Smartphone,
  Upload,
  X,
} from 'lucide-react';
import {
  CabinetItem,
  DoseLog,
  Medication,
  NotificationSettings,
  Profile,
} from '../types/medication';
import {
  AppBackupData,
  createBackupPayload,
  downloadBackupJSON,
  parseAndValidateBackupJSON,
  ParsedBackupResult,
  shareBackupFile,
} from '../utils/backup';
import {
  parseAndValidateCabinetJSON,
  shareCabinetBackupFile,
  shareCabinetExcelFile,
} from '../utils/cabinet';
import { isNativeAndroidApp } from '../utils/nativeNotifications';
import { PWAInstallButton } from './PWAInstallButton';

interface BackupSettingsViewProps {
  profiles: Profile[];
  medications: Medication[];
  logs: Record<string, DoseLog>;
  cabinetItems: CabinetItem[];
  settings: NotificationSettings;
  onImportBackup: (backup: AppBackupData) => void;
  onImportCabinetItems: (items: CabinetItem[], mode: 'merge' | 'replace') => void;
}

export const BackupSettingsView: React.FC<BackupSettingsViewProps> = ({
  profiles,
  medications,
  logs,
  cabinetItems,
  settings,
  onImportBackup,
  onImportCabinetItems,
}) => {
  const fullFileInputRef = useRef<HTMLInputElement | null>(null);
  const cabinetFileInputRef = useRef<HTMLInputElement | null>(null);

  // Full backup state
  const [pendingImport, setPendingImport] = useState<ParsedBackupResult | null>(null);
  const [backupMessage, setBackupMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Cabinet export/import state
  const [showCabinetImportInfo, setShowCabinetImportInfo] = useState(false);
  const [pendingCabinetImport, setPendingCabinetImport] = useState<{
    items: CabinetItem[];
    count: number;
  } | null>(null);
  const [cabinetMessage, setCabinetMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const activeCabinetItems = useMemo(
    () => cabinetItems.filter((item) => !item.disposedAt),
    [cabinetItems]
  );

  // Full app backup handlers
  const handleExportJSON = async () => {
    setBackupMessage(null);
    const payload = createBackupPayload({
      profiles,
      medications,
      logs,
      cabinetItems,
      notificationSettings: settings,
    });
    try {
      const saved = await downloadBackupJSON(payload);
      setBackupMessage({
        type: 'success',
        text: `Файл «${saved.filename}» збережено в папку «${saved.location}».`,
      });
    } catch (err) {
      setBackupMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Не вдалося зберегти файл резервної копії. Спробуйте ще раз.',
      });
    }
  };

  const handleShareBackup = async () => {
    setBackupMessage(null);
    const payload = createBackupPayload({
      profiles,
      medications,
      logs,
      cabinetItems,
      notificationSettings: settings,
    });
    try {
      await shareBackupFile(payload);
    } catch (err) {
      setBackupMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Не вдалося відкрити меню надсилання файлу.',
      });
    }
  };

  const handleFullFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBackupMessage(null);
    try {
      const text = await file.text();
      const parsed = parseAndValidateBackupJSON(text);
      setPendingImport(parsed);
    } catch (err) {
      setPendingImport(null);
      setBackupMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Не вдалося прочитати файл JSON.',
      });
    }
  };

  const handleConfirmFullImport = () => {
    if (!pendingImport) return;
    onImportBackup(pendingImport.data);
    setBackupMessage({
      type: 'success',
      text: `Дані успішно перенесено: профілів — ${pendingImport.stats.profilesCount}, ліків — ${pendingImport.stats.medicationsCount}, відміток історії — ${pendingImport.stats.logsCount}.`,
    });
    setPendingImport(null);
  };

  // Cabinet Excel / Export / Import handlers (moved from Аптечка)
  const handleShareCabinetExcel = async () => {
    setCabinetMessage(null);
    const listToShare = activeCabinetItems;
    if (listToShare.length === 0) {
      setCabinetMessage({ type: 'error', text: 'Аптечка порожня — немає що поширювати.' });
      return;
    }
    try {
      const res = await shareCabinetExcelFile(listToShare, 'Усі категорії');
      if (!res.shared) {
        setCabinetMessage({
          type: 'success',
          text: `Таблицю Excel «${res.filename}» збережено в «${res.location || 'Завантаження'}».`,
        });
      }
    } catch (err) {
      setCabinetMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Не вдалося сформувати таблицю Excel.',
      });
    }
  };

  const handleShareCabinetBackup = async () => {
    setCabinetMessage(null);
    if (cabinetItems.length === 0) {
      setCabinetMessage({ type: 'error', text: 'Аптечка порожня — немає що експортувати.' });
      return;
    }
    try {
      await shareCabinetBackupFile(cabinetItems);
    } catch (err) {
      setCabinetMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Не вдалося експортувати файл аптечки.',
      });
    }
  };

  const handleCabinetFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCabinetMessage(null);
    try {
      const text = await file.text();
      const parsed = parseAndValidateCabinetJSON(text);
      setPendingCabinetImport(parsed);
    } catch (err) {
      setPendingCabinetImport(null);
      setCabinetMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Не вдалося прочитати файл аптечки.',
      });
    }
  };

  const handleConfirmCabinetImport = (mode: 'merge' | 'replace') => {
    if (!pendingCabinetImport) return;
    onImportCabinetItems(pendingCabinetImport.items, mode);
    setCabinetMessage({
      type: 'success',
      text:
        mode === 'merge'
          ? `До аптечки додано ${pendingCabinetImport.count} поз.`
          : `Аптечку оновлено з файлу (${pendingCabinetImport.count} поз.).`,
    });
    setPendingCabinetImport(null);
  };

  return (
    <div className="space-y-5">
      {/* 1. Full App Backup / Transfer */}
      <div className="rounded-2xl bg-white border border-slate-200/80 p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center shrink-0">
            <FileJson className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Перенесення даних та повний бекап
            </h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              Копія містить усі профілі, курси ліків, аптечку та історію прийомів у файлі <strong>.txt</strong> (також підтримуються старі файли <strong>.json</strong>). Перешліть файл у Viber чи Telegram, а на іншому телефоні просто відкрийте його або завантажте кнопкою нижче.
            </p>
          </div>
        </div>

        <input
          ref={fullFileInputRef}
          type="file"
          accept=".txt,.json,text/plain,application/json,application/octet-stream,*/*"
          onChange={handleFullFileSelected}
          className="hidden"
          aria-label="Обрати файл резервної копії для імпорту"
        />

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleShareBackup}
            className="min-h-[46px] flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] active:scale-[0.98] transition inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Share2 className="w-4 h-4" />
            <span>Надіслати файл копії</span>
          </button>

          <button
            type="button"
            onClick={handleExportJSON}
            className="min-h-[46px] flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-slate-100 text-slate-900 text-sm font-semibold hover:bg-slate-200 active:scale-[0.98] transition inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Зберегти файл (.txt)</span>
          </button>

          <button
            type="button"
            onClick={() => fullFileInputRef.current?.click()}
            className="min-h-[46px] flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-slate-100 text-slate-900 text-sm font-semibold hover:bg-slate-200 active:scale-[0.98] transition inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            <span>Завантажити файл копії</span>
          </button>
        </div>

        {pendingImport && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 space-y-3">
            <div className="text-xs text-slate-800 space-y-1">
              <p className="font-bold text-slate-900">Підтвердіть імпорт даних</p>
              <p className="tabular-nums">
                У файлі знайдено: профілів — <strong>{pendingImport.stats.profilesCount}</strong> ·
                курсів ліків (разом з архівом) — <strong>{pendingImport.stats.medicationsCount}</strong> ·
                аптечка — <strong>{pendingImport.stats.cabinetCount}</strong> ·
                відміток історії — <strong>{pendingImport.stats.logsCount}</strong>.
              </p>
              <p className="text-amber-800">
                Поточні дані на цьому пристрої будуть замінені даними з файлу.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleConfirmFullImport}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0D7A72] text-white text-xs font-semibold hover:bg-[#0A645D] transition"
              >
                Замінити та імпортувати
              </button>
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition"
              >
                Скасувати
              </button>
            </div>
          </div>
        )}

        {backupMessage && (
          <div
            role="status"
            className={`rounded-xl px-3.5 py-2.5 text-xs font-medium flex items-start gap-2 ${
              backupMessage.type === 'success'
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border border-rose-200 text-rose-800'
            }`}
          >
            {backupMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{backupMessage.text}</span>
          </div>
        )}
      </div>

      {/* 2. Cabinet Excel / Export / Import (moved from Аптечка) */}
      <div className="rounded-2xl bg-white border border-slate-200/80 p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center shrink-0">
            <BriefcaseMedical className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Експорт та імпорт аптечки
            </h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              Сформуйте таблицю Excel для друку чи перегляду, поділіться списком препаратів аптечки або перенесіть лише аптечку між пристроями.
            </p>
          </div>
        </div>

        <input
          ref={cabinetFileInputRef}
          type="file"
          accept=".txt,.json,text/plain,application/json,application/octet-stream,*/*"
          onChange={handleCabinetFileSelected}
          className="hidden"
          aria-label="Імпортувати файл аптечки"
        />

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleShareCabinetExcel}
            disabled={activeCabinetItems.length === 0}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white border border-slate-200/80 text-slate-800 text-xs font-semibold hover:border-[#0D7A72] hover:text-[#0D7A72] disabled:opacity-50 transition inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Поділитись списком (Excel)</span>
          </button>

          <button
            type="button"
            onClick={handleShareCabinetBackup}
            disabled={cabinetItems.length === 0}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white border border-slate-200/80 text-slate-800 text-xs font-semibold hover:border-[#0D7A72] hover:text-[#0D7A72] disabled:opacity-50 transition inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Експорт аптечки</span>
          </button>

          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => cabinetFileInputRef.current?.click()}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white border border-slate-200/80 text-slate-800 text-xs font-semibold hover:border-[#0D7A72] hover:text-[#0D7A72] transition inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Імпорт аптечки</span>
            </button>

            <button
              type="button"
              onClick={() => setShowCabinetImportInfo((prev) => !prev)}
              aria-label="Інструкція з імпорту аптечки"
              aria-expanded={showCabinetImportInfo}
              className={`w-10 h-10 rounded-xl border text-xs font-bold transition flex items-center justify-center shrink-0 ${
                showCabinetImportInfo
                  ? 'bg-[#0D7A72] border-[#0D7A72] text-white'
                  : 'bg-white border-slate-200/80 text-[#0D7A72] hover:border-[#0D7A72]'
              }`}
            >
              <Info className="w-4 h-4" />
            </button>
          </div>
        </div>

        {showCabinetImportInfo && (
          <div className="rounded-xl bg-[#E6F4F2]/75 border border-[#0D7A72]/25 p-3.5 text-xs text-slate-800 space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <p className="font-bold text-[#0D7A72] flex items-center gap-1.5">
                <Info className="w-4 h-4 shrink-0" />
                <span>Як імпортувати отриманий файл аптечки</span>
              </p>
              <button
                type="button"
                onClick={() => setShowCabinetImportInfo(false)}
                aria-label="Закрити підказку"
                className="text-slate-500 hover:text-slate-800 p-0.5"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="leading-relaxed">
              1. Коли вам надіслали файл аптечки у месенджері (Viber, Telegram тощо), просто натисніть на цей файл і оберіть <strong>«Відкрити за допомогою» → додаток «Таблетки»</strong> (або збережіть файл у телефон і оберіть його кнопкою «Імпорт аптечки»).
            </p>
            <p className="leading-relaxed">
              2. У вікні, що з&apos;явиться в додатку, оберіть потрібну дію: <strong>об&apos;єднати обидві аптечки</strong> («Додати до поточної») або <strong>перезаписати всю аптечку</strong> («Замінити аптечку»).
            </p>
          </div>
        )}

        {pendingCabinetImport && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 space-y-2.5 text-xs">
            <p className="font-bold text-slate-900">
              Знайдено препаратів у файлі: {pendingCabinetImport.count}
            </p>
            <p className="text-slate-700">
              Оберіть, як імпортувати список у вашу аптечку:
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleConfirmCabinetImport('merge')}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#0D7A72] text-white font-semibold hover:bg-[#0A645D] transition"
              >
                Додати до поточної
              </button>
              <button
                type="button"
                onClick={() => handleConfirmCabinetImport('replace')}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-amber-600 text-white font-semibold hover:bg-amber-700 transition"
              >
                Замінити аптечку
              </button>
              <button
                type="button"
                onClick={() => setPendingCabinetImport(null)}
                className="min-h-[40px] px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 font-semibold"
              >
                Скасувати
              </button>
            </div>
          </div>
        )}

        {cabinetMessage && (
          <div
            role="status"
            className={`rounded-xl px-3.5 py-2.5 text-xs font-medium flex items-start gap-2 ${
              cabinetMessage.type === 'success'
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border border-rose-200 text-rose-800'
            }`}
          >
            {cabinetMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span className="flex-1">{cabinetMessage.text}</span>
            <button
              type="button"
              onClick={() => setCabinetMessage(null)}
              aria-label="Закрити повідомлення"
              className="text-current opacity-70 hover:opacity-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* 3. Install PWA on Phone (shown in browser, hidden when already running as native Android APK) */}
      {!isNativeAndroidApp() && (
        <div className="rounded-2xl bg-white border border-slate-200/80 p-5 space-y-3.5">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Встановити додаток на телефон</h2>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                «Таблетки» працює як окремий мобільний додаток на головному екрані iPhone та Android без інтернету.
              </p>
            </div>
          </div>

          <PWAInstallButton variant="primary" showFallbackGuide />
        </div>
      )}
    </div>
  );
};
