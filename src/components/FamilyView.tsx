import React, { useState } from 'react';
import { Camera, ChevronRight, Pencil, Plus, Trash2, UserPlus } from 'lucide-react';
import { getProfileDisplayName, getRelationLabel, useI18n } from '../i18n';
import {
  DoseLog,
  Medication,
  Profile,
} from '../types/medication';
import { buildDailyDoses, getTodayKey, isMedicationArchived } from '../utils/schedule';
import { ConfirmDialog } from './ConfirmDialog';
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
  const { lang, isEn, t } = useI18n();
  const [pendingDeleteProfile, setPendingDeleteProfile] = useState<Profile | null>(null);
  const todayKey = getTodayKey();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            {t('Профілі родини', 'Family profiles')}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {t(
              'Окремий розклад ліків для вас, дитини та інших близьких.',
              'Separate medication schedules for you, your child, and loved ones.'
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={onAddProfile}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] active:scale-[0.98] transition inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          <span>{t('Додати', 'Add')}</span>
        </button>
      </div>

      <div className="rounded-2xl bg-white border border-slate-200/80 divide-y divide-slate-100">
        {profiles.map((profile) => {
          const displayName = getProfileDisplayName(profile, lang);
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

          return (
            <div key={profile.id} className="p-4 sm:p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3.5 flex-1 min-w-0">
                  <button
                    type="button"
                    onClick={() => onEditProfile(profile)}
                    aria-label={
                      isEn ? `Change photo for ${displayName}` : `Змінити фото профілю ${displayName}`
                    }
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
                        {displayName}
                      </h2>
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {getRelationLabel(profile.relation, lang)}
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {isEn ? `Active meds: ${activeMeds.length}` : `Активних ліків: ${activeMeds.length}`}
                      </span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {isEn
                          ? `Today: ${takenToday} of ${todayDoses.length}`
                          : `Сьогодні: ${takenToday} з ${todayDoses.length}`}
                      </span>
                    </p>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => onEditProfile(profile)}
                  aria-label={
                    isEn ? `Edit profile ${displayName}` : `Редагувати профіль ${displayName}`
                  }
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
                  <span>{t('Додати ліки', 'Add medication')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenScheduleForProfile(profile.id)}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200/80 transition"
                >
                  {t('Відкрити розклад', 'Open schedule')}
                </button>

                {profiles.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setPendingDeleteProfile(profile)}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl text-rose-700 hover:bg-rose-50 text-xs font-semibold transition inline-flex items-center gap-1.5 ml-auto"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t('Видалити', 'Delete')}</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <ConfirmDialog
        isOpen={Boolean(pendingDeleteProfile)}
        title={
          pendingDeleteProfile
            ? isEn
              ? `Delete profile "${getProfileDisplayName(pendingDeleteProfile, lang)}"?`
              : `Видалити профіль «${getProfileDisplayName(pendingDeleteProfile, lang)}»?`
            : ''
        }
        message={t(
          'Усі ліки, розклад та історія прийомів цього профілю будуть видалені назавжди. Ви точно хочете це зробити?',
          'All medications, schedules, and dose history for this profile will be permanently deleted. Are you sure?'
        )}
        confirmLabel={t('Так, видалити', 'Yes, delete')}
        onConfirm={() => {
          if (pendingDeleteProfile) {
            onDeleteProfile(pendingDeleteProfile.id);
          }
          setPendingDeleteProfile(null);
        }}
        onCancel={() => setPendingDeleteProfile(null)}
      />
    </div>
  );
};
