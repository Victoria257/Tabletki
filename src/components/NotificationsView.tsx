import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Bell,
  BellRing,
  Check,
  CheckCircle2,
  Download,
  EyeOff,
  FileJson,
  Info,
  Music,
  Play,
  Search,
  Share2,
  Smartphone,
  Upload,
  Vibrate,
  Volume2,
} from 'lucide-react';
import {
  CabinetItem,
  DoseLog,
  Medication,
  NotificationMelodyId,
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
import { REMINDER_MELODIES } from '../utils/melodies';
import { NativeSoundStatus, isNativeAndroidApp } from '../utils/nativeNotifications';
import {
  NotificationPermissionState,
  playReminderChime,
  unlockNotificationAudio,
} from '../utils/notifications';
import { PWAInstallButton } from './PWAInstallButton';
import { SoundCheckBanner } from './SoundCheckBanner';

interface NotificationsViewProps {
  permission: NotificationPermissionState;
  settings: NotificationSettings;
  deviceSoundStatus: NativeSoundStatus | null;
  medications: Medication[];
  profiles: Profile[];
  logs: Record<string, DoseLog>;
  cabinetItems: CabinetItem[];
  scheduledTestCountdown: number | null;
  onEnableNotifications: () => void;
  onUpdateSettings: (updates: Partial<NotificationSettings>) => void;
  onOpenDeviceSettings: (target: 'sound' | 'notifications' | 'channel') => void;
  onRefreshSoundStatus: () => void;
  onTestNow: () => void;
  onTestDelayed: () => void;
  onImportBackup: (backup: AppBackupData) => void;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  permission,
  settings,
  deviceSoundStatus,
  medications,
  profiles,
  logs,
  cabinetItems,
  scheduledTestCountdown,
  onEnableNotifications,
  onUpdateSettings,
  onOpenDeviceSettings,
  onRefreshSoundStatus,
  onTestNow,
  onTestDelayed,
  onImportBackup,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [pendingImport, setPendingImport] = useState<ParsedBackupResult | null>(null);
  const [backupMessage, setBackupMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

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

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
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

  const handleConfirmImport = () => {
    if (!pendingImport) return;
    onImportBackup(pendingImport.data);
    setBackupMessage({
      type: 'success',
      text: `Дані успішно перенесено: профілів — ${pendingImport.stats.profilesCount}, ліків — ${pendingImport.stats.medicationsCount}, відміток історії — ${pendingImport.stats.logsCount}.`,
    });
    setPendingImport(null);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
          Сповіщення та дані
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Налаштуйте нагадування на телефон та резервне копіювання даних.
        </p>
      </div>

      <SoundCheckBanner
        permission={permission}
        settings={settings}
        deviceSoundStatus={deviceSoundStatus}
        onEnableAppSoundAndVibration={() =>
          onUpdateSettings({ enabled: true, soundEnabled: true, vibrationEnabled: true })
        }
        onOpenDeviceSettings={onOpenDeviceSettings}
        onRefreshStatus={onRefreshSoundStatus}
      />

      {/* System Notification Permission Card */}
      <div className="rounded-2xl bg-white border border-slate-200/80 p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center shrink-0">
              <BellRing className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Системні сповіщення</h2>
              <div className="mt-1 flex items-center gap-1.5 text-xs font-semibold">
                {permission === 'granted' ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700">
                    <CheckCircle2 className="w-4 h-4" />
                    Дозволено на цьому пристрої
                  </span>
                ) : permission === 'denied' ? (
                  <span className="inline-flex items-center gap-1 text-amber-700">
                    <AlertCircle className="w-4 h-4" />
                    Заблоковано в налаштуваннях пристрою
                  </span>
                ) : permission === 'unsupported' ? (
                  <span className="inline-flex items-center gap-1 text-slate-600">
                    <AlertCircle className="w-4 h-4" />
                    Використовуються внутрішні сповіщення додатку
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[#0D7A72]">
                    <Bell className="w-4 h-4" />
                    Потрібен дозвіл для сповіщень
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {permission === 'default' && (
          <button
            type="button"
            onClick={onEnableNotifications}
            className="w-full sm:w-auto min-h-[48px] px-5 py-2.5 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] active:scale-[0.98] transition"
          >
            Дозволити сповіщення на телефон
          </button>
        )}

        {permission === 'denied' && (
          <p className="text-xs text-slate-600 leading-relaxed">
            Щоб увімкнути системні сповіщення, дозвольте їх для додатку «Таблетки» у налаштуваннях телефону або браузера.
          </p>
        )}

        {/* Test Buttons */}
        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onTestNow}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0D7A72] text-white text-xs font-semibold hover:bg-[#0A645D] active:scale-[0.98] transition"
          >
            Перевірити сповіщення зараз
          </button>

          <button
            type="button"
            disabled={scheduledTestCountdown !== null}
            onClick={onTestDelayed}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold hover:bg-slate-200 disabled:opacity-60 transition tabular-nums"
          >
            {scheduledTestCountdown !== null
              ? `Спрацює через ${scheduledTestCountdown} с...`
              : 'Тест через 5 секунд'}
          </button>
        </div>

        <p className="text-xs text-slate-500 leading-relaxed">
          {isNativeAndroidApp()
            ? 'Увімкнено нативні офлайн-сповіщення Android: будильники приходять зі звуком та вібрацією навіть коли додаток згорнутий або закритий.'
            : 'У браузері звук та сповіщення працюють, коли додаток відкритий або згорнутий у фоні. Для офлайн-сповіщень при закритому додатку використовуйте Android-версію (.apk).'}
        </p>
      </div>

      {/* Sound & Vibration Settings */}
      <div className="rounded-2xl bg-white border border-slate-200/80 divide-y divide-slate-100">
        <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900">Нагадування за розкладом</p>
              <p className="text-xs text-slate-500">Автоматично нагадувати у вказаний час</p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.enabled}
            onClick={() => onUpdateSettings({ enabled: !settings.enabled })}
            className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
              settings.enabled ? 'bg-[#0D7A72]' : 'bg-slate-200'
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                settings.enabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                <Volume2 className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">Звуковий сигнал</p>
                <p className="text-xs text-slate-500">Коротка мелодія під час нагадування</p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.soundEnabled}
              onClick={() => onUpdateSettings({ soundEnabled: !settings.soundEnabled })}
              className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
                settings.soundEnabled ? 'bg-[#0D7A72]' : 'bg-slate-200'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                  settings.soundEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {settings.soundEnabled && (
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                <Music className="w-3.5 h-3.5 text-[#0D7A72]" />
                <span>Мелодія нагадування (натисніть, щоб прослухати)</span>
              </div>

              <div className="grid grid-cols-1 gap-2" role="radiogroup" aria-label="Мелодія нагадування">
                {REMINDER_MELODIES.map((melody) => {
                  const isSelected = (settings.melody || 'bell') === melody.id;
                  const handleSelect = (id: NotificationMelodyId) => {
                    unlockNotificationAudio();
                    onUpdateSettings({ melody: id });
                    playReminderChime(id);
                  };
                  return (
                    <div
                      key={melody.id}
                      className={`flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 transition border ${
                        isSelected
                          ? 'bg-emerald-50/70 border-[#16A34A]'
                          : 'bg-slate-50/70 border-slate-200/80 hover:border-slate-300'
                      }`}
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => handleSelect(melody.id)}
                        className="flex-1 min-w-0 min-h-[40px] flex items-center gap-3 text-left"
                      >
                        <span
                          className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition ${
                            isSelected
                              ? 'bg-[#16A34A] text-white'
                              : 'bg-white border-2 border-slate-300 text-transparent'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" strokeWidth={3} />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-slate-900 truncate">
                            {melody.label}
                          </span>
                          <span className="block text-xs text-slate-500 truncate">
                            {melody.description}
                          </span>
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSelect(melody.id)}
                        aria-label={`Прослухати мелодію ${melody.label}`}
                        className={`min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center transition shrink-0 ${
                          isSelected
                            ? 'bg-[#16A34A] text-white hover:bg-[#15803D]'
                            : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Play className="w-4 h-4 fill-current" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
              <Vibrate className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900">Вібрація телефону</p>
              <p className="text-xs text-slate-500">Тактильний відгук на Android-смартфонах</p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.vibrationEnabled}
            onClick={() => onUpdateSettings({ vibrationEnabled: !settings.vibrationEnabled })}
            className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
              settings.vibrationEnabled ? 'bg-[#0D7A72]' : 'bg-slate-200'
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                settings.vibrationEnabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
              <EyeOff className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Прибрати назву ліків у повідомленні в треї
              </p>
              <p className="text-xs text-slate-500">
                У шторці буде лише нагадування без назви — препарат видно після натискання
              </p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(settings.hideMedNameInTray)}
            onClick={() =>
              onUpdateSettings({ hideMedNameInTray: !Boolean(settings.hideMedNameInTray) })
            }
            className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
              settings.hideMedNameInTray ? 'bg-[#0D7A72]' : 'bg-slate-200'
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                settings.hideMedNameInTray ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
              <Search className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Великий шрифт
              </p>
              <p className="text-xs text-slate-500">
                Збільшити розмір шрифтів та елементів інтерфейсу для зручності
              </p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(settings.largeFont)}
            onClick={() =>
              onUpdateSettings({ largeFont: !Boolean(settings.largeFont) })
            }
            className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
              settings.largeFont ? 'bg-[#0D7A72]' : 'bg-slate-200'
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                settings.largeFont ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Live Preview Box */}
        <div className="p-4 sm:p-5 bg-slate-50/80 border-t border-slate-100 space-y-2">
          <p className="text-xs font-semibold text-slate-500">Приклад оформлення:</p>
          <div
            className={`rounded-xl bg-white border border-slate-200 p-4 transition-all ${
              settings.largeFont ? 'text-lg space-y-2 font-medium' : 'text-sm space-y-1'
            }`}
          >
            <p className="font-bold text-slate-900">Час прийому: Вітамін D3</p>
            <p className="text-slate-600">Мені · 1 таблетка · Після їжі</p>
          </div>
        </div>
      </div>

      {/* File Export / Share / Import for Device Transfer */}
      <div className="rounded-2xl bg-white border border-slate-200/80 p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center shrink-0">
            <FileJson className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Перенесення даних на інший пристрій
            </h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              Копія зберігається у зручному текстовому файлі <strong>.txt</strong> (також підтримуються старі файли <strong>.json</strong>). Ви можете одразу переслати файл у Viber чи Telegram, а на іншому телефоні просто натиснути на отриманий файл і обрати «Таблетки» або завантажити його кнопкою нижче.
            </p>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".txt,.json,text/plain,application/json,application/octet-stream,*/*"
          onChange={handleFileSelected}
          className="hidden"
          aria-label="Обрати файл резервної копії для імпорту"
        />

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleShareBackup}
            className="min-h-[48px] flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] active:scale-[0.98] transition inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Share2 className="w-4 h-4" />
            <span>Надіслати файл копії</span>
          </button>

          <button
            type="button"
            onClick={handleExportJSON}
            className="min-h-[48px] flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-slate-100 text-slate-900 text-sm font-semibold hover:bg-slate-200 active:scale-[0.98] transition inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Зберегти файл (.txt)</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[48px] flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-slate-100 text-slate-900 text-sm font-semibold hover:bg-slate-200 active:scale-[0.98] transition inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            <span>Завантажити файл копії</span>
          </button>
        </div>

        {/* Inline confirmation before overwriting local data */}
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
                onClick={handleConfirmImport}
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

      {/* Install PWA on Phone (shown in browser, hidden when already running as native Android APK) */}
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
