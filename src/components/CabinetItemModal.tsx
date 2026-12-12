import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Camera, ImagePlus, Trash2, X } from 'lucide-react';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import {
  AfterOpeningUnit,
  CABINET_CATEGORY_LABELS,
  CabinetAudience,
  CabinetCategory,
  CabinetItem,
  MEDICATION_FORM_LIST,
  MEDICATION_FORMS,
  MedicationForm,
  Profile,
} from '../types/medication';
import { compressCabinetPhoto } from '../utils/cabinet';
import { ProfileAvatar } from './ProfileAvatar';

export interface CabinetPrefill {
  name?: string;
  purpose?: string;
  quantity?: number;
  unit?: string;
  form?: MedicationForm;
  customForm?: string;
  notes?: string;
  profileId?: string;
}

interface CabinetItemModalProps {
  isOpen: boolean;
  profiles: Profile[];
  editingItem?: CabinetItem | null;
  prefill?: CabinetPrefill | null;
  onClose: () => void;
  onSave: (data: Omit<CabinetItem, 'id' | 'createdAt'>, editingId?: string) => void;
}

const UNIT_PRESETS = ['таблеток', 'капсул', 'мл', 'саше', 'шт.', 'уп.', 'крапель'];
const CATEGORY_OPTIONS: CabinetCategory[] = ['child', 'partner', 'parent', 'family'];

export const CabinetItemModal: React.FC<CabinetItemModalProps> = ({
  isOpen,
  profiles,
  editingItem,
  prefill,
  onClose,
  onSave,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [name, setName] = useState('');
  const [purpose, setPurpose] = useState('');
  const [quantityStr, setQuantityStr] = useState('20');
  const [unit, setUnit] = useState('таблеток');
  const [form, setForm] = useState<MedicationForm | undefined>(undefined);
  const [customForm, setCustomForm] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [afterOpeningStr, setAfterOpeningStr] = useState('');
  const [afterOpeningUnit, setAfterOpeningUnit] = useState<AfterOpeningUnit>('days');
  const [openedAt, setOpenedAt] = useState('');
  const [warnings, setWarnings] = useState('');
  const [notes, setNotes] = useState('');
  const [audience, setAudience] = useState<CabinetAudience>({ kind: 'adults' });
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    if (editingItem) {
      setName(editingItem.name);
      setPurpose(editingItem.purpose || '');
      setQuantityStr(String(editingItem.quantity));
      setUnit(editingItem.unit || 'шт.');
      setForm(editingItem.form);
      setCustomForm(editingItem.customForm || '');
      setExpiryDate(editingItem.expiryDate || '');
      setAfterOpeningStr(
        editingItem.afterOpeningValue ? String(editingItem.afterOpeningValue) : ''
      );
      setAfterOpeningUnit(editingItem.afterOpeningUnit || 'days');
      setOpenedAt(editingItem.openedAt || '');
      setWarnings(editingItem.warnings || '');
      setNotes(editingItem.notes || '');
      setAudience(editingItem.audience);
      setPhotos(editingItem.photos || []);
    } else if (prefill) {
      setName(prefill.name || '');
      setPurpose(prefill.purpose || '');
      setQuantityStr(String(prefill.quantity ?? 20));
      setForm(prefill.form);
      setCustomForm(prefill.customForm || '');
      if (prefill.unit) {
        setUnit(prefill.unit);
      } else if (prefill.form && MEDICATION_FORMS[prefill.form]) {
        setUnit(
          prefill.form === 'other' && prefill.customForm?.trim()
            ? prefill.customForm.trim()
            : MEDICATION_FORMS[prefill.form].shortUnit
        );
      } else {
        setUnit('таблеток');
      }
      setExpiryDate('');
      setAfterOpeningStr('');
      setAfterOpeningUnit('days');
      setOpenedAt('');
      setWarnings('');
      setNotes(prefill.notes || '');
      setAudience(
        prefill.profileId
          ? { kind: 'profile', profileId: prefill.profileId }
          : { kind: 'adults' }
      );
      setPhotos([]);
    } else {
      setName('');
      setPurpose('');
      setQuantityStr('20');
      setUnit('таблеток');
      setForm('tablet');
      setCustomForm('');
      setExpiryDate('');
      setAfterOpeningStr('');
      setAfterOpeningUnit('days');
      setOpenedAt('');
      setWarnings('');
      setNotes('');
      setAudience({ kind: 'adults' });
      setPhotos([]);
    }
  }, [isOpen, editingItem, prefill]);

  useBodyScrollLock(isOpen);

  if (!isOpen) return null;

  const handlePhotoFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const remainingSlots = Math.max(0, 3 - photos.length);
    const toProcess = files.slice(0, remainingSlots);
    if (toProcess.length === 0) return;

    setUploadingPhoto(true);
    setError(null);
    try {
      const compressed: string[] = [];
      for (const file of toProcess) {
        const dataUrl = await compressCabinetPhoto(file, 840);
        compressed.push(dataUrl);
      }
      setPhotos((prev) => [...prev, ...compressed].slice(0, 3));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося обробити фото.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleRemovePhoto = (index: number) => {
    setPhotos((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Вкажіть назву препарату.');
      return;
    }

    const parsedQty = parseFloat(quantityStr.replace(',', '.'));
    const quantity = Number.isFinite(parsedQty) && parsedQty >= 0 ? parsedQty : 0;

    const parsedAfter = parseInt(afterOpeningStr, 10);
    const afterOpeningValue =
      Number.isFinite(parsedAfter) && parsedAfter > 0 ? parsedAfter : undefined;

    onSave(
      {
        name: trimmedName,
        purpose: purpose.trim(),
        quantity,
        unit: unit.trim() || 'шт.',
        form,
        customForm: form === 'other' && customForm.trim() ? customForm.trim() : undefined,
        expiryDate: expiryDate.trim() || undefined,
        afterOpeningValue,
        afterOpeningUnit: afterOpeningValue ? afterOpeningUnit : undefined,
        openedAt: afterOpeningValue && openedAt.trim() ? openedAt.trim() : undefined,
        warnings: warnings.trim() || undefined,
        notes: notes.trim() || undefined,
        audience,
        photos: photos.slice(0, 3),
      },
      editingItem?.id
    );
    onClose();
  };

  const isAudienceSelected = (candidate: CabinetAudience): boolean => {
    if (candidate.kind !== audience.kind) return false;
    if (candidate.kind === 'adults') return true;
    if (candidate.kind === 'profile' && audience.kind === 'profile') {
      return candidate.profileId === audience.profileId;
    }
    if (candidate.kind === 'category' && audience.kind === 'category') {
      return candidate.category === audience.category;
    }
    return false;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4 overscroll-none touch-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cabinet-form-title"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />

      <div className="relative z-10 w-full sm:max-w-xl max-h-[92dvh] bg-white rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl">
        <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1.5 rounded-full bg-slate-300" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 shrink-0">
          <h2 id="cabinet-form-title" className="text-lg font-bold text-slate-900">
            {editingItem ? 'Редагувати препарат в аптечці' : 'Додати ліки в аптечку'}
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

        <form
          id="cabinet-item-form"
          onSubmit={handleSubmit}
          className="overflow-y-auto overscroll-contain touch-auto px-5 py-5 space-y-5 flex-1"
        >
          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-800">
              {error}
            </div>
          )}

          {/* 1. Назва */}
          <div className="space-y-1.5">
            <label htmlFor="cab-name" className="block text-sm font-semibold text-slate-800">
              Назва препарату *
            </label>
            <input
              id="cab-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Наприклад: Нурофен, Парацетамол, Атоксіл"
              className="w-full min-h-[48px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#0D7A72] focus:outline-none focus:ring-2 focus:ring-[#0D7A72]/20 transition"
            />
          </div>

          {/* 2. Призначення */}
          <div className="space-y-1.5">
            <label htmlFor="cab-purpose" className="block text-sm font-semibold text-slate-800">
              Призначення
            </label>
            <input
              id="cab-purpose"
              type="text"
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              placeholder="Наприклад: Від температури та болю, від алергії, для горла"
              className="w-full min-h-[48px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#0D7A72] focus:outline-none focus:ring-2 focus:ring-[#0D7A72]/20 transition"
            />
          </div>

          {/* 3. Кількість та одиниця + форма */}
          <div className="space-y-2">
            <label className="block text-sm font-semibold text-slate-800">Кількість</label>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="number"
                step="any"
                min={0}
                max={10000}
                value={quantityStr}
                onChange={(e) => setQuantityStr(e.target.value)}
                aria-label="Кількість"
                placeholder="20"
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 font-mono text-base font-bold text-slate-900 tabular-nums focus:bg-white focus:border-[#0D7A72] focus:outline-none"
              />
              <input
                type="text"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                aria-label="Одиниця виміру"
                placeholder="таблеток, мл, саше..."
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#0D7A72] focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {UNIT_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setUnit(preset)}
                  className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                    unit === preset
                      ? 'bg-[#0D7A72] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            {/* Optional medication form link for smooth course creation */}
            <div className="pt-1 flex flex-wrap gap-1.5">
              {MEDICATION_FORM_LIST.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setForm(f.id);
                    if (f.id !== 'other') {
                      setUnit(f.forms[2]);
                    }
                  }}
                  className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-medium transition ${
                    form === f.id
                      ? 'bg-[#E6F4F2] text-[#0D7A72] border border-[#0D7A72]/40'
                      : 'bg-white text-slate-500 border border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            {form === 'other' && (
              <input
                type="text"
                value={customForm}
                onChange={(e) => {
                  setCustomForm(e.target.value);
                  if (e.target.value.trim()) setUnit(e.target.value.trim());
                }}
                placeholder="Вкажіть форму (наприклад: пластир, свічки)"
                className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#0D7A72]/40 text-xs text-slate-900 focus:border-[#0D7A72] focus:outline-none"
              />
            )}
          </div>

          {/* 4. Термін споживання до & після розпечатування */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="cab-expiry" className="block text-sm font-semibold text-slate-800">
                Термін споживання до
              </label>
              <input
                id="cab-expiry"
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 font-mono text-sm font-semibold text-slate-900 tabular-nums focus:bg-white focus:border-[#0D7A72] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="cab-after-open"
                className="block text-sm font-semibold text-slate-800"
              >
                Після розпечатування
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="cab-after-open"
                  type="number"
                  min={1}
                  max={3650}
                  value={afterOpeningStr}
                  onChange={(e) => setAfterOpeningStr(e.target.value)}
                  placeholder="Напр. 30"
                  className="w-24 min-h-[48px] px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-sm font-bold text-slate-900 tabular-nums focus:bg-white focus:border-[#0D7A72] focus:outline-none"
                />
                <div className="flex-1 grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100">
                  <button
                    type="button"
                    onClick={() => setAfterOpeningUnit('days')}
                    className={`min-h-[38px] rounded-lg text-xs font-semibold transition ${
                      afterOpeningUnit === 'days'
                        ? 'bg-[#0D7A72] text-white'
                        : 'text-slate-600'
                    }`}
                  >
                    Днів
                  </button>
                  <button
                    type="button"
                    onClick={() => setAfterOpeningUnit('months')}
                    className={`min-h-[38px] rounded-lg text-xs font-semibold transition ${
                      afterOpeningUnit === 'months'
                        ? 'bg-[#0D7A72] text-white'
                        : 'text-slate-600'
                    }`}
                  >
                    Місяців
                  </button>
                </div>
              </div>
              <p className="text-[11px] text-slate-500">
                Якщо заповнено, у списку з&apos;явиться галочка «Розпаковано».
              </p>
            </div>
          </div>

          {afterOpeningStr.trim() && Number(afterOpeningStr) > 0 && editingItem?.openedAt && (
            <div className="space-y-1.5">
              <label htmlFor="cab-opened-at" className="block text-xs font-semibold text-slate-700">
                Дата розпаковки
              </label>
              <input
                id="cab-opened-at"
                type="date"
                value={openedAt}
                onChange={(e) => setOpenedAt(e.target.value)}
                className="w-full sm:w-52 min-h-[44px] px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-sm font-semibold text-slate-900 tabular-nums focus:bg-white focus:border-[#0D7A72] focus:outline-none"
              />
            </div>
          )}

          {/* 5. Для кого */}
          <div className="space-y-2">
            <label className="block text-sm font-semibold text-slate-800">Для кого</label>
            <div className="flex flex-wrap gap-2">
              {/* Для дорослих */}
              <button
                type="button"
                onClick={() => setAudience({ kind: 'adults' })}
                className={`min-h-[42px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition ${
                  isAudienceSelected({ kind: 'adults' })
                    ? 'bg-[#0D7A72] text-white'
                    : 'bg-slate-50 text-slate-700 border border-slate-200 hover:border-slate-300'
                }`}
              >
                Для дорослих
              </button>

              {/* Конкретні профілі */}
              {profiles.map((p) => {
                const candidate: CabinetAudience = { kind: 'profile', profileId: p.id };
                const selected = isAudienceSelected(candidate);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setAudience(candidate)}
                    className={`min-h-[42px] pl-2 pr-3 py-1 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 ${
                      selected
                        ? 'bg-[#0D7A72] text-white'
                        : 'bg-slate-50 text-slate-700 border border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <ProfileAvatar profile={p} size="xs" inverted={selected} />
                    <span>{p.name}</span>
                  </button>
                );
              })}

              {/* Категорії */}
              {CATEGORY_OPTIONS.map((cat) => {
                const candidate: CabinetAudience = { kind: 'category', category: cat };
                const selected = isAudienceSelected(candidate);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setAudience(candidate)}
                    className={`min-h-[42px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition ${
                      selected
                        ? 'bg-[#0D7A72] text-white'
                        : 'bg-slate-50 text-slate-700 border border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {CABINET_CATEGORY_LABELS[cat]}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 6. Застереження (буде виділено червоним у списку) */}
          <div className="space-y-1.5">
            <label
              htmlFor="cab-warnings"
              className="flex items-center gap-1.5 text-sm font-semibold text-rose-700"
            >
              <AlertTriangle className="w-4 h-4" />
              <span>Застереження (виділяється червоним у списку)</span>
            </label>
            <textarea
              id="cab-warnings"
              rows={2}
              value={warnings}
              onChange={(e) => setWarnings(e.target.value)}
              placeholder="Наприклад: Не давати дітям до 12 років, викликає сонливість, не поєднувати з алкоголем"
              className="w-full px-3.5 py-2.5 rounded-xl bg-rose-50/40 border border-rose-200 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/15 transition resize-none"
            />
          </div>

          {/* 7. Примітки */}
          <div className="space-y-1.5">
            <label htmlFor="cab-notes" className="block text-sm font-semibold text-slate-800">
              Примітки
            </label>
            <textarea
              id="cab-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Наприклад: Зберігати в холодильнику, призначив лікар 02.11"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#0D7A72] focus:outline-none transition resize-none"
            />
          </div>

          {/* 8. Фото рецепта або препарату (до 3 фото) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="block text-sm font-semibold text-slate-800">
                Фото рецепта або препарату
              </label>
              <span className="text-xs text-slate-500 tabular-nums">{photos.length} / 3</span>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handlePhotoFiles}
              className="hidden"
            />

            <div className="grid grid-cols-3 gap-2.5">
              {photos.map((src, idx) => (
                <div
                  key={idx}
                  className="relative aspect-square rounded-2xl overflow-hidden bg-slate-100 border border-slate-200"
                >
                  <img
                    src={src}
                    alt={`Фото ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemovePhoto(idx)}
                    aria-label="Видалити фото"
                    className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-slate-900/70 text-white flex items-center justify-center hover:bg-rose-600 transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}

              {photos.length < 3 && (
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => fileInputRef.current?.click()}
                  className="aspect-square rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 hover:border-[#0D7A72] hover:bg-[#E6F4F2]/40 text-slate-500 hover:text-[#0D7A72] flex flex-col items-center justify-center gap-1.5 transition"
                >
                  {photos.length === 0 ? (
                    <Camera className="w-5 h-5" />
                  ) : (
                    <ImagePlus className="w-5 h-5" />
                  )}
                  <span className="text-[11px] font-semibold">
                    {uploadingPhoto ? 'Стискаємо...' : 'Додати фото'}
                  </span>
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              Максимум 3 фото — автоматично оптимізуються під екран телефону, щоб займати мало пам&apos;яті.
            </p>
          </div>
        </form>

        {/* Footer CTA */}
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
            form="cabinet-item-form"
            className="flex-1 min-h-[48px] px-5 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] active:scale-[0.98] transition"
          >
            {editingItem ? 'Зберегти зміни' : 'Зберегти в аптечку'}
          </button>
        </div>
      </div>
    </div>
  );
};
