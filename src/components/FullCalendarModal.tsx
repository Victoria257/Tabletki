import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { BACK_PRIORITY, useBackHandler } from '../hooks/useBackHandler';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { useBottomSheetDrag } from '../hooks/useBottomSheetDrag';
import { useI18n } from '../i18n';
import { DoseLog, Medication, Profile } from '../types/medication';
import {
  buildDailyDoses,
  formatDateKey,
  getTodayKey,
  parseDateKey,
} from '../utils/schedule';

interface FullCalendarModalProps {
  isOpen: boolean;
  selectedDate: string;
  selectedProfileId: string | 'all';
  medications: Medication[];
  profiles: Profile[];
  logs: Record<string, DoseLog>;
  onSelectDate: (dateKey: string) => void;
  onClose: () => void;
}

const UK_MONTHS_NOMINATIVE = [
  'Січень',
  'Лютий',
  'Березень',
  'Квітень',
  'Травень',
  'Червень',
  'Липень',
  'Серпень',
  'Вересень',
  'Жовтень',
  'Листопад',
  'Грудень',
];

const EN_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAY_HEADERS_UK = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];
const WEEKDAY_HEADERS_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const FullCalendarModal: React.FC<FullCalendarModalProps> = ({
  isOpen,
  selectedDate,
  selectedProfileId,
  medications,
  profiles,
  logs,
  onSelectDate,
  onClose,
}) => {
  const { isEn, t } = useI18n();
  const todayKey = getTodayKey();

  const [viewYear, setViewYear] = useState<number>(() => parseDateKey(selectedDate).getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(() => parseDateKey(selectedDate).getMonth());

  useEffect(() => {
    if (!isOpen) return;
    const d = parseDateKey(selectedDate);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  }, [isOpen, selectedDate]);

  const calendarDays = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    // Convert Sunday=0..Saturday=6 into Monday=0..Sunday=6
    const startWeekday = (firstOfMonth.getDay() + 6) % 7;

    const cells: {
      dateKey: string;
      day: number;
      inCurrentMonth: boolean;
      totalDoses: number;
      takenDoses: number;
    }[] = [];

    // Leading days from previous month
    const prevMonthLastDay = new Date(viewYear, viewMonth, 0).getDate();
    for (let i = startWeekday - 1; i >= 0; i--) {
      const dateObj = new Date(viewYear, viewMonth - 1, prevMonthLastDay - i);
      const dateKey = formatDateKey(dateObj);
      const doses = buildDailyDoses(medications, profiles, logs, dateKey, selectedProfileId);
      cells.push({
        dateKey,
        day: dateObj.getDate(),
        inCurrentMonth: false,
        totalDoses: doses.length,
        takenDoses: doses.filter((d) => d.state === 'taken').length,
      });
    }

    // Current month days
    for (let day = 1; day <= daysInMonth; day++) {
      const dateObj = new Date(viewYear, viewMonth, day);
      const dateKey = formatDateKey(dateObj);
      const doses = buildDailyDoses(medications, profiles, logs, dateKey, selectedProfileId);
      cells.push({
        dateKey,
        day,
        inCurrentMonth: true,
        totalDoses: doses.length,
        takenDoses: doses.filter((d) => d.state === 'taken').length,
      });
    }

    // Trailing days to complete 6 rows (or last week row)
    const remainder = cells.length % 7;
    if (remainder !== 0) {
      const needed = 7 - remainder;
      for (let day = 1; day <= needed; day++) {
        const dateObj = new Date(viewYear, viewMonth + 1, day);
        const dateKey = formatDateKey(dateObj);
        const doses = buildDailyDoses(medications, profiles, logs, dateKey, selectedProfileId);
        cells.push({
          dateKey,
          day,
          inCurrentMonth: false,
          totalDoses: doses.length,
          takenDoses: doses.filter((d) => d.state === 'taken').length,
        });
      }
    }

    return cells;
  }, [viewYear, viewMonth, medications, profiles, logs, selectedProfileId]);

  useBodyScrollLock(isOpen);
  useBackHandler(isOpen, onClose, BACK_PRIORITY.MODAL);
  const { sheetDragStyle, handleTouchBind } = useBottomSheetDrag({ isOpen, onClose });

  if (!isOpen) return null;

  const monthsList = isEn ? EN_MONTHS : UK_MONTHS_NOMINATIVE;
  const weekdayHeaders = isEn ? WEEKDAY_HEADERS_EN : WEEKDAY_HEADERS_UK;

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handlePickDate = (dateKey: string) => {
    onSelectDate(dateKey);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4 overscroll-none touch-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="full-calendar-title"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />

      <div
        style={sheetDragStyle}
        className="relative z-10 w-full sm:max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain touch-auto bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl pb-safe"
      >
        <div className="touch-none select-none" {...handleTouchBind}>
          {/* Grab handle */}
          <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
            <button
              type="button"
              onClick={onClose}
              aria-label={t('Закрити календар', 'Close calendar')}
              className="py-1.5 px-6 flex items-center justify-center rounded-full hover:bg-slate-100 active:bg-slate-200 transition"
            >
              <span className="w-10 h-1.5 rounded-full bg-slate-300 block" />
            </button>
          </div>

          {/* Header */}
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
            <h2 id="full-calendar-title" className="text-lg font-bold text-slate-900">
              {t('Календар прийомів', 'Dose calendar')}
            </h2>
            <button
              type="button"
              data-no-sheet-drag="true"
              onClick={onClose}
              aria-label={t('Закрити календар', 'Close calendar')}
              className="min-w-[44px] min-h-[44px] -mr-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Month switcher */}
        <div className="px-5 pt-4 pb-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={goPrevMonth}
            aria-label={t('Попередній місяць', 'Previous month')}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 active:scale-[0.96] flex items-center justify-center transition"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <div className="text-center">
            <p className="text-base font-bold text-slate-900 tabular-nums">
              {monthsList[viewMonth]} {viewYear}
            </p>
          </div>

          <button
            type="button"
            onClick={goNextMonth}
            aria-label={t('Наступний місяць', 'Next month')}
            className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 active:scale-[0.96] flex items-center justify-center transition"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        {/* Weekday Headers */}
        <div className="grid grid-cols-7 px-4 pb-1.5 text-center">
          {weekdayHeaders.map((wd) => (
            <span key={wd} className="text-xs font-semibold text-slate-400 py-1">
              {wd}
            </span>
          ))}
        </div>

        {/* Calendar Grid */}
        <div className="grid grid-cols-7 gap-1 px-4 pb-4">
          {calendarDays.map((cell) => {
            const isSelected = cell.dateKey === selectedDate;
            const isToday = cell.dateKey === todayKey;
            const hasDoses = cell.totalDoses > 0;
            const allTaken = hasDoses && cell.takenDoses === cell.totalDoses;

            return (
              <button
                key={cell.dateKey}
                type="button"
                onClick={() => handlePickDate(cell.dateKey)}
                className={`min-h-[46px] rounded-xl flex flex-col items-center justify-center gap-0.5 transition tabular-nums ${
                  isSelected
                    ? 'bg-[#0D7A72] text-white font-bold'
                    : isToday
                    ? 'bg-[#E6F4F2] text-[#0D7A72] font-bold hover:bg-[#d7eeea]'
                    : cell.inCurrentMonth
                    ? 'text-slate-800 hover:bg-slate-100 font-medium'
                    : 'text-slate-300 hover:bg-slate-50 font-normal'
                }`}
              >
                <span className="text-sm leading-none">{cell.day}</span>
                <span className="h-1.5 flex items-center justify-center">
                  {hasDoses && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isSelected
                          ? 'bg-emerald-200'
                          : allTaken
                          ? 'bg-[#16A34A]'
                          : 'bg-[#0D7A72]/60'
                      }`}
                    />
                  )}
                </span>
              </button>
            );
          })}
        </div>

        {/* Footer legend + Today jump */}
        <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#0D7A72]/60" />
              {t('Є прийоми', 'Scheduled')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#16A34A]" />
              {t('Усі прийнято', 'All taken')}
            </span>
          </div>

          <button
            type="button"
            onClick={() => handlePickDate(todayKey)}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#0D7A72] text-white text-xs font-semibold hover:bg-[#0A645D] transition whitespace-nowrap shrink-0"
          >
            {t('Сьогодні', 'Today')}
          </button>
        </div>
      </div>
    </div>
  );
};
