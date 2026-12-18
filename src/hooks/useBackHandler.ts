import { useEffect, useRef } from 'react';
import {
  attachNativeBackListener,
  exitNativeApp,
  isNativeAndroidApp,
} from '../utils/nativeNotifications';

export const BACK_PRIORITY = {
  TAB: 10,
  SECTION: 30,
  MODAL: 50,
  SUBMODAL: 70,
  CONFIRM: 90,
} as const;

interface BackEntry {
  id: number;
  order: number;
  priority: number;
  handlerRef: { current: () => void };
}

let nextEntryId = 1;
let nextOrder = 1;
const activeEntries: BackEntry[] = [];
const stackListeners = new Set<() => void>();

function notifyStackChanged(): void {
  stackListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // ignore listener errors
    }
  });
}

export function dispatchAppBack(): boolean {
  if (activeEntries.length === 0) {
    return false;
  }

  let topEntry = activeEntries[0];
  for (let i = 1; i < activeEntries.length; i++) {
    const candidate = activeEntries[i];
    if (
      candidate.priority > topEntry.priority ||
      (candidate.priority === topEntry.priority && candidate.order > topEntry.order)
    ) {
      topEntry = candidate;
    }
  }

  topEntry.handlerRef.current();
  return true;
}

/**
 * Registers a back-navigation handler while `active` is true.
 * Higher priority closes first; within the same priority, the most recently
 * activated handler closes first (LIFO).
 */
export function useBackHandler(
  active: boolean,
  handler: () => void,
  priority: number = BACK_PRIORITY.MODAL
): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!active) return;

    const entry: BackEntry = {
      id: nextEntryId++,
      order: nextOrder++,
      priority,
      handlerRef,
    };
    activeEntries.push(entry);
    notifyStackChanged();

    return () => {
      const idx = activeEntries.findIndex((item) => item.id === entry.id);
      if (idx !== -1) {
        activeEntries.splice(idx, 1);
        notifyStackChanged();
      }
    };
  }, [active, priority]);
}

function hasSentinelHistoryState(): boolean {
  try {
    const state = window.history.state as Record<string, unknown> | null;
    return Boolean(state && state.__tabletkyBack === true);
  } catch {
    return false;
  }
}

function pushSentinelHistoryState(): void {
  try {
    const prev =
      window.history.state && typeof window.history.state === 'object'
        ? (window.history.state as Record<string, unknown>)
        : {};
    window.history.pushState({ ...prev, __tabletkyBack: true }, '');
  } catch {
    // ignore history errors
  }
}

/**
 * Connects the global Android hardware/gesture Back button (via Capacitor) and
 * browser/PWA History API `popstate` to the registered back stack.
 */
export function useRootBackNavigation(isDesktopWidgetMode = false): void {
  useEffect(() => {
    if (isDesktopWidgetMode) return;

    if (isNativeAndroidApp()) {
      return attachNativeBackListener(() => {
        if (!dispatchAppBack()) {
          void exitNativeApp();
        }
      });
    }

    let syncTimer: number | null = null;
    let suppressNextPop = false;
    let suppressTimer: number | null = null;

    const clearSuppress = () => {
      suppressNextPop = false;
      if (suppressTimer !== null) {
        window.clearTimeout(suppressTimer);
        suppressTimer = null;
      }
    };

    const syncHistorySentinel = () => {
      syncTimer = null;
      const hasHandlers = activeEntries.length > 0;
      const hasSentinel = hasSentinelHistoryState();

      if (hasHandlers && !hasSentinel) {
        pushSentinelHistoryState();
      } else if (!hasHandlers && hasSentinel) {
        suppressNextPop = true;
        if (suppressTimer !== null) {
          window.clearTimeout(suppressTimer);
        }
        suppressTimer = window.setTimeout(() => {
          suppressNextPop = false;
          suppressTimer = null;
        }, 250);
        try {
          window.history.back();
        } catch {
          clearSuppress();
        }
      }
    };

    const scheduleSync = () => {
      if (syncTimer !== null) {
        window.clearTimeout(syncTimer);
      }
      syncTimer = window.setTimeout(syncHistorySentinel, 32);
    };

    const handlePopState = () => {
      if (suppressNextPop) {
        clearSuppress();
        return;
      }
      if (dispatchAppBack()) {
        scheduleSync();
      }
    };

    stackListeners.add(scheduleSync);
    window.addEventListener('popstate', handlePopState);
    scheduleSync();

    return () => {
      stackListeners.delete(scheduleSync);
      window.removeEventListener('popstate', handlePopState);
      if (syncTimer !== null) {
        window.clearTimeout(syncTimer);
      }
      clearSuppress();
    };
  }, [isDesktopWidgetMode]);
}
