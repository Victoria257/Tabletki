import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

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

export const SelectDropdown: React.FC<SelectDropdownProps> = ({
  id,
  ariaLabel,
  value,
  options,
  placeholder = 'Оберіть варіант',
  onChange,
  className = '',
  buttonClassName = '',
  emptyText = 'Список порожній',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<MenuPosition | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value]
  );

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
  }, [isOpen, updateMenuPosition]);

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
          {selectedOption ? selectedOption.label : placeholder}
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
            role="listbox"
            aria-label={ariaLabel || placeholder}
            style={{
              position: 'fixed',
              left: `${menuPos.left}px`,
              top: `${menuPos.top}px`,
              width: `${menuPos.width}px`,
              maxHeight: `${menuPos.maxHeight}px`,
              transform: menuPos.openUpward ? 'translateY(-100%)' : undefined,
            }}
            className="z-[90] rounded-2xl bg-white border border-slate-200/90 shadow-xl shadow-slate-900/12 overflow-y-auto overscroll-contain touch-auto p-1.5 space-y-0.5"
          >
            {options.length === 0 ? (
              <div className="px-3 py-3 text-xs text-slate-500 text-center">{emptyText}</div>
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
          </div>,
          document.body
        )}
    </div>
  );
};
