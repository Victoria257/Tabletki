import React, { useEffect } from 'react';
import { BellRing, Check, Clock, SkipForward, X } from 'lucide-react';
import {
  ActiveAlert,
  MEAL_TIMING_LABELS,
} from '../types/medication';
import { formatDosageUk } from '../utils/schedule';
import { MedicationFormIcon } from './MedicationFormIcon';
import { ProfileAvatar } from './ProfileAvatar';

interface ReminderAlertModalProps {
  alert: ActiveAlert | null;
  hideSelfIdentity?: boolean;
  onTake: () => void;
  onSnooze10: () => void;
  onSnooze60: () => void;
  onSkip: () => void;
  onDismiss: () => void;
}

export const ReminderAlertModal: React.FC<ReminderAlertModalProps> = ({
  alert,
  hideSelfIdentity = false,
  onTake,
  onSnooze10,
  onSnooze60,
  onSkip,
  onDismiss,
}) => {
  useEffect(() => {
    if (!alert) return;

    const scrollY = window.scrollY;
    const prevBodyOverflow = document.body.style.overflow;
    const prevBodyOverscroll = document.body.style.overscrollBehavior;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevHtmlOverscroll = document.documentElement.style.overscrollBehavior;

    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';
    document.documentElement.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehavior = 'none';

    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.body.style.overscrollBehavior = prevBodyOverscroll;
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.documentElement.style.overscrollBehavior = prevHtmlOverscroll;
      window.scrollTo(0, scrollY);
    };
  }, [alert]);

  if (!alert) return null;

  const dosage = formatDosageUk(
    alert.medication.dosageAmount,
    alert.medication.form,
    alert.medication.strength,
    alert.medication.customForm
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs sm:p-4 overscroll-none touch-none"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="reminder-alert-title"
    >
      <div className="w-full sm:max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain touch-auto bg-white rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl space-y-5 pb-safe">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center shrink-0">
              <BellRing className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#0D7A72]">
                {alert.isTest
                  ? 'Тестове нагадування'
                  : alert.afterOneHourSnooze
                  ? 'Повторне нагадування (через 1 год)'
                  : 'Час прийому ліків'}
              </p>
              <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums leading-tight">
                {alert.scheduledTime}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onDismiss}
            aria-label="Закрити та відкласти на 10 хвилин"
            className="min-w-[44px] min-h-[44px] -mr-2 -mt-1 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Medication Summary */}
        <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 space-y-2">
          <div className="flex items-center gap-3.5">
            {hideSelfIdentity &&
            (alert.profile.relation === 'self' || alert.profile.id === 'profile-self') ? (
              <div className="w-12 h-12 rounded-full bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center shrink-0">
                <MedicationFormIcon form={alert.medication.form} className="w-5 h-5" />
              </div>
            ) : (
              <ProfileAvatar profile={alert.profile} size="lg" ring />
            )}
            <div className="min-w-0">
              <h2 id="reminder-alert-title" className="text-lg font-bold text-slate-900 truncate">
                {alert.medication.name}
              </h2>
              {!(
                hideSelfIdentity &&
                (alert.profile.relation === 'self' || alert.profile.id === 'profile-self')
              ) && (
                <p className="text-xs text-slate-600">
                  Кому:{' '}
                  <strong className="font-semibold text-slate-900">{alert.profile.name}</strong>
                </p>
              )}
            </div>
          </div>

          <div className="pt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-700">
            <span className="font-semibold text-slate-900">{dosage}</span>
            {alert.medication.mealTiming !== 'any' && (
              <>
                <span aria-hidden="true">·</span>
                <span>{MEAL_TIMING_LABELS[alert.medication.mealTiming]}</span>
              </>
            )}
          </div>

          {alert.medication.minIntervalHours && (
            <p className="text-xs text-[#0D7A72] font-medium pt-0.5">
              Між прийомами не менше {String(alert.medication.minIntervalHours).replace('.', ',')} год
            </p>
          )}

          {alert.medication.notes && (
            <p className="text-xs text-slate-500 pt-1">{alert.medication.notes}</p>
          )}
        </div>

        {/* Actions */}
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={onTake}
            className="w-full min-h-[52px] rounded-xl bg-[#16A34A] text-white text-base font-semibold hover:bg-[#15803D] active:scale-[0.98] transition flex items-center justify-center gap-2"
          >
            <Check className="w-5 h-5" />
            <span>{alert.isTest ? 'Чудово, працює' : 'Прийнято'}</span>
          </button>

          {!alert.isTest && (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={onSnooze10}
                  className="min-h-[48px] rounded-xl bg-slate-100 text-slate-800 text-sm font-semibold hover:bg-slate-200 transition flex items-center justify-center gap-1.5"
                >
                  <Clock className="w-4 h-4" />
                  <span>Через 10 хв</span>
                </button>

                {alert.afterOneHourSnooze ? (
                  <button
                    type="button"
                    onClick={onSkip}
                    className="min-h-[48px] rounded-xl border border-slate-200 text-slate-600 text-sm font-semibold hover:bg-slate-50 transition flex items-center justify-center gap-1.5"
                  >
                    <SkipForward className="w-4 h-4" />
                    <span>Пропустити</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onSnooze60}
                    className="min-h-[48px] rounded-xl border border-slate-200 text-slate-700 text-sm font-semibold hover:bg-slate-50 transition flex items-center justify-center gap-1.5"
                  >
                    <Clock className="w-4 h-4" />
                    <span>Через 1 год</span>
                  </button>
                )}
              </div>

              <p className="text-center text-[11px] text-slate-400">
                Якщо закрити без вибору — нагадування повториться через 10 хв
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
