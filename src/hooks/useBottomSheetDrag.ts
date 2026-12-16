import React, { useCallback, useEffect, useRef, useState } from 'react';

interface UseBottomSheetDragOptions {
  isOpen: boolean;
  onClose: () => void;
  closeThresholdPx?: number;
}

export function useBottomSheetDrag({
  isOpen,
  onClose,
  closeThresholdPx = 70,
}: UseBottomSheetDragOptions) {
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const startYRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const offsetRef = useRef<number>(0);

  useEffect(() => {
    if (!isOpen) {
      setDragOffset(0);
      setIsDragging(false);
      startYRef.current = null;
      offsetRef.current = 0;
    }
  }, [isOpen]);

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    // Do not hijack taps on interactive buttons inside header (like the X button)
    const target = e.target as HTMLElement | null;
    if (target?.closest('button[data-no-sheet-drag="true"]')) return;

    startYRef.current = e.touches[0].clientY;
    startTimeRef.current = Date.now();
    offsetRef.current = 0;
    setIsDragging(true);
  }, []);

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    if (startYRef.current === null || e.touches.length !== 1) return;
    const delta = e.touches[0].clientY - startYRef.current;
    const clamped = delta > 0 ? delta : 0;
    offsetRef.current = clamped;
    setDragOffset(clamped);
  }, []);

  const finishDrag = useCallback(() => {
    if (startYRef.current === null) return;
    const finalOffset = offsetRef.current;
    const elapsed = Math.max(1, Date.now() - startTimeRef.current);
    const velocity = finalOffset / elapsed; // px/ms

    startYRef.current = null;
    setIsDragging(false);

    if (finalOffset >= closeThresholdPx || (finalOffset >= 32 && velocity > 0.45)) {
      offsetRef.current = 0;
      setDragOffset(0);
      onClose();
      return;
    }

    offsetRef.current = 0;
    setDragOffset(0);
  }, [closeThresholdPx, onClose]);

  const sheetDragStyle: React.CSSProperties =
    dragOffset > 0 || isDragging
      ? {
          transform: `translateY(${dragOffset}px)`,
          transition: isDragging ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
        }
      : {
          transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
        };

  const handleTouchBind = {
    onTouchStart: handleTouchStart,
    onTouchMove: handleTouchMove,
    onTouchEnd: finishDrag,
    onTouchCancel: finishDrag,
  };

  return {
    dragOffset,
    isDragging,
    sheetDragStyle,
    handleTouchBind,
  };
}
