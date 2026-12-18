import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Camera, ImagePlus, Plus, Trash2, X } from 'lucide-react';
import { BACK_PRIORITY, useBackHandler } from '../hooks/useBackHandler';
import { scrollFocusedFieldIntoView, useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { useBottomSheetDrag } from '../hooks/useBottomSheetDrag';
import {
  getCategoryDisplayLabel,
  getEnglishFormUnit,
  getLocalizedFormLabel,
  getLocalizedFormShortUnit,
  useI18n,
} from '../i18n';
import {
  AfterOpeningUnit,
  CabinetItem,
  DEFAULT_CABINET_CATEGORIES,
  MEDICATION_FORM_LIST,
  MEDICATION_FORMS,
  MedicationForm,
} from '../types/medication';
import { compressCabinetPhoto, getCabinetItemCategory } from '../utils/cabinet';
import { ConfirmDialog } from './ConfirmDialog';

export interface CabinetPrefill {
  name?: string;
  purpose?: string;
  quantity?: number;
  unit?: string;
  form?: MedicationForm;
  customForm?: string;
  notes?: string;
  category?: string;
}

interface CabinetItemModalProps {
  isOpen: boolean;
  categories: string[];
  editingItem?: CabinetItem | null;
  prefill?: CabinetPrefill | null;
  onAddCategory: (name: string) => string | null;
  onDeleteCategory: (name: string) => void;
  onClose: () => void;
  onSave: (data: Omit<CabinetItem, 'id' | 'createdAt'>, editingId?: string) => void;
}

const UNIT_PRESETS_UK = ['таблеток', 'капсул', 'мл', 'саше', 'шт.', 'уп.', 'крапель'];
const UNIT_PRESETS_EN = ['tablets', 'capsules', 'ml', 'sachets', 'pcs', 'packs', 'drops'];

export const CabinetItemModal: React.FC<CabinetItemModalProps> = ({
  isOpen,
  categories,
  editingItem,
  prefill,
  onAddCategory,
  onDeleteCategory,
  onClose,
  onSave,
}) => {
  const { lang, isEn, t } = useI18n();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [name, setName] = useState('');
  const [purpose, setPurpose] = useState('');
  const [quantityStr, setQuantityStr] = useState('20');
  const [unit, setUnit] = useState(isEn ? 'tablets' : 'таблеток');
  const [form, setForm] = useState<MedicationForm | undefined>(undefined);
  const [customForm, setCustomForm] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [afterOpeningStr, setAfterOpeningStr] = useState('');
  const [afterOpeningUnit, setAfterOpeningUnit] = useState<AfterOpeningUnit>('days');
  const [openedAt, setOpenedAt] = useState('');
  const [warnings, setWarnings] = useState('');
  const [notes, setNotes] = useState('');
  const [category, setCategory] = useState<string>('');
  const [showNewCategoryInput, setShowNewCategoryInput] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<
    | { kind: 'delete-category'; category: string; wasSelected: boolean }
    | { kind: 'delete-photo'; index: number }
    | null
  >(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setPendingConfirm(null);
    setShowNewCategoryInput(false);
    setNewCategoryName('');
    const defaultTabletUnit = isEn ? 'tablets' : 'таблеток';
    const defaultFallbackUnit = isEn ? 'pcs' : 'шт.';
    if (editingItem) {
      setName(editingItem.name);
      setPurpose(editingItem.purpose || '');
      setQuantityStr(String(editingItem.quantity));
      setUnit(editingItem.unit || defaultFallbackUnit);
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
      setCategory(getCabinetItemCategory(editingItem));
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
            : getLocalizedFormShortUnit(prefill.form, lang)
        );
      } else {
        setUnit(defaultTabletUnit);
      }
      setExpiryDate('');
      setAfterOpeningStr('');
      setAfterOpeningUnit('days');
      setOpenedAt('');
      setWarnings('');
      setNotes(prefill.notes || '');
      setCategory(prefill.category || '');
      setPhotos([]);
    } else {
      setName('');
      setPurpose('');
      setQuantityStr('20');
      setUnit(defaultTabletUnit);
      setForm('tablet');
      setCustomForm('');
      setExpiryDate('');
      setAfterOpeningStr('');
      setAfterOpeningUnit('days');
      setOpenedAt('');
      setWarnings('');
      setNotes('');
      setCategory('');
      setPhotos([]);
    }
  }, [isOpen, editingItem, prefill, isEn, lang]);

  useBodyScrollLock(isOpen);
  useBackHandler(isOpen, onClose, BACK_PRIORITY.MODAL);
  const { sheetDragStyle, handleTouchBind } = useBottomSheetDrag({ isOpen, onClose });

  if (!isOpen) return null;

  const unitPresets = isEn ? UNIT_PRESETS_EN : UNIT_PRESETS_UK;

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
      setError(
        err instanceof Error
          ? err.message
          : t('Не вдалося обробити фото.', 'Failed to process the photo.')
      );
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
      setError(t('Вкажіть назву препарату.', 'Enter a medication name.'));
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
        unit: unit.trim() || (isEn ? 'pcs' : 'шт.'),
        form,
        customForm: form === 'other' && customForm.trim() ? customForm.trim() : undefined,
        expiryDate: expiryDate.trim() || undefined,
        afterOpeningValue,
        afterOpeningUnit: afterOpeningValue ? afterOpeningUnit : undefined,
        openedAt: afterOpeningValue && openedAt.trim() ? openedAt.trim() : undefined,
        warnings: warnings.trim() || undefined,
        notes: notes.trim() || undefined,
        category: category.trim() || undefined,
        photos: photos.slice(0, 3),
      },
      editingItem?.id
    );
    onClose();
  };

  const defaultCategorySet = new Set(
    DEFAULT_CABINET_CATEGORIES.map((c) => c.toLocaleLowerCase('uk'))
  );

  const handleCreateCustomCategory = () => {
    const added = onAddCategory(newCategoryName);
    if (added) {
      setCategory(added);
      setNewCategoryName('');
      setShowNewCategoryInput(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4 pb-[var(--keyboard-inset,0px)] overscroll-none touch-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cabinet-form-title"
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
            <h2 id="cabinet-form-title" className="text-lg font-bold text-slate-900">
              {editingItem
                ? t('Редагувати препарат в аптечці', 'Edit cabinet medication')
                : t('Додати ліки в аптечку', 'Add to medicine cabinet')}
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

        <form
          id="cabinet-item-form"
          onSubmit={handleSubmit}
          onFocusCapture={scrollFocusedFieldIntoView}
          className="overflow-y-auto overscroll-contain touch-auto px-5 py-5 space-y-5 flex-1"
        >
          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-800">
              {error}
            </div>
          )}

          {/* 1. Name */}
          <div className="space-y-1.5">
            <label htmlFor="cab-name" className="block text-sm font-semibold text-slate-800">
              {t('Назва препарату *', 'Medication name *')}
            </label>
            <input
              id="cab-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              placeholder={t(
                'Наприклад: Нурофен, Парацетамол, Атоксіл',
                'e.g. Ibuprofen, Acetaminophen, Vitamin D3'
              )}
              className="w-full min-h-[48px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#0D7A72] focus:outline-none focus:ring-2 focus:ring-[#0D7A72]/20 transition"
            />
          </div>

          {/* 2. Purpose */}
          <div className="space-y-1.5">
            <label htmlFor="cab-purpose" className="block text-sm font-semibold text-slate-800">
              {t('Призначення', 'Purpose')}
            </label>
            <input
              id="cab-purpose"
              type="text"
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              placeholder={t(
                'Наприклад: Від температури та болю, від алергії, для горла',
                'e.g. Fever & pain relief, allergy, sore throat'
              )}
              className="w-full min-h-[48px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#0D7A72] focus:outline-none focus:ring-2 focus:ring-[#0D7A72]/20 transition"
            />
          </div>

          {/* 3. Quantity, unit & form */}
          <div className="space-y-2">
            <label className="block text-sm font-semibold text-slate-800">
              {t('Кількість', 'Quantity')}
            </label>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="number"
                step="any"
                min={0}
                max={10000}
                value={quantityStr}
                onChange={(e) => setQuantityStr(e.target.value)}
                aria-label={t('Кількість', 'Quantity')}
                placeholder="20"
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 font-mono text-base font-bold text-slate-900 tabular-nums focus:bg-white focus:border-[#0D7A72] focus:outline-none"
              />
              <input
                type="text"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                aria-label={t('Одиниця виміру', 'Unit')}
                placeholder={t('таблеток, мл, саше...', 'tablets, ml, sachets...')}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#0D7A72] focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {unitPresets.map((preset) => (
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
                      setUnit(isEn ? getEnglishFormUnit(f.id, 2) : f.forms[2]);
                    }
                  }}
                  className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-medium transition ${
                    form === f.id
                      ? 'bg-[#E6F4F2] text-[#0D7A72] border border-[#0D7A72]/40'
                      : 'bg-white text-slate-500 border border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {getLocalizedFormLabel(f.id, undefined, lang)}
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
                placeholder={t(
                  'Вкажіть форму (наприклад: пластир, свічки)',
                  'Specify form (e.g. patch, suppositories)'
                )}
                className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#0D7A72]/40 text-xs text-slate-900 focus:border-[#0D7A72] focus:outline-none"
              />
            )}
          </div>

          {/* 4. Expiration date & after opening */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="cab-expiry" className="block text-sm font-semibold text-slate-800">
                {t('Термін споживання до', 'Expiration date')}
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
                {t('Після розпечатування', 'After opening')}
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="cab-after-open"
                  type="number"
                  min={1}
                  max={3650}
                  value={afterOpeningStr}
                  onChange={(e) => setAfterOpeningStr(e.target.value)}
                  placeholder={t('Напр. 30', 'e.g. 30')}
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
                    {t('Днів', 'Days')}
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
                    {t('Місяців', 'Months')}
                  </button>
                </div>
              </div>
              <p className="text-[11px] text-slate-500">
                {t(
                  'Якщо заповнено, у списку з’явиться галочка «Розпаковано».',
                  'If set, an "Opened" toggle will appear on the item card.'
                )}
              </p>
            </div>
          </div>

          {afterOpeningStr.trim() && Number(afterOpeningStr) > 0 && editingItem?.openedAt && (
            <div className="space-y-1.5">
              <label htmlFor="cab-opened-at" className="block text-xs font-semibold text-slate-700">
                {t('Дата розпаковки', 'Opening date')}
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

          {/* 5. Category */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-sm font-semibold text-slate-800">
                {t('Категорія', 'Category')}
              </label>
              <button
                type="button"
                onClick={() => setShowNewCategoryInput((prev) => !prev)}
                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#E6F4F2] text-[#0D7A72] text-xs font-semibold hover:bg-[#d7eeea] transition inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('Своя категорія', 'Custom category')}</span>
              </button>
            </div>

            {showNewCategoryInput && (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleCreateCustomCategory();
                    }
                  }}
                  placeholder={t(
                    'Напр.: Вітаміни, Від алергії, Для шлунку...',
                    'e.g. Vitamins, Allergy, Stomach...'
                  )}
                  maxLength={60}
                  autoFocus
                  className="flex-1 min-h-[42px] px-3 rounded-xl bg-white border border-[#0D7A72]/50 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0D7A72] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleCreateCustomCategory}
                  disabled={!newCategoryName.trim()}
                  className="min-h-[42px] px-3.5 rounded-xl bg-[#0D7A72] text-white text-xs font-semibold hover:bg-[#0A645D] disabled:opacity-50 transition whitespace-nowrap"
                >
                  {t('Додати', 'Add')}
                </button>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setCategory('')}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition ${
                  !category
                    ? 'bg-[#0D7A72] text-white'
                    : 'bg-slate-50 text-slate-700 border border-slate-200 hover:border-slate-300'
                }`}
              >
                {t('Без категорії', 'Uncategorized')}
              </button>

              {categories.map((cat) => {
                const selected = category.toLocaleLowerCase('uk') === cat.toLocaleLowerCase('uk');
                const isCustom = !defaultCategorySet.has(cat.toLocaleLowerCase('uk'));
                const displayCat = getCategoryDisplayLabel(cat, lang);

                return (
                  <div key={cat} className="inline-flex items-center">
                    <button
                      type="button"
                      onClick={() => setCategory(selected ? '' : cat)}
                      className={`min-h-[40px] px-3.5 py-1.5 text-xs font-semibold transition ${
                        isCustom ? 'rounded-l-xl' : 'rounded-xl'
                      } ${
                        selected
                          ? 'bg-[#0D7A72] text-white'
                          : 'bg-slate-50 text-slate-700 border border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      {displayCat}
                    </button>
                    {isCustom && (
                      <button
                        type="button"
                        onClick={() =>
                          setPendingConfirm({
                            kind: 'delete-category',
                            category: cat,
                            wasSelected: selected,
                          })
                        }
                        aria-label={t(`Видалити категорію ${displayCat}`, `Delete category ${displayCat}`)}
                        className={`min-h-[40px] px-2 rounded-r-xl border-y border-r transition flex items-center justify-center ${
                          selected
                            ? 'bg-[#0A645D] border-[#0A645D] text-white/90 hover:text-white'
                            : 'bg-slate-50 border-slate-200 text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                        }`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 6. Warnings */}
          <div className="space-y-1.5">
            <label
              htmlFor="cab-warnings"
              className="flex items-center gap-1.5 text-sm font-semibold text-rose-700"
            >
              <AlertTriangle className="w-4 h-4" />
              <span>
                {t(
                  'Застереження (виділяється червоним у списку)',
                  'Warnings (highlighted in red in the list)'
                )}
              </span>
            </label>
            <textarea
              id="cab-warnings"
              rows={2}
              value={warnings}
              onChange={(e) => setWarnings(e.target.value)}
              placeholder={t(
                'Наприклад: Не давати дітям до 12 років, викликає сонливість, не поєднувати з алкоголем',
                'e.g. Not for children under 12, may cause drowsiness, avoid alcohol'
              )}
              className="w-full px-3.5 py-2.5 rounded-xl bg-rose-50/40 border border-rose-200 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/15 transition resize-none"
            />
          </div>

          {/* 7. Notes */}
          <div className="space-y-1.5">
            <label htmlFor="cab-notes" className="block text-sm font-semibold text-slate-800">
              {t('Примітки', 'Notes')}
            </label>
            <textarea
              id="cab-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t(
                'Наприклад: Зберігати в холодильнику, призначив лікар 02.11',
                'e.g. Keep refrigerated, prescribed by doctor on Nov 2'
              )}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#0D7A72] focus:outline-none transition resize-none"
            />
          </div>

          {/* 8. Photos (up to 3) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="block text-sm font-semibold text-slate-800">
                {t('Фото рецепта або препарату', 'Prescription or medication photos')}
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
                    alt={t(`Фото ${idx + 1}`, `Photo ${idx + 1}`)}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setPendingConfirm({ kind: 'delete-photo', index: idx })}
                    aria-label={t('Видалити фото', 'Delete photo')}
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
                    {uploadingPhoto ? t('Стискаємо...', 'Compressing...') : t('Додати фото', 'Add photo')}
                  </span>
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              {t(
                'Максимум 3 фото — автоматично оптимізуються під екран телефону, щоб займати мало пам’яті.',
                'Up to 3 photos — automatically compressed to save storage space.'
              )}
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
            {t('Скасувати', 'Cancel')}
          </button>
          <button
            type="submit"
            form="cabinet-item-form"
            className="flex-1 min-h-[48px] px-5 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] active:scale-[0.98] transition"
          >
            {editingItem
              ? t('Зберегти зміни', 'Save changes')
              : t('Зберегти в аптечку', 'Save to cabinet')}
          </button>
        </div>
      </div>

      <ConfirmDialog
        isOpen={Boolean(pendingConfirm)}
        title={
          pendingConfirm?.kind === 'delete-category'
            ? t(
                `Видалити категорію «${pendingConfirm.category}»?`,
                `Delete category "${getCategoryDisplayLabel(pendingConfirm.category, lang)}"?`
              )
            : pendingConfirm?.kind === 'delete-photo'
            ? t('Видалити це фото?', 'Delete this photo?')
            : ''
        }
        message={
          pendingConfirm?.kind === 'delete-category'
            ? t(
                'Препарати з цієї категорії залишаться в аптечці без категорії. Ви точно хочете це зробити?',
                'Medications in this category will remain in the cabinet without a category. Are you sure?'
              )
            : pendingConfirm?.kind === 'delete-photo'
            ? t(
                'Фото буде прибрано з картки препарату. Ви точно хочете це зробити?',
                'This photo will be removed from the medication card. Are you sure?'
              )
            : undefined
        }
        confirmLabel={t('Так, видалити', 'Yes, delete')}
        onConfirm={() => {
          if (!pendingConfirm) return;
          if (pendingConfirm.kind === 'delete-category') {
            if (pendingConfirm.wasSelected) setCategory('');
            onDeleteCategory(pendingConfirm.category);
          } else if (pendingConfirm.kind === 'delete-photo') {
            handleRemovePhoto(pendingConfirm.index);
          }
          setPendingConfirm(null);
        }}
        onCancel={() => setPendingConfirm(null)}
      />
    </div>
  );
};
