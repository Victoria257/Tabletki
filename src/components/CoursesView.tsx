import React, { useMemo, useState } from 'react';
import {
  Archive,
  BriefcaseMedical,
  CheckCircle2,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  CabinetItem,
  DoseLog,
  MEAL_TIMING_LABELS,
  Medication,
  PROFILE_COLOR_STYLES,
  Profile,
} from '../types/medication';
import { formatQuantityWithUnit, getCabinetStockInfo } from '../utils/cabinet';
import {
  formatDaysUk,
  formatDosageUk,
  formatShortDate,
  formatTimesPerDayUk,
  getCourseProgress,
  getFormDisplayLabel,
  getMedicationArchiveStats,
  isMedicationArchived,
} from '../utils/schedule';
import { MedicationFormIcon } from './MedicationFormIcon';
import { ProfileAvatar } from './ProfileAvatar';

interface CoursesViewProps {
  profiles: Profile[];
  medications: Medication[];
  cabinetItems: CabinetItem[];
  logs: Record<string, DoseLog>;
  selectedProfileId: string | 'all';
  onSelectProfile: (profileId: string | 'all') => void;
  onAddMedication: (defaultProfileId?: string) => void;
  onEditMedication: (med: Medication) => void;
  onToggleActive: (id: string, active: boolean) => void;
  onCompleteMedication: (id: string) => void;
  onRepeatCourse: (id: string) => void;
  onDeleteMedication: (id: string) => void;
}

type CoursesTab = 'active' | 'archive';

export const CoursesView: React.FC<CoursesViewProps> = ({
  profiles,
  medications,
  cabinetItems,
  logs,
  selectedProfileId,
  onSelectProfile,
  onAddMedication,
  onEditMedication,
  onToggleActive,
  onCompleteMedication,
  onRepeatCourse,
  onDeleteMedication,
}) => {
  const [sectionTab, setSectionTab] = useState<CoursesTab>('active');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [recentlyArchivedName, setRecentlyArchivedName] = useState<string | null>(null);

  const profileMap = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const cabinetMap = useMemo(() => new Map(cabinetItems.map((c) => [c.id, c])), [cabinetItems]);
  const medMap = useMemo(() => new Map(medications.map((m) => [m.id, m])), [medications]);

  const filtered = useMemo(() => {
    return medications.filter(
      (m) => selectedProfileId === 'all' || m.profileId === selectedProfileId
    );
  }, [medications, selectedProfileId]);

  const activeCourses = useMemo(
    () => filtered.filter((m) => m.active && !isMedicationArchived(m)),
    [filtered]
  );

  const pausedCourses = useMemo(
    () => filtered.filter((m) => !m.active && !isMedicationArchived(m)),
    [filtered]
  );

  const archivedCourses = useMemo(
    () =>
      filtered
        .filter((m) => isMedicationArchived(m))
        .sort((a, b) => {
          const aDate = a.archivedAt || getCourseProgress(a).endDate || a.startDate;
          const bDate = b.archivedAt || getCourseProgress(b).endDate || b.startDate;
          return bDate.localeCompare(aDate);
        }),
    [filtered]
  );

  const activeTotalCount = activeCourses.length + pausedCourses.length;

  const isSelfOnlyList = useMemo(() => {
    const visibleList =
      sectionTab === 'active' ? [...activeCourses, ...pausedCourses] : archivedCourses;
    return (
      visibleList.length > 0 &&
      visibleList.every((m) => {
        const p = profileMap.get(m.profileId);
        return Boolean(p && (p.relation === 'self' || p.id === 'profile-self'));
      })
    );
  }, [sectionTab, activeCourses, pausedCourses, archivedCourses, profileMap]);

  const handleMarkCompleted = (med: Medication) => {
    onCompleteMedication(med.id);
    setRecentlyArchivedName(med.name);
  };

  const renderActiveCard = (med: Medication) => {
    const profile = profileMap.get(med.profileId);
    const colorStyle = profile ? PROFILE_COLOR_STYLES[profile.color] : PROFILE_COLOR_STYLES.teal;
    const progress = getCourseProgress(med);
    const formLabel = getFormDisplayLabel(med.form, med.customForm);
    const isConfirming = confirmDeleteId === med.id;

    return (
      <div key={med.id} className="p-4 sm:p-5 space-y-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="shrink-0">
              {profile && !isSelfOnlyList ? (
                <ProfileAvatar profile={profile} size="lg" ring />
              ) : (
                <div
                  className={`w-12 h-12 rounded-full flex items-center justify-center ${colorStyle.bg} ${colorStyle.text}`}
                >
                  <MedicationFormIcon form={med.form} className="w-5 h-5" />
                </div>
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 truncate">{med.name}</h3>
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500 mt-0.5">
                {profile && !isSelfOnlyList && (
                  <>
                    <span className="font-semibold text-slate-700">{profile.name}</span>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                <span>{formLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{formatDosageUk(med.dosageAmount, med.form, med.strength, med.customForm)}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onEditMedication(med)}
            aria-label={`Редагувати ${med.name}`}
            className="min-w-[44px] min-h-[44px] rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center transition shrink-0"
          >
            <Pencil className="w-4 h-4" />
          </button>
        </div>

        {/* Schedule & Duration details */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
          {med.scheduleMode === 'interval' && med.intervalHours ? (
            <>
              <span className="font-medium text-slate-800">
                Кожні {String(med.intervalHours).replace('.', ',')} год
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-800 tabular-nums">
                {med.scheduleTimes.join(', ')}
              </span>
            </>
          ) : med.scheduleMode === 'after_med' && med.afterMedicationId ? (
            <>
              <span className="font-medium text-slate-800">
                Через {med.afterMinutes ?? 30} хв після «
                {medMap.get(med.afterMedicationId)?.name || 'препарату'}»
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-800 tabular-nums">
                {med.scheduleTimes.join(', ')}
              </span>
            </>
          ) : (
            <>
              <span className="font-medium text-slate-800">{formatTimesPerDayUk(med.timesPerDay)}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-800 tabular-nums">
                {med.scheduleTimes.join(', ')}
              </span>
            </>
          )}
          {med.mealTiming !== 'any' && (
            <>
              <span aria-hidden="true">·</span>
              <span>{MEAL_TIMING_LABELS[med.mealTiming]}</span>
            </>
          )}
        </div>

        {med.minIntervalHours && (
          <p className="text-xs text-[#0D7A72] font-medium">
            Між прийомами не менше {String(med.minIntervalHours).replace('.', ',')} год
            {med.autoShiftOnDelay !== false ? ' (автозсув при запізненні)' : ''}
          </p>
        )}

        {/* Course Duration Progress */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>
              {!med.active
                ? 'На паузі'
                : med.durationDays === null
                ? `Постійний прийом з ${formatShortDate(med.startDate)}`
                : progress.isNotStarted
                ? `Почнеться ${formatShortDate(med.startDate)} · ${formatDaysUk(med.durationDays)}`
                : `День ${progress.currentDay} з ${progress.totalDays}`}
            </span>
            {progress.endDate && (
              <span className="tabular-nums">
                {formatShortDate(med.startDate)} — {formatShortDate(progress.endDate)}
              </span>
            )}
          </div>
          {med.durationDays !== null && (
            <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#0D7A72] transition-all"
                style={{ width: `${progress.percent}%` }}
              />
            </div>
          )}
        </div>

        {med.cabinetItemId && (() => {
          const cab = cabinetMap.get(med.cabinetItemId);
          if (!cab) return null;
          const stock = getCabinetStockInfo(cab, medications);
          return (
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
              <span className="inline-flex items-center gap-1 font-semibold text-[#0D7A72]">
                <BriefcaseMedical className="w-3.5 h-3.5" />
                З аптечки: {formatQuantityWithUnit(cab.quantity, cab.unit)}
              </span>
              {stock.wholeDaysRemaining !== null && (
                <>
                  <span className="text-slate-400" aria-hidden="true">·</span>
                  <span
                    className={
                      stock.lowStockMilestone !== null
                        ? 'font-semibold text-amber-700'
                        : 'text-slate-500'
                    }
                  >
                    {stock.lowStockMilestone === 0
                      ? 'запас закінчився'
                      : `вистачить на ~${formatDaysUk(Math.max(1, stock.wholeDaysRemaining))}`}
                  </span>
                </>
              )}
            </div>
          );
        })()}

        {med.notes && <p className="text-xs text-slate-500">{med.notes}</p>}

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => handleMarkCompleted(med)}
            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#E6F4F2] text-[#0D7A72] text-xs font-semibold hover:bg-[#d7eeea] active:scale-[0.98] transition inline-flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Завершено</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleActive(med.id, !med.active)}
            className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition inline-flex items-center gap-1.5"
          >
            {med.active ? (
              <>
                <Pause className="w-3.5 h-3.5" />
                <span>На паузу</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                <span>Відновити</span>
              </>
            )}
          </button>

          {!isConfirming ? (
            <button
              type="button"
              onClick={() => setConfirmDeleteId(med.id)}
              className="min-h-[40px] px-3 py-1.5 rounded-xl text-rose-700 hover:bg-rose-50 text-xs font-semibold transition inline-flex items-center gap-1.5 ml-auto"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Видалити</span>
            </button>
          ) : (
            <div className="flex items-center gap-1.5 ml-auto">
              <button
                type="button"
                onClick={() => {
                  onDeleteMedication(med.id);
                  setConfirmDeleteId(null);
                }}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 transition"
              >
                Точно видалити
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="min-h-[40px] px-2.5 py-1.5 rounded-xl text-slate-500 text-xs font-semibold hover:text-slate-800 transition"
              >
                Ні
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderArchivedCard = (med: Medication) => {
    const profile = profileMap.get(med.profileId);
    const colorStyle = profile ? PROFILE_COLOR_STYLES[profile.color] : PROFILE_COLOR_STYLES.teal;
    const formLabel = getFormDisplayLabel(med.form, med.customForm);
    const stats = getMedicationArchiveStats(med, logs);
    const isConfirming = confirmDeleteId === med.id;

    return (
      <div key={med.id} className="p-4 sm:p-5 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="shrink-0 opacity-85">
              {profile && !isSelfOnlyList ? (
                <ProfileAvatar profile={profile} size="lg" ring />
              ) : (
                <div
                  className={`w-12 h-12 rounded-full flex items-center justify-center ${colorStyle.bg} ${colorStyle.text}`}
                >
                  <MedicationFormIcon form={med.form} className="w-5 h-5" />
                </div>
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-800 truncate">{med.name}</h3>
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500 mt-0.5">
                {profile && !isSelfOnlyList && (
                  <>
                    <span className="font-semibold text-slate-700">{profile.name}</span>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                <span>{formLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{formatDosageUk(med.dosageAmount, med.form, med.strength, med.customForm)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Completion status & history metadata */}
        <div className="space-y-1 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {stats.reason === 'manual' ? 'Завершено вручну' : 'Курс закінчився'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {formatShortDate(med.startDate)}
              {stats.finishedDate ? ` — ${formatShortDate(stats.finishedDate)}` : ''}
            </span>
            {med.durationDays !== null && (
              <>
                <span aria-hidden="true">·</span>
                <span>{formatDaysUk(med.durationDays)}</span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-slate-500">
            <span>{formatTimesPerDayUk(med.timesPerDay)}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              Прийнято:{' '}
              <strong className="font-semibold text-slate-700">
                {stats.plannedTotal !== null
                  ? `${stats.takenCount} з ${stats.plannedTotal}`
                  : stats.takenCount}
              </strong>
            </span>
            {stats.skippedCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">Пропущено: {stats.skippedCount}</span>
              </>
            )}
          </div>
        </div>

        {med.notes && <p className="text-xs text-slate-500">{med.notes}</p>}

        {/* Archive actions */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              onRepeatCourse(med.id);
              setSectionTab('active');
              setRecentlyArchivedName(null);
            }}
            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold hover:bg-slate-200 transition inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Повторити курс</span>
          </button>

          {!isConfirming ? (
            <button
              type="button"
              onClick={() => setConfirmDeleteId(med.id)}
              className="min-h-[40px] px-3 py-1.5 rounded-xl text-rose-700 hover:bg-rose-50 text-xs font-semibold transition inline-flex items-center gap-1.5 ml-auto"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Видалити</span>
            </button>
          ) : (
            <div className="flex items-center gap-1.5 ml-auto">
              <button
                type="button"
                onClick={() => {
                  onDeleteMedication(med.id);
                  setConfirmDeleteId(null);
                }}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 transition"
              >
                Точно видалити
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="min-h-[40px] px-2.5 py-1.5 rounded-xl text-slate-500 text-xs font-semibold hover:text-slate-800 transition"
              >
                Ні
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
          Усі ліки та архів
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Активні курси та історія завершених прийомів.
        </p>
      </div>

      {/* Segmented Switcher: Active vs Archive */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-slate-200/70">
        <button
          type="button"
          onClick={() => setSectionTab('active')}
          className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold transition flex items-center justify-center gap-2 whitespace-nowrap ${
            sectionTab === 'active'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <span>Активні</span>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {activeTotalCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setSectionTab('archive');
            setRecentlyArchivedName(null);
          }}
          className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold transition flex items-center justify-center gap-2 whitespace-nowrap ${
            sectionTab === 'archive'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Archive className="w-4 h-4" />
          <span>Архів</span>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {archivedCourses.length}
          </span>
        </button>
      </div>

      {/* Confirmation banner after moving a medication to archive */}
      {recentlyArchivedName && sectionTab === 'active' && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#E6F4F2] border border-[#0D7A72]/20 px-4 py-3 text-xs">
          <span className="text-slate-800">
            <strong className="font-semibold">{recentlyArchivedName}</strong> перенесено в архів.
          </span>
          <button
            type="button"
            onClick={() => {
              setSectionTab('archive');
              setRecentlyArchivedName(null);
            }}
            className="font-semibold text-[#0D7A72] hover:underline whitespace-nowrap shrink-0"
          >
            Відкрити архів
          </button>
        </div>
      )}

      {/* Filter by person */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {(() => {
          const pool = medications.filter((m) =>
            sectionTab === 'archive' ? isMedicationArchived(m) : !isMedicationArchived(m)
          );
          return (
            <>
              <button
                type="button"
                onClick={() => onSelectProfile('all')}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-sm font-semibold transition whitespace-nowrap shrink-0 ${
                  selectedProfileId === 'all'
                    ? 'bg-[#0D7A72] text-white'
                    : 'bg-white text-slate-700 border border-slate-200/80'
                }`}
              >
                Усі ({pool.length})
              </button>
              {profiles.map((p) => {
                const count = pool.filter((m) => m.profileId === p.id).length;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelectProfile(p.id)}
                    className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-sm font-semibold transition whitespace-nowrap shrink-0 ${
                      selectedProfileId === p.id
                        ? 'bg-[#0D7A72] text-white'
                        : 'bg-white text-slate-700 border border-slate-200/80'
                    }`}
                  >
                    {p.name} ({count})
                  </button>
                );
              })}
            </>
          );
        })()}
      </div>

      {sectionTab === 'active' ? (
        activeTotalCount === 0 ? (
          <div className="rounded-2xl bg-white border border-slate-200/80 p-8 text-center">
            <p className="text-base font-bold text-slate-900">Немає активних курсів</p>
            <p className="text-sm text-slate-500 mt-1">
              Додайте препарат, щоб отримувати нагадування за розкладом, або повторіть курс з архіву.
            </p>
            <button
              type="button"
              onClick={() =>
                onAddMedication(selectedProfileId === 'all' ? undefined : selectedProfileId)
              }
              className="mt-4 inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] transition"
            >
              <Plus className="w-4 h-4" />
              <span>Додати ліки</span>
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            {activeCourses.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-sm font-semibold text-slate-600 px-1">
                  Активні курси ({activeCourses.length})
                </h2>
                <div className="rounded-2xl bg-white border border-slate-200/80 divide-y divide-slate-100">
                  {activeCourses.map(renderActiveCard)}
                </div>
              </section>
            )}

            {pausedCourses.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-sm font-semibold text-slate-600 px-1">
                  На паузі ({pausedCourses.length})
                </h2>
                <div className="rounded-2xl bg-white border border-slate-200/80 divide-y divide-slate-100 opacity-90">
                  {pausedCourses.map(renderActiveCard)}
                </div>
              </section>
            )}
          </div>
        )
      ) : archivedCourses.length === 0 ? (
        <div className="rounded-2xl bg-white border border-slate-200/80 p-8 text-center">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
            <Archive className="w-6 h-6" />
          </div>
          <p className="text-base font-bold text-slate-900 mt-4">Архів прийому порожній</p>
          <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto leading-relaxed">
            Ліки потрапляють сюди автоматично після закінчення курсу або коли ви натискаєте «Завершено».
          </p>
        </div>
      ) : (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-slate-600 px-1">
            Завершені курси ({archivedCourses.length})
          </h2>
          <div className="rounded-2xl bg-white border border-slate-200/80 divide-y divide-slate-100">
            {archivedCourses.map(renderArchivedCard)}
          </div>
        </section>
      )}
    </div>
  );
};
