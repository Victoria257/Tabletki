import { type FocusEvent, useEffect } from 'react';

let lockCount = 0;
let savedScrollY = 0;
let viewportCleanup: (() => void) | null = null;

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

function isEditableInput(el: Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
    return true;
  }
  if (el instanceof HTMLInputElement) {
    const type = (el.type || 'text').toLowerCase();
    return !['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'hidden'].includes(type);
  }
  return false;
}

function centerElementInModalScroll(target: HTMLElement) {
  if (!target.isConnected) return;
  if (document.activeElement !== target) return;
  target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
}

function updateKeyboardInset() {
  const vv = window.visualViewport;
  if (!vv) {
    document.documentElement.style.setProperty('--keyboard-inset', '0px');
    return;
  }
  const inset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
  document.documentElement.style.setProperty(
    '--keyboard-inset',
    inset > 40 ? `${inset}px` : '0px'
  );

  const active = document.activeElement;
  if (isEditableInput(active) && active.closest('[role="dialog"]')) {
    requestAnimationFrame(() => centerElementInModalScroll(active));
  }
}

function attachViewportListeners() {
  updateKeyboardInset();
  const vv = window.visualViewport;
  const onChange = () => updateKeyboardInset();
  window.addEventListener('resize', onChange);
  vv?.addEventListener('resize', onChange);
  vv?.addEventListener('scroll', onChange);

  viewportCleanup = () => {
    window.removeEventListener('resize', onChange);
    vv?.removeEventListener('resize', onChange);
    vv?.removeEventListener('scroll', onChange);
    document.documentElement.style.removeProperty('--keyboard-inset');
  };
}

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

    attachViewportListeners();
  }

  lockCount += 1;
}

function releaseLock() {
  if (lockCount <= 0) return;
  lockCount -= 1;

  if (lockCount === 0 && savedStyles) {
    viewportCleanup?.();
    viewportCleanup = null;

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
 * Scrolls a newly focused input/textarea/select inside a scrollable modal body
 * into the visible region above the virtual keyboard.
 */
export function scrollFocusedFieldIntoView(e: FocusEvent<HTMLElement>) {
  const target = e.target;
  if (!isEditableInput(target)) return;
  window.setTimeout(() => centerElementInModalScroll(target), 220);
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
