import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BriefcaseMedical,
  CheckCircle2,
  Download,
  FileJson,
  Info,
  Share2,
  Upload,
  X,
} from 'lucide-react';
import {
  CabinetChangeEvent,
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
import {
  CabinetSmartMergePlan,
  computeCabinetSmartMerge,
} from '../utils/cabinetSync';
import {
  CabinetMergePreview,
  CabinetSendBackOffer,
} from './CabinetMergeSummary';
import { BACK_PRIORITY, useBackHandler } from '../hooks/useBackHandler';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { getAppBrandName, useI18n } from '../i18n';

interface BackupSettingsViewProps {
  profiles: Profile[];
  medications: Medication[];
  logs: Record<string, DoseLog>;
  cabinetItems: CabinetItem[];
  cabinetChangelog: CabinetChangeEvent[];
  settings: NotificationSettings;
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
}

export const BackupSettingsView: React.FC<BackupSettingsViewProps> = ({
  profiles,
  medications,
  logs,
  cabinetItems,
  cabinetChangelog,
  settings,
  onImportBackup,
  onImportCabinetItems,
  onApplyCabinetSmartMerge,
}) => {
  const { lang, isEn, t } = useI18n();
  const brandName = getAppBrandName(lang);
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
  const [pendingCabinetFile, setPendingCabinetFile] = useState<{
    items: CabinetItem[];
    changelog: CabinetChangeEvent[];
    count: number;
  } | null>(null);
  const [sendBackOffer, setSendBackOffer] = useState<{
    mergedItems: CabinetItem[];
    mergedChangelog: CabinetChangeEvent[];
    localOnlyChanges: CabinetSmartMergePlan['localOnlyChanges'];
  } | null>(null);
  const [cabinetMessage, setCabinetMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useBodyScrollLock(Boolean(sendBackOffer));
  useBackHandler(Boolean(pendingImport), () => setPendingImport(null), BACK_PRIORITY.MODAL);
  useBackHandler(Boolean(pendingCabinetFile), () => setPendingCabinetFile(null), BACK_PRIORITY.MODAL);
  useBackHandler(Boolean(sendBackOffer), () => setSendBackOffer(null), BACK_PRIORITY.SUBMODAL);

  const pendingCabinetPlan = useMemo(() => {
    if (!pendingCabinetFile) return null;
    return computeCabinetSmartMerge(
      cabinetItems,
      cabinetChangelog,
      pendingCabinetFile.items,
      pendingCabinetFile.changelog
    );
  }, [pendingCabinetFile, cabinetItems, cabinetChangelog, lang]);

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
      cabinetChangelog,
      notificationSettings: settings,
    });
    try {
      const saved = await downloadBackupJSON(payload);
      setBackupMessage({
        type: 'success',
        text: isEn
          ? `File "${saved.filename}" saved to "${saved.location}".`
          : `Файл «${saved.filename}» збережено в папку «${saved.location}».`,
      });
    } catch (err) {
      setBackupMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t(
                'Не вдалося зберегти файл резервної копії. Спробуйте ще раз.',
                'Failed to save backup file. Please try again.'
              ),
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
      cabinetChangelog,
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
            : t(
                'Не вдалося відкрити меню надсилання файлу.',
                'Could not open file sharing menu.'
              ),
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
        text:
          err instanceof Error
            ? err.message
            : t('Не вдалося прочитати файл JSON.', 'Failed to read JSON file.'),
      });
    }
  };

  const handleConfirmFullImport = () => {
    if (!pendingImport) return;
    onImportBackup(pendingImport.data);
    setBackupMessage({
      type: 'success',
      text: isEn
        ? `Data restored: profiles — ${pendingImport.stats.profilesCount}, courses — ${pendingImport.stats.medicationsCount}, history entries — ${pendingImport.stats.logsCount}.`
        : `Дані успішно перенесено: профілів — ${pendingImport.stats.profilesCount}, ліків — ${pendingImport.stats.medicationsCount}, відміток історії — ${pendingImport.stats.logsCount}.`,
    });
    setPendingImport(null);
  };

  // Cabinet Excel / Export / Smart Merge Import handlers
  const handleShareCabinetExcel = async () => {
    setCabinetMessage(null);
    const listToShare = activeCabinetItems;
    if (listToShare.length === 0) {
      setCabinetMessage({
        type: 'error',
        text: t('Аптечка порожня — немає що поширювати.', 'Medicine cabinet is empty — nothing to share.'),
      });
      return;
    }
    try {
      const res = await shareCabinetExcelFile(listToShare, t('Усі категорії', 'All categories'));
      if (!res.shared) {
        setCabinetMessage({
          type: 'success',
          text: isEn
            ? `Excel file "${res.filename}" saved to "${res.location || 'Downloads'}".`
            : `Таблицю Excel «${res.filename}» збережено в «${res.location || 'Завантаження'}».`,
        });
      }
    } catch (err) {
      setCabinetMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t('Не вдалося сформувати таблицю Excel.', 'Failed to generate Excel spreadsheet.'),
      });
    }
  };

  const handleShareCabinetBackup = async () => {
    setCabinetMessage(null);
    if (cabinetItems.length === 0) {
      setCabinetMessage({
        type: 'error',
        text: t('Аптечка порожня — немає що експортувати.', 'Medicine cabinet is empty — nothing to export.'),
      });
      return;
    }
    try {
      await shareCabinetBackupFile(cabinetItems, cabinetChangelog);
    } catch (err) {
      setCabinetMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t('Не вдалося експортувати файл аптечки.', 'Failed to export cabinet file.'),
      });
    }
  };

  const handleCabinetFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCabinetMessage(null);
    setSendBackOffer(null);
    try {
      const text = await file.text();
      const parsed = parseAndValidateCabinetJSON(text);
      setPendingCabinetFile({
        items: parsed.items,
        changelog: parsed.changelog,
        count: parsed.count,
      });
    } catch (err) {
      setPendingCabinetFile(null);
      setCabinetMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t('Не вдалося прочитати файл аптечки.', 'Failed to read cabinet file.'),
      });
    }
  };

  const handleConfirmSmartMerge = () => {
    if (!pendingCabinetPlan) return;
    const plan = pendingCabinetPlan;
    onApplyCabinetSmartMerge(plan.mergedItems, plan.mergedChangelog);
    setPendingCabinetFile(null);

    if (plan.hasLocalOnlyChanges) {
      setSendBackOffer({
        mergedItems: plan.mergedItems,
        mergedChangelog: plan.mergedChangelog,
        localOnlyChanges: plan.localOnlyChanges,
      });
      setCabinetMessage(null);
    } else {
      setCabinetMessage({
        type: 'success',
        text: plan.hasIncomingChanges
          ? isEn
            ? `Cabinet smart-merged (changes applied: ${plan.incomingChanges.length}).`
            : `Аптечку розумно оновлено (застосовано змін: ${plan.incomingChanges.length}).`
          : t(
              'Аптечка вже синхронізована — нових змін не знайдено.',
              'Cabinet is already in sync — no new changes found.'
            ),
      });
    }
  };

  const handleConfirmCabinetReplace = () => {
    if (!pendingCabinetFile) return;
    onImportCabinetItems(
      pendingCabinetFile.items,
      'replace',
      pendingCabinetFile.changelog
    );
    setCabinetMessage({
      type: 'success',
      text: isEn
        ? `Cabinet completely replaced from file (${pendingCabinetFile.count} items).`
        : `Аптечку повністю замінено з файлу (${pendingCabinetFile.count} поз.).`,
    });
    setPendingCabinetFile(null);
    setSendBackOffer(null);
  };

  const handleSendBackMergedCabinet = async () => {
    if (!sendBackOffer) return;
    try {
      await shareCabinetBackupFile(
        sendBackOffer.mergedItems,
        sendBackOffer.mergedChangelog
      );
      setSendBackOffer(null);
      setCabinetMessage({
        type: 'success',
        text: t(
          'Оновлений файл аптечки підготовлено для надсилання на перший телефон.',
          'Updated cabinet file is ready to send back to the first phone.'
        ),
      });
    } catch (err) {
      setCabinetMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t('Не вдалося відкрити меню надсилання файлу.', 'Could not open file sharing menu.'),
      });
    }
  };

  return (
    <div className="space-y-5">
      {/* 1. Cabinet Excel / Export / Smart Merge Import */}
      <div className="rounded-2xl bg-white border border-slate-200/80 p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center shrink-0">
            <BriefcaseMedical className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {t('Спільна аптечка: обмін та оновлення', 'Shared cabinet: share & sync')}
            </h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              {t(
                "Надсилайте аптечку рідним через Viber чи Telegram. При імпорті додаток автоматично об'єднує журнал витрат обох телефонів без втрати даних і без дублів.",
                'Send your medicine cabinet to family via Viber or Telegram. On import, the app automatically merges both usage logs without losing data or creating duplicates.'
              )}
            </p>
          </div>
        </div>

        <input
          ref={cabinetFileInputRef}
          type="file"
          accept=".txt,.json,text/plain,application/json,application/octet-stream,*/*"
          onChange={handleCabinetFileSelected}
          className="hidden"
          aria-label={t('Імпортувати файл аптечки', 'Import cabinet file')}
        />

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleShareCabinetBackup}
            disabled={cabinetItems.length === 0}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#0D7A72] text-white text-xs font-semibold hover:bg-[#0A645D] disabled:opacity-50 transition inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>{t('Експорт аптечки', 'Export cabinet')}</span>
          </button>

          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => cabinetFileInputRef.current?.click()}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white border border-slate-200/80 text-slate-800 text-xs font-semibold hover:border-[#0D7A72] hover:text-[#0D7A72] transition inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{t('Імпорт аптечки', 'Import cabinet')}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowCabinetImportInfo((prev) => !prev)}
              aria-label={t('Інструкція з імпорту аптечки', 'Cabinet import guide')}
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

          <button
            type="button"
            onClick={handleShareCabinetExcel}
            disabled={activeCabinetItems.length === 0}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white border border-slate-200/80 text-slate-800 text-xs font-semibold hover:border-[#0D7A72] hover:text-[#0D7A72] disabled:opacity-50 transition inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t('Поділитись списком (Excel)', 'Share list (Excel)')}</span>
          </button>
        </div>

        {showCabinetImportInfo && (
          <div className="rounded-xl bg-[#E6F4F2]/75 border border-[#0D7A72]/25 p-3.5 text-xs text-slate-800 space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <p className="font-bold text-[#0D7A72] flex items-center gap-1.5">
                <Info className="w-4 h-4 shrink-0" />
                <span>{t('Як працює розумне оновлення аптечки', 'How smart cabinet sync works')}</span>
              </p>
              <button
                type="button"
                onClick={() => setShowCabinetImportInfo(false)}
                aria-label={t('Закрити підказку', 'Close guide')}
                className="text-slate-500 hover:text-slate-800 p-0.5"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {isEn ? (
              <>
                <p className="leading-relaxed">
                  1. Send the cabinet file via Viber/Telegram and open it in {brandName} (or use the “Import cabinet” button).
                </p>
                <p className="leading-relaxed">
                  2. The app compares both phones’ usage logs, shows a short summary of changes, and accurately combines all doses taken and refills.
                </p>
                <p className="leading-relaxed">
                  3. If the second phone also had changes, the app immediately offers to send the merged file back to the first phone.
                </p>
              </>
            ) : (
              <>
                <p className="leading-relaxed">
                  1. Надішліть файл аптечки через Viber/Telegram і відкрийте його у додатку «{brandName}» (або через кнопку «Імпорт аптечки»).
                </p>
                <p className="leading-relaxed">
                  2. Додаток порівняє журнал витрат обох телефонів, покаже короткий підсумок змін і чесно підсумує всі прийняті ліки та поповнення.
                </p>
                <p className="leading-relaxed">
                  3. Якщо на другому телефоні теж були зміни, додаток одразу запропонує надіслати оновлений файл назад на перший телефон.
                </p>
              </>
            )}
          </div>
        )}

        {pendingCabinetPlan && (
          <CabinetMergePreview
            plan={pendingCabinetPlan}
            onSmartMerge={handleConfirmSmartMerge}
            onReplaceAll={handleConfirmCabinetReplace}
            onCancel={() => setPendingCabinetFile(null)}
          />
        )}

        {sendBackOffer && (
          <div
            className="fixed inset-0 z-[65] flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs sm:p-4 overscroll-none touch-none"
            role="dialog"
            aria-modal="true"
            aria-label={t('Надіслати оновлену аптечку назад', 'Send updated cabinet back')}
          >
            <div className="w-full sm:max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain touch-auto bg-white rounded-t-3xl sm:rounded-3xl p-5 pb-safe shadow-2xl">
              <CabinetSendBackOffer
                localOnlyChanges={sendBackOffer.localOnlyChanges}
                onSendBack={handleSendBackMergedCabinet}
                onDismiss={() => setSendBackOffer(null)}
              />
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
              aria-label={t('Закрити повідомлення', 'Dismiss message')}
              className="text-current opacity-70 hover:opacity-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* 2. Full App Backup / Transfer */}
      <div className="rounded-2xl bg-white border border-slate-200/80 p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center shrink-0">
            <FileJson className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {t('Перенесення всіх даних та повний бекап', 'Full backup & data transfer')}
            </h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              {isEn ? (
                <>
                  The backup includes all profiles, medication courses, medicine cabinet, and dose history in a <strong>.txt</strong> file (legacy <strong>.json</strong> files are also supported). Send it via Viber or Telegram, then open or load it on another phone.
                </>
              ) : (
                <>
                  Копія містить усі профілі, курси ліків, аптечку та історію прийомів у файлі <strong>.txt</strong> (також підтримуються старі файли <strong>.json</strong>). Перешліть файл у Viber чи Telegram, а на іншому телефоні відкрийте його або завантажте кнопкою нижче.
                </>
              )}
            </p>
          </div>
        </div>

        <input
          ref={fullFileInputRef}
          type="file"
          accept=".txt,.json,text/plain,application/json,application/octet-stream,*/*"
          onChange={handleFullFileSelected}
          className="hidden"
          aria-label={t('Обрати файл резервної копії для імпорту', 'Select backup file to import')}
        />

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleShareBackup}
            className="min-h-[46px] flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] active:scale-[0.98] transition inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Share2 className="w-4 h-4" />
            <span>{t('Надіслати файл копії', 'Share backup file')}</span>
          </button>

          <button
            type="button"
            onClick={handleExportJSON}
            className="min-h-[46px] flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-slate-100 text-slate-900 text-sm font-semibold hover:bg-slate-200 active:scale-[0.98] transition inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>{t('Зберегти файл (.txt)', 'Save file (.txt)')}</span>
          </button>

          <button
            type="button"
            onClick={() => fullFileInputRef.current?.click()}
            className="min-h-[46px] flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-slate-100 text-slate-900 text-sm font-semibold hover:bg-slate-200 active:scale-[0.98] transition inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            <span>{t('Завантажити файл копії', 'Load backup file')}</span>
          </button>
        </div>

        {pendingImport && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 space-y-3">
            <div className="text-xs text-slate-800 space-y-1">
              <p className="font-bold text-slate-900">
                {t('Підтвердіть імпорт даних', 'Confirm data import')}
              </p>
              <p className="tabular-nums">
                {isEn ? (
                  <>
                    Found in file: profiles — <strong>{pendingImport.stats.profilesCount}</strong> ·
                    courses (incl. archive) — <strong>{pendingImport.stats.medicationsCount}</strong> ·
                    cabinet — <strong>{pendingImport.stats.cabinetCount}</strong> ·
                    history entries — <strong>{pendingImport.stats.logsCount}</strong>.
                  </>
                ) : (
                  <>
                    У файлі знайдено: профілів — <strong>{pendingImport.stats.profilesCount}</strong> ·
                    курсів ліків (разом з архівом) — <strong>{pendingImport.stats.medicationsCount}</strong> ·
                    аптечка — <strong>{pendingImport.stats.cabinetCount}</strong> ·
                    відміток історії — <strong>{pendingImport.stats.logsCount}</strong>.
                  </>
                )}
              </p>
              <p className="text-amber-800">
                {t(
                  'Поточні дані на цьому пристрої будуть замінені даними з файлу.',
                  'Current data on this device will be replaced with the data from the file.'
                )}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleConfirmFullImport}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0D7A72] text-white text-xs font-semibold hover:bg-[#0A645D] transition"
              >
                {t('Замінити та імпортувати', 'Replace & import')}
              </button>
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition"
              >
                {t('Скасувати', 'Cancel')}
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
    </div>
  );
};
