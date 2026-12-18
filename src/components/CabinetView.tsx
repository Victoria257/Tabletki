import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BriefcaseMedical,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Minus,
  PackageOpen,
  Pencil,
  Pill,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { BACK_PRIORITY, useBackHandler } from '../hooks/useBackHandler';
import { scrollFocusedFieldIntoView, useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { getCategoryDisplayLabel, useI18n } from '../i18n';
import {
  CabinetAlert,
  CabinetItem,
  DEFAULT_CABINET_CATEGORIES,
  Medication,
} from '../types/medication';
import {
  formatExpiryCountdownLabel,
  formatFullDateDot,
  formatQuantityWithUnit,
  getAfterOpeningLabel,
  getCabinetItemCategory,
  getCabinetStockInfo,
  getEffectiveExpiryInfo,
} from '../utils/cabinet';
import { formatDaysUk, getTodayKey } from '../utils/schedule';
import { ConfirmDialog } from './ConfirmDialog';
import { SelectDropdown } from './SelectDropdown';

interface CabinetViewProps {
  items: CabinetItem[];
  categories: string[];
  medications: Medication[];
  cabinetAlerts: CabinetAlert[];
  onAddItem: () => void;
  onEditItem: (item: CabinetItem) => void;
  onDisposeItem: (id: string) => void;
  onDeleteItem: (id: string) => void;
  onAdjustQuantity: (id: string, delta: number) => void;
  onMarkOpened: (id: string, openedAt?: string) => void;
  onStartCourseFromCabinet: (item: CabinetItem) => void;
  onAddCategory: (name: string) => string | null;
  onDeleteCategory: (name: string) => void;
}

type CabinetSortBy = 'urgency' | 'name' | 'category';

export const CabinetView: React.FC<CabinetViewProps> = ({
  items,
  categories,
  medications,
  cabinetAlerts,
  onAddItem,
  onEditItem,
  onDisposeItem,
  onDeleteItem,
  onAdjustQuantity,
  onMarkOpened,
  onStartCourseFromCabinet,
  onAddCategory,
  onDeleteCategory,
}) => {
  const { lang, isEn, t } = useI18n();
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<CabinetSortBy>('urgency');
  const [showAddCategory, setShowAddCategory] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<
    | { kind: 'dispose'; item: CabinetItem }
    | { kind: 'delete-active'; item: CabinetItem }
    | { kind: 'delete-disposed'; item: CabinetItem }
    | { kind: 'delete-category'; category: string }
    | null
  >(null);
  const [alertsCollapsed, setAlertsCollapsed] = useState<boolean>(false);
  const [disposedCollapsed, setDisposedCollapsed] = useState<boolean>(false);

  // Unpack date dialog state
  const [unpackingItem, setUnpackingItem] = useState<CabinetItem | null>(null);
  const [unpackDate, setUnpackDate] = useState<string>(() => getTodayKey());

  // Photo lightbox state
  const [lightboxPhoto, setLightboxPhoto] = useState<string | null>(null);

  useBodyScrollLock(Boolean(unpackingItem || lightboxPhoto));
  useBackHandler(Boolean(unpackingItem), () => setUnpackingItem(null), BACK_PRIORITY.MODAL);
  useBackHandler(Boolean(lightboxPhoto), () => setLightboxPhoto(null), BACK_PRIORITY.SUBMODAL);

  // Disposal feedback message
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const todayKey = getTodayKey();

  const activeCabinetItems = useMemo(
    () => items.filter((item) => !item.disposedAt),
    [items]
  );

  const disposedCabinetItems = useMemo(
    () => items.filter((item) => Boolean(item.disposedAt)),
    [items]
  );

  const defaultCategorySet = useMemo(
    () => new Set(DEFAULT_CABINET_CATEGORIES.map((c) => c.toLocaleLowerCase('uk'))),
    []
  );

  const customCategories = useMemo(
    () => categories.filter((c) => !defaultCategorySet.has(c.toLocaleLowerCase('uk'))),
    [categories, defaultCategorySet]
  );

  const categoryOptions = useMemo(() => {
    return categories.map((cat) => {
      const catLower = cat.toLocaleLowerCase('uk');
      const count = activeCabinetItems.filter(
        (i) => getCabinetItemCategory(i).toLocaleLowerCase('uk') === catLower
      ).length;
      return { value: cat, label: getCategoryDisplayLabel(cat, lang), count };
    });
  }, [categories, activeCabinetItems, lang]);

  const uncategorizedCount = useMemo(
    () => activeCabinetItems.filter((i) => !getCabinetItemCategory(i)).length,
    [activeCabinetItems]
  );

  const matchesFilterAndSearch = (item: CabinetItem, q: string) => {
    const itemCategory = getCabinetItemCategory(item);
    if (categoryFilter === 'uncategorized') {
      if (itemCategory) return false;
    } else if (categoryFilter !== 'all') {
      if (itemCategory.toLocaleLowerCase('uk') !== categoryFilter.toLocaleLowerCase('uk')) {
        return false;
      }
    }
    if (q) {
      const displayCategory = getCategoryDisplayLabel(itemCategory, lang);
      const hay = `${item.name} ${item.purpose} ${itemCategory} ${displayCategory} ${item.warnings || ''} ${item.notes || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  };

  const sortLocale = isEn ? 'en' : 'uk';

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeCabinetItems
      .filter((item) => matchesFilterAndSearch(item, q))
      .sort((a, b) => {
        if (sortBy === 'name') {
          return a.name.localeCompare(b.name, sortLocale);
        }
        if (sortBy === 'category') {
          const catA = getCategoryDisplayLabel(getCabinetItemCategory(a), lang) || '\uffff';
          const catB = getCategoryDisplayLabel(getCabinetItemCategory(b), lang) || '\uffff';
          const cmp = catA.localeCompare(catB, sortLocale);
          if (cmp !== 0) return cmp;
          return a.name.localeCompare(b.name, sortLocale);
        }
        // Default ('urgency'): expired and critical items float to top
        const expA = getEffectiveExpiryInfo(a, todayKey);
        const expB = getEffectiveExpiryInfo(b, todayKey);
        const rankMap = { expired: 0, critical: 1, warning: 2, soon: 3, ok: 4, none: 5 };
        if (rankMap[expA.urgency] !== rankMap[expB.urgency]) {
          return rankMap[expA.urgency] - rankMap[expB.urgency];
        }
        return a.name.localeCompare(b.name, sortLocale);
      });
  }, [activeCabinetItems, categoryFilter, sortBy, searchQuery, todayKey, lang, sortLocale]);

  const filteredDisposedItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return disposedCabinetItems
      .filter((item) => matchesFilterAndSearch(item, q))
      .sort((a, b) => {
        const da = a.disposedAt || '';
        const db = b.disposedAt || '';
        if (da !== db) return db.localeCompare(da);
        return a.name.localeCompare(b.name, sortLocale);
      });
  }, [disposedCabinetItems, categoryFilter, searchQuery, lang, sortLocale]);

  const handleAddCustomCategory = () => {
    const created = onAddCategory(newCategoryInput);
    if (created) {
      setCategoryFilter(created);
      setNewCategoryInput('');
      setShowAddCategory(false);
    }
  };

  const handleToggleUnpacked = (item: CabinetItem, e: React.MouseEvent) => {
    e.stopPropagation();
    if (item.openedAt) {
      // Already unpacked: open dialog allowing date edit or unchecking
      setUnpackingItem(item);
      setUnpackDate(item.openedAt);
    } else {
      setUnpackingItem(item);
      setUnpackDate(todayKey);
    }
  };

  const handleConfirmUnpack = (e: React.FormEvent) => {
    e.preventDefault();
    if (!unpackingItem) return;
    onMarkOpened(unpackingItem.id, unpackDate || todayKey);
    setUnpackingItem(null);
  };

  const handleClearUnpack = () => {
    if (!unpackingItem) return;
    onMarkOpened(unpackingItem.id, undefined);
    setUnpackingItem(null);
  };

  const requestDisposeItem = (item: CabinetItem, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setPendingConfirm({ kind: 'dispose', item });
  };

  const executeDisposeItem = (item: CabinetItem) => {
    onDisposeItem(item.id);
    if (expandedId === item.id) setExpandedId(null);
    setStatusMessage({
      type: 'success',
      text: isEn
        ? `"${item.name}" marked as disposed.`
        : `Препарат «${item.name}» позначено як утилізований.`,
    });
  };

  const handleConfirmAction = () => {
    if (!pendingConfirm) return;
    if (pendingConfirm.kind === 'dispose') {
      executeDisposeItem(pendingConfirm.item);
    } else if (pendingConfirm.kind === 'delete-active') {
      onDeleteItem(pendingConfirm.item.id);
      if (expandedId === pendingConfirm.item.id) setExpandedId(null);
    } else if (pendingConfirm.kind === 'delete-disposed') {
      onDeleteItem(pendingConfirm.item.id);
    } else if (pendingConfirm.kind === 'delete-category') {
      if (
        categoryFilter.toLocaleLowerCase('uk') ===
        pendingConfirm.category.toLocaleLowerCase('uk')
      ) {
        setCategoryFilter('all');
      }
      onDeleteCategory(pendingConfirm.category);
    }
    setPendingConfirm(null);
  };

  const categoryDropdownOptions = useMemo(
    () => [
      {
        value: 'all',
        label: isEn
          ? `All categories (${activeCabinetItems.length})`
          : `Усі категорії (${activeCabinetItems.length})`,
      },
      ...categoryOptions.map((opt) => ({
        value: opt.value,
        label: `${opt.label} (${opt.count})`,
      })),
      ...(uncategorizedCount > 0
        ? [
            {
              value: 'uncategorized',
              label: isEn
                ? `Uncategorized (${uncategorizedCount})`
                : `Без категорії (${uncategorizedCount})`,
            },
          ]
        : []),
    ],
    [activeCabinetItems.length, categoryOptions, uncategorizedCount, isEn]
  );

  const sortDropdownOptions = useMemo(
    () => [
      { value: 'urgency', label: isEn ? 'Sort: by expiry date' : 'Сортування: за терміном дії' },
      { value: 'name', label: isEn ? 'Sort: by name (A–Z)' : 'Сортування: за назвою (А–Я)' },
      { value: 'category', label: isEn ? 'Sort: by category' : 'Сортування: за категорією' },
    ],
    [isEn]
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            {t('Аптечка', 'Medicine cabinet')}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {t(
              'Запаси ліків, терміни придатності та фото рецептів.',
              'Medication stock, expiry dates, and prescription photos.'
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={onAddItem}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] active:scale-[0.98] transition inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>{t('В аптечку', 'Add item')}</span>
        </button>
      </div>

      {/* Attention banner for expired / soon expiring / low stock (collapsible) */}
      {cabinetAlerts.length > 0 && (
        <div className="rounded-2xl bg-white border border-slate-200/80 overflow-hidden">
          <button
            type="button"
            onClick={() => setAlertsCollapsed((prev) => !prev)}
            aria-expanded={!alertsCollapsed}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-xs font-bold text-slate-800 hover:bg-slate-50/80 transition"
          >
            <span className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>{t('Потребує уваги', 'Needs attention')} ({cabinetAlerts.length})</span>
            </span>
            {alertsCollapsed ? (
              <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
            ) : (
              <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
            )}
          </button>

          {!alertsCollapsed && (
            <div className="px-4 pb-4 space-y-2">
              {cabinetAlerts.map((alert) => (
                <button
                  key={alert.id}
                  type="button"
                  onClick={() => setExpandedId(alert.cabinetItemId)}
                  className={`w-full text-left rounded-xl px-3 py-2 text-xs transition border ${
                    alert.severity === 'danger'
                      ? 'bg-rose-50/90 border-rose-200 text-rose-900'
                      : alert.severity === 'warning'
                      ? 'bg-amber-50/90 border-amber-200 text-amber-900'
                      : 'bg-slate-50 border-slate-200 text-slate-800'
                  }`}
                >
                  <p className="font-bold">{alert.title}</p>
                  <p className="opacity-90 mt-0.5">{alert.body}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Search */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t(
              'Пошук за назвою, призначенням або застереженням...',
              'Search by name, purpose, or warning...'
            )}
            className="w-full min-h-[44px] pl-10 pr-9 rounded-xl bg-white border border-slate-200/80 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0D7A72] focus:outline-none focus:ring-2 focus:ring-[#0D7A72]/15 transition"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label={t('Очистити пошук', 'Clear search')}
              className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {statusMessage && (
          <div
            role="status"
            className={`rounded-xl px-3.5 py-2.5 text-xs font-medium flex items-start gap-2 ${
              statusMessage.type === 'success'
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border border-rose-200 text-rose-800'
            }`}
          >
            {statusMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span className="flex-1">{statusMessage.text}</span>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              aria-label={t('Закрити повідомлення', 'Dismiss message')}
              className="text-current opacity-70 hover:opacity-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Category Dropdown Filter + Sort Dropdown + Custom Category Adder */}
      <div className="space-y-2">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <div className="sm:col-span-6 flex items-center gap-1.5">
            <SelectDropdown
              ariaLabel={t('Фільтр за категорією', 'Filter by category')}
              value={categoryFilter}
              options={categoryDropdownOptions}
              onChange={(val) => setCategoryFilter(val)}
              className="flex-1 min-w-0"
              buttonClassName="font-semibold border-slate-200/80"
            />

            <button
              type="button"
              onClick={() => setShowAddCategory((prev) => !prev)}
              aria-label={t('Додати свою категорію', 'Add custom category')}
              aria-expanded={showAddCategory}
              className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold transition inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                showAddCategory
                  ? 'bg-[#0D7A72] border-[#0D7A72] text-white'
                  : 'bg-white border-slate-200/80 text-[#0D7A72] hover:border-[#0D7A72]'
              }`}
            >
              <Plus className="w-4 h-4" />
              <span>{t('Категорія', 'Category')}</span>
            </button>
          </div>

          <div className="sm:col-span-6">
            <SelectDropdown
              ariaLabel={t('Сортування списку', 'Sort list')}
              value={sortBy}
              options={sortDropdownOptions}
              onChange={(val) => setSortBy(val as CabinetSortBy)}
              buttonClassName="font-semibold border-slate-200/80"
            />
          </div>
        </div>

        {showAddCategory && (
          <div className="rounded-xl bg-white border border-slate-200/80 p-3 space-y-2.5">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newCategoryInput}
                onChange={(e) => setNewCategoryInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomCategory();
                  }
                }}
                placeholder={t(
                  'Назва нової категорії (напр.: Вітаміни, Серце, Алергія)',
                  'New category name (e.g., Vitamins, Heart, Allergy)'
                )}
                maxLength={60}
                className="flex-1 min-h-[40px] px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#0D7A72] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddCustomCategory}
                disabled={!newCategoryInput.trim()}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#0D7A72] text-white text-xs font-semibold hover:bg-[#0A645D] disabled:opacity-50 transition whitespace-nowrap"
              >
                {t('Додати', 'Add')}
              </button>
            </div>

            {customCategories.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[11px] text-slate-500 mr-1">
                  {t('Ваші категорії:', 'Your categories:')}
                </span>
                {customCategories.map((cat) => (
                  <span
                    key={cat}
                    className="inline-flex items-center gap-1 pl-2.5 pr-1.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium"
                  >
                    <span>{cat}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingConfirm({ kind: 'delete-category', category: cat })
                      }
                      aria-label={isEn ? `Delete category ${cat}` : `Видалити категорію ${cat}`}
                      className="w-5 h-5 rounded hover:bg-rose-100 hover:text-rose-700 flex items-center justify-center transition"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Empty State or Medicine List */}
      {filteredItems.length === 0 ? (
        <div className="rounded-2xl bg-white border border-slate-200/80 p-8 text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center mx-auto">
            <BriefcaseMedical className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-slate-900 mt-4">
            {activeCabinetItems.length === 0
              ? t('В аптечці немає активних ліків', 'No active items in cabinet')
              : t('За цим фільтром нічого не знайдено', 'Nothing matches this filter')}
          </h2>
          <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto leading-relaxed">
            {activeCabinetItems.length === 0
              ? t(
                  'Додайте наявні вдома ліки, терміни придатності та фото рецептів — додаток сам нагадає про закінчення строку дії та запасів.',
                  'Add home medications, expiry dates, and prescription photos — the app will remind you before they expire or run out.'
                )
              : t(
                  'Спробуйте обрати іншу категорію або очистити пошук.',
                  'Try choosing a different category or clearing your search.'
                )}
          </p>
          {activeCabinetItems.length === 0 && (
            <button
              type="button"
              onClick={onAddItem}
              className="mt-5 inline-flex items-center gap-2 min-h-[46px] px-5 py-2.5 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] transition"
            >
              <Plus className="w-4 h-4" />
              <span>{t('Додати препарат', 'Add medication')}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredItems.map((item) => {
            const isExpanded = expandedId === item.id;
            const expiry = getEffectiveExpiryInfo(item, todayKey);
            const expiryLabel = formatExpiryCountdownLabel(expiry);
            const afterOpenLabel = getAfterOpeningLabel(item);
            const hasAfterOpeningRule = Boolean(item.afterOpeningValue && item.afterOpeningValue > 0);
            const stockInfo = getCabinetStockInfo(item, medications, todayKey);
            const categoryLabel = getCategoryDisplayLabel(getCabinetItemCategory(item), lang);

            return (
              <div
                key={item.id}
                className={`rounded-2xl bg-white overflow-hidden transition ${
                  expiry.isExpired
                    ? 'border-2 border-rose-400'
                    : expiry.urgency === 'critical'
                    ? 'border border-rose-300'
                    : 'border border-slate-200/80'
                }`}
              >
                {/* Collapsed Main Row: Name wraps cleanly, quantity + chevron always in the same right-hand position */}
                <div className="p-4 space-y-1.5">
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : item.id)}
                      className="flex-1 min-w-0 text-left space-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D7A72] rounded-lg"
                    >
                      <h3 className="text-base font-bold text-slate-900 leading-snug break-words">
                        {item.name}
                      </h3>

                      {item.purpose && (
                        <p className="text-sm text-slate-600 leading-snug break-words">
                          {item.purpose}
                        </p>
                      )}
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : item.id)}
                        className="text-xs font-mono font-semibold text-slate-600 tabular-nums whitespace-nowrap text-right"
                      >
                        {formatQuantityWithUnit(item.quantity, item.unit)}
                      </button>

                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : item.id)}
                        aria-label={isExpanded ? t('Згорнути', 'Collapse') : t('Детальніше', 'Details')}
                        className="min-w-[32px] min-h-[32px] -mr-1 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition"
                      >
                        {isExpanded ? (
                          <ChevronUp className="w-5 h-5" />
                        ) : (
                          <ChevronDown className="w-5 h-5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Bottom row: metadata + red warnings on the left, Unpacked checkbox on the right */}
                  <div className="flex items-end justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : item.id)}
                      className="flex-1 min-w-0 text-left space-y-1 focus-visible:outline-none"
                    >
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500">
                        {categoryLabel && (
                          <span className="font-medium text-slate-600">{categoryLabel}</span>
                        )}
                        {expiryLabel && (
                          <>
                            {categoryLabel && <span aria-hidden="true">·</span>}
                            <span
                              className={
                                expiry.isExpired || expiry.urgency === 'critical'
                                  ? 'font-semibold text-rose-700'
                                  : expiry.urgency === 'warning'
                                  ? 'font-semibold text-amber-700'
                                  : 'text-slate-500'
                              }
                            >
                              {expiryLabel}
                            </span>
                          </>
                        )}
                        {stockInfo.wholeDaysRemaining !== null && (
                          <>
                            {(categoryLabel || expiryLabel) && <span aria-hidden="true">·</span>}
                            <span
                              className={
                                stockInfo.lowStockMilestone !== null
                                  ? 'font-semibold text-amber-700'
                                  : 'text-[#0D7A72] font-medium'
                              }
                            >
                              {stockInfo.lowStockMilestone === 0
                                ? t('Закінчилися', 'Out of stock')
                                : t(
                                    `Вистачить на ~${formatDaysUk(Math.max(1, stockInfo.wholeDaysRemaining))}`,
                                    `~${formatDaysUk(Math.max(1, stockInfo.wholeDaysRemaining))} left`
                                  )}
                            </span>
                          </>
                        )}
                      </div>

                      {item.warnings && (
                        <div className="pt-0.5 flex items-start gap-1.5 text-xs font-semibold text-rose-700">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-600" />
                          <span className="leading-snug break-words">{item.warnings}</span>
                        </div>
                      )}
                    </button>

                    {(hasAfterOpeningRule || expiry.isExpired) && (
                      <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                        {expiry.isExpired && (
                          <button
                            type="button"
                            onClick={(e) => requestDisposeItem(item, e)}
                            className="min-h-[34px] px-2.5 py-1 rounded-xl bg-rose-600 text-white text-[11px] font-semibold hover:bg-rose-700 active:scale-[0.97] transition inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{t('Утилізовано', 'Disposed')}</span>
                          </button>
                        )}
                        {hasAfterOpeningRule && (
                          <button
                            type="button"
                            onClick={(e) => handleToggleUnpacked(item, e)}
                            className={`min-h-[34px] px-2.5 py-1 rounded-xl text-[11px] font-semibold transition inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                              item.openedAt
                                ? 'bg-[#0D7A72] text-white'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            }`}
                          >
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center border ${
                                item.openedAt
                                  ? 'bg-white/20 border-white/50 text-white'
                                  : 'bg-white border-slate-300 text-transparent'
                              }`}
                            >
                              <Check className="w-3 h-3" strokeWidth={3} />
                            </span>
                            <span>{t('Розпаковано', 'Opened')}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Expanded Full Details Drawer */}
                {isExpanded && (
                  <div className="px-4 pb-4 pt-3 border-t border-slate-100 bg-slate-50/70 space-y-4">
                    {/* Stock stepper + quick stats */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-medium text-slate-500">
                          {t('Наявна кількість', 'Available quantity')}
                        </p>
                        <p className="text-base font-bold text-slate-900 tabular-nums">
                          {formatQuantityWithUnit(item.quantity, item.unit)}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onAdjustQuantity(item.id, -1)}
                          aria-label={t('Зменшити кількість на 1', 'Decrease quantity by 1')}
                          className="min-w-[40px] min-h-[40px] rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 flex items-center justify-center transition"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onAdjustQuantity(item.id, 1)}
                          aria-label={t('Збільшити кількість на 1', 'Increase quantity by 1')}
                          className="min-w-[40px] min-h-[40px] rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 flex items-center justify-center transition"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* All entered dates & shelf life details */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      <div className="rounded-xl bg-white border border-slate-200/70 p-3 space-y-1">
                        <span className="text-slate-500 block">{t('Категорія', 'Category')}</span>
                        <span className="font-semibold text-slate-900 block">
                          {categoryLabel || t('Без категорії', 'Uncategorized')}
                        </span>
                      </div>

                      <div className="rounded-xl bg-white border border-slate-200/70 p-3 space-y-1">
                        <span className="text-slate-500 block">
                          {t('Термін споживання до', 'Expiration date')}
                        </span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums block">
                          {expiry.generalExpiryDate
                            ? formatFullDateDot(expiry.generalExpiryDate)
                            : t('Не вказано', 'Not specified')}
                        </span>
                      </div>

                      {afterOpenLabel && (
                        <div className="rounded-xl bg-white border border-slate-200/70 p-3 space-y-1">
                          <span className="text-slate-500 block">
                            {t('Після розпечатування', 'After opening')}
                          </span>
                          <span className="font-semibold text-slate-900 block">
                            {afterOpenLabel}
                            {item.openedAt
                              ? t(
                                  ` · відкрито ${formatFullDateDot(item.openedAt)}`,
                                  ` · opened ${formatFullDateDot(item.openedAt)}`
                                )
                              : t(' · ще не розпаковано', ' · unopened')}
                          </span>
                          {expiry.afterOpeningExpiryDate && (
                            <span className="text-[11px] font-mono text-[#0D7A72] font-semibold block">
                              {t(
                                `Дійсний до ${formatFullDateDot(expiry.afterOpeningExpiryDate)}`,
                                `Valid until ${formatFullDateDot(expiry.afterOpeningExpiryDate)}`
                              )}
                            </span>
                          )}
                        </div>
                      )}

                      {expiry.effectiveExpiryDate && (
                        <div
                          className={`rounded-xl p-3 space-y-1 border ${
                            expiry.isExpired
                              ? 'bg-rose-50 border-rose-200'
                              : expiry.urgency === 'critical' || expiry.urgency === 'warning'
                              ? 'bg-amber-50 border-amber-200'
                              : 'bg-white border-slate-200/70'
                          }`}
                        >
                          <span className="text-slate-600 flex items-center gap-1">
                            <CalendarClock className="w-3.5 h-3.5" />
                            <span>
                              {t('Фактичний термін (раніший)', 'Effective expiry (earlier date)')}
                            </span>
                          </span>
                          <span
                            className={`font-bold block tabular-nums ${
                              expiry.isExpired ? 'text-rose-700' : 'text-slate-900'
                            }`}
                          >
                            {formatFullDateDot(expiry.effectiveExpiryDate)}
                            {expiry.source === 'after_opening'
                              ? t(' (після розпаковки)', ' (after opening)')
                              : ''}
                          </span>
                          {expiryLabel && (
                            <span
                              className={`text-[11px] font-semibold block ${
                                expiry.isExpired ? 'text-rose-700' : 'text-slate-600'
                              }`}
                            >
                              {expiryLabel}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {item.warnings && (
                      <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 space-y-1">
                        <p className="font-bold flex items-center gap-1.5 text-rose-700">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>{t('Застереження', 'Warnings')}</span>
                        </p>
                        <p className="leading-relaxed">{item.warnings}</p>
                      </div>
                    )}

                    {item.notes && (
                      <div className="rounded-xl bg-white border border-slate-200/70 p-3 text-xs text-slate-700 space-y-1">
                        <p className="font-semibold text-slate-500">{t('Примітки', 'Notes')}</p>
                        <p className="leading-relaxed whitespace-pre-line">{item.notes}</p>
                      </div>
                    )}

                    {/* Photos (up to 3) */}
                    {item.photos && item.photos.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-xs font-semibold text-slate-600">
                          {t(
                            `Фото препарату / рецепта (${item.photos.length})`,
                            `Medication / prescription photos (${item.photos.length})`
                          )}
                        </p>
                        <div className="grid grid-cols-3 gap-2">
                          {item.photos.map((photoSrc, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => setLightboxPhoto(photoSrc)}
                              className="aspect-square rounded-xl overflow-hidden bg-white border border-slate-200 hover:border-[#0D7A72] transition"
                            >
                              <img
                                src={photoSrc}
                                alt={t(`${item.name} — фото ${idx + 1}`, `${item.name} — photo ${idx + 1}`)}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Action buttons */}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onStartCourseFromCabinet(item)}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#0D7A72] text-white text-xs font-semibold hover:bg-[#0A645D] transition inline-flex items-center gap-1.5"
                      >
                        <Pill className="w-3.5 h-3.5" />
                        <span>{t('Додати в розклад', 'Add to schedule')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onEditItem(item)}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-100 transition inline-flex items-center gap-1.5"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>{t('Редагувати', 'Edit')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => requestDisposeItem(item)}
                        className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold transition inline-flex items-center gap-1.5 ${
                          expiry.isExpired
                            ? 'bg-rose-600 text-white hover:bg-rose-700'
                            : 'bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{t('Утилізовано', 'Disposed')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPendingConfirm({ kind: 'delete-active', item })}
                        className="min-h-[40px] px-3 py-2 rounded-xl text-rose-700 hover:bg-rose-50 text-xs font-semibold transition inline-flex items-center gap-1.5 ml-auto"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{t('Видалити', 'Delete')}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Disposed collapsible section at the bottom of the cabinet list */}
      {filteredDisposedItems.length > 0 && (
        <div className="rounded-2xl bg-slate-100 border border-slate-200/90 overflow-hidden">
          <button
            type="button"
            onClick={() => setDisposedCollapsed((prev) => !prev)}
            aria-expanded={!disposedCollapsed}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-xs font-bold text-slate-700 hover:bg-slate-200/50 transition"
          >
            <span className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-slate-500 shrink-0" />
              <span>
                {t(
                  `Утилізовані (${filteredDisposedItems.length})`,
                  `Disposed (${filteredDisposedItems.length})`
                )}
              </span>
            </span>
            {disposedCollapsed ? (
              <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
            ) : (
              <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
            )}
          </button>

          {!disposedCollapsed && (
            <div className="px-3 pb-3 space-y-2">
              {filteredDisposedItems.map((item) => {
                const categoryLabel = getCategoryDisplayLabel(getCabinetItemCategory(item), lang);
                return (
                  <div
                    key={item.id}
                    className="rounded-xl bg-slate-200/70 border border-slate-300/80 px-3.5 py-3 flex items-center justify-between gap-3 text-slate-600"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <h3 className="text-sm font-bold text-slate-700 leading-snug break-words">
                          {item.name}
                        </h3>
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-300/80 text-slate-700 text-[11px] font-semibold whitespace-nowrap">
                          {t('Утилізовано', 'Disposed')}
                          {item.disposedAt ? ` · ${formatFullDateDot(item.disposedAt)}` : ''}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500">
                        <span>{formatQuantityWithUnit(item.quantity, item.unit)}</span>
                        {categoryLabel && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{categoryLabel}</span>
                          </>
                        )}
                        {item.purpose && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="break-words">{item.purpose}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setPendingConfirm({ kind: 'delete-disposed', item })}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-rose-700 text-xs font-semibold hover:bg-rose-50 hover:border-rose-200 active:scale-[0.97] transition inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t('Видалити', 'Delete')}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Unpack Date Modal */}
      {unpackingItem && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs sm:p-4 pb-[var(--keyboard-inset,0px)] overscroll-none touch-none"
          role="dialog"
          aria-modal="true"
          aria-labelledby="unpack-dialog-title"
        >
          <div className="fixed inset-0" onClick={() => setUnpackingItem(null)} aria-hidden="true" />
          <form
            onSubmit={handleConfirmUnpack}
            onFocusCapture={scrollFocusedFieldIntoView}
            className="relative z-10 w-full sm:max-w-sm max-h-[min(90dvh,calc(100dvh-var(--keyboard-inset,0px)-0.75rem))] overflow-y-auto overscroll-contain touch-auto bg-white rounded-t-3xl sm:rounded-3xl p-5 pb-safe shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#E6F4F2] text-[#0D7A72] flex items-center justify-center shrink-0">
                  <PackageOpen className="w-5 h-5" />
                </div>
                <div>
                  <h3 id="unpack-dialog-title" className="text-base font-bold text-slate-900">
                    {t('Дата розпаковки', 'Opening date')}
                  </h3>
                  <p className="text-xs text-slate-500">{unpackingItem.name}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setUnpackingItem(null)}
                aria-label={t('Закрити', 'Close')}
                className="min-w-[40px] min-h-[40px] -mr-2 rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="unpack-date-input" className="block text-sm font-semibold text-slate-800">
                {t('Коли розпечатали упаковку?', 'When was the package opened?')}
              </label>
              <input
                id="unpack-date-input"
                type="date"
                value={unpackDate}
                max={todayKey}
                onChange={(e) => setUnpackDate(e.target.value)}
                required
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 font-mono text-sm font-semibold text-slate-900 tabular-nums focus:bg-white focus:border-[#0D7A72] focus:outline-none"
              />
              <p className="text-xs text-slate-500">
                {t(
                  `Термін після розпечатування: ${getAfterOpeningLabel(unpackingItem)}. Програма візьме до уваги раніший із двох термінів.`,
                  `Shelf life after opening: ${getAfterOpeningLabel(unpackingItem)}. The app will use whichever date comes first.`
                )}
              </p>
            </div>

            <div className="flex items-center gap-2 pt-1">
              {unpackingItem.openedAt && (
                <button
                  type="button"
                  onClick={handleClearUnpack}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100 transition"
                >
                  {t('Зняти галочку', 'Unmark opened')}
                </button>
              )}
              <button
                type="submit"
                className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-[#0D7A72] text-white text-sm font-semibold hover:bg-[#0A645D] transition"
              >
                {t('Підтвердити', 'Confirm')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Fullscreen Photo Lightbox */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-[70] bg-slate-900/85 backdrop-blur-xs flex items-center justify-center p-4 overscroll-none touch-none"
          onClick={() => setLightboxPhoto(null)}
          role="dialog"
          aria-modal="true"
          aria-label={t('Перегляд фото', 'Photo preview')}
        >
          <button
            type="button"
            onClick={() => setLightboxPhoto(null)}
            aria-label={t('Закрити фото', 'Close photo')}
            className="absolute top-4 right-4 min-w-[44px] min-h-[44px] rounded-full bg-white/15 text-white hover:bg-white/25 flex items-center justify-center transition"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={lightboxPhoto}
            alt={t('Фото препарату або рецепта', 'Medication or prescription photo')}
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[85dvh] rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(pendingConfirm)}
        title={
          pendingConfirm?.kind === 'dispose'
            ? t(
                `Утилізувати «${pendingConfirm.item.name}»?`,
                `Dispose of "${pendingConfirm.item.name}"?`
              )
            : pendingConfirm?.kind === 'delete-active'
            ? t(
                `Видалити «${pendingConfirm.item.name}» з аптечки?`,
                `Delete "${pendingConfirm.item.name}" from the cabinet?`
              )
            : pendingConfirm?.kind === 'delete-disposed'
            ? t(
                `Видалити «${pendingConfirm.item.name}» назавжди?`,
                `Permanently delete "${pendingConfirm.item.name}"?`
              )
            : pendingConfirm?.kind === 'delete-category'
            ? t(
                `Видалити категорію «${pendingConfirm.category}»?`,
                `Delete category "${getCategoryDisplayLabel(pendingConfirm.category, lang)}"?`
              )
            : ''
        }
        message={
          pendingConfirm?.kind === 'dispose'
            ? t(
                'Препарат буде перенесено до розділу «Утилізовані». Ви точно хочете це зробити?',
                'This medication will be moved to the "Disposed" section. Are you sure?'
              )
            : pendingConfirm?.kind === 'delete-active'
            ? t(
                'Препарат буде видалено з аптечки без можливості відновлення. Ви точно хочете це зробити?',
                'This medication will be permanently removed from the cabinet. Are you sure?'
              )
            : pendingConfirm?.kind === 'delete-disposed'
            ? t(
                'Запис про утилізований препарат буде видалено назавжди. Ви точно хочете це зробити?',
                'This disposed medication record will be deleted permanently. Are you sure?'
              )
            : pendingConfirm?.kind === 'delete-category'
            ? t(
                'Препарати з цієї категорії залишаться в аптечці без категорії. Ви точно хочете це зробити?',
                'Medications in this category will remain in the cabinet without a category. Are you sure?'
              )
            : undefined
        }
        confirmLabel={
          pendingConfirm?.kind === 'dispose'
            ? t('Так, утилізувати', 'Yes, dispose')
            : t('Так, видалити', 'Yes, delete')
        }
        tone={pendingConfirm?.kind === 'dispose' ? 'warning' : 'danger'}
        onConfirm={handleConfirmAction}
        onCancel={() => setPendingConfirm(null)}
      />
    </div>
  );
};
