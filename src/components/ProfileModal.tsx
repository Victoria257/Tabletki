import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  PROFILE_COLOR_STYLES,
  Profile,
  ProfileColor,
  ProfileRelation,
  RELATION_LABELS,
} from '../types/medication';

interface ProfileModalProps {
  isOpen: boolean;
  editingProfile?: Profile | null;
  onClose: () => void;
  onSave: (data: Omit<Profile, 'id'>, editingId?: string) => void;
}

const QUICK_NAMES = ['Мама', 'Тато', 'Бабуся', 'Дідусь', 'Партнер', 'Син', 'Донька'];
const RELATIONS: ProfileRelation[] = ['child', 'parent', 'partner', 'other', 'self'];
const COLORS: ProfileColor[] = ['teal', 'sky', 'amber', 'rose', 'indigo'];

export const ProfileModal: React.FC<ProfileModalProps> = ({
  isOpen,
  editingProfile,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [relation, setRelation] = useState<ProfileRelation>('other');
  const [color, setColor] = useState<ProfileColor>('amber');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    if (editingProfile) {
      setName(editingProfile.name);
      setRelation(editingProfile.relation);
      setColor(editingProfile.color);
    } else {
      setName('');
      setRelation('other');
      setColor('amber');
    }
  }, [isOpen, editingProfile]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Введіть ім'я або кого ви додаєте (наприклад, Мама).");
      return;
    }
    onSave(
      {
        name: trimmed,
        relation,
        color,
        isDefault: editingProfile?.isDefault,
      },
      editingProfile?.id
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />

      <div className="relative z-10 w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl">
        <div className="sm:hidden pt-3 pb-1 flex justify-center">
          <div className="w-10 h-1.5 rounded-full bg-slate-300" />
        </div>

        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
          <h2 id="profile-modal-title" className="text-lg font-bold text-slate-900">
            {editingProfile ? 'Редагувати профіль' : 'Додати людину'}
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

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-800">
              {error}
            </div>
          )}

          <div className="space-y-2">
            <label htmlFor="profile-name" className="block text-sm font-semibold text-slate-800">
              Кому нагадувати
            </label>
            <input
              id="profile-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Ім'я або роль (наприклад, Мама)"
              className="w-full min-h-[48px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#0D7A72] focus:outline-none"
            />
            {!editingProfile && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {QUICK_NAMES.map((preset) => (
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
            <label className="block text-sm font-semibold text-slate-800">Категорія</label>
            <div className="flex flex-wrap gap-2">
              {RELATIONS.map((rel) => (
                <button
                  key={rel}
                  type="button"
                  onClick={() => setRelation(rel)}
                  className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                    relation === rel
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-50 border border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  {RELATION_LABELS[rel]}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-semibold text-slate-800">Колір профілю</label>
            <div className="flex items-center gap-3">
              {COLORS.map((c) => {
                const style = PROFILE_COLOR_STYLES[c];
                const active = color === c;
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    aria-label={style.label}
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
              Скасувати
            </button>
            <button
              type="submit"
              className="flex-1 min-h-[48px] px-5 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] active:scale-[0.98] transition"
            >
              {editingProfile ? 'Зберегти' : 'Додати профіль'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
