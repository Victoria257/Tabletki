import React, { useState } from 'react';
import { Camera, ChevronRight, Pencil, Plus, Trash2, UserPlus } from 'lucide-react';
import {
  DoseLog,
  Medication,
  Profile,
  RELATION_LABELS,
} from '../types/medication';
import { buildDailyDoses, getTodayKey, isMedicationArchived } from '../utils/schedule';
import { ProfileAvatar } from './ProfileAvatar';

interface FamilyViewProps {
  profiles: Profile[];
  medications: Medication[];
  logs: Record<string, DoseLog>;
  now: Date;
  onAddProfile: () => void;
  onEditProfile: (profile: Profile) => void;
  onDeleteProfile: (id: string) => void;
  onAddMedicationForProfile: (profileId: string) => void;
  onOpenScheduleForProfile: (profileId: string) => void;
}

export const FamilyView: React.FC<FamilyViewProps> = ({
  profiles,
  medications,
  logs,
  now,
  onAddProfile,
  onEditProfile,
  onDeleteProfile,
  onAddMedicationForProfile,
  onOpenScheduleForProfile,
}) => {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const todayKey = getTodayKey();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Профілі родини
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Окремий розклад ліків для вас, дитини та інших близьких.
          </p>
        </div>

        <button
          type="button"
          onClick={onAddProfile}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] active:scale-[0.98] transition inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          <span>Додати</span>
        </button>
      </div>

      <div className="rounded-2xl bg-white border border-slate-200/80 divide-y divide-slate-100">
        {profiles.map((profile) => {
          const activeMeds = medications.filter(
            (m) => m.profileId === profile.id && m.active && !isMedicationArchived(m)
          );
          const todayDoses = buildDailyDoses(
            medications,
            profiles,
            logs,
            todayKey,
            profile.id,
            now
          );
          const takenToday = todayDoses.filter((d) => d.state === 'taken').length;
          const isConfirming = confirmDeleteId === profile.id;

          return (
            <div key={profile.id} className="p-4 sm:p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3.5 flex-1 min-w-0">
                  <button
                    type="button"
                    onClick={() => onEditProfile(profile)}
                    aria-label={`Змінити фото профілю ${profile.name}`}
                    className="relative shrink-0 rounded-full group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D7A72]"
                  >
                    <ProfileAvatar profile={profile} size="xl" ring />
                    <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-white border border-slate-200 text-slate-700 flex items-center justify-center shadow-xs group-hover:bg-[#E6F4F2] group-hover:text-[#0D7A72] transition">
                      <Camera className="w-3.5 h-3.5" />
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenScheduleForProfile(profile.id)}
                    className="min-w-0 flex-1 text-left group"
                  >
                    <div className="flex items-center gap-1.5">
                      <h2 className="text-base font-bold text-slate-900 truncate group-hover:text-[#0D7A72] transition">
                        {profile.name}
                      </h2>
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {RELATION_LABELS[profile.relation]}
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="tabular-nums">Активних ліків: {activeMeds.length}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        Сьогодні: {takenToday} з {todayDoses.length}
                      </span>
                    </p>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => onEditProfile(profile)}
                  aria-label={`Редагувати профіль ${profile.name}`}
                  className="min-w-[44px] min-h-[44px] rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center transition shrink-0"
                >
                  <Pencil className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onAddMedicationForProfile(profile.id)}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#E6F4F2] text-[#0D7A72] text-xs font-semibold hover:bg-[#d7eeea] transition inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Додати ліки</span>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenScheduleForProfile(profile.id)}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200/80 transition"
                >
                  Відкрити розклад
                </button>

                {profiles.length > 1 && (
                  <>
                    {!isConfirming ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(profile.id)}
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
                            onDeleteProfile(profile.id);
                            setConfirmDeleteId(null);
                          }}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 transition"
                        >
                          Видалити профіль і ліки
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[40px] px-2.5 py-1.5 rounded-xl text-slate-500 text-xs font-semibold"
                        >
                          Ні
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
