import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { BACK_PRIORITY, useBackHandler } from '../hooks/useBackHandler';
import { useI18n } from '../i18n';

export interface SelectDropdownOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface SelectDropdownProps {
  id?: string;
  ariaLabel?: string;
  value: string;
  options: SelectDropdownOption[];
  placeholder?: string;
  onChange: (value: string) => void;
  className?: string;
  buttonClassName?: string;
  emptyText?: string;
}

interface MenuPosition {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  openUpward: boolean;
}

interface ScrollMetrics {
  hasOverflow: boolean;
  thumbHeightPct: number;
  thumbTopPct: number;
}

export const SelectDropdown: React.FC<SelectDropdownProps> = ({
  id,
  ariaLabel,
  value,
  options,
  placeholder,
  onChange,
  className = '',
  buttonClassName = '',
  emptyText,
}) => {
  const { t } = useI18n();
  const resolvedPlaceholder = placeholder ?? t('Оберіть варіант', 'Select an option');
  const resolvedEmptyText = emptyText ?? t('Список порожній', 'List is empty');
  const [isOpen, setIsOpen] = useState(false);

  useBackHandler(isOpen, () => setIsOpen(false), BACK_PRIORITY.SUBMODAL);
  const [menuPos, setMenuPos] = useState<MenuPosition | null>(null);
  const [scrollMetrics, setScrollMetrics] = useState<ScrollMetrics>({
    hasOverflow: false,
    thumbHeightPct: 100,
    thumbTopPct: 0,
  });
  const [isDraggingScrollbar, setIsDraggingScrollbar] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value]
  );

  const updateScrollMetrics = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const { scrollHeight, clientHeight, scrollTop } = el;
    if (scrollHeight <= clientHeight + 2) {
      setScrollMetrics({
        hasOverflow: false,
        thumbHeightPct: 100,
        thumbTopPct: 0,
      });
      return;
    }

    const thumbHeightPct = Math.max(18, Math.min(85, (clientHeight / scrollHeight) * 100));
    const maxScrollTop = Math.max(1, scrollHeight - clientHeight);
    const progress = Math.min(1, Math.max(0, scrollTop / maxScrollTop));
    const thumbTopPct = progress * (100 - thumbHeightPct);

    setScrollMetrics({
      hasOverflow: true,
      thumbHeightPct,
      thumbTopPct,
    });
  }, []);

  const updateMenuPosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    const viewportWidth = window.innerWidth || document.documentElement.clientWidth;
    const safeMargin = 12;
    const gap = 6;

    const spaceBelow = Math.max(0, viewportHeight - rect.bottom - safeMargin - gap);
    const spaceAbove = Math.max(0, rect.top - safeMargin - gap);
    const openUpward = spaceBelow < 180 && spaceAbove > spaceBelow;
    const availableHeight = openUpward ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(140, Math.min(288, availableHeight));

    const width = Math.min(rect.width, viewportWidth - safeMargin * 2);
    const left = Math.max(safeMargin, Math.min(rect.left, viewportWidth - width - safeMargin));
    const top = openUpward ? Math.max(safeMargin, rect.top - gap) : rect.bottom + gap;

    setMenuPos({
      top,
      left,
      width,
      maxHeight,
      openUpward,
    });
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) {
      setMenuPos(null);
      return;
    }
    updateMenuPosition();
  }, [isOpen, updateMenuPosition, options.length]);

  useLayoutEffect(() => {
    if (!isOpen || !menuPos) return;
    const scrollEl = scrollRef.current;
    if (scrollEl) {
      const selectedEl = scrollEl.querySelector('[aria-selected="true"]') as HTMLElement | null;
      if (selectedEl) {
        selectedEl.scrollIntoView({ block: 'nearest' });
      }
    }
    updateScrollMetrics();
    const rafId = window.requestAnimationFrame(updateScrollMetrics);
    return () => window.cancelAnimationFrame(rafId);
  }, [isOpen, menuPos, options.length, updateScrollMetrics]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setIsOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleReposition = (e: Event) => {
      const target = e.target as Node | null;
      if (target && menuRef.current?.contains(target)) return;
      updateMenuPosition();
      updateScrollMetrics();
    };

    document.addEventListener('mousedown', handlePointerDown, true);
    document.addEventListener('touchstart', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown, true);
      document.removeEventListener('touchstart', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [isOpen, updateMenuPosition, updateScrollMetrics]);

  const handleScrollbarPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const scrollEl = scrollRef.current;
    const trackEl = trackRef.current;
    if (!scrollEl || !trackEl || !scrollMetrics.hasOverflow) return;

    e.preventDefault();
    e.stopPropagation();

    const scrollToClientY = (clientY: number) => {
      const rect = trackEl.getBoundingClientRect();
      const thumbHeightPx = (scrollMetrics.thumbHeightPct / 100) * rect.height;
      const movableTrackPx = Math.max(1, rect.height - thumbHeightPx);
      const offsetPx = clientY - rect.top - thumbHeightPx / 2;
      const ratio = Math.min(1, Math.max(0, offsetPx / movableTrackPx));
      const maxScrollTop = Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight);
      scrollEl.scrollTop = ratio * maxScrollTop;
      updateScrollMetrics();
    };

    setIsDraggingScrollbar(true);
    scrollToClientY(e.clientY);

    const handlePointerMove = (moveEvent: PointerEvent) => {
      moveEvent.preventDefault();
      scrollToClientY(moveEvent.clientY);
    };

    const handlePointerUp = () => {
      setIsDraggingScrollbar(false);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: false });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
  };

  const handleSelect = (opt: SelectDropdownOption) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setIsOpen(false);
  };

  return (
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
        className={`w-full min-h-[44px] pl-3.5 pr-3 py-2 rounded-xl bg-white border text-left text-sm font-medium flex items-center justify-between gap-2 transition focus:outline-none focus:ring-2 focus:ring-[#0D7A72]/20 ${
          isOpen
            ? 'border-[#0D7A72] ring-2 ring-[#0D7A72]/20 text-slate-900'
            : 'border-slate-200 text-slate-900 hover:border-slate-300'
        } ${buttonClassName}`}
      >
        <span className={`truncate ${selectedOption ? 'text-slate-900' : 'text-slate-400'}`}>
          {selectedOption ? selectedOption.label : resolvedPlaceholder}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
            isOpen ? 'rotate-180 text-[#0D7A72]' : ''
          }`}
        />
      </button>

      {isOpen &&
        menuPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: 'fixed',
              left: `${menuPos.left}px`,
              top: `${menuPos.top}px`,
              width: `${menuPos.width}px`,
              maxHeight: `${menuPos.maxHeight}px`,
              transform: menuPos.openUpward ? 'translateY(-100%)' : undefined,
            }}
            className="z-[90] rounded-2xl bg-white border border-slate-200/90 shadow-xl shadow-slate-900/12 overflow-hidden"
          >
            <div
              ref={scrollRef}
              role="listbox"
              aria-label={ariaLabel || resolvedPlaceholder}
              onScroll={updateScrollMetrics}
              style={{ maxHeight: `${menuPos.maxHeight}px` }}
              className={`overflow-y-auto overscroll-contain touch-auto no-scrollbar py-1.5 pl-1.5 space-y-0.5 ${
                scrollMetrics.hasOverflow ? 'pr-4' : 'pr-1.5'
              }`}
            >
              {options.length === 0 ? (
                <div className="px-3 py-3 text-xs text-slate-500 text-center">{resolvedEmptyText}</div>
              ) : (
                options.map((opt) => {
                  const isSelected = opt.value === value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={opt.disabled}
                      onClick={() => handleSelect(opt)}
                      className={`w-full min-h-[42px] px-3 py-2 rounded-xl text-left text-sm flex items-center justify-between gap-2.5 transition ${
                        opt.disabled
                          ? 'opacity-45 cursor-not-allowed text-slate-400'
                          : isSelected
                          ? 'bg-[#E6F4F2] text-[#0D7A72] font-semibold'
                          : 'text-slate-800 hover:bg-slate-50 active:bg-slate-100 font-medium'
                      }`}
                    >
                      <span className="leading-snug break-words flex-1 min-w-0">{opt.label}</span>
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition ${
                          isSelected
                            ? 'bg-[#0D7A72] text-white'
                            : 'border border-slate-300 bg-white text-transparent'
                        }`}
                      >
                        <Check className="w-3 h-3" strokeWidth={3} />
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            {scrollMetrics.hasOverflow && (
              <div
                aria-hidden="true"
                onPointerDown={handleScrollbarPointerDown}
                className="absolute top-2 bottom-2 right-0.5 w-4 flex justify-center cursor-pointer touch-none select-none"
              >
                <div
                  ref={trackRef}
                  className="relative w-1.5 h-full rounded-full bg-slate-200/75"
                >
                  <div
                    style={{
                      height: `${scrollMetrics.thumbHeightPct}%`,
                      top: `${scrollMetrics.thumbTopPct}%`,
                    }}
                    className={`absolute left-0 right-0 rounded-full transition-colors ${
                      isDraggingScrollbar
                        ? 'bg-[#0D7A72]'
                        : 'bg-[#0D7A72]/55 hover:bg-[#0D7A72]/80'
                    }`}
                  />
                </div>
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
};
