import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  BellRing,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Monitor,
  Pill,
  Plus,
  RefreshCw,
  RotateCcw,
  SkipForward,
  UserPlus,
  X,
} from 'lucide-react';
import {
  getMealTimingLabel,
  getPeriodLabel,
  getProfileDisplayName,
  useI18n,
} from '../i18n';
import {
  CabinetAlert,
  DoseLog,
  DoseLogStatus,
  Medication,
  NotificationSettings,
  Profile,
  SnoozedDose,
} from '../types/medication';
import {
  addDays,
  buildDailyDoses,
  formatDayNumber,
  formatDosageUk,
  formatUkrainianFullDate,
  formatWeekdayShort,
  getTodayKey,
  getWeekStripDates,
  ScheduledDose,
  TimePeriod,
} from '../utils/schedule';
import { NativeSoundStatus } from '../utils/nativeNotifications';
import { NotificationPermissionState } from '../utils/notifications';
import { PairedWindowsDevice } from '../utils/windowsPair';
import { FullCalendarModal } from './FullCalendarModal';
import { ProfileAvatar } from './ProfileAvatar';
import { SoundCheckBanner } from './SoundCheckBanner';

interface TodayScheduleViewProps {
  profiles: Profile[];
  medications: Medication[];
  logs: Record<string, DoseLog>;
  snoozed: SnoozedDose[];
  cabinetAlerts: CabinetAlert[];
  selectedDate: string;
  selectedProfileId: string | 'all';
  now: Date;
  permission: NotificationPermissionState;
  notificationSettings: NotificationSettings;
  deviceSoundStatus: NativeSoundStatus | null;
  onSelectDate: (dateKey: string) => void;
  onSelectProfile: (profileId: string | 'all') => void;
  onLogDose: (medId: string, date: string, time: string, status: DoseLogStatus) => void;
  onClearDoseLog: (medId: string, date: string, time: string) => void;
  onSnoozeDose: (
    medId: string,
    date: string,
    time: string,
    minutes?: number,
    afterOneHourSnooze?: boolean
  ) => void;
  onOpenAddMedication: (defaultProfileId?: string, options?: { startDate?: string; singleDose?: boolean }) => void;
  onOpenAddProfile: () => void;
  onOpenCabinet: () => void;
  onEditMedication: (med: Medication) => void;
  onRequestNotifications: () => void;
  onEnableAppSoundAndVibration: () => void;
  onOpenDeviceSettings: (target: 'sound' | 'notifications' | 'channel') => void;
  onRefreshSoundStatus: () => void;
  pairedWindowsDevice: PairedWindowsDevice | null;
  winSyncBusy: boolean;
  winSyncBanner: { ok: boolean; text: string } | null;
  onSyncWindowsDoses: () => void;
  onDismissWinSyncBanner: () => void;
}

const PERIOD_ORDER: TimePeriod[] = ['night', 'morning', 'afternoon', 'evening'];
const DISMISSED_ALERTS_STORAGE_KEY = 'vchasno_dismissed_schedule_alerts_v1';

function loadDismissedScheduleAlertIds(): string[] {
  try {
    const raw = localStorage.getItem(DISMISSED_ALERTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export const TodayScheduleView: React.FC<TodayScheduleViewProps> = ({
  profiles,
  medications,
  logs,
  snoozed,
  cabinetAlerts,
  selectedDate,
  selectedProfileId,
  now,
  permission,
  notificationSettings,
  deviceSoundStatus,
  onSelectDate,
  onSelectProfile,
  onLogDose,
  onClearDoseLog,
  onSnoozeDose,
  onOpenAddMedication,
  onOpenAddProfile,
  onOpenCabinet,
  onEditMedication,
  onRequestNotifications,
  onEnableAppSoundAndVibration,
  onOpenDeviceSettings,
  onRefreshSoundStatus,
  pairedWindowsDevice,
  winSyncBusy,
  winSyncBanner,
  onSyncWindowsDoses,
  onDismissWinSyncBanner,
}) => {
  const { lang, isEn, t } = useI18n();
  const [expandedDoseKey, setExpandedDoseKey] = useState<string | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [dismissedAlertIds, setDismissedAlertIds] = useState<string[]>(loadDismissedScheduleAlertIds);
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const swipeStartRef = useRef<{ x: number; y: number; time: number; ignore: boolean } | null>(null);
  const todayKey = getTodayKey();

  useEffect(() => {
    setExpandedDoseKey(null);
  }, [selectedDate]);

  const weekDates = useMemo(() => {
    const defaultStrip = getWeekStripDates(todayKey);
    if (defaultStrip.includes(selectedDate)) {
      return defaultStrip;
    }
    return getWeekStripDates(selectedDate);
  }, [todayKey, selectedDate]);

  // Smoothly scroll expanded medication card so its action buttons never hide behind the bottom nav bar
  useEffect(() => {
    if (!expandedDoseKey) return;
    const rafId = window.requestAnimationFrame(() => {
      const cardEl = cardRefs.current.get(expandedDoseKey);
      if (!cardEl) return;
      const rect = cardEl.getBoundingClientRect();
      const bottomBarClearance = window.innerWidth < 1024 ? 104 : 28;
      const visibleBottom = window.innerHeight - bottomBarClearance;
      if (rect.bottom > visibleBottom) {
        window.scrollBy({
          top: rect.bottom - visibleBottom + 16,
          behavior: 'smooth',
        });
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [expandedDoseKey]);

  const dailyDoses = useMemo(
    () => buildDailyDoses(medications, profiles, logs, selectedDate, selectedProfileId, now),
    [medications, profiles, logs, selectedDate, selectedProfileId, now]
  );

  const groupedByPeriod = useMemo(() => {
    const groups: Record<TimePeriod, ScheduledDose[]> = {
      night: [],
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

  const snoozedMap = useMemo(() => new Map(snoozed.map((s) => [s.doseKey, s])), [snoozed]);

  const isSelfOnlyList = useMemo(
    () =>
      dailyDoses.length > 0 &&
      dailyDoses.every(
        (d) => d.profile.relation === 'self' || d.profile.id === 'profile-self'
      ),
    [dailyDoses]
  );

  // Prune dismissed IDs that are no longer active so replenished/renewed items notify again next time
  useEffect(() => {
    const activeIds = new Set(cabinetAlerts.map((a) => a.id));
    setDismissedAlertIds((prev) => {
      const next = prev.filter((id) => activeIds.has(id));
      if (next.length === prev.length) return prev;
      try {
        localStorage.setItem(DISMISSED_ALERTS_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, [cabinetAlerts]);

  const dismissedAlertSet = useMemo(() => new Set(dismissedAlertIds), [dismissedAlertIds]);

  const urgentCabinetAlerts = useMemo(
    () =>
      cabinetAlerts.filter(
        (a) =>
          (a.severity === 'danger' || a.severity === 'warning') &&
          !dismissedAlertSet.has(a.id)
      ),
    [cabinetAlerts, dismissedAlertSet]
  );

  const handleClickScheduleAlert = () => {
    const idsToDismiss = urgentCabinetAlerts.map((a) => a.id);
    if (idsToDismiss.length > 0) {
      setDismissedAlertIds((prev) => {
        const next = Array.from(new Set([...prev, ...idsToDismiss])).slice(-200);
        try {
          localStorage.setItem(DISMISSED_ALERTS_STORAGE_KEY, JSON.stringify(next));
        } catch {}
        return next;
      });
    }
    onOpenCabinet();
  };

  const formatRecordedTime = (iso?: string) => {
    if (!iso) return '';
    const d = new Date(iso);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };

  const handleScheduleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) {
      swipeStartRef.current = null;
      return;
    }
    const target = e.target as HTMLElement | null;
    const insideHorizontalStrip = Boolean(target?.closest('.overflow-x-auto'));
    swipeStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      time: Date.now(),
      ignore: insideHorizontalStrip,
    };
  };

  const handleScheduleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || start.ignore || e.changedTouches.length !== 1) return;

    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    const elapsed = Date.now() - start.time;

    if (elapsed < 650 && Math.abs(dx) >= 56 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      onSelectDate(addDays(selectedDate, dx < 0 ? 1 : -1));
    }
  };

  return (
    <div
      className="space-y-6"
      onTouchStart={handleScheduleTouchStart}
      onTouchEnd={handleScheduleTouchEnd}
      onTouchCancel={() => {
        swipeStartRef.current = null;
      }}
    >
      {/* Sound & vibration readiness warning (phone mute, volume 0, DND, or app sound off) */}
      <SoundCheckBanner
        permission={permission}
        settings={notificationSettings}
        deviceSoundStatus={deviceSoundStatus}
        onEnableAppSoundAndVibration={onEnableAppSoundAndVibration}
        onOpenDeviceSettings={onOpenDeviceSettings}
        onRefreshStatus={onRefreshSoundStatus}
      />

      {/* Urgent cabinet expiry / disposal / low-stock reminder banner (dismissed from Schedule on tap) */}
      {urgentCabinetAlerts.length > 0 && (
        <button
          type="button"
          onClick={handleClickScheduleAlert}
          className={`w-full text-left rounded-2xl p-3.5 border flex items-center justify-between gap-3 transition ${
            urgentCabinetAlerts[0].severity === 'danger'
              ? 'bg-rose-50/90 border-rose-200 hover:bg-rose-50'
              : 'bg-amber-50/90 border-amber-200 hover:bg-amber-50'
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                urgentCabinetAlerts[0].severity === 'danger' ? 'text-rose-600' : 'text-amber-600'
              }`}
            />
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 truncate">
                {urgentCabinetAlerts[0].title}
              </p>
              <p className="text-xs text-slate-600 mt-0.5 line-clamp-1">
                {urgentCabinetAlerts.length > 1
                  ? isEn
                    ? `${urgentCabinetAlerts[0].body} (+ ${urgentCabinetAlerts.length - 1} more in cabinet)`
                    : `${urgentCabinetAlerts[0].body} (+ ще ${urgentCabinetAlerts.length - 1} в аптечці)`
                  : urgentCabinetAlerts[0].body}
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
        </button>
      )}

      {/* Gentle phone notification permission prompt if not yet granted */}
      {permission === 'default' && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-[#E6F4F2] border border-[#0D7A72]/20 p-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-white text-[#0D7A72] flex items-center justify-center shrink-0">
              <BellRing className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900">
                {t('Увімкніть сповіщення на телефон', 'Enable phone notifications')}
              </p>
              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                {t(
                  'Щоб вчасно отримувати нагадування зі звуком та вібрацією про кожен прийом.',
                  'Receive timely reminders with sound and vibration for every dose.'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRequestNotifications}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] active:scale-[0.98] transition whitespace-nowrap shrink-0"
          >
            {t('Дозволити', 'Allow')}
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
              ? 'bg-[#0D7A72] text-white'
              : 'bg-white text-slate-700 border border-slate-200/80 hover:border-slate-300'
          }`}
        >
          {t('Уся родина', 'Whole family')}
        </button>

        {profiles.map((profile) => {
          const isActive = selectedProfileId === profile.id;
          return (
            <button
              key={profile.id}
              type="button"
              onClick={() => onSelectProfile(profile.id)}
              className={`min-h-[48px] pl-2 pr-3.5 py-1.5 rounded-xl text-sm font-semibold transition flex items-center gap-2 whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-[#0D7A72] text-white'
                  : 'bg-white text-slate-700 border border-slate-200/80 hover:border-slate-300'
              }`}
            >
              <ProfileAvatar profile={profile} size="sm" inverted={isActive} />
              <span>{getProfileDisplayName(profile, lang)}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={onOpenAddProfile}
          aria-label={t('Додати члена родини', 'Add family member')}
          className="min-h-[44px] px-3.5 py-2 rounded-xl text-sm font-medium text-slate-600 bg-white border border-dashed border-slate-300 hover:border-[#0D7A72] hover:text-[#0D7A72] transition flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          <span>{t('Ще комусь', 'Add person')}</span>
        </button>
      </div>

      {/* Date Header + Horizontal Date Scroller */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            {formatUkrainianFullDate(selectedDate)}
          </h1>
          <button
            type="button"
            onClick={() => setCalendarOpen(true)}
            className="min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold text-[#0D7A72] bg-[#E6F4F2]/80 hover:bg-[#E6F4F2] active:scale-[0.98] transition inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <CalendarDays className="w-4 h-4" />
            <span>{t('Календар', 'Calendar')}</span>
          </button>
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
                    ? 'bg-[#0D7A72] text-white'
                    : isToday
                    ? 'bg-[#E6F4F2] text-[#0D7A72] hover:bg-[#d7eeea]'
                    : 'bg-white text-slate-700 border border-slate-200/70 hover:border-slate-300'
                }`}
              >
                <span
                  className={`text-[11px] font-medium ${
                    isSelected ? 'text-emerald-100' : isToday ? 'text-[#0D7A72]' : 'text-slate-500'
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

      {/* Daily Progress Overview with Quick + Button to add medication or single dose */}
      <div className="rounded-2xl bg-white border border-slate-200/80 p-4 space-y-3">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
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
                  stroke="#16A34A"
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
              <p className="text-xs font-medium text-slate-500">
                {t('Виконання за день', 'Daily progress')}
              </p>
              <p className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
                {isEn ? `${takenCount} of ${totalCount}` : `${takenCount} з ${totalCount}`}
              </p>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                {totalCount === 0
                  ? t('Немає запланованих прийомів', 'No doses scheduled')
                  : takenCount === totalCount
                  ? t('Усі ліки на цей день прийнято', 'All medications taken for this day')
                  : isEn
                  ? `${totalCount - takenCount} remaining`
                  : `Залишилось ${totalCount - takenCount}`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setQuickAddOpen((prev) => !prev)}
            aria-label={t('Додати ліки або разову дозу', 'Add medication or single dose')}
            aria-expanded={quickAddOpen}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-[#0D7A72] text-white hover:bg-[#0A645D] active:scale-[0.96] flex items-center justify-center transition shrink-0 shadow-xs"
          >
            <Plus className="w-5 h-5" strokeWidth={2.5} />
          </button>
        </div>

        {pairedWindowsDevice && (
          <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0 text-xs text-slate-600">
              <Monitor className="w-3.5 h-3.5 text-[#0D7A72] shrink-0" />
              <span className="truncate">
                {t('Віджет ПК:', 'PC widget:')}{' '}
                <strong className="text-slate-800">{pairedWindowsDevice.deviceName}</strong>
              </span>
            </div>
            <button
              type="button"
              disabled={winSyncBusy}
              onClick={onSyncWindowsDoses}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#E6F4F2] text-[#0D7A72] text-xs font-semibold hover:bg-[#d7eeea] active:scale-[0.98] disabled:opacity-60 transition inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${winSyncBusy ? 'animate-spin' : ''}`} />
              <span>
                {winSyncBusy
                  ? t('Синхронізація...', 'Syncing...')
                  : t('Синхронізувати прийоми', 'Sync doses')}
              </span>
            </button>
          </div>
        )}

        {winSyncBanner && (
          <div
            className={`rounded-xl border px-3 py-2 text-xs flex items-center justify-between gap-2 ${
              winSyncBanner.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span className="font-medium leading-snug">{winSyncBanner.text}</span>
            </div>
            <button
              type="button"
              onClick={onDismissWinSyncBanner}
              aria-label={t('Закрити повідомлення', 'Dismiss message')}
              className="text-slate-500 hover:text-slate-800 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {quickAddOpen && (
          <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setQuickAddOpen(false);
                onOpenAddMedication(
                  selectedProfileId === 'all' ? undefined : selectedProfileId,
                  { startDate: selectedDate, singleDose: false }
                );
              }}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#E6F4F2] text-[#0D7A72] text-xs font-semibold hover:bg-[#d7eeea] transition flex items-center justify-center gap-1.5"
            >
              <Pill className="w-4 h-4" />
              <span>{t('Додати курс ліків', 'Add medication course')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setQuickAddOpen(false);
                onOpenAddMedication(
                  selectedProfileId === 'all' ? undefined : selectedProfileId,
                  { startDate: selectedDate, singleDose: true }
                );
              }}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold hover:bg-slate-200 transition flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>{t('Додати разову дозу', 'Add single dose')}</span>
            </button>
          </div>
        )}
      </div>

      {/* Empty State */}
      {dailyDoses.length === 0 ? (
        <div className="rounded-2xl bg-white border border-slate-200/80 p-8 text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center mx-auto">
            <Bell className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 mt-4">
            {t('На цей день прийомів не заплановано', 'No doses scheduled for this day')}
          </h2>
          <p className="text-sm text-slate-500 mt-1.5 max-w-sm mx-auto leading-relaxed">
            {t(
              'Додайте ліки для себе, дитини чи близьких — оберіть форму, кількість штук, частоту на день та тривалість курсу.',
              'Add medications for yourself, your child, or loved ones — choose form, dosage, daily frequency, and course duration.'
            )}
          </p>
          <button
            type="button"
            onClick={() =>
              onOpenAddMedication(
                selectedProfileId === 'all' ? undefined : selectedProfileId,
                { startDate: selectedDate }
              )
            }
            className="mt-5 inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-2.5 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] active:scale-[0.98] transition"
          >
            <Plus className="w-4 h-4" />
            <span>{t('Додати ліки', 'Add medication')}</span>
          </button>
        </div>
      ) : (
        /* Schedule Groups */
        <div className="space-y-5">
          {PERIOD_ORDER.map((period) => {
            const doses = groupedByPeriod[period];
            if (doses.length === 0) return null;
            const periodLabel = getPeriodLabel(period, lang);

            return (
              <section key={period} aria-label={periodLabel} className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-sm font-semibold text-slate-600">{periodLabel}</h2>
                  <span className="text-xs text-slate-400 tabular-nums">
                    {doses.filter((d) => d.state === 'taken').length} / {doses.length}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {doses.map((dose) => {
                    const isExpanded = expandedDoseKey === dose.doseKey;
                    const snoozedInfo = snoozedMap.get(dose.doseKey);
                    const needsActionNow = dose.state === 'due' || dose.state === 'overdue';
                    const dosageLabel = formatDosageUk(
                      dose.medication.dosageAmount,
                      dose.medication.form,
                      dose.medication.strength,
                      dose.medication.customForm
                    );

                    return (
                      <div
                        key={dose.doseKey}
                        ref={(el) => {
                          if (el) {
                            cardRefs.current.set(dose.doseKey, el);
                          } else {
                            cardRefs.current.delete(dose.doseKey);
                          }
                        }}
                        className={`rounded-2xl bg-white overflow-hidden transition-colors scroll-mb-36 ${
                          needsActionNow
                            ? 'border-[2.5px] border-[#16A34A] shadow-xs'
                            : 'border border-slate-200/80'
                        }`}
                      >
                        <div className="flex items-center gap-3 p-4">
                          {/* Tap row body to expand actions */}
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedDoseKey(isExpanded ? null : dose.doseKey)
                            }
                            className="flex items-center gap-3.5 flex-1 min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16A34A] rounded-xl"
                          >
                            {/* Time & optional Person Avatar (hidden when list only has self meds) */}
                            <div className="flex flex-col items-center justify-center shrink-0 w-14">
                              <span
                                className={`font-mono ${isSelfOnlyList ? 'text-base' : 'text-sm'} font-bold tabular-nums leading-none ${
                                  dose.state === 'taken'
                                    ? 'text-slate-400 line-through'
                                    : dose.state === 'overdue'
                                    ? 'text-amber-700'
                                    : dose.state === 'due'
                                    ? 'text-[#16A34A]'
                                    : 'text-slate-800'
                                }`}
                              >
                                {dose.scheduledTime}
                              </span>
                              {!isSelfOnlyList && (
                                <ProfileAvatar
                                  profile={dose.profile}
                                  size="lg"
                                  ring
                                  className={`mt-1.5 !w-[52px] !h-[52px] ${
                                    dose.state === 'taken' || dose.state === 'skipped'
                                      ? 'opacity-55'
                                      : ''
                                  }`}
                                />
                              )}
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
                                {!isSelfOnlyList && (
                                  <>
                                    <span className="font-semibold text-slate-800">
                                      {getProfileDisplayName(dose.profile, lang)}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                  </>
                                )}
                                <span className="font-medium text-slate-700">{dosageLabel}</span>
                                {dose.medication.mealTiming !== 'any' && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{getMealTimingLabel(dose.medication.mealTiming, lang)}</span>
                                  </>
                                )}
                              </div>

                              {/* Explicit semantic state with icon + text (never color alone) */}
                              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs">
                                {dose.state === 'taken' && (
                                  <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                                    <Check className="w-3.5 h-3.5" />
                                    {isEn
                                      ? `Taken at ${formatRecordedTime(dose.log?.recordedAt)}`
                                      : `Прийнято о ${formatRecordedTime(dose.log?.recordedAt)}`}
                                  </span>
                                )}
                                {dose.state === 'skipped' && (
                                  <span className="inline-flex items-center gap-1 text-slate-500 font-medium">
                                    <SkipForward className="w-3.5 h-3.5" />
                                    {t('Пропущено', 'Skipped')}
                                  </span>
                                )}
                                {dose.state === 'overdue' && (
                                  <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                                    <AlertCircle className="w-3.5 h-3.5" />
                                    {t('Час прийому минув', 'Dose overdue')}
                                  </span>
                                )}
                                {dose.state === 'due' && (
                                  <span className="inline-flex items-center gap-1 text-[#16A34A] font-semibold">
                                    <BellRing className="w-3.5 h-3.5" />
                                    {t('Час прийому зараз', 'Due now')}
                                  </span>
                                )}
                                {dose.shiftedFrom && (
                                  <span className="inline-flex items-center gap-1 text-[#0D7A72] font-medium">
                                    <Clock className="w-3.5 h-3.5" />
                                    {isEn ? `Shifted from ${dose.shiftedFrom}` : `Зміщено з ${dose.shiftedFrom}`}
                                  </span>
                                )}
                                {dose.afterMedName && (
                                  <span className="inline-flex items-center gap-1 text-slate-500">
                                    {isEn
                                      ? `${dose.medication.afterMinutes ?? 30} min after "${dose.afterMedName}"`
                                      : `через ${dose.medication.afterMinutes ?? 30} хв після «${dose.afterMedName}»`}
                                    {dose.afterMedTakenTime ? ` (${dose.afterMedTakenTime})` : ''}
                                  </span>
                                )}
                                {dose.medication.minIntervalHours && (
                                  <span className="inline-flex items-center gap-1 text-slate-500">
                                    {isEn
                                      ? `interval ≥ ${dose.medication.minIntervalHours}h`
                                      : `інтервал ≥ ${String(dose.medication.minIntervalHours).replace('.', ',')} год`}
                                  </span>
                                )}
                                {snoozedInfo && dose.state !== 'taken' && dose.state !== 'skipped' && (
                                  <span className="inline-flex items-center gap-1 text-slate-500">
                                    <Clock className="w-3.5 h-3.5" />
                                    {t('Нагадування о', 'Reminder at')}{' '}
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
                                  dose.nominalTime
                                );
                              } else {
                                onLogDose(
                                  dose.medication.id,
                                  dose.date,
                                  dose.nominalTime,
                                  'taken'
                                );
                              }
                            }}
                            aria-label={
                              dose.state === 'taken'
                                ? isEn
                                  ? `Undo mark for ${dose.medication.name}`
                                  : `Скасувати відмітку для ${dose.medication.name}`
                                : isEn
                                ? `Take ${dose.medication.name}`
                                : `Прийняти ${dose.medication.name}`
                            }
                            className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center transition active:scale-[0.95] shrink-0 ${
                              dose.state === 'taken'
                                ? 'bg-[#16A34A] border-2 border-[#16A34A] text-white hover:bg-[#15803D]'
                                : 'bg-white border-2 border-[#16A34A] text-[#16A34A] hover:bg-emerald-50'
                            }`}
                          >
                            <Check className="w-5 h-5" strokeWidth={2.5} />
                          </button>
                        </div>

                        {/* Expandable Quick Action Strip */}
                        {isExpanded && (
                          <div className="px-4 pb-4 pt-2.5 flex flex-wrap items-center gap-2 bg-slate-50/70 border-t border-slate-100">
                            {dose.state !== 'taken' && (
                              <button
                                type="button"
                                onClick={() => {
                                  onLogDose(
                                    dose.medication.id,
                                    dose.date,
                                    dose.nominalTime,
                                    'taken'
                                  );
                                  setExpandedDoseKey(null);
                                }}
                                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#16A34A] text-white text-xs font-semibold hover:bg-[#15803D] transition flex items-center gap-1.5"
                              >
                                <Check className="w-3.5 h-3.5" />
                                {t('Прийнято', 'Taken')}
                              </button>
                            )}

                            {dose.state !== 'taken' && dose.state !== 'skipped' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onLogDose(
                                      dose.medication.id,
                                      dose.date,
                                      dose.nominalTime,
                                      'skipped'
                                    );
                                    setExpandedDoseKey(null);
                                  }}
                                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200 transition flex items-center gap-1.5"
                                >
                                  <SkipForward className="w-3.5 h-3.5" />
                                  {t('Пропустити', 'Skip')}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    onSnoozeDose(
                                      dose.medication.id,
                                      dose.date,
                                      dose.nominalTime,
                                      10,
                                      Boolean(snoozedInfo?.afterOneHourSnooze)
                                    );
                                    setExpandedDoseKey(null);
                                  }}
                                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:border-slate-300 transition flex items-center gap-1.5"
                                >
                                  <Clock className="w-3.5 h-3.5" />
                                  {t('Через 10 хв', 'In 10 min')}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    onSnoozeDose(
                                      dose.medication.id,
                                      dose.date,
                                      dose.nominalTime,
                                      60,
                                      true
                                    );
                                    setExpandedDoseKey(null);
                                  }}
                                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:border-slate-300 transition flex items-center gap-1.5"
                                >
                                  <Clock className="w-3.5 h-3.5" />
                                  {t('Через 1 год', 'In 1 hr')}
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
                                    dose.nominalTime
                                  );
                                  setExpandedDoseKey(null);
                                }}
                                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:border-slate-300 transition flex items-center gap-1.5"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                {t('Скасувати відмітку', 'Undo mark')}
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
                              {t('Налаштувати курс', 'Edit course')}
                            </button>

                            {dose.medication.notes && (
                              <p className="w-full text-xs text-slate-500 pt-1">
                                {t('Примітка:', 'Note:')} {dose.medication.notes}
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

      <FullCalendarModal
        isOpen={calendarOpen}
        selectedDate={selectedDate}
        selectedProfileId={selectedProfileId}
        medications={medications}
        profiles={profiles}
        logs={logs}
        onSelectDate={onSelectDate}
        onClose={() => setCalendarOpen(false)}
      />
    </div>
  );
};
