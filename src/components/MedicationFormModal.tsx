import React, { useEffect, useMemo, useState } from 'react';
import { BriefcaseMedical, Clock, Link2, Minus, Plus, RefreshCw, Trash2, UserPlus, X } from 'lucide-react';
import { BACK_PRIORITY, useBackHandler } from '../hooks/useBackHandler';
import { scrollFocusedFieldIntoView, useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { useBottomSheetDrag } from '../hooks/useBottomSheetDrag';
import {
  getLocalizedFormLabel,
  getLocalizedFormShortUnit,
  getMealTimingLabel,
  getProfileDisplayName,
  useI18n,
} from '../i18n';
import {
  CabinetItem,
  MEDICATION_FORM_LIST,
  MEDICATION_FORMS,
  MealTiming,
  Medication,
  MedicationForm,
  Profile,
  ScheduleMode,
} from '../types/medication';
import { formatQuantityWithUnit } from '../utils/cabinet';
import {
  addDays,
  addMinutesToTime,
  formatDaysUk,
  formatDosageUk,
  formatShortDate,
  getCurrentTimeHHMM,
  getDefaultTimesForFrequency,
  getIntervalScheduleTimes,
  getTodayKey,
  inflectUkrainianUnit,
} from '../utils/schedule';
import { ConfirmDialog } from './ConfirmDialog';
import { MedicationFormIcon } from './MedicationFormIcon';
import { ProfileAvatar } from './ProfileAvatar';
import { SelectDropdown } from './SelectDropdown';

interface MedicationFormModalProps {
  isOpen: boolean;
  profiles: Profile[];
  cabinetItems: CabinetItem[];
  allMedications?: Medication[];
  initialProfileId?: string;
  initialStartDate?: string;
  initialSingleDose?: boolean;
  initialCabinetItemId?: string;
  editingMedication?: Medication | null;
  onClose: () => void;
  onSave: (
    data: Omit<Medication, 'id' | 'createdAt' | 'active'>,
    editingId?: string
  ) => void;
  onQuickAddProfile: () => void;
  onAddToCabinetFromEdit?: (
    medicationId: string,
    prefill: {
      name: string;
      form: MedicationForm;
      customForm?: string;
      notes?: string;
      profileId: string;
    }
  ) => void;
}

const DURATION_PRESETS = [1, 3, 5, 7, 10, 14, 30];
const FREQUENCY_OPTIONS = [1, 2, 3, 4, 5, 6];
const INTERVAL_PRESETS = [4, 6, 8, 12];
const AFTER_MINUTES_PRESETS = [15, 20, 30, 45, 60];
const MIN_INTERVAL_PRESETS = [4, 6, 8, 12];
const MEAL_OPTIONS: MealTiming[] = ['any', 'before', 'during', 'after'];

export const MedicationFormModal: React.FC<MedicationFormModalProps> = ({
  isOpen,
  profiles,
  cabinetItems,
  allMedications = [],
  initialProfileId,
  initialStartDate,
  initialSingleDose,
  initialCabinetItemId,
  editingMedication,
  onClose,
  onSave,
  onQuickAddProfile,
  onAddToCabinetFromEdit,
}) => {
  const { lang, isEn, t } = useI18n();
  const [profileId, setProfileId] = useState<string>(
    initialProfileId || profiles[0]?.id || 'profile-self'
  );
  const [cabinetItemId, setCabinetItemId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [form, setForm] = useState<MedicationForm>('tablet');
  const [customForm, setCustomForm] = useState('');
  const [dosageAmount, setDosageAmount] = useState<number>(1);
  const [strength, setStrength] = useState('');
  const [scheduleMode, setScheduleMode] = useState<ScheduleMode>('fixed');
  const [timesPerDay, setTimesPerDay] = useState<number>(2);
  const [scheduleTimes, setScheduleTimes] = useState<string[]>(['09:00', '21:00']);
  const [intervalHoursStr, setIntervalHoursStr] = useState<string>('8');
  const [intervalStartTime, setIntervalStartTime] = useState<string>('08:00');
  const [intervalIncludeNight, setIntervalIncludeNight] = useState<boolean>(true);
  const [afterMedicationId, setAfterMedicationId] = useState<string>('');
  const [afterMinutesStr, setAfterMinutesStr] = useState<string>('30');
  const [hasMinInterval, setHasMinInterval] = useState<boolean>(false);
  const [minIntervalHoursStr, setMinIntervalHoursStr] = useState<string>('6');
  const [autoShiftOnDelay, setAutoShiftOnDelay] = useState<boolean>(true);
  const [isOngoing, setIsOngoing] = useState<boolean>(false);
  const [durationDaysStr, setDurationDaysStr] = useState<string>('7');
  const [startDate, setStartDate] = useState<string>(getTodayKey());
  const [mealTiming, setMealTiming] = useState<MealTiming>('any');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pendingRemoveSlotIdx, setPendingRemoveSlotIdx] = useState<number | null>(null);

  const applyCabinetItemSelection = (selectedId: string | undefined) => {
    setCabinetItemId(selectedId);
    if (!selectedId) return;
    const item = cabinetItems.find((c) => c.id === selectedId);
    if (!item) return;

    setName(item.name);
    if (item.form && MEDICATION_FORMS[item.form]) {
      setForm(item.form);
      setDosageAmount(MEDICATION_FORMS[item.form].defaultAmount);
      if (item.form === 'other' && item.customForm) {
        setCustomForm(item.customForm);
      }
    }
    if (!notes.trim() && item.notes) {
      setNotes(item.notes);
    }
    if (item.audience?.kind === 'profile') {
      const targetProfileId = item.audience.profileId;
      if (profiles.some((p) => p.id === targetProfileId)) {
        setProfileId(targetProfileId);
      }
    }
    if (error) setError(null);
  };

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setPendingRemoveSlotIdx(null);
    if (editingMedication) {
      setProfileId(editingMedication.profileId);
      setCabinetItemId(editingMedication.cabinetItemId);
      setName(editingMedication.name);
      const isLegacyInjection = (editingMedication.form as string) === 'injection';
      setForm(isLegacyInjection ? 'other' : editingMedication.form);
      setCustomForm(
        editingMedication.customForm || (isLegacyInjection ? t("Ін'єкція", 'Injection') : '')
      );
      setDosageAmount(editingMedication.dosageAmount);
      setStrength(editingMedication.strength || '');
      setScheduleMode(editingMedication.scheduleMode || 'fixed');
      setTimesPerDay(editingMedication.timesPerDay);
      setScheduleTimes(
        editingMedication.scheduleTimes.length > 0
          ? editingMedication.scheduleTimes
          : getDefaultTimesForFrequency(editingMedication.timesPerDay)
      );
      setIntervalHoursStr(String(editingMedication.intervalHours || 8));
      setIntervalStartTime(
        editingMedication.intervalStartTime || editingMedication.scheduleTimes[0] || '08:00'
      );
      setIntervalIncludeNight(editingMedication.intervalIncludeNight ?? true);
      setAfterMedicationId(editingMedication.afterMedicationId || '');
      setAfterMinutesStr(String(editingMedication.afterMinutes || 30));
      const hasMin = Boolean(editingMedication.minIntervalHours && editingMedication.minIntervalHours > 0);
      setHasMinInterval(hasMin);
      setMinIntervalHoursStr(String(editingMedication.minIntervalHours || 6));
      setAutoShiftOnDelay(editingMedication.autoShiftOnDelay ?? true);
      setIsOngoing(editingMedication.durationDays === null);
      setDurationDaysStr(String(editingMedication.durationDays ?? 7));
      setStartDate(editingMedication.startDate);
      setMealTiming(editingMedication.mealTiming);
      setNotes(editingMedication.notes || '');
    } else {
      const preItem = initialCabinetItemId
        ? cabinetItems.find((c) => c.id === initialCabinetItemId)
        : undefined;

      const preAudienceProfileId =
        preItem?.audience?.kind === 'profile' ? preItem.audience.profileId : undefined;
      const resolvedProfileId =
        initialProfileId ||
        (preAudienceProfileId && profiles.some((p) => p.id === preAudienceProfileId)
          ? preAudienceProfileId
          : profiles[0]?.id || 'profile-self');

      setProfileId(resolvedProfileId);
      setCabinetItemId(preItem?.id);
      setName(preItem?.name || '');

      const resolvedForm: MedicationForm =
        preItem?.form && MEDICATION_FORMS[preItem.form] ? preItem.form : 'tablet';
      setForm(resolvedForm);
      setCustomForm(resolvedForm === 'other' ? preItem?.customForm || '' : '');
      setDosageAmount(MEDICATION_FORMS[resolvedForm].defaultAmount);
      setStrength('');
      setScheduleMode('fixed');
      setIntervalHoursStr('8');
      setIntervalStartTime('08:00');
      setIntervalIncludeNight(true);
      const defaultParent =
        allMedications.find((m) => !m.archived && m.profileId === resolvedProfileId) ||
        allMedications.find((m) => !m.archived);
      setAfterMedicationId(defaultParent?.id || '');
      setAfterMinutesStr('30');
      setHasMinInterval(false);
      setMinIntervalHoursStr('6');
      setAutoShiftOnDelay(true);

      if (initialSingleDose) {
        setTimesPerDay(1);
        setScheduleTimes([getCurrentTimeHHMM()]);
        setIsOngoing(false);
        setDurationDaysStr('1');
      } else {
        setTimesPerDay(2);
        setScheduleTimes(getDefaultTimesForFrequency(2));
        setIsOngoing(false);
        setDurationDaysStr('7');
      }
      setStartDate(initialStartDate || getTodayKey());
      setMealTiming('any');
      setNotes(preItem?.notes || '');
    }
  }, [isOpen, editingMedication, initialCabinetItemId, initialStartDate, initialSingleDose]);

  useEffect(() => {
    if (isOpen && initialProfileId) {
      setProfileId(initialProfileId);
    }
  }, [isOpen, initialProfileId]);

  useEffect(() => {
    if (isOpen && profiles.length > 0 && !profiles.some((p) => p.id === profileId)) {
      setProfileId(profiles[profiles.length - 1].id);
    }
  }, [isOpen, profiles, profileId]);

  const profileMap = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);

  const eligibleParentMedications = useMemo(() => {
    const blockedIds = new Set<string>();
    if (editingMedication?.id) {
      blockedIds.add(editingMedication.id);
      let added = true;
      while (added) {
        added = false;
        for (const m of allMedications) {
          if (
            m.scheduleMode === 'after_med' &&
            m.afterMedicationId &&
            blockedIds.has(m.afterMedicationId) &&
            !blockedIds.has(m.id)
          ) {
            blockedIds.add(m.id);
            added = true;
          }
        }
      }
    }
    return allMedications
      .filter((m) => !m.archived && !blockedIds.has(m.id))
      .sort((a, b) => {
        if (a.profileId === profileId && b.profileId !== profileId) return -1;
        if (b.profileId === profileId && a.profileId !== profileId) return 1;
        return a.name.localeCompare(b.name, lang);
      });
  }, [allMedications, editingMedication?.id, profileId, lang]);

  const parsedIntervalHours = (() => {
    const n = parseFloat(intervalHoursStr.replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? Math.max(0.5, Math.min(24, n)) : 8;
  })();

  const intervalPreviewTimes = useMemo(
    () => getIntervalScheduleTimes(intervalStartTime, parsedIntervalHours, intervalIncludeNight),
    [intervalStartTime, parsedIntervalHours, intervalIncludeNight]
  );

  const parsedAfterMinutes = (() => {
    const n = parseInt(afterMinutesStr, 10);
    return Number.isFinite(n) && n >= 1 ? Math.min(720, n) : 30;
  })();

  const selectedParentMedication = eligibleParentMedications.find(
    (m) => m.id === afterMedicationId
  );

  const afterMedPreviewTimes = useMemo(() => {
    if (!selectedParentMedication) return [];
    const baseTimes =
      selectedParentMedication.scheduleTimes.length > 0
        ? selectedParentMedication.scheduleTimes
        : ['09:00'];
    return Array.from(
      new Set(baseTimes.map((t) => addMinutesToTime(t, parsedAfterMinutes, false)))
    ).sort();
  }, [selectedParentMedication, parsedAfterMinutes]);

  const parsedMinIntervalHours = (() => {
    const n = parseFloat(minIntervalHoursStr.replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? Math.max(0.5, Math.min(24, n)) : 6;
  })();

  const parsedDurationDays = (() => {
    const n = parseInt(durationDaysStr, 10);
    return Number.isFinite(n) && n >= 1 ? Math.min(365, n) : 1;
  })();

  useBodyScrollLock(isOpen);
  useBackHandler(isOpen, onClose, BACK_PRIORITY.MODAL);
  const { sheetDragStyle, handleTouchBind } = useBottomSheetDrag({ isOpen, onClose });

  const cabinetOptions = useMemo(
    () => [
      {
        value: '',
        label: t("— Ввести вручну (не прив'язувати) —", '— Enter manually (unlinked) —'),
      },
      ...cabinetItems.map((item) => ({
        value: item.id,
        label: item.name,
      })),
    ],
    [cabinetItems, lang]
  );

  const parentMedOptions = useMemo(
    () => [
      { value: '', label: t('— Оберіть ліки —', '— Select medication —') },
      ...eligibleParentMedications.map((m) => {
        const p = profileMap.get(m.profileId);
        const pName = p ? getProfileDisplayName(p, lang) : undefined;
        return {
          value: m.id,
          label: `${m.name}${pName ? ` (${pName})` : ''} · ${m.scheduleTimes.join(', ')}`,
        };
      }),
    ],
    [eligibleParentMedications, profileMap, lang]
  );

  if (!isOpen) return null;

  const formMeta = MEDICATION_FORMS[form] || MEDICATION_FORMS.other;
  const activeUnitLabel =
    form === 'other' && customForm.trim()
      ? customForm.trim()
      : getLocalizedFormShortUnit(form, lang);

  const selectedCabinetItem = cabinetItemId
    ? cabinetItems.find((c) => c.id === cabinetItemId)
    : undefined;

  const handleSelectForm = (nextForm: MedicationForm) => {
    setForm(nextForm);
    setDosageAmount(MEDICATION_FORMS[nextForm].defaultAmount);
    if (error) setError(null);
  };

  const handleChangeTimesPerDay = (nextCount: number) => {
    setTimesPerDay(nextCount);
    setScheduleTimes(getDefaultTimesForFrequency(nextCount));
  };

  const handleTimeSlotChange = (index: number, value: string) => {
    setScheduleTimes((prev) => prev.map((t, i) => (i === index ? value : t)));
  };

  const handleAddTimeSlot = () => {
    setScheduleTimes((prev) => {
      const next = [...prev, getCurrentTimeHHMM()];
      setTimesPerDay(next.length);
      return next;
    });
  };

  const handleRemoveTimeSlot = (index: number) => {
    setScheduleTimes((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((_, i) => i !== index);
      setTimesPerDay(next.length);
      return next;
    });
  };

  const stepDosage = (direction: -1 | 1) => {
    const next = Math.round((dosageAmount + direction * formMeta.step) * 100) / 100;
    setDosageAmount(Math.max(formMeta.min, Math.min(formMeta.max, next)));
  };

  const dosagePresets =
    form === 'tablet'
      ? [0.5, 1, 1.5, 2]
      : form === 'syrup'
      ? [2.5, 5, 7.5, 10]
      : form === 'drops'
      ? [3, 5, 10, 15]
      : [1, 2, 3];

  const buildValidatedPayload = (): Omit<Medication, 'id' | 'createdAt' | 'active'> | null => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError(
        t(
          'Вкажіть назву ліків, наприклад: Ібупрофен або Вітамін D3.',
          'Enter a medication name, e.g. Ibuprofen or Vitamin D3.'
        )
      );
      return null;
    }
    const trimmedCustomForm = customForm.trim();
    if (form === 'other' && !trimmedCustomForm) {
      setError(
        t(
          'Вкажіть форму ліків у полі нижче, наприклад: пластир, льодяники або розчин.',
          'Specify the medication form below, e.g. patch, lozenges, or solution.'
        )
      );
      return null;
    }

    let validTimes: string[] = [];
    if (scheduleMode === 'interval') {
      validTimes = intervalPreviewTimes;
    } else if (scheduleMode === 'after_med') {
      if (!selectedParentMedication) {
        setError(
          t(
            'Оберіть препарат, після якого потрібно приймати ці ліки.',
            'Select the medication after which this one should be taken.'
          )
        );
        return null;
      }
      validTimes = afterMedPreviewTimes.length > 0 ? afterMedPreviewTimes : ['09:30'];
    } else {
      validTimes = scheduleTimes
        .map((slot) => slot.trim())
        .filter((slot) => /^\d{2}:\d{2}$/.test(slot))
        .sort();
    }

    if (validTimes.length === 0) {
      setError(t('Додайте хоча б один час прийому.', 'Add at least one dose time.'));
      return null;
    }

    return {
      profileId,
      cabinetItemId: cabinetItemId || undefined,
      name: trimmedName,
      form,
      customForm: form === 'other' ? trimmedCustomForm : undefined,
      dosageAmount: Math.max(0.25, dosageAmount),
      strength: strength.trim() || undefined,
      timesPerDay: validTimes.length,
      scheduleTimes: validTimes,
      scheduleMode,
      intervalHours: scheduleMode === 'interval' ? parsedIntervalHours : undefined,
      intervalStartTime: scheduleMode === 'interval' ? intervalStartTime : undefined,
      intervalIncludeNight: scheduleMode === 'interval' ? intervalIncludeNight : undefined,
      afterMedicationId: scheduleMode === 'after_med' ? selectedParentMedication?.id : undefined,
      afterMinutes: scheduleMode === 'after_med' ? parsedAfterMinutes : undefined,
      minIntervalHours: hasMinInterval ? parsedMinIntervalHours : undefined,
      autoShiftOnDelay: hasMinInterval ? autoShiftOnDelay : undefined,
      durationDays: isOngoing ? null : parsedDurationDays,
      startDate,
      mealTiming,
      notes: notes.trim() || undefined,
    };
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = buildValidatedPayload();
    if (!payload) return;
    onSave(payload, editingMedication?.id);
    onClose();
  };

  const handleAddToCabinetClick = () => {
    if (!editingMedication || !onAddToCabinetFromEdit) return;
    const payload = buildValidatedPayload();
    if (!payload) return;
    onSave(payload, editingMedication.id);
    onClose();
    onAddToCabinetFromEdit(editingMedication.id, {
      name: payload.name,
      form: payload.form,
      customForm: payload.customForm,
      notes: payload.notes,
      profileId: payload.profileId,
    });
  };

  const calculatedEndDate = !isOngoing
    ? addDays(startDate, Math.max(0, parsedDurationDays - 1))
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4 pb-[var(--keyboard-inset,0px)] overscroll-none touch-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="med-form-title"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />

      <div
        style={sheetDragStyle}
        className="relative z-10 w-full sm:max-w-xl max-h-[min(92dvh,calc(100dvh-var(--keyboard-inset,0px)-0.75rem))] sm:max-h-[min(90dvh,calc(100dvh-var(--keyboard-inset,0px)-1.5rem))] bg-white rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl"
      >
        <div className="touch-none select-none shrink-0" {...handleTouchBind}>
          <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
            <button
              type="button"
              onClick={onClose}
              aria-label={t('Закрити вікно', 'Close dialog')}
              className="py-1.5 px-6 flex items-center justify-center rounded-full hover:bg-slate-100 active:bg-slate-200 transition"
            >
              <span className="w-10 h-1.5 rounded-full bg-slate-300 block" />
            </button>
          </div>

          {/* Header */}
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
            <h2 id="med-form-title" className="text-lg font-bold text-slate-900">
              {editingMedication
                ? t('Редагувати ліки', 'Edit medication')
                : initialSingleDose
                ? t('Разова доза', 'Single dose')
                : t('Нове нагадування', 'New reminder')}
            </h2>
            <button
              type="button"
              data-no-sheet-drag="true"
              onClick={onClose}
              aria-label={t('Закрити', 'Close')}
              className="min-w-[44px] min-h-[44px] -mr-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Form Body */}
        <form
          id="medication-form"
          onSubmit={handleSubmit}
          onFocusCapture={scrollFocusedFieldIntoView}
          className="overflow-y-auto overscroll-contain touch-auto px-5 py-5 space-y-6 flex-1"
        >
          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-800">
              {error}
            </div>
          )}

          {/* 0. Pick medication from cabinet */}
          {cabinetItems.length > 0 && (
            <div className="rounded-2xl bg-[#E6F4F2]/55 border border-[#0D7A72]/20 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="med-cabinet-select"
                  className="flex items-center gap-1.5 text-xs font-bold text-[#0D7A72]"
                >
                  <BriefcaseMedical className="w-4 h-4" />
                  <span>{t('Обрати препарат з аптечки', 'Pick from medicine cabinet')}</span>
                </label>
                {selectedCabinetItem && (
                  <button
                    type="button"
                    onClick={() => setCabinetItemId(undefined)}
                    className="text-[11px] font-semibold text-slate-500 hover:text-slate-800"
                  >
                    {t("Відв'язати", 'Unlink')}
                  </button>
                )}
              </div>

              <SelectDropdown
                id="med-cabinet-select"
                ariaLabel={t('Обрати препарат з аптечки', 'Pick from medicine cabinet')}
                value={cabinetItemId || ''}
                options={cabinetOptions}
                onChange={(val) => applyCabinetItemSelection(val || undefined)}
              />

              {selectedCabinetItem && (
                <p className="text-[11px] text-slate-600 flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-[#0D7A72] shrink-0" />
                  <span>
                    {t('В аптечці зараз ', 'In cabinet right now: ')}
                    <strong className="text-slate-900">
                      {formatQuantityWithUnit(selectedCabinetItem.quantity, selectedCabinetItem.unit)}
                    </strong>
                    {t(
                      '. Після кожного прийняття кількість списуватиметься автоматично.',
                      '. Stock will deduct automatically after each taken dose.'
                    )}
                  </span>
                </p>
              )}
            </div>
          )}

          {/* 1. Profile */}
          <div className="space-y-2">
            <label className="block text-sm font-semibold text-slate-800">
              {t('Кому приймати ліки', 'Who is taking this')}
            </label>
            <div className="flex flex-wrap gap-2">
              {profiles.map((p) => {
                const selected = p.id === profileId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setProfileId(p.id)}
                    className={`min-h-[46px] pl-2 pr-3.5 py-1.5 rounded-xl text-sm font-semibold transition flex items-center gap-2 ${
                      selected
                        ? 'bg-[#0D7A72] text-white'
                        : 'bg-slate-50 text-slate-700 border border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <ProfileAvatar profile={p} size="sm" inverted={selected} />
                    <span>{getProfileDisplayName(p, lang)}</span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={onQuickAddProfile}
                className="min-h-[44px] px-3.5 py-2 rounded-xl text-sm font-medium text-[#0D7A72] bg-[#E6F4F2]/70 hover:bg-[#E6F4F2] transition flex items-center gap-1.5"
              >
                <UserPlus className="w-4 h-4" />
                <span>{t('Ще комусь', 'Someone else')}</span>
              </button>
            </div>
          </div>

          {/* 2. Name & strength */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1.5">
              <label htmlFor="med-name" className="block text-sm font-semibold text-slate-800">
                {t('Назва препарату', 'Medication name')}
              </label>
              <input
                id="med-name"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError(null);
                }}
                placeholder={t('Наприклад: Ібупрофен, Вітамін D3', 'e.g. Ibuprofen, Vitamin D3')}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#0D7A72] focus:outline-none focus:ring-2 focus:ring-[#0D7A72]/20 transition"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="med-strength" className="block text-sm font-semibold text-slate-800">
                {t('Доза (опційно)', 'Strength (optional)')}
              </label>
              <input
                id="med-strength"
                type="text"
                value={strength}
                onChange={(e) => setStrength(e.target.value)}
                placeholder={t('500 мг', '500 mg')}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#0D7A72] focus:outline-none focus:ring-2 focus:ring-[#0D7A72]/20 transition"
              />
            </div>
          </div>

          {/* 3. Medication form */}
          <div className="space-y-2">
            <label className="block text-sm font-semibold text-slate-800">
              {t('Форма випуску', 'Medication form')}
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {MEDICATION_FORM_LIST.map((item) => {
                const selected = item.id === form;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectForm(item.id)}
                    className={`min-h-[52px] px-3 py-2 rounded-xl text-left transition flex items-center gap-2.5 ${
                      selected
                        ? 'bg-[#E6F4F2] border-2 border-[#0D7A72] text-[#0D7A72]'
                        : 'bg-slate-50 border border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <MedicationFormIcon form={item.id} className="w-4 h-4 shrink-0" />
                    <span className="text-xs font-semibold leading-tight">
                      {getLocalizedFormLabel(item.id, undefined, lang)}
                    </span>
                  </button>
                );
              })}
            </div>

            {form === 'other' && (
              <div className="pt-1.5 space-y-1.5">
                <label htmlFor="med-custom-form" className="block text-xs font-semibold text-slate-700">
                  {t('Введіть потрібну форму ліків', 'Enter custom medication form')}
                </label>
                <input
                  id="med-custom-form"
                  type="text"
                  value={customForm}
                  onChange={(e) => {
                    setCustomForm(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder={t(
                    'Наприклад: пластир, льодяники, суспензія, свічки...',
                    'e.g. patch, lozenges, suspension, suppositories...'
                  )}
                  maxLength={60}
                  autoFocus
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-white border-2 border-[#0D7A72]/50 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#0D7A72] focus:outline-none focus:ring-2 focus:ring-[#0D7A72]/20 transition"
                />
              </div>
            )}
          </div>

          {/* 4. Dosage per intake */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="block text-sm font-semibold text-slate-800">
                {t('Скільки за один прийом', 'Amount per dose')}
              </label>
              <span className="text-sm font-bold text-[#0D7A72] tabular-nums">
                {formatDosageUk(dosageAmount, form, undefined, customForm)}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => stepDosage(-1)}
                aria-label={t('Зменшити кількість', 'Decrease amount')}
                className="min-w-[48px] min-h-[48px] rounded-xl bg-slate-100 text-slate-800 hover:bg-slate-200 active:scale-[0.96] flex items-center justify-center transition"
              >
                <Minus className="w-5 h-5" />
              </button>

              <div className="flex-1 flex items-center justify-center gap-2 min-h-[48px] px-3 rounded-xl bg-slate-50 border border-slate-200">
                <input
                  type="number"
                  step="any"
                  min={0.25}
                  max={200}
                  value={dosageAmount}
                  onChange={(e) => {
                    const parsed = parseFloat(e.target.value);
                    if (!Number.isNaN(parsed) && parsed > 0) {
                      setDosageAmount(parsed);
                    }
                  }}
                  aria-label={t('Кількість на прийом', 'Amount per dose')}
                  className="w-20 text-center font-mono text-lg font-bold text-slate-900 bg-transparent focus:outline-none tabular-nums"
                />
                <span className="text-sm font-medium text-slate-500 truncate max-w-[110px]">
                  {form === 'other' && customForm.trim()
                    ? isEn
                      ? customForm.trim()
                      : inflectUkrainianUnit(dosageAmount, customForm.trim())
                    : activeUnitLabel}
                </span>
              </div>

              <button
                type="button"
                onClick={() => stepDosage(1)}
                aria-label={t('Збільшити кількість', 'Increase amount')}
                className="min-w-[48px] min-h-[48px] rounded-xl bg-slate-100 text-slate-800 hover:bg-slate-200 active:scale-[0.96] flex items-center justify-center transition"
              >
                <Plus className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {dosagePresets.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setDosageAmount(preset)}
                  className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold tabular-nums transition ${
                    dosageAmount === preset
                      ? 'bg-[#0D7A72] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {isEn ? String(preset) : String(preset).replace('.', ',')}{' '}
                  {form === 'other' && customForm.trim()
                    ? isEn
                      ? customForm.trim()
                      : inflectUkrainianUnit(preset, customForm.trim())
                    : activeUnitLabel}
                </button>
              ))}
            </div>
          </div>

          {/* 5. Schedule mode & times */}
          <div className="space-y-3">
            <label className="block text-sm font-semibold text-slate-800">
              {t('Режим та час прийому', 'Schedule mode & times')}
            </label>

            {/* 3-mode selector */}
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100">
              <button
                type="button"
                onClick={() => setScheduleMode('fixed')}
                className={`min-h-[40px] px-2 py-1.5 rounded-lg text-xs font-semibold transition ${
                  scheduleMode === 'fixed'
                    ? 'bg-white text-[#0D7A72] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t('За часом', 'Fixed times')}
              </button>
              <button
                type="button"
                onClick={() => setScheduleMode('interval')}
                className={`min-h-[40px] px-2 py-1.5 rounded-lg text-xs font-semibold transition ${
                  scheduleMode === 'interval'
                    ? 'bg-white text-[#0D7A72] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t('Кожні X год', 'Every X hrs')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setScheduleMode('after_med');
                  if (!afterMedicationId && eligibleParentMedications.length > 0) {
                    setAfterMedicationId(eligibleParentMedications[0].id);
                  }
                }}
                className={`min-h-[40px] px-2 py-1.5 rounded-lg text-xs font-semibold transition ${
                  scheduleMode === 'after_med'
                    ? 'bg-white text-[#0D7A72] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t('Після ліків', 'After a med')}
              </button>
            </div>

            {scheduleMode === 'fixed' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500">
                    {t('Скільки разів на день', 'Times per day')}
                  </span>
                  <button
                    type="button"
                    onClick={handleAddTimeSlot}
                    className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#E6F4F2] text-[#0D7A72] text-xs font-semibold hover:bg-[#d7eeea] transition inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t('Додати час', 'Add time')}</span>
                  </button>
                </div>

                <div className="grid grid-cols-6 gap-1.5">
                  {FREQUENCY_OPTIONS.map((count) => {
                    const selected = timesPerDay === count;
                    return (
                      <button
                        key={count}
                        type="button"
                        onClick={() => handleChangeTimesPerDay(count)}
                        className={`min-h-[44px] rounded-xl text-sm font-bold tabular-nums transition ${
                          selected
                            ? 'bg-[#0D7A72] text-white'
                            : 'bg-slate-50 border border-slate-200 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        {count}×
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {scheduleTimes.map((time, idx) => (
                    <div
                      key={idx}
                      className="flex flex-col gap-1 p-2.5 rounded-xl bg-slate-50 border border-slate-200 focus-within:border-[#0D7A72] focus-within:bg-white transition"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-medium text-slate-500">
                          {t(`Прийом ${idx + 1}`, `Dose ${idx + 1}`)}
                        </span>
                        {scheduleTimes.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setPendingRemoveSlotIdx(idx)}
                            aria-label={t(`Видалити прийом ${idx + 1}`, `Remove dose ${idx + 1}`)}
                            className="text-slate-400 hover:text-rose-600 transition p-0.5"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <input
                        type="time"
                        value={time}
                        onChange={(e) => handleTimeSlotChange(idx, e.target.value)}
                        className="font-mono text-base font-bold text-slate-900 bg-transparent focus:outline-none tabular-nums"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {scheduleMode === 'interval' && (
              <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="med-interval-start" className="text-xs font-medium text-slate-600">
                      {t('Перший прийом о', 'First dose at')}
                    </label>
                    <input
                      id="med-interval-start"
                      type="time"
                      value={intervalStartTime}
                      onChange={(e) => setIntervalStartTime(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-white border border-slate-200 font-mono text-base font-bold text-slate-900 tabular-nums focus:border-[#0D7A72] focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="med-interval-hours" className="text-xs font-medium text-slate-600">
                      {t('Кожні (годин)', 'Every (hours)')}
                    </label>
                    <input
                      id="med-interval-hours"
                      type="text"
                      inputMode="decimal"
                      value={intervalHoursStr}
                      onChange={(e) => {
                        const cleaned = e.target.value.replace(/[^\d.,]/g, '');
                        setIntervalHoursStr(cleaned);
                      }}
                      placeholder="8"
                      className="w-full min-h-[44px] px-3 rounded-xl bg-white border border-slate-200 font-mono text-base font-bold text-slate-900 tabular-nums focus:border-[#0D7A72] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {INTERVAL_PRESETS.map((hrs) => (
                    <button
                      key={hrs}
                      type="button"
                      onClick={() => setIntervalHoursStr(String(hrs))}
                      className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold tabular-nums transition ${
                        parsedIntervalHours === hrs
                          ? 'bg-[#0D7A72] text-white'
                          : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      {t(`Кожні ${hrs} год`, `Every ${hrs} hrs`)}
                    </button>
                  ))}
                </div>

                <label className="flex items-center gap-2.5 cursor-pointer select-none pt-0.5">
                  <input
                    type="checkbox"
                    checked={intervalIncludeNight}
                    onChange={(e) => setIntervalIncludeNight(e.target.checked)}
                    className="w-4 h-4 accent-[#0D7A72] rounded"
                  />
                  <span className="text-xs text-slate-700 font-medium">
                    {t('Цілодобово (включати нічні години)', 'Around the clock (include night hours)')}
                  </span>
                </label>

                <div className="rounded-xl bg-white border border-slate-200 px-3 py-2 text-xs text-slate-600">
                  <span className="font-semibold text-slate-800">
                    {t(
                      `Розклад на день (${intervalPreviewTimes.length}×): `,
                      `Daily schedule (${intervalPreviewTimes.length}×): `
                    )}
                  </span>
                  <span className="font-mono font-semibold text-[#0D7A72] tabular-nums">
                    {intervalPreviewTimes.join(' · ')}
                  </span>
                </div>
              </div>
            )}

            {scheduleMode === 'after_med' && (
              <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-3">
                {eligibleParentMedications.length === 0 ? (
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
                    {t(
                      "Щоб прив'язати прийом, спочатку додайте хоча б один основний препарат.",
                      'Add at least one primary medication first to link this schedule.'
                    )}
                  </p>
                ) : (
                  <>
                    <div className="space-y-1">
                      <label htmlFor="med-after-parent" className="text-xs font-medium text-slate-600">
                        {t('Після якого препарату приймати', 'Take after which medication')}
                      </label>
                      <SelectDropdown
                        id="med-after-parent"
                        ariaLabel={t('Після якого препарату приймати', 'Take after which medication')}
                        value={afterMedicationId}
                        options={parentMedOptions}
                        onChange={(val) => {
                          setAfterMedicationId(val);
                          if (error) setError(null);
                        }}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="med-after-minutes" className="text-xs font-medium text-slate-600">
                        {t('Через скільки хвилин після прийому', 'Minutes after taking it')}
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id="med-after-minutes"
                          type="text"
                          inputMode="numeric"
                          value={afterMinutesStr}
                          onChange={(e) => {
                            setAfterMinutesStr(e.target.value.replace(/[^\d]/g, ''));
                          }}
                          placeholder="30"
                          className="w-28 min-h-[44px] px-3 rounded-xl bg-white border border-slate-200 font-mono text-base font-bold text-slate-900 tabular-nums focus:border-[#0D7A72] focus:outline-none"
                        />
                        <span className="text-sm text-slate-600 font-medium">
                          {t('хвилин', 'minutes')}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {AFTER_MINUTES_PRESETS.map((mins) => (
                          <button
                            key={mins}
                            type="button"
                            onClick={() => setAfterMinutesStr(String(mins))}
                            className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold tabular-nums transition ${
                              parsedAfterMinutes === mins
                                ? 'bg-[#0D7A72] text-white'
                                : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300'
                            }`}
                          >
                            {isEn ? `${mins} min` : `${mins} хв`}
                          </button>
                        ))}
                      </div>
                    </div>

                    {selectedParentMedication && (
                      <div className="rounded-xl bg-white border border-slate-200 px-3 py-2 text-xs text-slate-600 space-y-0.5">
                        <div>
                          <span className="font-semibold text-slate-800">
                            {t('Орієнтовний час: ', 'Estimated times: ')}
                          </span>
                          <span className="font-mono font-semibold text-[#0D7A72] tabular-nums">
                            {afterMedPreviewTimes.join(' · ')}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {t(
                            `Якщо «${selectedParentMedication.name}» приймете пізніше або раніше, час цього препарату автоматично підлаштується на +${parsedAfterMinutes} хв.`,
                            `If you take "${selectedParentMedication.name}" earlier or later, this medication will automatically adjust to +${parsedAfterMinutes} min.`
                          )}
                        </p>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Min interval + auto-shift */}
            <div className="rounded-2xl bg-[#E6F4F2]/45 border border-[#0D7A72]/20 p-3.5 space-y-2.5">
              <label className="flex items-start gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={hasMinInterval}
                  onChange={(e) => setHasMinInterval(e.target.checked)}
                  className="w-4 h-4 mt-0.5 accent-[#0D7A72] rounded shrink-0"
                />
                <div className="min-w-0">
                  <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#0D7A72] shrink-0" />
                    {t('Мінімальний інтервал між прийомами', 'Minimum interval between doses')}
                  </span>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    {t(
                      'Примітка, що між прийомами має пройти не менше вказаної кількості годин',
                      'Remind yourself to wait at least the specified number of hours between doses'
                    )}
                  </p>
                </div>
              </label>

              {hasMinInterval && (
                <div className="pl-6 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-slate-700 font-medium">
                      {t('Не менше ніж', 'At least')}
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={minIntervalHoursStr}
                      onChange={(e) =>
                        setMinIntervalHoursStr(e.target.value.replace(/[^\d.,]/g, ''))
                      }
                      placeholder="6"
                      aria-label={t('Мінімальний інтервал у годинах', 'Minimum interval in hours')}
                      className="w-20 min-h-[38px] px-2.5 rounded-xl bg-white border border-slate-200 font-mono text-sm font-bold text-slate-900 text-center tabular-nums focus:border-[#0D7A72] focus:outline-none"
                    />
                    <span className="text-xs text-slate-700 font-medium">
                      {t('год', 'hrs')}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {MIN_INTERVAL_PRESETS.map((hrs) => (
                      <button
                        key={hrs}
                        type="button"
                        onClick={() => setMinIntervalHoursStr(String(hrs))}
                        className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-semibold tabular-nums transition ${
                          parsedMinIntervalHours === hrs
                            ? 'bg-[#0D7A72] text-white'
                            : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        {isEn ? `≥ ${hrs} hrs` : `≥ ${hrs} год`}
                      </button>
                    ))}
                  </div>

                  <label className="flex items-start gap-2 cursor-pointer select-none pt-0.5">
                    <input
                      type="checkbox"
                      checked={autoShiftOnDelay}
                      onChange={(e) => setAutoShiftOnDelay(e.target.checked)}
                      className="w-4 h-4 mt-0.5 accent-[#0D7A72] rounded shrink-0"
                    />
                    <span className="text-xs text-slate-700 leading-snug">
                      <span className="font-semibold text-slate-900 inline-flex items-center gap-1">
                        <RefreshCw className="w-3 h-3 text-[#0D7A72]" />
                        {t(
                          'Автоматично зміщувати наступні прийоми за день',
                          'Automatically shift remaining doses for the day'
                        )}
                      </span>
                      <span className="block text-[11px] text-slate-500 mt-0.5">
                        {t(
                          'Якщо прийом відмічено пізніше (наприклад, на 1 год), решта прийомів за цей день автоматично зсунеться відповідно.',
                          'If a dose is taken late (e.g. by 1 hr), the remaining doses for today shift automatically.'
                        )}
                      </span>
                    </span>
                  </label>
                </div>
              )}
            </div>
          </div>

          {/* 6. Duration */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-sm font-semibold text-slate-800">
                {t('Як довго приймати', 'Duration')}
              </label>
              <div className="inline-flex p-0.5 rounded-lg bg-slate-100">
                <button
                  type="button"
                  onClick={() => setIsOngoing(false)}
                  className={`px-3 py-1 rounded-md text-xs font-semibold transition ${
                    !isOngoing ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {t('Курс', 'Course')}
                </button>
                <button
                  type="button"
                  onClick={() => setIsOngoing(true)}
                  className={`px-3 py-1 rounded-md text-xs font-semibold transition ${
                    isOngoing ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {t('Постійно', 'Ongoing')}
                </button>
              </div>
            </div>

            {!isOngoing ? (
              <div className="space-y-2.5">
                <div className="flex flex-wrap gap-1.5">
                  {DURATION_PRESETS.map((days) => (
                    <button
                      key={days}
                      type="button"
                      onClick={() => setDurationDaysStr(String(days))}
                      className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold tabular-nums transition ${
                        durationDaysStr !== '' && parsedDurationDays === days
                          ? 'bg-[#0D7A72] text-white'
                          : 'bg-slate-50 border border-slate-200 text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      {days === 1
                        ? t('1 день (разово)', '1 day (once)')
                        : formatDaysUk(days)}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <span className="text-xs font-medium text-slate-500">
                      {t('Власна тривалість (днів)', 'Custom duration (days)')}
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={durationDaysStr}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/[^\d]/g, '');
                        if (digits === '') {
                          setDurationDaysStr('');
                          return;
                        }
                        const num = parseInt(digits, 10);
                        setDurationDaysStr(String(Math.min(365, num)));
                      }}
                      placeholder="1"
                      className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-sm font-bold text-slate-900 tabular-nums focus:bg-white focus:border-[#0D7A72] focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="text-xs font-medium text-slate-500">
                      {t('Початок курсу', 'Start date')}
                    </span>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-sm font-semibold text-slate-900 tabular-nums focus:bg-white focus:border-[#0D7A72] focus:outline-none"
                    />
                  </div>
                </div>

                {calculatedEndDate && (
                  <p className="text-xs text-slate-500">
                    {t('Період прийому: ', 'Schedule period: ')}
                    {formatShortDate(startDate)} — {formatShortDate(calculatedEndDate)} (
                    {formatDaysUk(parsedDurationDays)})
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-1">
                <span className="text-xs font-medium text-slate-500">
                  {t('Почати з дати', 'Start date')}
                </span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full sm:w-52 min-h-[44px] px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-sm font-semibold text-slate-900 tabular-nums focus:bg-white focus:border-[#0D7A72] focus:outline-none"
                />
                <p className="text-xs text-slate-500 pt-0.5">
                  {t(
                    'Нагадування приходитимуть щодня, поки ви самі не поставите курс на паузу.',
                    'Reminders will repeat daily until you pause the course.'
                  )}
                </p>
              </div>
            )}
          </div>

          {/* 7. Meal timing */}
          <div className="space-y-2">
            <label className="block text-sm font-semibold text-slate-800">
              {t('Коли приймати відносно їжі', 'Meal timing')}
            </label>
            <div className="grid grid-cols-2 gap-2">
              {MEAL_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setMealTiming(option)}
                  className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold transition ${
                    mealTiming === option
                      ? 'bg-[#E6F4F2] border-2 border-[#0D7A72] text-[#0D7A72]'
                      : 'bg-slate-50 border border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  {getMealTimingLabel(option, lang)}
                </button>
              ))}
            </div>
          </div>

          {/* 8. Notes */}
          <div className="space-y-1.5">
            <label htmlFor="med-notes" className="block text-sm font-semibold text-slate-800">
              {t("Примітка (необов'язково)", 'Note (optional)')}
            </label>
            <input
              id="med-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t(
                'Наприклад: запити теплою водою або збовтати перед вживанням',
                'e.g. take with warm water or shake well before use'
              )}
              className="w-full min-h-[48px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#0D7A72] focus:outline-none"
            />
          </div>

          {/* 9. Add to cabinet shortcut when editing an unlinked medication */}
          {editingMedication && !selectedCabinetItem && onAddToCabinetFromEdit && (
            <div className="rounded-2xl bg-[#E6F4F2]/65 border border-[#0D7A72]/25 p-4 space-y-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-white border border-[#0D7A72]/20 text-[#0D7A72] flex items-center justify-center shrink-0">
                  <BriefcaseMedical className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-900">
                    {t('Додати препарат до аптечки', 'Add medication to cabinet')}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    {t(
                      'Збережемо зміни курсу та одразу створимо картку в аптечці з назвою і формою, щоб не вводити ліки заново.',
                      'Save course changes and immediately create a medicine cabinet entry with the same name and form.'
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleAddToCabinetClick}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-white border border-[#0D7A72]/40 text-[#0D7A72] text-sm font-semibold hover:bg-[#0D7A72] hover:text-white active:scale-[0.98] transition inline-flex items-center justify-center gap-2"
              >
                <Plus className="w-4 h-4" />
                <span>{t('Додати в аптечку', 'Add to cabinet')}</span>
              </button>
            </div>
          )}
        </form>

        {/* Sticky Footer CTA */}
        <div className="px-5 py-4 border-t border-slate-100 bg-white pb-safe shrink-0 flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] px-4 rounded-xl bg-slate-100 text-slate-700 text-sm font-semibold hover:bg-slate-200 transition"
          >
            {t('Скасувати', 'Cancel')}
          </button>
          <button
            type="submit"
            form="medication-form"
            className="flex-1 min-h-[48px] px-5 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] active:scale-[0.98] transition"
          >
            {editingMedication
              ? t('Зберегти зміни', 'Save changes')
              : t('Зберегти нагадування', 'Save reminder')}
          </button>
        </div>
      </div>

      <ConfirmDialog
        isOpen={pendingRemoveSlotIdx !== null}
        title={
          pendingRemoveSlotIdx !== null
            ? t(
                `Видалити прийом о ${scheduleTimes[pendingRemoveSlotIdx] || ''}?`,
                `Remove dose at ${scheduleTimes[pendingRemoveSlotIdx] || ''}?`
              )
            : ''
        }
        message={t(
          'Цей час прийому буде прибрано з розкладу. Ви точно хочете це зробити?',
          'This dose time will be removed from the schedule. Are you sure?'
        )}
        confirmLabel={t('Так, видалити', 'Yes, remove')}
        onConfirm={() => {
          if (pendingRemoveSlotIdx !== null) {
            handleRemoveTimeSlot(pendingRemoveSlotIdx);
          }
          setPendingRemoveSlotIdx(null);
        }}
        onCancel={() => setPendingRemoveSlotIdx(null)}
      />
    </div>
  );
};
