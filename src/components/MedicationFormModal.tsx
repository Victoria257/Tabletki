import React, { useEffect, useState } from 'react';
import { BriefcaseMedical, Link2, Minus, Plus, Trash2, UserPlus, X } from 'lucide-react';
import {
  CabinetItem,
  MEDICATION_FORM_LIST,
  MEDICATION_FORMS,
  MEAL_TIMING_LABELS,
  MealTiming,
  Medication,
  MedicationForm,
  Profile,
} from '../types/medication';
import { formatQuantityWithUnit } from '../utils/cabinet';
import {
  addDays,
  formatDaysUk,
  formatDosageUk,
  formatShortDate,
  getCurrentTimeHHMM,
  getDefaultTimesForFrequency,
  getTodayKey,
} from '../utils/schedule';
import { MedicationFormIcon } from './MedicationFormIcon';
import { ProfileAvatar } from './ProfileAvatar';

interface MedicationFormModalProps {
  isOpen: boolean;
  profiles: Profile[];
  cabinetItems: CabinetItem[];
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
}

const DURATION_PRESETS = [1, 3, 5, 7, 10, 14, 30];
const FREQUENCY_OPTIONS = [1, 2, 3, 4, 5, 6];
const MEAL_OPTIONS: MealTiming[] = ['any', 'before', 'during', 'after'];

export const MedicationFormModal: React.FC<MedicationFormModalProps> = ({
  isOpen,
  profiles,
  cabinetItems,
  initialProfileId,
  initialStartDate,
  initialSingleDose,
  initialCabinetItemId,
  editingMedication,
  onClose,
  onSave,
  onQuickAddProfile,
}) => {
  const [profileId, setProfileId] = useState<string>(
    initialProfileId || profiles[0]?.id || 'profile-self'
  );
  const [cabinetItemId, setCabinetItemId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [form, setForm] = useState<MedicationForm>('tablet');
  const [customForm, setCustomForm] = useState('');
  const [dosageAmount, setDosageAmount] = useState<number>(1);
  const [strength, setStrength] = useState('');
  const [timesPerDay, setTimesPerDay] = useState<number>(2);
  const [scheduleTimes, setScheduleTimes] = useState<string[]>(['09:00', '21:00']);
  const [isOngoing, setIsOngoing] = useState<boolean>(false);
  const [durationDays, setDurationDays] = useState<number>(7);
  const [startDate, setStartDate] = useState<string>(getTodayKey());
  const [mealTiming, setMealTiming] = useState<MealTiming>('any');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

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
    if (item.audience.kind === 'profile') {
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
    if (editingMedication) {
      setProfileId(editingMedication.profileId);
      setCabinetItemId(editingMedication.cabinetItemId);
      setName(editingMedication.name);
      const isLegacyInjection = (editingMedication.form as string) === 'injection';
      setForm(isLegacyInjection ? 'other' : editingMedication.form);
      setCustomForm(
        editingMedication.customForm || (isLegacyInjection ? "Ін'єкція" : '')
      );
      setDosageAmount(editingMedication.dosageAmount);
      setStrength(editingMedication.strength || '');
      setTimesPerDay(editingMedication.timesPerDay);
      setScheduleTimes(
        editingMedication.scheduleTimes.length > 0
          ? editingMedication.scheduleTimes
          : getDefaultTimesForFrequency(editingMedication.timesPerDay)
      );
      setIsOngoing(editingMedication.durationDays === null);
      setDurationDays(editingMedication.durationDays ?? 7);
      setStartDate(editingMedication.startDate);
      setMealTiming(editingMedication.mealTiming);
      setNotes(editingMedication.notes || '');
    } else {
      const preItem = initialCabinetItemId
        ? cabinetItems.find((c) => c.id === initialCabinetItemId)
        : undefined;

      const preAudienceProfileId =
        preItem?.audience.kind === 'profile' ? preItem.audience.profileId : undefined;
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

      if (initialSingleDose) {
        setTimesPerDay(1);
        setScheduleTimes([getCurrentTimeHHMM()]);
        setIsOngoing(false);
        setDurationDays(1);
      } else {
        setTimesPerDay(2);
        setScheduleTimes(getDefaultTimesForFrequency(2));
        setIsOngoing(false);
        setDurationDays(7);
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

  if (!isOpen) return null;

  const formMeta = MEDICATION_FORMS[form] || MEDICATION_FORMS.other;
  const activeUnitLabel =
    form === 'other' && customForm.trim() ? customForm.trim() : formMeta.shortUnit;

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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Вкажіть назву ліків, наприклад: Ібупрофен або Вітамін D3.');
      return;
    }
    const trimmedCustomForm = customForm.trim();
    if (form === 'other' && !trimmedCustomForm) {
      setError('Вкажіть форму ліків у полі нижче, наприклад: пластир, льодяники або розчин.');
      return;
    }
    const validTimes = scheduleTimes
      .map((t) => t.trim())
      .filter((t) => /^\d{2}:\d{2}$/.test(t))
      .sort();

    if (validTimes.length === 0) {
      setError('Додайте хоча б один час прийому.');
      return;
    }

    onSave(
      {
        profileId,
        cabinetItemId: cabinetItemId || undefined,
        name: trimmedName,
        form,
        customForm: form === 'other' ? trimmedCustomForm : undefined,
        dosageAmount: Math.max(0.25, dosageAmount),
        strength: strength.trim() || undefined,
        timesPerDay: validTimes.length,
        scheduleTimes: validTimes,
        durationDays: isOngoing ? null : Math.max(1, durationDays),
        startDate,
        mealTiming,
        notes: notes.trim() || undefined,
      },
      editingMedication?.id
    );
    onClose();
  };

  const calculatedEndDate = !isOngoing
    ? addDays(startDate, Math.max(0, durationDays - 1))
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="med-form-title"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />

      <div className="relative z-10 w-full sm:max-w-xl max-h-[90dvh] bg-white rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl">
        <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1.5 rounded-full bg-slate-300" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 shrink-0">
          <h2 id="med-form-title" className="text-lg font-bold text-slate-900">
            {editingMedication
              ? 'Редагувати ліки'
              : initialSingleDose
              ? 'Разова доза'
              : 'Нове нагадування'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрити"
            className="min-w-[44px] min-h-[44px] -mr-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form id="medication-form" onSubmit={handleSubmit} className="overflow-y-auto px-5 py-5 space-y-6 flex-1">
          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-800">
              {error}
            </div>
          )}

          {/* 0. Обрати ліки з аптечки (якщо аптечка не порожня) */}
          {cabinetItems.length > 0 && (
            <div className="rounded-2xl bg-[#E6F4F2]/55 border border-[#0D7A72]/20 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="med-cabinet-select"
                  className="flex items-center gap-1.5 text-xs font-bold text-[#0D7A72]"
                >
                  <BriefcaseMedical className="w-4 h-4" />
                  <span>Обрати препарат з аптечки</span>
                </label>
                {selectedCabinetItem && (
                  <button
                    type="button"
                    onClick={() => setCabinetItemId(undefined)}
                    className="text-[11px] font-semibold text-slate-500 hover:text-slate-800"
                  >
                    Відв&apos;язати
                  </button>
                )}
              </div>

              <select
                id="med-cabinet-select"
                value={cabinetItemId || ''}
                onChange={(e) => applyCabinetItemSelection(e.target.value || undefined)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-white border border-slate-200 text-sm font-medium text-slate-900 focus:border-[#0D7A72] focus:outline-none focus:ring-2 focus:ring-[#0D7A72]/20 transition"
              >
                <option value="">— Ввести вручну (не прив&apos;язувати) —</option>
                {cabinetItems.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} ({formatQuantityWithUnit(item.quantity, item.unit)})
                    {item.purpose ? ` · ${item.purpose}` : ''}
                  </option>
                ))}
              </select>

              {selectedCabinetItem && (
                <p className="text-[11px] text-slate-600 flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-[#0D7A72] shrink-0" />
                  <span>
                    В аптечці зараз{' '}
                    <strong className="text-slate-900">
                      {formatQuantityWithUnit(selectedCabinetItem.quantity, selectedCabinetItem.unit)}
                    </strong>
                    . Після кожного прийняття кількість списуватиметься автоматично.
                  </span>
                </p>
              )}
            </div>
          )}

          {/* 1. Кому приймати */}
          <div className="space-y-2">
            <label className="block text-sm font-semibold text-slate-800">
              Кому приймати ліки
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
                    <span>{p.name}</span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={onQuickAddProfile}
                className="min-h-[44px] px-3.5 py-2 rounded-xl text-sm font-medium text-[#0D7A72] bg-[#E6F4F2]/70 hover:bg-[#E6F4F2] transition flex items-center gap-1.5"
              >
                <UserPlus className="w-4 h-4" />
                <span>Ще комусь</span>
              </button>
            </div>
          </div>

          {/* 2. Назва та сила */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1.5">
              <label htmlFor="med-name" className="block text-sm font-semibold text-slate-800">
                Назва препарату
              </label>
              <input
                id="med-name"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Наприклад: Ібупрофен, Вітамін D3"
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#0D7A72] focus:outline-none focus:ring-2 focus:ring-[#0D7A72]/20 transition"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="med-strength" className="block text-sm font-semibold text-slate-800">
                Доза (опційно)
              </label>
              <input
                id="med-strength"
                type="text"
                value={strength}
                onChange={(e) => setStrength(e.target.value)}
                placeholder="500 мг"
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#0D7A72] focus:outline-none focus:ring-2 focus:ring-[#0D7A72]/20 transition"
              />
            </div>
          </div>

          {/* 3. Форма випуску */}
          <div className="space-y-2">
            <label className="block text-sm font-semibold text-slate-800">
              Форма випуску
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
                    <span className="text-xs font-semibold leading-tight">{item.label}</span>
                  </button>
                );
              })}
            </div>

            {form === 'other' && (
              <div className="pt-1.5 space-y-1.5">
                <label htmlFor="med-custom-form" className="block text-xs font-semibold text-slate-700">
                  Введіть потрібну форму ліків
                </label>
                <input
                  id="med-custom-form"
                  type="text"
                  value={customForm}
                  onChange={(e) => {
                    setCustomForm(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Наприклад: пластир, льодяники, суспензія, свічки..."
                  maxLength={60}
                  autoFocus
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-white border-2 border-[#0D7A72]/50 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#0D7A72] focus:outline-none focus:ring-2 focus:ring-[#0D7A72]/20 transition"
                />
              </div>
            )}
          </div>

          {/* 4. Скільки штук / мл за один прийом */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="block text-sm font-semibold text-slate-800">
                Скільки за один прийом
              </label>
              <span className="text-sm font-bold text-[#0D7A72] tabular-nums">
                {formatDosageUk(dosageAmount, form, undefined, customForm)}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => stepDosage(-1)}
                aria-label="Зменшити кількість"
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
                  aria-label="Кількість на прийом"
                  className="w-20 text-center font-mono text-lg font-bold text-slate-900 bg-transparent focus:outline-none tabular-nums"
                />
                <span className="text-sm font-medium text-slate-500 truncate max-w-[110px]">
                  {activeUnitLabel}
                </span>
              </div>

              <button
                type="button"
                onClick={() => stepDosage(1)}
                aria-label="Збільшити кількість"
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
                  {String(preset).replace('.', ',')} {activeUnitLabel}
                </button>
              ))}
            </div>
          </div>

          {/* 5. Скільки разів на день + точний час + кнопка + Додати прийом */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-sm font-semibold text-slate-800">
                Скільки разів на день приймати
              </label>
              <button
                type="button"
                onClick={handleAddTimeSlot}
                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#E6F4F2] text-[#0D7A72] text-xs font-semibold hover:bg-[#d7eeea] transition inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Додати час</span>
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
                      Прийом {idx + 1}
                    </span>
                    {scheduleTimes.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveTimeSlot(idx)}
                        aria-label={`Видалити прийом ${idx + 1}`}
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

          {/* 6. Як довго приймати */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-sm font-semibold text-slate-800">
                Як довго приймати
              </label>
              <div className="inline-flex p-0.5 rounded-lg bg-slate-100">
                <button
                  type="button"
                  onClick={() => setIsOngoing(false)}
                  className={`px-3 py-1 rounded-md text-xs font-semibold transition ${
                    !isOngoing ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Курс
                </button>
                <button
                  type="button"
                  onClick={() => setIsOngoing(true)}
                  className={`px-3 py-1 rounded-md text-xs font-semibold transition ${
                    isOngoing ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Постійно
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
                      onClick={() => setDurationDays(days)}
                      className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold tabular-nums transition ${
                        durationDays === days
                          ? 'bg-[#0D7A72] text-white'
                          : 'bg-slate-50 border border-slate-200 text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      {days === 1 ? '1 день (разово)' : formatDaysUk(days)}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <span className="text-xs font-medium text-slate-500">Власна тривалість (днів)</span>
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={durationDays}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        if (!Number.isNaN(val) && val >= 1) setDurationDays(Math.min(365, val));
                      }}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-sm font-bold text-slate-900 tabular-nums focus:bg-white focus:border-[#0D7A72] focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="text-xs font-medium text-slate-500">Початок курсу</span>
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
                    Період прийому: {formatShortDate(startDate)} — {formatShortDate(calculatedEndDate)} ({formatDaysUk(durationDays)})
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-1">
                <span className="text-xs font-medium text-slate-500">Почати з дати</span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full sm:w-52 min-h-[44px] px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-sm font-semibold text-slate-900 tabular-nums focus:bg-white focus:border-[#0D7A72] focus:outline-none"
                />
                <p className="text-xs text-slate-500 pt-0.5">
                  Нагадування приходитимуть щодня, поки ви самі не поставите курс на паузу.
                </p>
              </div>
            )}
          </div>

          {/* 7. Прив'язка до їжі */}
          <div className="space-y-2">
            <label className="block text-sm font-semibold text-slate-800">
              Коли приймати відносно їжі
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
                  {MEAL_TIMING_LABELS[option]}
                </button>
              ))}
            </div>
          </div>

          {/* 8. Примітка */}
          <div className="space-y-1.5">
            <label htmlFor="med-notes" className="block text-sm font-semibold text-slate-800">
              Примітка (необов&apos;язково)
            </label>
            <input
              id="med-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Наприклад: запити теплою водою або збовтати перед вживанням"
              className="w-full min-h-[48px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#0D7A72] focus:outline-none"
            />
          </div>
        </form>

        {/* Sticky Footer CTA */}
        <div className="px-5 py-4 border-t border-slate-100 bg-white pb-safe shrink-0 flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] px-4 rounded-xl bg-slate-100 text-slate-700 text-sm font-semibold hover:bg-slate-200 transition"
          >
            Скасувати
          </button>
          <button
            type="submit"
            form="medication-form"
            className="flex-1 min-h-[48px] px-5 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] active:scale-[0.98] transition"
          >
            {editingMedication ? 'Зберегти зміни' : 'Зберегти нагадування'}
          </button>
        </div>
      </div>
    </div>
  );
};
