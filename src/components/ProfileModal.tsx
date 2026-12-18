import React, { useEffect, useRef, useState } from 'react';
import { Camera, Trash2, X } from 'lucide-react';
import { BACK_PRIORITY, useBackHandler } from '../hooks/useBackHandler';
import { scrollFocusedFieldIntoView, useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { useBottomSheetDrag } from '../hooks/useBottomSheetDrag';
import {
  getProfileColorLabel,
  getProfileDisplayName,
  getRelationLabel,
  useI18n,
} from '../i18n';
import {
  PROFILE_COLOR_STYLES,
  Profile,
  ProfileColor,
  ProfileRelation,
} from '../types/medication';
import { AvatarCropperModal } from './AvatarCropperModal';
import { ConfirmDialog } from './ConfirmDialog';
import { ProfileAvatar } from './ProfileAvatar';

interface ProfileModalProps {
  isOpen: boolean;
  editingProfile?: Profile | null;
  onClose: () => void;
  onSave: (data: Omit<Profile, 'id'>, editingId?: string) => void;
}

const QUICK_NAMES_UK = ['Мама', 'Тато', 'Бабуся', 'Дідусь', 'Партнер', 'Син', 'Донька'];
const QUICK_NAMES_EN = ['Mom', 'Dad', 'Grandma', 'Grandpa', 'Partner', 'Son', 'Daughter'];
const RELATIONS: ProfileRelation[] = ['child', 'parent', 'partner', 'other', 'self'];
const COLORS: ProfileColor[] = ['teal', 'sky', 'amber', 'rose', 'indigo'];

export const ProfileModal: React.FC<ProfileModalProps> = ({
  isOpen,
  editingProfile,
  onClose,
  onSave,
}) => {
  const { lang, isEn, t } = useI18n();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [name, setName] = useState('');
  const [relation, setRelation] = useState<ProfileRelation>('other');
  const [color, setColor] = useState<ProfileColor>('amber');
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(undefined);
  const [rawImageSrc, setRawImageSrc] = useState<string | null>(null);
  const [confirmRemoveAvatar, setConfirmRemoveAvatar] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setRawImageSrc(null);
    setConfirmRemoveAvatar(false);
    if (editingProfile) {
      setName(getProfileDisplayName(editingProfile, lang));
      setRelation(editingProfile.relation);
      setColor(editingProfile.color);
      setAvatarUrl(editingProfile.avatarUrl);
    } else {
      setName('');
      setRelation('other');
      setColor('amber');
      setAvatarUrl(undefined);
    }
  }, [isOpen, editingProfile, lang]);

  useBodyScrollLock(isOpen);
  useBackHandler(isOpen, onClose, BACK_PRIORITY.MODAL);
  const { sheetDragStyle, handleTouchBind } = useBottomSheetDrag({ isOpen, onClose });

  if (!isOpen) return null;

  const quickNames = isEn ? QUICK_NAMES_EN : QUICK_NAMES_UK;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError(t('Оберіть файл зображення (JPG, PNG або WebP).', 'Select an image file (JPG, PNG, or WebP).'));
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setError(null);
        setRawImageSrc(reader.result);
      }
    };
    reader.onerror = () => {
      setError(t('Не вдалося прочитати обране фото.', 'Failed to read the selected photo.'));
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError(
        t(
          "Введіть ім'я або кого ви додаєте (наприклад, Мама).",
          'Enter a name or who you are adding (e.g. Mom).'
        )
      );
      return;
    }
    onSave(
      {
        name: trimmed,
        relation,
        color,
        avatarUrl,
        isDefault: editingProfile?.isDefault,
      },
      editingProfile?.id
    );
    onClose();
  };

  return (
    <>
      <div
        className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4 pb-[var(--keyboard-inset,0px)] overscroll-none touch-none"
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-modal-title"
      >
        <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />

        <div
          style={sheetDragStyle}
          className="relative z-10 w-full sm:max-w-md max-h-[min(92dvh,calc(100dvh-var(--keyboard-inset,0px)-0.75rem))] sm:max-h-[min(90dvh,calc(100dvh-var(--keyboard-inset,0px)-1.5rem))] bg-white rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl"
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

            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
              <h2 id="profile-modal-title" className="text-lg font-bold text-slate-900">
                {editingProfile
                  ? t('Редагувати профіль', 'Edit profile')
                  : t('Додати людину', 'Add person')}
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
            onSubmit={handleSubmit}
            onFocusCapture={scrollFocusedFieldIntoView}
            className="overflow-y-auto overscroll-contain touch-auto p-5 space-y-5 flex-1"
          >
            {error && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-800">
                {error}
              </div>
            )}

            {/* Profile Photo Upload + Crop */}
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label={t('Завантажити фото профілю', 'Upload profile photo')}
                className="relative group shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D7A72]"
              >
                <ProfileAvatar
                  profile={{ name: name || '?', color, avatarUrl }}
                  size="2xl"
                  ring
                />
                <span className="absolute -bottom-0.5 -right-0.5 w-8 h-8 rounded-full bg-[#0D7A72] text-white border-2 border-white flex items-center justify-center shadow-xs group-hover:bg-[#0A645D] transition">
                  <Camera className="w-4 h-4" />
                </span>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
                aria-label={t('Обрати фото для профілю', 'Choose profile photo')}
              />

              <div className="min-w-0 flex-1 space-y-2">
                <p className="text-sm font-semibold text-slate-900">
                  {t('Фото профілю', 'Profile photo')}
                </p>
                <p className="text-xs text-slate-500 leading-relaxed">
                  {t(
                    'Допоможе одразу бачити у спільному списку, чиї це ліки.',
                    'Helps you instantly recognize whose medication it is in the shared schedule.'
                  )}
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#E6F4F2] text-[#0D7A72] text-xs font-semibold hover:bg-[#d7eeea] transition inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>
                      {avatarUrl
                        ? t('Змінити фото', 'Change photo')
                        : t('Завантажити фото', 'Upload photo')}
                    </span>
                  </button>

                  {avatarUrl && (
                    <button
                      type="button"
                      onClick={() => setConfirmRemoveAvatar(true)}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl text-rose-700 hover:bg-rose-50 text-xs font-semibold transition inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t('Прибрати', 'Remove')}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="profile-name" className="block text-sm font-semibold text-slate-800">
                {t('Кому нагадувати', 'Who is this reminder for')}
              </label>
              <input
                id="profile-name"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError(null);
                }}
                placeholder={t("Ім'я або роль (наприклад, Мама)", 'Name or role (e.g. Mom)')}
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#0D7A72] focus:outline-none"
              />
              {!editingProfile && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {quickNames.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setName(preset)}
                      className="min-h-[34px] px-3 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200 transition"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <label className="block text-sm font-semibold text-slate-800">
                {t('Категорія', 'Relationship')}
              </label>
              <div className="flex flex-wrap gap-2">
                {RELATIONS.map((rel) => (
                  <button
                    key={rel}
                    type="button"
                    onClick={() => setRelation(rel)}
                    className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                      relation === rel
                        ? 'bg-[#0D7A72] text-white'
                        : 'bg-slate-50 border border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    {getRelationLabel(rel, lang)}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-sm font-semibold text-slate-800">
                {t('Колір профілю', 'Profile color')}
              </label>
              <div className="flex items-center gap-3">
                {COLORS.map((c) => {
                  const style = PROFILE_COLOR_STYLES[c];
                  const active = color === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      aria-label={getProfileColorLabel(c, lang)}
                      className={`min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center transition ${
                        active ? 'ring-2 ring-offset-2 ring-slate-900' : ''
                      } ${style.bg}`}
                    >
                      <span className={`w-4 h-4 rounded-full ${style.dot}`} />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-3 pt-2 pb-safe">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[48px] px-4 rounded-xl bg-slate-100 text-slate-700 text-sm font-semibold hover:bg-slate-200 transition"
              >
                {t('Скасувати', 'Cancel')}
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[48px] px-5 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] active:scale-[0.98] transition"
              >
                {editingProfile ? t('Зберегти', 'Save') : t('Додати профіль', 'Add profile')}
              </button>
            </div>
          </form>
        </div>
      </div>

      <AvatarCropperModal
        imageSrc={rawImageSrc}
        onCancel={() => setRawImageSrc(null)}
        onConfirm={(croppedUrl) => {
          setAvatarUrl(croppedUrl);
          setRawImageSrc(null);
        }}
      />
      <ConfirmDialog
        isOpen={confirmRemoveAvatar}
        title={t('Видалити фото профілю?', 'Remove profile photo?')}
        message={t(
          'Замість фото відображатимуться ініціали. Ви точно хочете це зробити?',
          'Initials will be shown instead of a photo. Are you sure?'
        )}
        confirmLabel={t('Так, видалити', 'Yes, remove')}
        onConfirm={() => {
          setAvatarUrl(undefined);
          setConfirmRemoveAvatar(false);
        }}
        onCancel={() => setConfirmRemoveAvatar(false)}
      />
    </>
  );
};
