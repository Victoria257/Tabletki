import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Image as ImageIcon,
  Keyboard,
  Loader2,
  Monitor,
  RefreshCw,
  Send,
  Wifi,
  X,
} from 'lucide-react';
import { BACK_PRIORITY, useBackHandler } from '../hooks/useBackHandler';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { pluralEn, useI18n } from '../i18n';
import { CabinetChangeEvent, CabinetItem, DoseLog } from '../types/medication';
import { AppBackupData } from '../utils/backup';
import { requestNativeCameraPermission } from '../utils/nativeNotifications';
import { pluralUk } from '../utils/schedule';
import {
  parseWindowsQR,
  sendBackupToWindowsWidget,
  SyncMergeInput,
  syncWithWindowsWidget,
} from '../utils/windowsPair';

interface WindowsWidgetPairModalProps {
  isOpen: boolean;
  backupPayload: AppBackupData;
  initialMode?: 'pair' | 'sync';
  initialHint?: string | null;
  onMergeRemoteLogs: (remoteLogs: Record<string, DoseLog>) => SyncMergeInput;
  buildBackupSnapshot: (overrides: {
    logs: Record<string, DoseLog>;
    cabinetItems: CabinetItem[];
    cabinetChangelog: CabinetChangeEvent[];
  }) => AppBackupData;
  onClose: () => void;
}

type ModalPhase = 'scanning' | 'sending' | 'success' | 'error' | 'no_camera';

export const WindowsWidgetPairModal: React.FC<WindowsWidgetPairModalProps> = ({
  isOpen,
  backupPayload,
  initialMode = 'pair',
  initialHint = null,
  onMergeRemoteLogs,
  buildBackupSnapshot,
  onClose,
}) => {
  useBodyScrollLock(isOpen);
  useBackHandler(isOpen, onClose, BACK_PRIORITY.SUBMODAL);
  const { isEn, t } = useI18n();

  const [phase, setPhase] = useState<ModalPhase>('scanning');
  const [resultKind, setResultKind] = useState<'pair' | 'sync'>('pair');
  const [syncedDosesCount, setSyncedDosesCount] = useState<number>(0);
  const [usedOfflineQrFallback, setUsedOfflineQrFallback] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [connectedDevice, setConnectedDevice] = useState<string>('');
  const [showManual, setShowManual] = useState<boolean>(false);
  const [manualCode, setManualCode] = useState<string>('');
  const [scanTick, setScanTick] = useState<number>(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const qrImageInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const busyRef = useRef<boolean>(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {}
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      try {
        videoRef.current.srcObject = null;
      } catch {}
    }
  }, []);

  const handleDecodedString = useCallback(
    async (rawQr: string) => {
      if (busyRef.current) return;
      busyRef.current = true;
      stopCamera();
      setErrorMsg(null);
      setPhase('sending');
      setUsedOfflineQrFallback(false);

      try {
        const parsed = parseWindowsQR(rawQr);

        if (parsed.kind === 'sync') {
          setResultKind('sync');
          if (parsed.urls.length > 0 && parsed.token) {
            const wifiRes = await syncWithWindowsWidget({
              urls: parsed.urls,
              syncToken: parsed.token,
              deviceName: parsed.deviceName,
              onMergeRemoteLogs,
              buildBackupSnapshot,
            });
            if (wifiRes.ok) {
              setConnectedDevice(wifiRes.deviceName);
              setSyncedDosesCount(wifiRes.addedOrUpdatedCount);
              setPhase('success');
              return;
            }
            // If Wi-Fi was unreachable but QR contains compact embedded logs, import them cleanly
            if (parsed.embeddedLogs && Object.keys(parsed.embeddedLogs).length > 0) {
              const merged = onMergeRemoteLogs(parsed.embeddedLogs);
              setConnectedDevice(parsed.deviceName || t('Комп’ютер Windows', 'Windows PC'));
              setSyncedDosesCount(merged.addedOrUpdatedCount);
              setUsedOfflineQrFallback(true);
              setPhase('success');
              return;
            }
            throw new Error(
              wifiRes.error ||
                t(
                  'Не вдалося синхронізувати прийоми з комп’ютером.',
                  'Could not sync doses with your PC.'
                )
            );
          }

          if (parsed.embeddedLogs && Object.keys(parsed.embeddedLogs).length > 0) {
            const merged = onMergeRemoteLogs(parsed.embeddedLogs);
            setConnectedDevice(parsed.deviceName || t('Комп’ютер Windows', 'Windows PC'));
            setSyncedDosesCount(merged.addedOrUpdatedCount);
            setUsedOfflineQrFallback(true);
            setPhase('success');
            return;
          }

          throw new Error(
            t(
              'У QR-коді синхронізації немає відміток про прийоми.',
              'No dose records were found in the sync QR code.'
            )
          );
        }

        setResultKind('pair');
        const res = await sendBackupToWindowsWidget(parsed, backupPayload);
        setConnectedDevice(
          res.deviceName || parsed.deviceName || t('Комп’ютер Windows', 'Windows PC')
        );
        setPhase('success');
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : t(
                'Не вдалося передати дані на комп’ютер.',
                'Could not send data to your PC.'
              )
        );
        setPhase('error');
      } finally {
        busyRef.current = false;
      }
    },
    [backupPayload, buildBackupSnapshot, onMergeRemoteLogs, stopCamera, t]
  );

  // Start camera & scan loop when modal is open in 'scanning' phase
  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setPhase('scanning');
      setResultKind(initialMode);
      setSyncedDosesCount(0);
      setUsedOfflineQrFallback(false);
      setErrorMsg(null);
      setShowManual(false);
      setManualCode('');
      busyRef.current = false;
      return;
    }

    if (phase !== 'scanning') {
      stopCamera();
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let lastScanMs = 0;

    const startCameraAndLoop = async () => {
      try {
        const granted = await requestNativeCameraPermission();
        if (!granted) {
          if (!cancelled) {
            setErrorMsg(
              t(
                'Доступ до камери не надано. Надайте дозвіл у налаштуваннях або введіть код вручну.',
                'Camera access denied. Enable camera permission in settings or enter the code manually.'
              )
            );
            setPhase('no_camera');
            setShowManual(true);
          }
          return;
        }

        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          if (!cancelled) {
            setErrorMsg(
              t(
                'Камера недоступна в цьому браузері. Введіть код або виберіть фото QR-коду.',
                'Camera is unavailable in this browser. Enter the code or choose a QR code photo.'
              )
            );
            setPhase('no_camera');
            setShowManual(true);
          }
          return;
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
        }

        const scanFrame = (timestamp: number) => {
          if (cancelled || busyRef.current) return;
          if (timestamp - lastScanMs >= 160) {
            lastScanMs = timestamp;
            const v = videoRef.current;
            const c = canvasRef.current;
            if (v && c && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
              const targetW = Math.min(720, v.videoWidth);
              const scale = targetW / v.videoWidth;
              const targetH = Math.round(v.videoHeight * scale);
              if (c.width !== targetW || c.height !== targetH) {
                c.width = targetW;
                c.height = targetH;
              }
              const ctx = c.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(v, 0, 0, targetW, targetH);
                const imgData = ctx.getImageData(0, 0, targetW, targetH);
                const code = jsQR(imgData.data, targetW, targetH, {
                  inversionAttempts: 'attemptBoth',
                });
                if (code && code.data) {
                  void handleDecodedString(code.data);
                  return;
                }
              }
            }
          }
          rafId = window.requestAnimationFrame(scanFrame);
        };

        rafId = window.requestAnimationFrame(scanFrame);
      } catch {
        if (!cancelled) {
          setErrorMsg(
            t(
              'Не вдалося запустити камеру. Ви можете ввести код вручну або вибрати фото QR-коду.',
              'Could not start the camera. You can enter the code manually or pick a QR code photo.'
            )
          );
          setPhase('no_camera');
          setShowManual(true);
        }
      }
    };

    void startCameraAndLoop();

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      stopCamera();
    };
  }, [isOpen, phase, initialMode, scanTick, stopCamera, handleDecodedString, t]);

  const handleImageFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    try {
      const imgUrl = URL.createObjectURL(file);
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () =>
          reject(new Error(t('Не вдалося відкрити зображення.', 'Could not open image.')));
        img.src = imgUrl;
      });

      const canvas = document.createElement('canvas');
      const maxDim = 1200;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      URL.revokeObjectURL(imgUrl);

      if (!ctx) throw new Error(t('Не вдалося обробити зображення.', 'Could not process image.'));
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(data.data, canvas.width, canvas.height, {
        inversionAttempts: 'attemptBoth',
      });

      if (!code?.data) {
        throw new Error(
          t('На вибраному фото не знайдено QR-коду.', 'No QR code found in the selected photo.')
        );
      }

      await handleDecodedString(code.data);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t('Не вдалося розпізнати QR-код.', 'Could not recognize the QR code.')
      );
      setPhase('error');
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs sm:p-4 overscroll-none touch-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="win-pair-modal-title"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />

      <div className="relative z-10 w-full sm:max-w-md max-h-[92dvh] overflow-y-auto overscroll-contain touch-auto bg-white rounded-t-3xl sm:rounded-3xl p-5 pb-safe shadow-2xl space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center shrink-0">
              <Monitor className="w-5 h-5" />
            </div>
            <div>
              <h2 id="win-pair-modal-title" className="text-base font-bold text-slate-900">
                {initialMode === 'sync'
                  ? t('Синхронізувати прийоми з ПК', 'Sync doses with PC')
                  : t('Підключити віджет на Windows', 'Connect Windows widget')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 leading-snug">
                {initialMode === 'sync'
                  ? t(
                      'Наведіть камеру на QR-код «Синхронізувати прийоми» на комп’ютері',
                      'Point the camera at the “Sync doses” QR code on your computer'
                    )
                  : t(
                      'Наведіть камеру на QR-код у віджеті на комп’ютері',
                      'Point the camera at the QR code in the desktop widget'
                    )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t('Закрити', 'Close')}
            className="min-w-[40px] min-h-[40px] -mr-2 rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Hidden canvas + image fallback input */}
        <canvas ref={canvasRef} className="hidden" />
        <input
          ref={qrImageInputRef}
          type="file"
          accept="image/*"
          onChange={handleImageFileSelected}
          className="hidden"
        />

        {initialHint && phase === 'scanning' && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900 leading-relaxed">
            {initialHint}
          </div>
        )}

        {/* Wi-Fi notice */}
        <div className="rounded-xl bg-[#F6FAF9] border border-[#0D7A72]/20 px-3 py-2 text-xs text-slate-700 flex items-center gap-2">
          <Wifi className="w-4 h-4 text-[#0D7A72] shrink-0" />
          <span>
            {t(
              'Телефон і комп’ютер мають бути підключені до одного Wi-Fi.',
              'Your phone and computer must be on the same Wi-Fi network.'
            )}
          </span>
        </div>

        {/* Scanner Viewport */}
        {phase === 'scanning' && (
          <div className="relative rounded-2xl overflow-hidden bg-slate-900 aspect-square max-h-[290px] w-full mx-auto flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="w-full h-full object-cover"
            />
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="w-48 h-48 rounded-2xl border-2 border-white/85 shadow-[0_0_0_9999px_rgba(15,23,42,0.38)]" />
            </div>
            <div className="pointer-events-none absolute bottom-3 left-3 right-3 text-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900/75 text-white text-[11px] font-semibold">
                <Camera className="w-3.5 h-3.5" />
                <span>{t('Шукаємо QR-код...', 'Looking for QR code...')}</span>
              </span>
            </div>
          </div>
        )}

        {/* Sending State */}
        {phase === 'sending' && (
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-8 flex flex-col items-center text-center space-y-3">
            <Loader2 className="w-9 h-9 text-[#0D7A72] animate-spin" />
            <p className="text-sm font-bold text-slate-900">
              {t(
                'Синхронізуємо дані по локальному Wi-Fi...',
                'Syncing data over local Wi-Fi...'
              )}
            </p>
            <p className="text-xs text-slate-500">
              {t(
                'Обмін даними триває напряму з вашим комп’ютером.',
                'Data is transferred directly with your computer.'
              )}
            </p>
          </div>
        )}

        {/* Success State */}
        {phase === 'success' && (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5 space-y-3 text-center">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
            {resultKind === 'sync' ? (
              <>
                <div className="space-y-1">
                  <p className="text-base font-bold text-emerald-950">
                    {t('Прийоми синхронізовано!', 'Doses synced!')}
                  </p>
                  <p className="text-xs text-emerald-800 leading-relaxed">
                    {syncedDosesCount > 0
                      ? isEn
                        ? `Transferred ${syncedDosesCount} ${pluralEn(
                            syncedDosesCount,
                            'dose record',
                            'dose records'
                          )} from ${connectedDevice} and updated medicine cabinet stock.`
                        : `Перенесено ${syncedDosesCount} ${pluralUk(syncedDosesCount, [
                            'відмітку',
                            'відмітки',
                            'відміток',
                          ])} з ${connectedDevice} та оновлено залишки в аптечці.`
                      : isEn
                      ? `Everything is already up to date with ${connectedDevice} — no new doses found on your PC.`
                      : `Усе вже актуально з ${connectedDevice} — нових прийомів на комп’ютері не знайдено.`}
                  </p>
                </div>
                {usedOfflineQrFallback && (
                  <p className="text-[11px] text-emerald-700 leading-relaxed">
                    {t(
                      'Синхронізовано напряму з QR-коду (без Wi-Fi).',
                      'Synced directly from the QR code (without Wi-Fi).'
                    )}
                  </p>
                )}
              </>
            ) : (
              <>
                <div className="space-y-1">
                  <p className="text-base font-bold text-emerald-950">
                    {t('Віджет на комп’ютері активовано!', 'Desktop widget activated!')}
                  </p>
                  <p className="text-xs text-emerald-800 leading-relaxed">
                    {isEn ? (
                      <>
                        All profiles ({backupPayload.profiles.length}), medication courses (
                        {backupPayload.medications.length}), and dose history are now on{' '}
                        <strong>{connectedDevice}</strong>.
                      </>
                    ) : (
                      <>
                        Усі профілі ({backupPayload.profiles.length}), курси ліків (
                        {backupPayload.medications.length}) та історія прийомів уже на{' '}
                        <strong>{connectedDevice}</strong>.
                      </>
                    )}
                  </p>
                </div>
                <p className="text-[11px] text-emerald-700 leading-relaxed">
                  {isEn ? (
                    <>
                      You can keep doses synced between PC and phone using the{' '}
                      <strong>“Sync doses”</strong> button.
                    </>
                  ) : (
                    <>
                      Далі ви зможете оновлювати прийоми між ПК і телефоном кнопкою{' '}
                      <strong>«Синхронізувати прийоми»</strong>.
                    </>
                  )}
                </p>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] transition"
            >
              {t('Готово', 'Done')}
            </button>
          </div>
        )}

        {/* Error / No Camera Banner */}
        {(phase === 'error' || phase === 'no_camera') && errorMsg && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 space-y-2.5">
            <div className="flex items-start gap-2 text-xs text-rose-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setPhase('scanning');
                setScanTick((tTick) => tTick + 1);
              }}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white border border-rose-200 text-rose-800 text-xs font-semibold hover:bg-rose-100/50 transition inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{t('Спробувати камеру ще раз', 'Try camera again')}</span>
            </button>
          </div>
        )}

        {/* Secondary Options: Scan Image or Paste Code */}
        {phase !== 'success' && phase !== 'sending' && (
          <div className="space-y-2.5 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => qrImageInputRef.current?.click()}
                className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold hover:bg-slate-200 transition inline-flex items-center justify-center gap-1.5"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>{t('З фото QR-коду', 'From QR photo')}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowManual((prev) => !prev)}
                className={`flex-1 min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold transition inline-flex items-center justify-center gap-1.5 ${
                  showManual
                    ? 'bg-[#E6F4F2] border-[#0D7A72] text-[#0D7A72]'
                    : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                }`}
              >
                <Keyboard className="w-3.5 h-3.5" />
                <span>{t('Ввести код вручну', 'Enter code manually')}</span>
              </button>
            </div>

            {showManual && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
                <label
                  htmlFor="manual-win-pair-input"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {t(
                    'Вставте код підключення або синхронізації з віджета',
                    'Paste the pairing or sync code from the widget'
                  )}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="manual-win-pair-input"
                    type="text"
                    value={manualCode}
                    onChange={(e) => setManualCode(e.target.value)}
                    placeholder={t(
                      'tabletky://pair?... або tabletky://sync?...',
                      'tabletky://pair?... or tabletky://sync?...'
                    )}
                    className="flex-1 min-h-[42px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-mono text-slate-900 focus:border-[#0D7A72] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={!manualCode.trim()}
                    onClick={() => handleDecodedString(manualCode)}
                    aria-label={t('Надіслати на комп’ютер', 'Send to PC')}
                    className="min-h-[42px] px-3.5 rounded-xl bg-[#0D7A72] text-white text-xs font-semibold hover:bg-[#0A645D] disabled:opacity-50 transition inline-flex items-center gap-1.5 shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{t('Виконати', 'Run')}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
