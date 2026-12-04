import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  BellRing,
  Check,
  Clock,
  Plus,
  RotateCcw,
  SkipForward,
  UserPlus,
} from 'lucide-react';
import {
  DoseLog,
  DoseLogStatus,
  MEAL_TIMING_LABELS,
  Medication,
  PROFILE_COLOR_STYLES,
  Profile,
  SnoozedDose,
} from '../types/medication';
import {
  buildDailyDoses,
  formatCountdownToTime,
  formatDayNumber,
  formatDosageUk,
  formatUkrainianFullDate,
  formatWeekdayShort,
  getTodayKey,
  getWeekStripDates,
  PERIOD_LABELS,
  ScheduledDose,
  TimePeriod,
} from '../utils/schedule';
import { NotificationPermissionState } from '../utils/notifications';
import { MedicationFormIcon } from './MedicationFormIcon';

interface TodayScheduleViewProps {
  profiles: Profile[];
  medications: Medication[];
  logs: Record<string, DoseLog>;
  snoozed: SnoozedDose[];
  selectedDate: string;
  selectedProfileId: string | 'all';
  now: Date;
  permission: NotificationPermissionState;
  onSelectDate: (dateKey: string) => void;
  onSelectProfile: (profileId: string | 'all') => void;
  onLogDose: (medId: string, date: string, time: string, status: DoseLogStatus) => void;
  onClearDoseLog: (medId: string, date: string, time: string) => void;
  onSnoozeDose: (medId: string, date: string, time: string, minutes?: number) => void;
  onOpenAddMedication: (defaultProfileId?: string) => void;
  onOpenAddProfile: () => void;
  onEditMedication: (med: Medication) => void;
  onRequestNotifications: () => void;
}

const PERIOD_ORDER: TimePeriod[] = ['morning', 'afternoon', 'evening'];

export const TodayScheduleView: React.FC<TodayScheduleViewProps> = ({
  profiles,
  medications,
  logs,
  snoozed,
  selectedDate,
  selectedProfileId,
  now,
  permission,
  onSelectDate,
  onSelectProfile,
  onLogDose,
  onClearDoseLog,
  onSnoozeDose,
  onOpenAddMedication,
  onOpenAddProfile,
  onEditMedication,
  onRequestNotifications,
}) => {
  const [expandedDoseKey, setExpandedDoseKey] = useState<string | null>(null);
  const todayKey = getTodayKey();
  const weekDates = useMemo(() => getWeekStripDates(todayKey), [todayKey]);

  const dailyDoses = useMemo(
    () => buildDailyDoses(medications, profiles, logs, selectedDate, selectedProfileId, now),
    [medications, profiles, logs, selectedDate, selectedProfileId, now]
  );

  const groupedByPeriod = useMemo(() => {
    const groups: Record<TimePeriod, ScheduledDose[]> = {
      morning: [],
      afternoon: [],
      evening: [],
    };
    for (const dose of dailyDoses) {
      groups[dose.period].push(dose);
    }
    return groups;
  }, [dailyDoses]);

  const takenCount = dailyDoses.filter((d) => d.state === 'taken').length;
  const totalCount = dailyDoses.length;
  const progressRatio = totalCount > 0 ? takenCount / totalCount : 0;
  const ringCircumference = 2 * Math.PI * 24;
  const ringOffset = ringCircumference * (1 - progressRatio);

  const nextDose = useMemo(() => {
    if (selectedDate !== todayKey) {
      return dailyDoses.find((d) => d.state === 'upcoming' || d.state === 'due') || null;
    }
    return (
      dailyDoses.find((d) => d.state === 'due') ||
      dailyDoses.find((d) => d.state === 'upcoming') ||
      dailyDoses.find((d) => d.state === 'overdue') ||
      null
    );
  }, [dailyDoses, selectedDate, todayKey]);

  const snoozedMap = useMemo(() => new Map(snoozed.map((s) => [s.doseKey, s])), [snoozed]);

  const formatRecordedTime = (iso?: string) => {
    if (!iso) return '';
    const d = new Date(iso);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };

  return (
    <div className="space-y-6">
      {/* Gentle phone notification permission prompt if not yet granted */}
      {permission === 'default' && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-[#E6F4F2] border border-[#0D7A72]/20 p-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-white text-[#0D7A72] flex items-center justify-center shrink-0">
              <BellRing className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Увімкніть сповіщення на телефон
              </p>
              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                Щоб вчасно отримувати нагадування зі звуком та вібрацією про кожен прийом.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRequestNotifications}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] active:scale-[0.98] transition whitespace-nowrap shrink-0"
          >
            Дозволити
          </button>
        </div>
      )}

      {/* Profile Filter Switcher */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        <button
          type="button"
          onClick={() => onSelectProfile('all')}
          className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold transition whitespace-nowrap shrink-0 ${
            selectedProfileId === 'all'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-700 border border-slate-200/80 hover:border-slate-300'
          }`}
        >
          Уся родина
        </button>

        {profiles.map((profile) => {
          const isActive = selectedProfileId === profile.id;
          const colorStyle = PROFILE_COLOR_STYLES[profile.color];
          return (
            <button
              key={profile.id}
              type="button"
              onClick={() => onSelectProfile(profile.id)}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl text-sm font-semibold transition flex items-center gap-2 whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-slate-900 text-white'
                  : 'bg-white text-slate-700 border border-slate-200/80 hover:border-slate-300'
              }`}
            >
              <span
                className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center ${
                  isActive ? 'bg-white/20 text-white' : `${colorStyle.bg} ${colorStyle.text}`
                }`}
              >
                {profile.name.slice(0, 1).toUpperCase()}
              </span>
              <span>{profile.name}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={onOpenAddProfile}
          aria-label="Додати члена родини"
          className="min-h-[44px] px-3.5 py-2 rounded-xl text-sm font-medium text-slate-600 bg-white border border-dashed border-slate-300 hover:border-[#0D7A72] hover:text-[#0D7A72] transition flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          <span>Ще комусь</span>
        </button>
      </div>

      {/* Date Header + Horizontal Date Scroller */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            {formatUkrainianFullDate(selectedDate)}
          </h1>
          {selectedDate !== todayKey && (
            <button
              type="button"
              onClick={() => onSelectDate(todayKey)}
              className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold text-[#0D7A72] hover:bg-[#E6F4F2] transition whitespace-nowrap shrink-0"
            >
              До сьогодні
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {weekDates.map((dateKey) => {
            const isSelected = dateKey === selectedDate;
            const isToday = dateKey === todayKey;
            return (
              <button
                key={dateKey}
                type="button"
                onClick={() => onSelectDate(dateKey)}
                className={`min-w-[52px] min-h-[60px] px-2 py-2 rounded-2xl flex flex-col items-center justify-center gap-0.5 transition shrink-0 ${
                  isSelected
                    ? 'bg-slate-900 text-white'
                    : isToday
                    ? 'bg-[#E6F4F2] text-[#0D7A72] hover:bg-[#d7eeea]'
                    : 'bg-white text-slate-700 border border-slate-200/70 hover:border-slate-300'
                }`}
              >
                <span
                  className={`text-[11px] font-medium ${
                    isSelected ? 'text-slate-300' : isToday ? 'text-[#0D7A72]' : 'text-slate-500'
                  }`}
                >
                  {formatWeekdayShort(dateKey)}
                </span>
                <span className="text-base font-bold tabular-nums leading-tight">
                  {formatDayNumber(dateKey)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Daily Progress & Next Reminder Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Progress Ring Card */}
        <div className="rounded-2xl bg-white border border-slate-200/80 p-4 flex items-center gap-4">
          <div className="relative w-14 h-14 shrink-0">
            <svg className="w-14 h-14 -rotate-90" viewBox="0 0 56 56" aria-hidden="true">
              <circle
                cx="28"
                cy="28"
                r="24"
                fill="none"
                stroke="#E2E8F0"
                strokeWidth="5"
              />
              <circle
                cx="28"
                cy="28"
                r="24"
                fill="none"
                stroke="#0D7A72"
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className="transition-all duration-300"
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="text-xs font-bold text-slate-900 tabular-nums">
                {totalCount > 0 ? `${Math.round(progressRatio * 100)}%` : '0%'}
              </span>
            </div>
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Виконання за день</p>
            <p className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
              {takenCount} з {totalCount}
            </p>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {totalCount === 0
                ? 'Немає запланованих прийомів'
                : takenCount === totalCount
                ? 'Усі ліки на цей день прийнято'
                : `Залишилось ${totalCount - takenCount}`}
            </p>
          </div>
        </div>

        {/* Next Reminder Card */}
        <div className="rounded-2xl bg-white border border-slate-200/80 p-4 flex items-center justify-between gap-3">
          {nextDose ? (
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Clock className="w-3.5 h-3.5 text-[#0D7A72] shrink-0" />
                <span>
                  {nextDose.state === 'overdue'
                    ? 'Потребує відмітки'
                    : nextDose.state === 'due'
                    ? 'Час прийому'
                    : 'Наступний прийом'}
                </span>
                {selectedDate === todayKey && nextDose.state !== 'overdue' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-[#0D7A72]">
                      {formatCountdownToTime(nextDose.scheduledTime, now)}
                    </span>
                  </>
                )}
              </div>
              <p className="text-base font-bold text-slate-900 mt-1 truncate">
                {nextDose.medication.name}
              </p>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                <span className="font-mono font-semibold text-slate-800 tabular-nums">
                  {nextDose.scheduledTime}
                </span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>{formatDosageUk(nextDose.medication.dosageAmount, nextDose.medication.form)}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>{nextDose.profile.name}</span>
              </p>
            </div>
          ) : (
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-slate-500">Наступний прийом</p>
              <p className="text-base font-bold text-slate-900 mt-1">
                {totalCount > 0 ? 'На сьогодні все виконано' : 'Розклад вільний'}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                {totalCount > 0
                  ? 'Чудова регулярність прийому.'
                  : 'Додайте препарат, щоб отримувати нагадування.'}
              </p>
            </div>
          )}

          {nextDose && (
            <button
              type="button"
              onClick={() =>
                onLogDose(nextDose.medication.id, nextDose.date, nextDose.scheduledTime, 'taken')
              }
              aria-label={`Позначити ${nextDose.medication.name} як прийнято`}
              className="min-w-[48px] min-h-[48px] rounded-xl bg-[#0D7A72] text-white flex items-center justify-center hover:bg-[#0A645D] active:scale-[0.96] transition shrink-0"
            >
              <Check className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Empty State */}
      {dailyDoses.length === 0 ? (
        <div className="rounded-2xl bg-white border border-slate-200/80 p-8 text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center mx-auto">
            <Bell className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 mt-4">
            На цей день прийомів не заплановано
          </h2>
          <p className="text-sm text-slate-500 mt-1.5 max-w-sm mx-auto leading-relaxed">
            Додайте ліки для себе, дитини чи близьких — оберіть форму, кількість штук, частоту на день та тривалість курсу.
          </p>
          <button
            type="button"
            onClick={() =>
              onOpenAddMedication(selectedProfileId === 'all' ? undefined : selectedProfileId)
            }
            className="mt-5 inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-2.5 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] active:scale-[0.98] transition"
          >
            <Plus className="w-4 h-4" />
            <span>Додати ліки</span>
          </button>
        </div>
      ) : (
        /* Schedule Groups */
        <div className="space-y-5">
          {PERIOD_ORDER.map((period) => {
            const doses = groupedByPeriod[period];
            if (doses.length === 0) return null;

            return (
              <section key={period} aria-label={PERIOD_LABELS[period]} className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-sm font-semibold text-slate-600">{PERIOD_LABELS[period]}</h2>
                  <span className="text-xs text-slate-400 tabular-nums">
                    {doses.filter((d) => d.state === 'taken').length} / {doses.length}
                  </span>
                </div>

                <div className="rounded-2xl bg-white border border-slate-200/80 divide-y divide-slate-100 overflow-hidden">
                  {doses.map((dose) => {
                    const isExpanded = expandedDoseKey === dose.doseKey;
                    const colorStyle = PROFILE_COLOR_STYLES[dose.profile.color];
                    const snoozedInfo = snoozedMap.get(dose.doseKey);
                    const dosageLabel = formatDosageUk(
                      dose.medication.dosageAmount,
                      dose.medication.form,
                      dose.medication.strength
                    );

                    return (
                      <div key={dose.doseKey} className="transition-colors">
                        <div className="flex items-center gap-3 p-4">
                          {/* Tap row body to expand actions */}
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedDoseKey(isExpanded ? null : dose.doseKey)
                            }
                            className="flex items-center gap-3.5 flex-1 min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D7A72] rounded-xl"
                          >
                            {/* Time & Form Icon */}
                            <div className="flex flex-col items-center justify-center shrink-0 w-12">
                              <span
                                className={`font-mono text-sm font-semibold tabular-nums ${
                                  dose.state === 'taken'
                                    ? 'text-slate-400 line-through'
                                    : dose.state === 'overdue'
                                    ? 'text-amber-700'
                                    : dose.state === 'due'
                                    ? 'text-[#0D7A72]'
                                    : 'text-slate-800'
                                }`}
                              >
                                {dose.scheduledTime}
                              </span>
                              <div
                                className={`mt-1 w-8 h-8 rounded-full flex items-center justify-center ${
                                  dose.state === 'taken'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : dose.state === 'skipped'
                                    ? 'bg-slate-100 text-slate-400'
                                    : `${colorStyle.bg} ${colorStyle.text}`
                                }`}
                              >
                                <MedicationFormIcon
                                  form={dose.medication.form}
                                  className="w-4 h-4"
                                />
                              </div>
                            </div>

                            {/* Details */}
                            <div className="min-w-0 flex-1">
                              <p
                                className={`text-base font-semibold truncate ${
                                  dose.state === 'taken' || dose.state === 'skipped'
                                    ? 'text-slate-400 line-through'
                                    : 'text-slate-900'
                                }`}
                              >
                                {dose.medication.name}
                              </p>

                              {/* Clean unboxed metadata with middle dot separator */}
                              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500 mt-0.5">
                                <span className="font-medium text-slate-700">{dosageLabel}</span>
                                <span aria-hidden="true">·</span>
                                <span>{dose.profile.name}</span>
                                {dose.medication.mealTiming !== 'any' && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{MEAL_TIMING_LABELS[dose.medication.mealTiming]}</span>
                                  </>
                                )}
                              </div>

                              {/* Explicit semantic state with icon + text (never color alone) */}
                              <div className="mt-1 flex items-center gap-1.5 text-xs">
                                {dose.state === 'taken' && (
                                  <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                                    <Check className="w-3.5 h-3.5" />
                                    Прийнято о {formatRecordedTime(dose.log?.recordedAt)}
                                  </span>
                                )}
                                {dose.state === 'skipped' && (
                                  <span className="inline-flex items-center gap-1 text-slate-500 font-medium">
                                    <SkipForward className="w-3.5 h-3.5" />
                                    Пропущено
                                  </span>
                                )}
                                {dose.state === 'overdue' && (
                                  <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                                    <AlertCircle className="w-3.5 h-3.5" />
                                    Час прийому минув
                                  </span>
                                )}
                                {dose.state === 'due' && (
                                  <span className="inline-flex items-center gap-1 text-[#0D7A72] font-semibold">
                                    <BellRing className="w-3.5 h-3.5" />
                                    Час прийому зараз
                                  </span>
                                )}
                                {snoozedInfo && dose.state !== 'taken' && dose.state !== 'skipped' && (
                                  <span className="inline-flex items-center gap-1 text-slate-500">
                                    <Clock className="w-3.5 h-3.5" />
                                    Відкладено до{' '}
                                    {`${String(new Date(snoozedInfo.snoozeUntil).getHours()).padStart(
                                      2,
                                      '0'
                                    )}:${String(
                                      new Date(snoozedInfo.snoozeUntil).getMinutes()
                                    ).padStart(2, '0')}`}
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>

                          {/* One-tap Complete / Undo Check Button (44x44px hitbox) */}
                          <button
                            type="button"
                            onClick={() => {
                              if (dose.state === 'taken') {
                                onClearDoseLog(
                                  dose.medication.id,
                                  dose.date,
                                  dose.scheduledTime
                                );
                              } else {
                                onLogDose(
                                  dose.medication.id,
                                  dose.date,
                                  dose.scheduledTime,
                                  'taken'
                                );
                              }
                            }}
                            aria-label={
                              dose.state === 'taken'
                                ? `Скасувати відмітку для ${dose.medication.name}`
                                : `Прийняти ${dose.medication.name}`
                            }
                            className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center transition active:scale-[0.95] shrink-0 ${
                              dose.state === 'taken'
                                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                : dose.state === 'due'
                                ? 'bg-[#0D7A72] text-white hover:bg-[#0A645D]'
                                : 'bg-slate-100 text-slate-500 hover:bg-[#E6F4F2] hover:text-[#0D7A72]'
                            }`}
                          >
                            <Check className="w-5 h-5" />
                          </button>
                        </div>

                        {/* Expandable Quick Action Strip */}
                        {isExpanded && (
                          <div className="px-4 pb-4 pt-1 flex flex-wrap items-center gap-2 bg-slate-50/70 border-t border-slate-100">
                            {dose.state !== 'taken' && (
                              <button
                                type="button"
                                onClick={() => {
                                  onLogDose(
                                    dose.medication.id,
                                    dose.date,
                                    dose.scheduledTime,
                                    'taken'
                                  );
                                  setExpandedDoseKey(null);
                                }}
                                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#0D7A72] text-white text-xs font-semibold hover:bg-[#0A645D] transition flex items-center gap-1.5"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Прийнято
                              </button>
                            )}

                            {dose.state !== 'taken' && dose.state !== 'skipped' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onSnoozeDose(
                                      dose.medication.id,
                                      dose.date,
                                      dose.scheduledTime,
                                      10
                                    );
                                    setExpandedDoseKey(null);
                                  }}
                                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:border-slate-300 transition flex items-center gap-1.5"
                                >
                                  <Clock className="w-3.5 h-3.5" />
                                  Через 10 хв
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onLogDose(
                                      dose.medication.id,
                                      dose.date,
                                      dose.scheduledTime,
                                      'skipped'
                                    );
                                    setExpandedDoseKey(null);
                                  }}
                                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-600 text-xs font-semibold hover:border-slate-300 transition flex items-center gap-1.5"
                                >
                                  <SkipForward className="w-3.5 h-3.5" />
                                  Пропустити
                                </button>
                              </>
                            )}

                            {(dose.state === 'taken' || dose.state === 'skipped') && (
                              <button
                                type="button"
                                onClick={() => {
                                  onClearDoseLog(
                                    dose.medication.id,
                                    dose.date,
                                    dose.scheduledTime
                                  );
                                  setExpandedDoseKey(null);
                                }}
                                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:border-slate-300 transition flex items-center gap-1.5"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                Скасувати відмітку
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                onEditMedication(dose.medication);
                                setExpandedDoseKey(null);
                              }}
                              className="min-h-[40px] px-3.5 py-2 rounded-xl text-slate-600 text-xs font-semibold hover:text-slate-900 transition ml-auto"
                            >
                              Налаштувати курс
                            </button>

                            {dose.medication.notes && (
                              <p className="w-full text-xs text-slate-500 pt-1">
                                Примітка: {dose.medication.notes}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
