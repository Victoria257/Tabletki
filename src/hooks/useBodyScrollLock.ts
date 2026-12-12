import { useEffect } from 'react';

let lockCount = 0;
let savedScrollY = 0;

interface SavedStyles {
  htmlOverflow: string;
  htmlOverscrollBehavior: string;
  htmlScrollBehavior: string;
  bodyOverflow: string;
  bodyOverscrollBehavior: string;
  bodyPosition: string;
  bodyTop: string;
  bodyLeft: string;
  bodyRight: string;
  bodyWidth: string;
}

let savedStyles: SavedStyles | null = null;

function acquireLock() {
  if (lockCount === 0) {
    const html = document.documentElement;
    const body = document.body;

    savedScrollY = window.scrollY || window.pageYOffset || 0;
    savedStyles = {
      htmlOverflow: html.style.overflow,
      htmlOverscrollBehavior: html.style.overscrollBehavior,
      htmlScrollBehavior: html.style.scrollBehavior,
      bodyOverflow: body.style.overflow,
      bodyOverscrollBehavior: body.style.overscrollBehavior,
      bodyPosition: body.style.position,
      bodyTop: body.style.top,
      bodyLeft: body.style.left,
      bodyRight: body.style.right,
      bodyWidth: body.style.width,
    };

    html.style.overflow = 'hidden';
    html.style.overscrollBehavior = 'none';
    body.style.overflow = 'hidden';
    body.style.overscrollBehavior = 'none';
    body.style.position = 'fixed';
    body.style.top = `-${savedScrollY}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.width = '100%';
  }

  lockCount += 1;
}

function releaseLock() {
  if (lockCount <= 0) return;
  lockCount -= 1;

  if (lockCount === 0 && savedStyles) {
    const html = document.documentElement;
    const body = document.body;
    const prev = savedStyles;
    savedStyles = null;

    html.style.overflow = prev.htmlOverflow;
    html.style.overscrollBehavior = prev.htmlOverscrollBehavior;
    body.style.overflow = prev.bodyOverflow;
    body.style.overscrollBehavior = prev.bodyOverscrollBehavior;
    body.style.position = prev.bodyPosition;
    body.style.top = prev.bodyTop;
    body.style.left = prev.bodyLeft;
    body.style.right = prev.bodyRight;
    body.style.width = prev.bodyWidth;

    html.style.scrollBehavior = 'auto';
    window.scrollTo(0, savedScrollY);
    html.style.scrollBehavior = prev.htmlScrollBehavior;
  }
}

/**
 * Reference-counted body scroll lock for modals, dialogs, and lightboxes.
 * Safely supports nested/stacked modals on desktop, mobile browsers, and Android WebView.
 */
export function useBodyScrollLock(locked: boolean) {
  useEffect(() => {
    if (!locked) return;
    acquireLock();
    return () => {
      releaseLock();
    };
  }, [locked]);
}
