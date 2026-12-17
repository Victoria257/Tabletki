import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarRange,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Share2,
  X,
} from 'lucide-react';
import { getProfileDisplayName, useI18n } from '../i18n';
import { DoseLog, Medication, Profile } from '../types/medication';
import { formatFullDateDot } from '../utils/cabinet';
import {
  buildMedicationReportData,
  exportMedicationReport,
  ReportDeliveryMode,
  ReportFormat,
} from '../utils/report';
import { addDays, formatDateKey, getTodayKey } from '../utils/schedule';
import { SelectDropdown } from './SelectDropdown';

interface MedicationReportViewProps {
  profiles: Profile[];
  medications: Medication[];
  logs: Record<string, DoseLog>;
  now: Date;
}

export const MedicationReportView: React.FC<MedicationReportViewProps> = ({
  profiles,
  medications,
  logs,
  now,
}) => {
  const { lang, isEn, t } = useI18n();
  const todayKey = getTodayKey();
  const [fromDate, setFromDate] = useState<string>(() => addDays(todayKey, -13));
  const [toDate, setToDate] = useState<string>(() => todayKey);
  const [selectedPreset, setSelectedPreset] = useState<'7d' | '14d' | '30d' | 'month' | null>('14d');
  const [selectedProfileId, setSelectedProfileId] = useState<string>(
    () => profiles[0]?.id || 'profile-self'
  );
  const [format, setFormat] = useState<ReportFormat>('pdf');
  const [isExporting, setIsExporting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const activeProfileId = useMemo(
    () =>
      profiles.some((p) => p.id === selectedProfileId)
        ? selectedProfileId
        : profiles[0]?.id || selectedProfileId,
    [profiles, selectedProfileId]
  );

  const applyRangePreset = (preset: '7d' | '14d' | '30d' | 'month') => {
    setStatusMessage(null);
    setSelectedPreset(preset);
    const today = getTodayKey();
    if (preset === '7d') {
      setFromDate(addDays(today, -6));
      setToDate(today);
    } else if (preset === '14d') {
      setFromDate(addDays(today, -13));
      setToDate(today);
    } else if (preset === '30d') {
      setFromDate(addDays(today, -29));
      setToDate(today);
    } else {
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
      setFromDate(formatDateKey(monthStart));
      setToDate(today);
    }
  };

  const profileOptions = useMemo(
    () => profiles.map((p) => ({ value: p.id, label: getProfileDisplayName(p, lang) })),
    [profiles, lang]
  );

  const reportData = useMemo(
    () =>
      buildMedicationReportData({
        medications,
        profiles,
        logs,
        fromDate,
        toDate,
        profileId: activeProfileId,
        now,
      }),
    [medications, profiles, logs, fromDate, toDate, activeProfileId, now, lang]
  );

  const handleExport = async (mode: ReportDeliveryMode) => {
    setStatusMessage(null);
    setIsExporting(true);
    try {
      const res = await exportMedicationReport({
        report: reportData,
        format,
        mode,
      });
      if (!res.shared) {
        setStatusMessage({
          type: 'success',
          text: isEn
            ? `File "${res.filename}" saved to "${res.location || 'Downloads'}".`
            : `Файл «${res.filename}» збережено в «${res.location || 'Завантаження'}».`,
        });
      } else {
        setStatusMessage({
          type: 'success',
          text: isEn
            ? `Report "${res.filename}" is ready to share.`
            : `Звіт «${res.filename}» підготовлено до надсилання.`,
        });
      }
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : t(
                'Не вдалося сформувати файл звіту. Спробуйте ще раз.',
                'Failed to generate report file. Please try again.'
              ),
      });
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-white border border-slate-200/80 p-5 space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center shrink-0">
            <CalendarRange className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {t('Звіт про прийом ліків для лікаря', 'Medication report for your doctor')}
            </h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              {t(
                'Оберіть потрібний діапазон дат та зручний формат — у документ потраплять усі призначення, дозування та фактичні відмітки прийомів (навіть завершених чи поставлених на паузу курсів).',
                'Select a date range and format — the report includes all medications, dosages, and recorded doses (even for finished or paused courses).'
              )}
            </p>
          </div>
        </div>

        {/* Date presets */}
        <div className="space-y-2">
          <span className="block text-xs font-bold uppercase tracking-wider text-slate-500">
            {t('Швидкий вибір періоду', 'Quick range')}
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { id: '7d' as const, label: t('Останні 7 днів', 'Last 7 days') },
              { id: '14d' as const, label: t('Останні 14 днів', 'Last 14 days') },
              { id: '30d' as const, label: t('Останні 30 днів', 'Last 30 days') },
              { id: 'month' as const, label: t('Поточний місяць', 'This month') },
            ].map((preset) => {
              const isSelected = selectedPreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => applyRangePreset(preset.id)}
                  className={`min-h-[42px] px-3 py-1.5 rounded-xl text-xs transition active:scale-[0.97] ${
                    isSelected
                      ? 'bg-[#0D7A72] border border-[#0D7A72] text-white font-bold shadow-xs'
                      : 'bg-slate-50 border border-slate-200/90 text-slate-700 font-semibold hover:border-[#0D7A72] hover:text-[#0D7A72]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom date range */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label htmlFor="report-from-date" className="block text-xs font-semibold text-slate-700">
              {t('Дата початку (Від)', 'Start date (From)')}
            </label>
            <input
              id="report-from-date"
              type="date"
              value={fromDate}
              onChange={(e) => {
                if (e.target.value) {
                  setFromDate(e.target.value);
                  setSelectedPreset(null);
                  setStatusMessage(null);
                }
              }}
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 font-mono text-sm font-semibold text-slate-900 tabular-nums focus:bg-white focus:border-[#0D7A72] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="report-to-date" className="block text-xs font-semibold text-slate-700">
              {t('Дата завершення (До)', 'End date (To)')}
            </label>
            <input
              id="report-to-date"
              type="date"
              value={toDate}
              onChange={(e) => {
                if (e.target.value) {
                  setToDate(e.target.value);
                  setSelectedPreset(null);
                  setStatusMessage(null);
                }
              }}
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 font-mono text-sm font-semibold text-slate-900 tabular-nums focus:bg-white focus:border-[#0D7A72] focus:outline-none"
            />
          </div>
        </div>

        {/* Single-person selector (only per-person reports) */}
        {profiles.length > 1 && (
          <div className="space-y-1.5">
            <label htmlFor="report-profile-select" className="block text-xs font-semibold text-slate-700">
              {t('Оберіть людину для звіту (формується окремо)', 'Select person for report (per person)')}
            </label>
            <SelectDropdown
              id="report-profile-select"
              ariaLabel={t('Оберіть людину для звіту', 'Select person for report')}
              value={activeProfileId}
              options={profileOptions}
              onChange={(val) => {
                if (val) setSelectedProfileId(val);
                setStatusMessage(null);
              }}
            />
          </div>
        )}

        {/* Format choice: PDF or Excel */}
        <div className="space-y-2">
          <span className="block text-xs font-semibold text-slate-700">
            {t('Формат файлу', 'File format')}
          </span>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setFormat('pdf')}
              className={`min-h-[60px] px-3.5 py-2.5 rounded-2xl text-left transition flex items-center gap-3 ${
                format === 'pdf'
                  ? 'bg-[#E6F4F2] border-2 border-[#0D7A72] text-[#0D7A72]'
                  : 'bg-slate-50 border border-slate-200 text-slate-700 hover:border-slate-300'
              }`}
            >
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  format === 'pdf' ? 'bg-[#0D7A72] text-white' : 'bg-white text-slate-500 border border-slate-200'
                }`}
              >
                <FileText className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold leading-tight">PDF (.pdf)</p>
                <p className="text-[11px] opacity-80 leading-tight mt-0.5">
                  {t('Для лікаря та друку', 'For doctor & printing')}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setFormat('excel')}
              className={`min-h-[60px] px-3.5 py-2.5 rounded-2xl text-left transition flex items-center gap-3 ${
                format === 'excel'
                  ? 'bg-[#E6F4F2] border-2 border-[#0D7A72] text-[#0D7A72]'
                  : 'bg-slate-50 border border-slate-200 text-slate-700 hover:border-slate-300'
              }`}
            >
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  format === 'excel' ? 'bg-[#0D7A72] text-white' : 'bg-white text-slate-500 border border-slate-200'
                }`}
              >
                <FileSpreadsheet className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold leading-tight">Excel (.xlsx)</p>
                <p className="text-[11px] opacity-80 leading-tight mt-0.5">
                  {t('Таблиці по днях', 'Day-by-day tables')}
                </p>
              </div>
            </button>
          </div>
        </div>

        {/* Live summary & day-by-day preview */}
        <div className="rounded-2xl bg-[#F6FAF9] border border-[#0D7A72]/20 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#0D7A72]">
              {t('Попередній перегляд', 'Preview')} ({formatFullDateDot(reportData.fromDate)} — {formatFullDateDot(reportData.toDate)})
            </span>
            {reportData.adherencePercent !== null && (
              <span className="text-xs font-bold text-slate-800 tabular-nums">
                {t('Дотримання:', 'Adherence:')} {reportData.adherencePercent}%
              </span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-white border border-slate-200/80 px-2.5 py-2">
              <p className="text-lg font-extrabold text-slate-900 tabular-nums">
                {reportData.totalCourses}
              </p>
              <p className="text-[11px] font-medium text-slate-500">
                {t('Препаратів', 'Medications')}
              </p>
            </div>
            <div className="rounded-xl bg-white border border-slate-200/80 px-2.5 py-2">
              <p className="text-lg font-extrabold text-emerald-700 tabular-nums">
                {reportData.takenCount}
              </p>
              <p className="text-[11px] font-medium text-slate-500">
                {t('Прийнято', 'Taken')}
              </p>
            </div>
            <div className="rounded-xl bg-white border border-slate-200/80 px-2.5 py-2">
              <p className="text-lg font-extrabold text-rose-700 tabular-nums">
                {reportData.missedCount}
              </p>
              <p className="text-[11px] font-medium text-slate-500">
                {t('Пропущено', 'Missed')}
              </p>
            </div>
          </div>

          {reportData.days.length > 0 ? (
            <div className="rounded-xl bg-white border border-slate-200/80 p-3 space-y-3 max-h-56 overflow-y-auto overscroll-contain text-xs">
              {reportData.days.slice(0, 4).map((day) => (
                <div key={day.dateKey} className="space-y-1.5">
                  <p className="font-bold text-[#0D7A72] border-b border-slate-100 pb-1">
                    {day.headerText}
                  </p>
                  <div className="space-y-2">
                    {day.medications.map((med) => (
                      <div key={`${day.dateKey}-${med.medicationId}`} className="space-y-0.5 leading-snug">
                        <p className="font-bold text-slate-900">
                          {med.titleLine}
                        </p>
                        <p className="pl-3 text-slate-700">
                          {med.regimenText}
                          {med.missedLabel && (
                            <span className="text-rose-700 font-semibold">
                              {' '}({med.missedLabel})
                            </span>
                          )}
                        </p>
                        <p
                          className={`font-mono font-semibold tabular-nums ${
                            med.takenTimes.length > 0
                              ? 'text-[#0D7A72]'
                              : med.missedCount > 0
                              ? 'text-rose-700'
                              : 'text-slate-500'
                          }`}
                        >
                          {med.timesLine}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              {reportData.days.length > 4 && (
                <p className="text-[11px] font-medium text-slate-500 pt-1 border-t border-slate-100">
                  {isEn
                    ? `...and ${reportData.days.length - 4} more days in the exported file`
                    : `...та ще ${reportData.days.length - 4} дн. у сформованому файлі`}
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-500 bg-white rounded-xl border border-slate-200/80 px-3 py-2.5">
              {t(
                'За обраний діапазон дат немає записів про прийом ліків.',
                'No medication records found for the selected date range.'
              )}
            </p>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <button
            type="button"
            disabled={isExporting}
            onClick={() => handleExport('share')}
            className="flex-1 min-h-[48px] px-4 py-2.5 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] disabled:opacity-50 active:scale-[0.98] transition inline-flex items-center justify-center gap-2"
          >
            <Share2 className="w-4 h-4" />
            <span>
              {isExporting
                ? t('Формуємо звіт...', 'Generating report...')
                : isEn
                ? `Generate & share (${format === 'pdf' ? 'PDF' : 'Excel'})`
                : `Сформувати та надіслати (${format === 'pdf' ? 'PDF' : 'Excel'})`}
            </span>
          </button>

          <button
            type="button"
            disabled={isExporting}
            onClick={() => handleExport('save')}
            className="min-h-[48px] px-4 py-2.5 rounded-xl bg-slate-100 text-slate-900 text-sm font-semibold hover:bg-slate-200 disabled:opacity-50 active:scale-[0.98] transition inline-flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>{t('Зберегти файл', 'Save file')}</span>
          </button>
        </div>

        {statusMessage && (
          <div
            role="status"
            className={`rounded-xl px-3.5 py-2.5 text-xs font-medium flex items-start gap-2 ${
              statusMessage.type === 'success'
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border border-rose-200 text-rose-800'
            }`}
          >
            {statusMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span className="flex-1">{statusMessage.text}</span>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              aria-label={t('Закрити повідомлення', 'Dismiss message')}
              className="text-current opacity-70 hover:opacity-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
