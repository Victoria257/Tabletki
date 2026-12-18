import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BriefcaseMedical,
  ClipboardList,
  Pill,
  Plus,
  Settings,
  X,
} from 'lucide-react';
import { CabinetItemModal, CabinetPrefill } from './components/CabinetItemModal';
import {
  CabinetMergePreview,
  CabinetSendBackOffer,
} from './components/CabinetMergeSummary';
import { CabinetView } from './components/CabinetView';
import { CoursesView } from './components/CoursesView';
import { MedicationFormModal } from './components/MedicationFormModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ProfileAvatar } from './components/ProfileAvatar';
import { ProfileModal } from './components/ProfileModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ReminderAlertModal } from './components/ReminderAlertModal';
import { SettingsView } from './components/SettingsView';
import { TodayScheduleView } from './components/TodayScheduleView';
import { WindowsWidgetPairModal } from './components/WindowsWidgetPairModal';
import { WindowsWidgetView } from './components/WindowsWidgetView';
import {
  BACK_PRIORITY,
  useBackHandler,
  useRootBackNavigation,
} from './hooks/useBackHandler';
import { useBodyScrollLock } from './hooks/useBodyScrollLock';
import { useMedicationStore } from './hooks/useMedicationStore';
import {
  getAppBrandName,
  getProfileDisplayName,
  pluralEn,
  useI18n,
} from './i18n';
import {
  CabinetChangeEvent,
  CabinetItem,
  DoseLog,
  Medication,
  Profile,
} from './types/medication';
import { createBackupPayload } from './utils/backup';
import { shareCabinetBackupFile } from './utils/cabinet';
import {
  CabinetSmartMergePlan,
  computeCabinetSmartMerge,
} from './utils/cabinetSync';
import { buildDailyDoses, getTodayKey, pluralUk } from './utils/schedule';
import {
  clearPairedWindowsDevice,
  loadPairedWindowsDevice,
  PAIRED_WINDOWS_EVENT,
  PairedWindowsDevice,
  syncWithWindowsWidget,
} from './utils/windowsPair';

type TabId = 'schedule' | 'courses' | 'cabinet' | 'settings';

const NAV_ITEMS: { id: TabId; labelUk: string; labelEn: string; icon: typeof ClipboardList }[] = [
  { id: 'schedule', labelUk: 'Розклад', labelEn: 'Schedule', icon: ClipboardList },
  { id: 'courses', labelUk: 'Ліки', labelEn: 'Meds', icon: Pill },
  { id: 'cabinet', labelUk: 'Аптечка', labelEn: 'Cabinet', icon: BriefcaseMedical },
  { id: 'settings', labelUk: 'Налаштування', labelEn: 'Settings', icon: Settings },
];

export default function App() {
  const isDesktopWidgetMode =
    typeof window !== 'undefined' &&
    (new URLSearchParams(window.location.search).get('mode') === 'desktop-widget' ||
      Boolean(window.tabletkyDesktop?.isElectron));

  if (isDesktopWidgetMode) {
    return <WindowsWidgetView />;
  }

  return <MainApp />;
}

function MainApp() {
  const store = useMedicationStore();
  const { lang, isEn, t } = useI18n();
  const brandName = getAppBrandName(lang);

  useRootBackNavigation(false);

  const [tabHistory, setTabHistory] = useState<TabId[]>(['schedule']);
  const activeTab = tabHistory[tabHistory.length - 1] ?? 'schedule';
  const [settingsResetSignal, setSettingsResetSignal] = useState(0);
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayKey());
  const [selectedProfileId, setSelectedProfileId] = useState<string | 'all'>('all');
  const [incomingSendBackOffer, setIncomingSendBackOffer] = useState<{
    mergedItems: CabinetItem[];
    mergedChangelog: CabinetChangeEvent[];
    localOnlyChanges: CabinetSmartMergePlan['localOnlyChanges'];
  } | null>(null);

  // Medication Modal
  const [medModalOpen, setMedModalOpen] = useState(false);
  const [medModalDefaultProfileId, setMedModalDefaultProfileId] = useState<string | undefined>(
    undefined
  );
  const [medModalStartDate, setMedModalStartDate] = useState<string | undefined>(undefined);
  const [medModalSingleDose, setMedModalSingleDose] = useState<boolean>(false);
  const [medModalCabinetItemId, setMedModalCabinetItemId] = useState<string | undefined>(
    undefined
  );
  const [editingMedication, setEditingMedication] = useState<Medication | null>(null);

  // Prompt to add newly created medication into Cabinet (Аптечка)
  const [cabinetPromptMed, setCabinetPromptMed] = useState<Medication | null>(null);

  // Cabinet Modal
  const [cabinetModalOpen, setCabinetModalOpen] = useState(false);
  const [editingCabinetItem, setEditingCabinetItem] = useState<CabinetItem | null>(null);
  const [cabinetPrefill, setCabinetPrefill] = useState<CabinetPrefill | null>(null);
  const [linkCreatedCabinetToMedId, setLinkCreatedCabinetToMedId] = useState<string | null>(null);

  // Profile Modal
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<Profile | null>(null);

  // Windows Widget Pairing & Bidirectional Sync
  const [pairedWindowsDevice, setPairedWindowsDevice] = useState<PairedWindowsDevice | null>(() =>
    loadPairedWindowsDevice()
  );
  const [winPairModalOpen, setWinPairModalOpen] = useState(false);
  const [winPairModalMode, setWinPairModalMode] = useState<'pair' | 'sync'>('pair');
  const [winPairModalHint, setWinPairModalHint] = useState<string | null>(null);
  const [winSyncBusy, setWinSyncBusy] = useState(false);
  const [winSyncBanner, setWinSyncBanner] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const syncListener = () => setPairedWindowsDevice(loadPairedWindowsDevice());
    window.addEventListener(PAIRED_WINDOWS_EVENT, syncListener);
    return () => window.removeEventListener(PAIRED_WINDOWS_EVENT, syncListener);
  }, []);

  const buildBackupSnapshot = useCallback(
    (overrides?: {
      logs?: Record<string, DoseLog>;
      cabinetItems?: CabinetItem[];
      cabinetChangelog?: CabinetChangeEvent[];
    }) =>
      createBackupPayload({
        profiles: store.profiles,
        medications: store.medications,
        logs: overrides?.logs ?? store.logs,
        cabinetItems: overrides?.cabinetItems ?? store.cabinetItems,
        cabinetChangelog: overrides?.cabinetChangelog ?? store.cabinetChangelog,
        notificationSettings: store.notificationSettings,
      }),
    [
      store.profiles,
      store.medications,
      store.logs,
      store.cabinetItems,
      store.cabinetChangelog,
      store.notificationSettings,
    ]
  );

  const openWinPairModal = useCallback((mode: 'pair' | 'sync', hint: string | null = null) => {
    setWinPairModalMode(mode);
    setWinPairModalHint(hint);
    setWinPairModalOpen(true);
  }, []);

  const handleSyncWindowsDoses = useCallback(async () => {
    const paired = loadPairedWindowsDevice();
    if (!paired) {
      openWinPairModal(
        'sync',
        isEn
          ? 'Click "Sync doses" in the Windows widget on your PC and scan the QR code (or pairing QR).'
          : 'Натисніть «Синхронізувати прийоми» у віджеті на комп’ютері та відскануйте QR-код (або QR підключення).'
      );
      return;
    }

    setWinSyncBusy(true);
    setWinSyncBanner(null);
    try {
      const res = await syncWithWindowsWidget({
        urls: paired.urls,
        syncToken: paired.syncToken,
        deviceName: paired.deviceName,
        onMergeRemoteLogs: store.syncRemoteDoseLogs,
        buildBackupSnapshot,
      });

      if (res.ok) {
        const msg =
          res.addedOrUpdatedCount > 0
            ? isEn
              ? `Synced with ${res.deviceName}: imported ${res.addedOrUpdatedCount} ${pluralEn(
                  res.addedOrUpdatedCount,
                  'dose',
                  'doses'
                )}.`
              : `Синхронізовано з ${res.deviceName}: перенесено ${res.addedOrUpdatedCount} ${pluralUk(
                  res.addedOrUpdatedCount,
                  ['прийом', 'прийоми', 'прийомів']
                )}.`
            : isEn
            ? `Synced with ${res.deviceName} — everything is up to date.`
            : `Синхронізовано з ${res.deviceName} — усе актуально.`;
        setWinSyncBanner({ ok: true, text: msg });
        return;
      }

      if (res.authFailed) {
        clearPairedWindowsDevice();
        openWinPairModal(
          'sync',
          isEn
            ? 'Connection to your PC was reset. Click "Sync doses" on your PC and scan the QR code.'
            : 'Зв’язок із комп’ютером було скинуто. Натисніть «Синхронізувати прийоми» на ПК та відскануйте QR-код.'
        );
        return;
      }

      openWinPairModal(
        'sync',
        isEn
          ? 'Could not automatically connect to your PC over Wi-Fi. Click "Sync doses" on your PC and scan the QR code.'
          : 'Не вдалося автоматично підключитися до ПК по Wi-Fi. Натисніть «Синхронізувати прийоми» на комп’ютері та відскануйте QR-код.'
      );
    } finally {
      setWinSyncBusy(false);
    }
  }, [buildBackupSnapshot, isEn, openWinPairModal, store.syncRemoteDoseLogs]);

  useBodyScrollLock(
    Boolean(cabinetPromptMed || store.incomingFileImport || incomingSendBackOffer)
  );
  useBackHandler(Boolean(cabinetPromptMed), () => setCabinetPromptMed(null), BACK_PRIORITY.MODAL);
  useBackHandler(
    Boolean(store.incomingFileImport),
    store.clearIncomingFileImport,
    BACK_PRIORITY.MODAL
  );
  useBackHandler(
    Boolean(incomingSendBackOffer),
    () => setIncomingSendBackOffer(null),
    BACK_PRIORITY.SUBMODAL
  );

  const navigateToTab = useCallback((tabId: TabId) => {
    if (tabId === 'schedule') {
      setTabHistory(['schedule']);
    } else {
      setTabHistory((prev) => {
        const current = prev[prev.length - 1];
        if (current === tabId) return prev;
        const withoutTarget = prev.filter((id) => id !== tabId);
        if (withoutTarget[0] !== 'schedule') {
          return ['schedule', ...withoutTarget.filter((id) => id !== 'schedule'), tabId];
        }
        return [...withoutTarget, tabId];
      });
    }
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  useBackHandler(
    tabHistory.length > 1,
    () => {
      setTabHistory((prev) => (prev.length > 1 ? prev.slice(0, -1) : ['schedule']));
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    },
    BACK_PRIORITY.TAB
  );

  const incomingCabinetMergePlan = useMemo(() => {
    if (store.incomingFileImport?.kind !== 'cabinet') return null;
    return computeCabinetSmartMerge(
      store.cabinetItems,
      store.cabinetChangelog,
      store.incomingFileImport.items,
      store.incomingFileImport.changelog
    );
  }, [store.incomingFileImport, store.cabinetItems, store.cabinetChangelog, lang]);

  const handleSelectNavTab = (tabId: TabId) => {
    if (tabId === 'settings' && activeTab === 'settings') {
      setSettingsResetSignal((prev) => prev + 1);
    } else {
      navigateToTab(tabId);
    }
  };

  const openAddMedication = (
    defaultProfileId?: string,
    options?: { startDate?: string; singleDose?: boolean; cabinetItemId?: string }
  ) => {
    setEditingMedication(null);
    setMedModalDefaultProfileId(defaultProfileId);
    setMedModalStartDate(options?.startDate);
    setMedModalSingleDose(Boolean(options?.singleDose));
    setMedModalCabinetItemId(options?.cabinetItemId);
    setMedModalOpen(true);
  };

  const openEditMedication = (med: Medication) => {
    setEditingMedication(med);
    setMedModalDefaultProfileId(med.profileId);
    setMedModalStartDate(undefined);
    setMedModalSingleDose(false);
    setMedModalCabinetItemId(med.cabinetItemId);
    setMedModalOpen(true);
  };

  const openAddCabinetItem = (prefill?: CabinetPrefill, linkToMedId?: string) => {
    setEditingCabinetItem(null);
    setCabinetPrefill(prefill || null);
    setLinkCreatedCabinetToMedId(linkToMedId || null);
    setCabinetModalOpen(true);
  };

  const openEditCabinetItem = (item: CabinetItem) => {
    setEditingCabinetItem(item);
    setCabinetPrefill(null);
    setLinkCreatedCabinetToMedId(null);
    setCabinetModalOpen(true);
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
      // If added directly without choosing from Cabinet, ask if user wants to add it to Аптечка
      if (!data.cabinetItemId) {
        setCabinetPromptMed(created);
      }
    }
  };

  const handleSaveCabinetItem = (
    data: Omit<CabinetItem, 'id' | 'createdAt'>,
    editingId?: string
  ) => {
    if (editingId) {
      store.updateCabinetItem(editingId, data);
    } else {
      const created = store.addCabinetItem(data);
      if (linkCreatedCabinetToMedId) {
        store.updateMedication(linkCreatedCabinetToMedId, { cabinetItemId: created.id });
        setLinkCreatedCabinetToMedId(null);
      }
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

  const handlePrimaryHeaderAdd = () => {
    if (activeTab === 'cabinet') {
      openAddCabinetItem();
    } else {
      openAddMedication(selectedProfileId === 'all' ? undefined : selectedProfileId, {
        startDate: selectedDate,
      });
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

  const isLarge = Boolean(store.notificationSettings.largeFont);

  useEffect(() => {
    if (isLarge) {
      document.body.classList.add('app-large-font');
    } else {
      document.body.classList.remove('app-large-font');
    }
  }, [isLarge]);

  return (
    <div
      className={`min-h-screen bg-[#F6F8F9] text-slate-900 flex flex-col transition-all ${
        isLarge ? 'text-lg [&_*]:text-lg [&_h1]:text-2xl [&_h2]:text-xl [&_h3]:text-lg [&_button]:text-base [&_input]:text-base [&_nav[data-mobile-nav]_*]:!text-[11px]' : 'text-base'
      }`}
    >
      {/* Desktop Top Navigation Bar (Strict 3-Zone Contract) */}
      <header className="hidden lg:block sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => navigateToTab('schedule')}
            className="text-xl font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 flex items-center gap-2.5"
          >
            <img
              src="/pwa-192x192.png"
              alt=""
              className="w-8 h-8 rounded-lg bg-white border border-slate-200/80"
            />
            <span>{brandName}</span>
          </button>

          {/* Zone 2: 4 clean single-line navigation links */}
          <nav aria-label={t('Основна навігація', 'Main navigation')} className="flex items-center gap-7">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectNavTab(item.id)}
                  className={`py-1 text-sm font-semibold transition whitespace-nowrap shrink-0 border-b-2 ${
                    isActive
                      ? 'text-[#0D7A72] border-[#0D7A72]'
                      : 'text-slate-600 border-transparent hover:text-slate-900'
                  }`}
                >
                  {isEn ? item.labelEn : item.labelUk}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary CTA (hidden on Cabinet & Settings to avoid duplicate/conflicting Add button) */}
          <div className="shrink-0">
            {(activeTab === 'schedule' || activeTab === 'courses') && (
              <button
                type="button"
                onClick={handlePrimaryHeaderAdd}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] active:scale-[0.98] transition inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>{t('Додати ліки', 'Add medication')}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Non-Sticky Top Bar with top safe-area inset so status bar never overlaps buttons */}
      <header className="lg:hidden px-4 pt-safe pb-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/pwa-192x192.png"
            alt=""
            className="w-8 h-8 rounded-lg bg-white border border-slate-200/80 shrink-0"
          />
          <span className="text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap">
            {brandName}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton variant="compact" />
          {(activeTab === 'schedule' || activeTab === 'courses') && (
            <button
              type="button"
              onClick={handlePrimaryHeaderAdd}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] active:scale-[0.97] transition inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>{t('Додати', 'Add')}</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Responsive Content Container */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 lg:px-6 pt-2 lg:pt-8 pb-36 lg:pb-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Primary Column */}
          <div className="lg:col-span-8">
            {activeTab === 'schedule' && (
              <TodayScheduleView
                profiles={store.profiles}
                medications={store.medications}
                logs={store.logs}
                snoozed={store.snoozed}
                cabinetAlerts={store.cabinetAlerts}
                selectedDate={selectedDate}
                selectedProfileId={selectedProfileId}
                now={store.now}
                permission={store.permission}
                notificationSettings={store.notificationSettings}
                deviceSoundStatus={store.deviceSoundStatus}
                onSelectDate={setSelectedDate}
                onSelectProfile={setSelectedProfileId}
                onLogDose={store.logDose}
                onClearDoseLog={store.clearDoseLog}
                onSnoozeDose={store.snoozeDose}
                onOpenAddMedication={openAddMedication}
                onOpenAddProfile={openAddProfile}
                onOpenCabinet={() => navigateToTab('cabinet')}
                onEditMedication={openEditMedication}
                onRequestNotifications={store.enablePhoneNotifications}
                onEnableAppSoundAndVibration={() =>
                  store.updateNotificationSettings({
                    enabled: true,
                    soundEnabled: true,
                    vibrationEnabled: true,
                  })
                }
                onOpenDeviceSettings={store.openDeviceSoundSettings}
                onRefreshSoundStatus={store.refreshSoundStatus}
                pairedWindowsDevice={pairedWindowsDevice}
                winSyncBusy={winSyncBusy}
                winSyncBanner={winSyncBanner}
                onSyncWindowsDoses={handleSyncWindowsDoses}
                onDismissWinSyncBanner={() => setWinSyncBanner(null)}
              />
            )}

            {activeTab === 'courses' && (
              <CoursesView
                profiles={store.profiles}
                medications={store.medications}
                cabinetItems={store.cabinetItems}
                logs={store.logs}
                selectedProfileId={selectedProfileId}
                onSelectProfile={setSelectedProfileId}
                onAddMedication={(pid) => openAddMedication(pid, { startDate: selectedDate })}
                onEditMedication={openEditMedication}
                onToggleActive={(id, active) => store.updateMedication(id, { active })}
                onCompleteMedication={store.completeMedication}
                onRepeatCourse={store.repeatCourse}
                onDeleteMedication={store.deleteMedication}
              />
            )}

            {activeTab === 'cabinet' && (
              <CabinetView
                items={store.cabinetItems}
                categories={store.cabinetCategories}
                medications={store.medications}
                cabinetAlerts={store.cabinetAlerts}
                onAddItem={() => openAddCabinetItem()}
                onEditItem={openEditCabinetItem}
                onDisposeItem={store.disposeCabinetItem}
                onDeleteItem={store.deleteCabinetItem}
                onAdjustQuantity={store.adjustCabinetQuantity}
                onMarkOpened={store.markCabinetItemOpened}
                onStartCourseFromCabinet={(item) =>
                  openAddMedication(
                    item.audience?.kind === 'profile' ? item.audience.profileId : undefined,
                    { startDate: selectedDate, cabinetItemId: item.id }
                  )
                }
                onAddCategory={store.addCabinetCategory}
                onDeleteCategory={store.deleteCabinetCategory}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                profiles={store.profiles}
                medications={store.medications}
                logs={store.logs}
                cabinetItems={store.cabinetItems}
                cabinetChangelog={store.cabinetChangelog}
                now={store.now}
                permission={store.permission}
                settings={store.notificationSettings}
                deviceSoundStatus={store.deviceSoundStatus}
                scheduledTestCountdown={store.scheduledTestCountdown}
                resetSignal={settingsResetSignal}
                onAddProfile={openAddProfile}
                onEditProfile={openEditProfile}
                onDeleteProfile={handleDeleteProfile}
                onAddMedicationForProfile={(pid) => openAddMedication(pid, { startDate: selectedDate })}
                onOpenScheduleForProfile={(pid) => {
                  setSelectedProfileId(pid);
                  navigateToTab('schedule');
                }}
                onEnableNotifications={store.enablePhoneNotifications}
                onUpdateSettings={store.updateNotificationSettings}
                onOpenDeviceSettings={store.openDeviceSoundSettings}
                onRefreshSoundStatus={store.refreshSoundStatus}
                onTestNow={() => store.triggerTestReminder(0)}
                onTestDelayed={() => store.triggerTestReminder(5)}
                onImportBackup={(backup) => {
                  store.importBackup(backup);
                  setSelectedProfileId('all');
                }}
                onImportCabinetItems={store.importCabinetItems}
                onApplyCabinetSmartMerge={store.applyCabinetSmartMerge}
                pairedWindowsDevice={pairedWindowsDevice}
                winSyncBusy={winSyncBusy}
                winSyncBanner={winSyncBanner}
                onOpenWinPairModal={openWinPairModal}
                onSyncWindowsDoses={handleSyncWindowsDoses}
                onClearPairedWindowsDevice={() => {
                  clearPairedWindowsDevice();
                  setWinSyncBanner(null);
                }}
                onDismissWinSyncBanner={() => setWinSyncBanner(null)}
              />
            )}
          </div>

          {/* Desktop Right Side Rail */}
          <aside className="hidden lg:block lg:col-span-4 space-y-5 sticky top-24">
            {/* Family Progress Card */}
            <div className="rounded-2xl bg-white border border-slate-200/80 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">
                  {t('Родина сьогодні', 'Family today')}
                </h2>
                <button
                  type="button"
                  onClick={openAddProfile}
                  className="text-xs font-semibold text-[#0D7A72] hover:underline"
                >
                  {t('+ Додати людину', '+ Add person')}
                </button>
              </div>

              <div className="divide-y divide-slate-100">
                {familyTodaySummary.map(({ profile, total, taken }) => {
                  return (
                    <button
                      key={profile.id}
                      type="button"
                      onClick={() => {
                        setSelectedProfileId(profile.id);
                        navigateToTab('schedule');
                      }}
                      className="w-full py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-left group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <ProfileAvatar profile={profile} size="md" ring />
                        <span className="text-sm font-semibold text-slate-800 truncate group-hover:text-[#0D7A72] transition">
                          {getProfileDisplayName(profile, lang)}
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

            {/* Quick Phone Notification Panel */}
            <div className="rounded-2xl bg-white border border-slate-200/80 p-5 space-y-3.5">
              <h2 className="text-sm font-bold text-slate-900">
                {t('Нагадування на телефон', 'Phone reminders')}
              </h2>
              <p className="text-xs text-slate-500 leading-relaxed">
                {t(
                  'Перевірте, як працюють сповіщення зі звуком та вібрацією безпосередньо у додатку.',
                  'Test how notifications with sound and vibration work directly in the app.'
                )}
              </p>

              <div className="space-y-2">
                {store.permission === 'default' && (
                  <button
                    type="button"
                    onClick={store.enablePhoneNotifications}
                    className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#0D7A72] text-white text-xs font-semibold hover:bg-[#0A645D] transition"
                  >
                    {t('Дозволити сповіщення', 'Allow notifications')}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => store.triggerTestReminder(0)}
                  className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#0D7A72] text-white text-xs font-semibold hover:bg-[#0A645D] transition"
                >
                  {t('Тестове нагадування', 'Test reminder')}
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
        aria-label={t('Мобільна навігація', 'Mobile navigation')}
        data-mobile-nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/80 pb-safe"
      >
        <div className="grid grid-cols-4 items-center h-16 max-w-lg mx-auto px-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNavTab(item.id)}
                className={`min-h-[48px] px-0.5 flex flex-col items-center justify-center gap-1 transition overflow-hidden ${
                  isActive ? 'text-[#0D7A72]' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" strokeWidth={isActive ? 2.4 : 1.9} />
                <span className="!text-[10px] sm:!text-[11px] font-semibold tracking-tight leading-none truncate max-w-full">
                  {isEn ? item.labelEn : item.labelUk}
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
        cabinetItems={store.cabinetItems.filter((c) => !c.disposedAt)}
        allMedications={store.medications}
        initialProfileId={medModalDefaultProfileId}
        initialStartDate={medModalStartDate}
        initialSingleDose={medModalSingleDose}
        initialCabinetItemId={medModalCabinetItemId}
        editingMedication={editingMedication}
        onClose={() => {
          setMedModalOpen(false);
          setEditingMedication(null);
          setMedModalCabinetItemId(undefined);
          setMedModalSingleDose(false);
        }}
        onSave={handleSaveMedication}
        onQuickAddProfile={openAddProfile}
        onAddToCabinetFromEdit={(medId, prefill) => {
          const medProfile = store.profiles.find((p) => p.id === prefill.profileId);
          openAddCabinetItem(
            {
              name: prefill.name,
              form: prefill.form,
              customForm: prefill.customForm,
              notes: prefill.notes,
              category: medProfile?.relation === 'child' ? 'Дітям' : undefined,
            },
            medId
          );
        }}
      />

      {/* Prompt: Ask if newly added medication should also be added to Аптечка */}
      {cabinetPromptMed && (
        <div
          className="fixed inset-0 z-[55] flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4 overscroll-none touch-none"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-to-cabinet-prompt-title"
        >
          <div
            className="fixed inset-0"
            onClick={() => setCabinetPromptMed(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full sm:max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain touch-auto bg-white rounded-t-3xl sm:rounded-3xl p-5 pb-safe shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center shrink-0">
                  <BriefcaseMedical className="w-5 h-5" />
                </div>
                <div>
                  <h3
                    id="add-to-cabinet-prompt-title"
                    className="text-base font-bold text-slate-900"
                  >
                    {isEn
                      ? `Add "${cabinetPromptMed.name}" to your cabinet?`
                      : `Додати «${cabinetPromptMed.name}» до аптечки?`}
                  </h3>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    {t(
                      'Тоді кількість таблеток буде списуватися автоматично після кожного прийому, а додаток попередить за 5, 3 і 1 день до закінчення запасу та про термін придатності.',
                      'Stock will be deducted automatically after each dose, and the app will warn you 5, 3, and 1 day before running out as well as about expiry dates.'
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCabinetPromptMed(null)}
                aria-label={t('Закрити', 'Close')}
                className="min-w-[40px] min-h-[40px] -mr-2 rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  const med = cabinetPromptMed;
                  const medProfile = store.profiles.find((p) => p.id === med.profileId);
                  setCabinetPromptMed(null);
                  openAddCabinetItem(
                    {
                      name: med.name,
                      form: med.form,
                      customForm: med.customForm,
                      notes: med.notes,
                      category: medProfile?.relation === 'child' ? 'Дітям' : undefined,
                    },
                    med.id
                  );
                }}
                className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] active:scale-[0.98] transition"
              >
                {t('Так, додати до аптечки', 'Yes, add to cabinet')}
              </button>
              <button
                type="button"
                onClick={() => setCabinetPromptMed(null)}
                className="min-h-[46px] px-4 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-sm font-semibold hover:bg-slate-200 transition"
              >
                {t('Ні, не зараз', 'Not now')}
              </button>
            </div>
          </div>
        </div>
      )}

      <CabinetItemModal
        isOpen={cabinetModalOpen}
        categories={store.cabinetCategories}
        editingItem={editingCabinetItem}
        prefill={cabinetPrefill}
        onAddCategory={store.addCabinetCategory}
        onDeleteCategory={store.deleteCabinetCategory}
        onClose={() => {
          setCabinetModalOpen(false);
          setEditingCabinetItem(null);
          setCabinetPrefill(null);
          setLinkCreatedCabinetToMedId(null);
        }}
        onSave={handleSaveCabinetItem}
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
        hideSelfIdentity={
          store.medications.length > 0 &&
          store.medications.every((m) => {
            const p = store.profiles.find((pr) => pr.id === m.profileId);
            return Boolean(p && (p.relation === 'self' || p.id === 'profile-self'));
          })
        }
        onTake={() => {
          if (!store.activeAlert) return;
          if (store.activeAlert.isTest) {
            store.dismissAlert();
          } else {
            store.logDose(
              store.activeAlert.medication.id,
              store.activeAlert.date,
              store.activeAlert.nominalTime || store.activeAlert.scheduledTime,
              'taken'
            );
          }
        }}
        onSnooze10={() => {
          if (!store.activeAlert) return;
          store.snoozeDose(
            store.activeAlert.medication.id,
            store.activeAlert.date,
            store.activeAlert.nominalTime || store.activeAlert.scheduledTime,
            10,
            Boolean(store.activeAlert.afterOneHourSnooze)
          );
        }}
        onSnooze60={() => {
          if (!store.activeAlert) return;
          store.snoozeDose(
            store.activeAlert.medication.id,
            store.activeAlert.date,
            store.activeAlert.nominalTime || store.activeAlert.scheduledTime,
            60,
            true
          );
        }}
        onSkip={() => {
          if (!store.activeAlert) return;
          store.logDose(
            store.activeAlert.medication.id,
            store.activeAlert.date,
            store.activeAlert.nominalTime || store.activeAlert.scheduledTime,
            'skipped'
          );
        }}
        onDismiss={store.dismissAlert}
      />

      {/* Modal when user opens a .txt/.json backup file directly from Viber / Telegram / file manager */}
      {store.incomingFileImport && (
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs sm:p-4 overscroll-none touch-none"
          role="dialog"
          aria-modal="true"
          aria-labelledby="incoming-backup-modal-title"
        >
          <div className="w-full sm:max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain touch-auto bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 pb-safe shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="incoming-backup-modal-title" className="text-lg font-bold text-slate-900">
                  {store.incomingFileImport.kind === 'full'
                    ? t('Відновити резервну копію?', 'Restore backup?')
                    : t('Оновити аптечку з файлу?', 'Update cabinet from file?')}
                </h3>
                {store.incomingFileImport.kind === 'full' && (
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    {isEn ? (
                      <>
                        Found in file: profiles —{' '}
                        <strong>{store.incomingFileImport.parsed.stats.profilesCount}</strong> ·
                        courses —{' '}
                        <strong>{store.incomingFileImport.parsed.stats.medicationsCount}</strong> ·
                        cabinet —{' '}
                        <strong>{store.incomingFileImport.parsed.stats.cabinetCount}</strong> ·
                        history entries —{' '}
                        <strong>{store.incomingFileImport.parsed.stats.logsCount}</strong>.
                      </>
                    ) : (
                      <>
                        У відкритому файлі знайдено: профілів —{' '}
                        <strong>{store.incomingFileImport.parsed.stats.profilesCount}</strong> ·
                        курсів ліків —{' '}
                        <strong>{store.incomingFileImport.parsed.stats.medicationsCount}</strong> ·
                        аптечка —{' '}
                        <strong>{store.incomingFileImport.parsed.stats.cabinetCount}</strong> ·
                        відміток історії —{' '}
                        <strong>{store.incomingFileImport.parsed.stats.logsCount}</strong>.
                      </>
                    )}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={store.clearIncomingFileImport}
                aria-label={t('Закрити', 'Close')}
                className="min-w-[40px] min-h-[40px] -mr-2 rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {store.incomingFileImport.kind === 'full' ? (
              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    if (store.incomingFileImport?.kind === 'full') {
                      store.importBackup(store.incomingFileImport.parsed.data);
                      setSelectedProfileId('all');
                      store.clearIncomingFileImport();
                    }
                  }}
                  className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] transition"
                >
                  {t('Відновити дані', 'Restore data')}
                </button>
                <button
                  type="button"
                  onClick={store.clearIncomingFileImport}
                  className="min-h-[46px] px-4 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-sm font-semibold hover:bg-slate-200 transition"
                >
                  {t('Скасувати', 'Cancel')}
                </button>
              </div>
            ) : incomingCabinetMergePlan ? (
              <CabinetMergePreview
                plan={incomingCabinetMergePlan}
                onSmartMerge={() => {
                  store.applyCabinetSmartMerge(
                    incomingCabinetMergePlan.mergedItems,
                    incomingCabinetMergePlan.mergedChangelog
                  );
                  store.clearIncomingFileImport();
                  navigateToTab('cabinet');
                  if (incomingCabinetMergePlan.hasLocalOnlyChanges) {
                    setIncomingSendBackOffer({
                      mergedItems: incomingCabinetMergePlan.mergedItems,
                      mergedChangelog: incomingCabinetMergePlan.mergedChangelog,
                      localOnlyChanges: incomingCabinetMergePlan.localOnlyChanges,
                    });
                  }
                }}
                onReplaceAll={() => {
                  if (store.incomingFileImport?.kind === 'cabinet') {
                    store.importCabinetItems(
                      store.incomingFileImport.items,
                      'replace',
                      store.incomingFileImport.changelog
                    );
                    store.clearIncomingFileImport();
                    navigateToTab('cabinet');
                  }
                }}
                onCancel={store.clearIncomingFileImport}
              />
            ) : null}
          </div>
        </div>
      )}

      {/* Automatic offer to send merged cabinet back to Phone 1 if local changes were detected */}
      {incomingSendBackOffer && (
        <div
          className="fixed inset-0 z-[65] flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs sm:p-4 overscroll-none touch-none"
          role="dialog"
          aria-modal="true"
          aria-label={t('Надіслати оновлену аптечку назад', 'Send updated cabinet back')}
        >
          <div className="w-full sm:max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain touch-auto bg-white rounded-t-3xl sm:rounded-3xl p-5 pb-safe shadow-2xl">
            <CabinetSendBackOffer
              localOnlyChanges={incomingSendBackOffer.localOnlyChanges}
              onSendBack={async () => {
                try {
                  await shareCabinetBackupFile(
                    incomingSendBackOffer.mergedItems,
                    incomingSendBackOffer.mergedChangelog
                  );
                } catch {}
                setIncomingSendBackOffer(null);
              }}
              onDismiss={() => setIncomingSendBackOffer(null)}
            />
          </div>
        </div>
      )}

      <WindowsWidgetPairModal
        isOpen={winPairModalOpen}
        backupPayload={buildBackupSnapshot()}
        initialMode={winPairModalMode}
        initialHint={winPairModalHint}
        onMergeRemoteLogs={store.syncRemoteDoseLogs}
        buildBackupSnapshot={buildBackupSnapshot}
        onClose={() => setWinPairModalOpen(false)}
      />

      <OfflineIndicator />
    </div>
  );
}
