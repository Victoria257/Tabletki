import { useMemo, useState } from 'react';
import {
  Bell,
  CalendarDays,
  CalendarPlus,
  Pill,
  Plus,
  Users,
  X,
} from 'lucide-react';
import { CoursesView } from './components/CoursesView';
import { FamilyView } from './components/FamilyView';
import { MedicationFormModal } from './components/MedicationFormModal';
import { NotificationsView } from './components/NotificationsView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ProfileModal } from './components/ProfileModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ReminderAlertModal } from './components/ReminderAlertModal';
import { TodayScheduleView } from './components/TodayScheduleView';
import { useMedicationStore } from './hooks/useMedicationStore';
import { Medication, PROFILE_COLOR_STYLES, Profile } from './types/medication';
import {
  buildDailyDoses,
  downloadICSFile,
  getTodayKey,
  isMedicationArchived,
} from './utils/schedule';

type TabId = 'today' | 'courses' | 'family' | 'notifications';

const NAV_ITEMS: { id: TabId; label: string; icon: typeof CalendarDays }[] = [
  { id: 'today', label: 'Сьогодні', icon: CalendarDays },
  { id: 'courses', label: 'Ліки', icon: Pill },
  { id: 'family', label: 'Родина', icon: Users },
  { id: 'notifications', label: 'Сповіщення', icon: Bell },
];

export default function App() {
  const store = useMedicationStore();

  const [activeTab, setActiveTab] = useState<TabId>('today');
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayKey());
  const [selectedProfileId, setSelectedProfileId] = useState<string | 'all'>('all');

  // Modals
  const [medModalOpen, setMedModalOpen] = useState(false);
  const [medModalDefaultProfileId, setMedModalDefaultProfileId] = useState<string | undefined>(
    undefined
  );
  const [editingMedication, setEditingMedication] = useState<Medication | null>(null);

  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<Profile | null>(null);
  const [recentlyAddedMed, setRecentlyAddedMed] = useState<Medication | null>(null);

  const openAddMedication = (defaultProfileId?: string) => {
    setEditingMedication(null);
    setMedModalDefaultProfileId(defaultProfileId);
    setMedModalOpen(true);
  };

  const openEditMedication = (med: Medication) => {
    setEditingMedication(med);
    setMedModalDefaultProfileId(med.profileId);
    setMedModalOpen(true);
  };

  const openAddProfile = () => {
    setEditingProfile(null);
    setProfileModalOpen(true);
  };

  const openEditProfile = (profile: Profile) => {
    setEditingProfile(profile);
    setProfileModalOpen(true);
  };

  const handleSaveMedication = (
    data: Omit<Medication, 'id' | 'createdAt' | 'active'>,
    editingId?: string
  ) => {
    if (editingId) {
      store.updateMedication(editingId, data);
    } else {
      const created = store.addMedication(data);
      setRecentlyAddedMed(created);
    }
  };

  const handleSaveProfile = (data: Omit<Profile, 'id'>, editingId?: string) => {
    if (editingId) {
      store.updateProfile(editingId, data);
    } else {
      const created = store.addProfile(data);
      if (medModalOpen) {
        setMedModalDefaultProfileId(created.id);
      }
    }
  };

  const handleDeleteProfile = (id: string) => {
    store.deleteProfile(id);
    if (selectedProfileId === id) {
      setSelectedProfileId('all');
    }
  };

  // Desktop side panel summary data
  const todayKey = getTodayKey();
  const familyTodaySummary = useMemo(() => {
    return store.profiles.map((profile) => {
      const doses = buildDailyDoses(
        store.medications,
        store.profiles,
        store.logs,
        todayKey,
        profile.id,
        store.now
      );
      const taken = doses.filter((d) => d.state === 'taken').length;
      return {
        profile,
        total: doses.length,
        taken,
      };
    });
  }, [store.medications, store.profiles, store.logs, todayKey, store.now]);

  return (
    <div className="min-h-screen bg-[#F6F8F9] text-slate-900 flex flex-col">
      {/* Desktop Top Navigation Bar (Strict 3-Zone Contract) */}
      <header className="hidden lg:block sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('today')}
            className="text-xl font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 flex items-center gap-2.5"
          >
            <img
              src="/icon.svg"
              alt=""
              className="w-7 h-7 rounded-lg"
            />
            <span>Таблетки</span>
          </button>

          {/* Zone 2: 4 clean single-line navigation links */}
          <nav aria-label="Основна навігація" className="flex items-center gap-7">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 text-sm font-semibold transition whitespace-nowrap shrink-0 border-b-2 ${
                    isActive
                      ? 'text-[#0D7A72] border-[#0D7A72]'
                      : 'text-slate-600 border-transparent hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary CTA */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() =>
                openAddMedication(selectedProfileId === 'all' ? undefined : selectedProfileId)
              }
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] active:scale-[0.98] transition inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Додати ліки</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Non-Sticky Top Bar (scrolls naturally so only bottom tab bar is fixed < 10% viewport) */}
      <header className="lg:hidden px-4 pt-3 pb-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <img src="/icon.svg" alt="" className="w-7 h-7 rounded-lg shrink-0" />
          <span className="text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap">
            Таблетки
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton variant="compact" />
          <button
            type="button"
            onClick={() =>
              openAddMedication(selectedProfileId === 'all' ? undefined : selectedProfileId)
            }
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] active:scale-[0.97] transition inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Додати</span>
          </button>
        </div>
      </header>

      {/* Main Responsive Content Container */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 lg:px-6 pt-2 lg:pt-8 pb-24 lg:pb-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Primary Column */}
          <div className="lg:col-span-8">
            {recentlyAddedMed && (
              <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-[#E6F4F2] border border-[#0D7A72]/20 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    «{recentlyAddedMed.name}» додано до розкладу
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Додайте у календар телефону, щоб будильник спрацював офлайн навіть при закритому браузері.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      downloadICSFile(
                        [recentlyAddedMed],
                        store.profiles,
                        `${recentlyAddedMed.name.toLowerCase().replace(/\s+/g, '-')}.ics`
                      );
                      setRecentlyAddedMed(null);
                    }}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#0D7A72] text-white text-xs font-semibold hover:bg-[#0A645D] transition inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <CalendarPlus className="w-3.5 h-3.5" />
                    <span>У календар (.ics)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecentlyAddedMed(null)}
                    aria-label="Закрити підказку"
                    className="min-w-[40px] min-h-[40px] rounded-xl text-slate-500 hover:bg-white/60 flex items-center justify-center transition"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'today' && (
              <TodayScheduleView
                profiles={store.profiles}
                medications={store.medications}
                logs={store.logs}
                snoozed={store.snoozed}
                selectedDate={selectedDate}
                selectedProfileId={selectedProfileId}
                now={store.now}
                permission={store.permission}
                onSelectDate={setSelectedDate}
                onSelectProfile={setSelectedProfileId}
                onLogDose={store.logDose}
                onClearDoseLog={store.clearDoseLog}
                onSnoozeDose={store.snoozeDose}
                onOpenAddMedication={openAddMedication}
                onOpenAddProfile={openAddProfile}
                onEditMedication={openEditMedication}
                onRequestNotifications={store.enablePhoneNotifications}
              />
            )}

            {activeTab === 'courses' && (
              <CoursesView
                profiles={store.profiles}
                medications={store.medications}
                logs={store.logs}
                selectedProfileId={selectedProfileId}
                onSelectProfile={setSelectedProfileId}
                onAddMedication={openAddMedication}
                onEditMedication={openEditMedication}
                onToggleActive={(id, active) => store.updateMedication(id, { active })}
                onCompleteMedication={store.completeMedication}
                onRepeatCourse={store.repeatCourse}
                onDeleteMedication={store.deleteMedication}
              />
            )}

            {activeTab === 'family' && (
              <FamilyView
                profiles={store.profiles}
                medications={store.medications}
                logs={store.logs}
                now={store.now}
                onAddProfile={openAddProfile}
                onEditProfile={openEditProfile}
                onDeleteProfile={handleDeleteProfile}
                onAddMedicationForProfile={(pid) => openAddMedication(pid)}
                onOpenScheduleForProfile={(pid) => {
                  setSelectedProfileId(pid);
                  setActiveTab('today');
                }}
              />
            )}

            {activeTab === 'notifications' && (
              <NotificationsView
                permission={store.permission}
                settings={store.notificationSettings}
                medications={store.medications}
                profiles={store.profiles}
                logs={store.logs}
                scheduledTestCountdown={store.scheduledTestCountdown}
                onEnableNotifications={store.enablePhoneNotifications}
                onUpdateSettings={store.updateNotificationSettings}
                onTestNow={() => store.triggerTestReminder(0)}
                onTestDelayed={() => store.triggerTestReminder(5)}
                onImportBackup={(backup) => {
                  store.importBackup(backup);
                  setSelectedProfileId('all');
                }}
              />
            )}
          </div>

          {/* Desktop Right Side Rail (prevents mobile-strip void on 1440px screens) */}
          <aside className="hidden lg:block lg:col-span-4 space-y-5 sticky top-24">
            {/* Family Progress Card */}
            <div className="rounded-2xl bg-white border border-slate-200/80 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">Родина сьогодні</h2>
                <button
                  type="button"
                  onClick={openAddProfile}
                  className="text-xs font-semibold text-[#0D7A72] hover:underline"
                >
                  + Додати людину
                </button>
              </div>

              <div className="divide-y divide-slate-100">
                {familyTodaySummary.map(({ profile, total, taken }) => {
                  const style = PROFILE_COLOR_STYLES[profile.color];
                  return (
                    <button
                      key={profile.id}
                      type="button"
                      onClick={() => {
                        setSelectedProfileId(profile.id);
                        setActiveTab('today');
                      }}
                      className="w-full py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-left group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-9 h-9 rounded-xl flex items-center justify-center text-sm font-bold shrink-0 ${style.bg} ${style.text}`}
                        >
                          {profile.name.slice(0, 1).toUpperCase()}
                        </span>
                        <span className="text-sm font-semibold text-slate-800 truncate group-hover:text-[#0D7A72] transition">
                          {profile.name}
                        </span>
                      </div>
                      <span className="text-xs font-mono font-semibold text-slate-600 tabular-nums shrink-0">
                        {taken} / {total}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick Phone Notification & Calendar Panel */}
            <div className="rounded-2xl bg-white border border-slate-200/80 p-5 space-y-3.5">
              <h2 className="text-sm font-bold text-slate-900">Нагадування на телефон</h2>
              <p className="text-xs text-slate-500 leading-relaxed">
                Перевірте, як працює сповіщення зі звуком, або додайте розклад у календар смартфона.
              </p>

              <div className="space-y-2">
                {store.permission === 'default' && (
                  <button
                    type="button"
                    onClick={store.enablePhoneNotifications}
                    className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#0D7A72] text-white text-xs font-semibold hover:bg-[#0A645D] transition"
                  >
                    Дозволити сповіщення
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => store.triggerTestReminder(0)}
                  className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition"
                >
                  Тестове нагадування
                </button>

                <button
                  type="button"
                  disabled={
                    store.medications.filter((m) => m.active && !isMedicationArchived(m)).length ===
                    0
                  }
                  onClick={() =>
                    downloadICSFile(store.medications, store.profiles, 'tabletky-rozklad.ics')
                  }
                  className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold hover:bg-slate-200 disabled:opacity-50 transition"
                >
                  Експорт у календар (.ics)
                </button>
              </div>

              <div className="pt-2 border-t border-slate-100">
                <PWAInstallButton variant="primary" showFallbackGuide />
              </div>
            </div>
          </aside>
        </div>
      </main>

      {/* Mobile Fixed Bottom Tab Bar (Thumb-Zone Anchor) */}
      <nav
        aria-label="Мобільна навігація"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/80 pb-safe"
      >
        <div className="grid grid-cols-4 items-center h-16 max-w-lg mx-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-1 transition ${
                  isActive ? 'text-[#0D7A72]' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="w-[22px] h-[22px]" strokeWidth={isActive ? 2.4 : 1.9} />
                <span className="text-[11px] font-semibold tracking-tight leading-none whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals & Live Phone Alert */}
      <MedicationFormModal
        isOpen={medModalOpen}
        profiles={store.profiles}
        initialProfileId={medModalDefaultProfileId}
        editingMedication={editingMedication}
        onClose={() => {
          setMedModalOpen(false);
          setEditingMedication(null);
        }}
        onSave={handleSaveMedication}
        onQuickAddProfile={openAddProfile}
      />

      <ProfileModal
        isOpen={profileModalOpen}
        editingProfile={editingProfile}
        onClose={() => {
          setProfileModalOpen(false);
          setEditingProfile(null);
        }}
        onSave={handleSaveProfile}
      />

      <ReminderAlertModal
        alert={store.activeAlert}
        onTake={() => {
          if (!store.activeAlert) return;
          if (store.activeAlert.isTest) {
            store.dismissAlert();
          } else {
            store.logDose(
              store.activeAlert.medication.id,
              store.activeAlert.date,
              store.activeAlert.scheduledTime,
              'taken'
            );
          }
        }}
        onSnooze={() => {
          if (!store.activeAlert) return;
          store.snoozeDose(
            store.activeAlert.medication.id,
            store.activeAlert.date,
            store.activeAlert.scheduledTime,
            10
          );
        }}
        onSkip={() => {
          if (!store.activeAlert) return;
          store.logDose(
            store.activeAlert.medication.id,
            store.activeAlert.date,
            store.activeAlert.scheduledTime,
            'skipped'
          );
        }}
        onDismiss={store.dismissAlert}
      />

      <OfflineIndicator />
    </div>
  );
}
