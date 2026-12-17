import { tr } from '../i18n';
import { NotificationMelodyId } from '../types/medication';
import {
  DEFAULT_MELODY_ID,
  getMelodyDefinition,
  synthesizeMelodyWavBuffer,
} from './melodies';

export type NotificationPermissionState = NotificationPermission | 'unsupported';

let sharedAudioCtx: AudioContext | null = null;
let sharedChimeAudio: HTMLAudioElement | null = null;
const melodyBlobUrls = new Map<NotificationMelodyId, string>();
let audioUnlocked = false;
let unlockListenersAttached = false;

export function getNotificationPermission(): NotificationPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationPermissionState> {
  unlockNotificationAudio();
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return Notification.permission;
  }
}

function getMelodyWavUrl(melodyId: NotificationMelodyId = DEFAULT_MELODY_ID): string | null {
  if (typeof window === 'undefined') return null;
  const cached = melodyBlobUrls.get(melodyId);
  if (cached) return cached;

  try {
    const melody = getMelodyDefinition(melodyId);
    const buffer = synthesizeMelodyWavBuffer(melody, 22050);
    const blob = new Blob([buffer], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);
    melodyBlobUrls.set(melodyId, url);
    return url;
  } catch {
    return null;
  }
}

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedAudioCtx && sharedAudioCtx.state !== 'closed') {
    return sharedAudioCtx;
  }
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    sharedAudioCtx = new AudioCtx();
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

/**
 * Must be called during a user gesture (tap/click) so mobile browsers allow
 * scheduled reminder sounds later without autoplay blocking.
 */
export function unlockNotificationAudio(): void {
  if (typeof window === 'undefined') return;

  try {
    const ctx = getSharedAudioContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const silentBuf = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = silentBuf;
      src.connect(ctx.destination);
      src.start(0);
    }
  } catch {}

  try {
    const url = getMelodyWavUrl(DEFAULT_MELODY_ID);
    if (url && !sharedChimeAudio) {
      const audio = new Audio(url);
      audio.preload = 'auto';
      sharedChimeAudio = audio;
    }
    if (sharedChimeAudio && !audioUnlocked) {
      const audio = sharedChimeAudio;
      audio.muted = true;
      const playPromise = audio.play();
      if (playPromise) {
        playPromise
          .then(() => {
            audio.pause();
            audio.currentTime = 0;
            audio.muted = false;
            audioUnlocked = true;
          })
          .catch(() => {
            audio.muted = false;
          });
      }
    }
  } catch {}
}

export function initAudioUnlock(): () => void {
  if (typeof window === 'undefined' || unlockListenersAttached) {
    return () => {};
  }
  unlockListenersAttached = true;

  const handleGesture = () => {
    unlockNotificationAudio();
    if (audioUnlocked && sharedAudioCtx?.state === 'running') {
      cleanup();
    }
  };

  const events: (keyof WindowEventMap)[] = ['pointerdown', 'touchstart', 'click', 'keydown'];
  events.forEach((evt) => window.addEventListener(evt, handleGesture, { passive: true }));

  const cleanup = () => {
    events.forEach((evt) => window.removeEventListener(evt, handleGesture));
    unlockListenersAttached = false;
  };

  return cleanup;
}

function playWebAudioFallback(melodyId: NotificationMelodyId = DEFAULT_MELODY_ID): void {
  const ctx = getSharedAudioContext();
  if (!ctx) return;

  const melody = getMelodyDefinition(melodyId);

  const scheduleNotes = () => {
    const startTime = ctx.currentTime + 0.02;

    melody.notes.forEach((note) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(note.freq, startTime + note.start);

      gain.gain.setValueAtTime(0.001, startTime + note.start);
      gain.gain.exponentialRampToValueAtTime(0.45, startTime + note.start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + note.start + note.dur);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(startTime + note.start);
      osc.stop(startTime + note.start + note.dur + 0.02);
    });
  };

  if (ctx.state === 'suspended') {
    ctx
      .resume()
      .then(scheduleNotes)
      .catch(() => {});
  } else {
    scheduleNotes();
  }
}

export function playReminderChime(melodyId: NotificationMelodyId = DEFAULT_MELODY_ID): void {
  if (typeof window === 'undefined') return;

  try {
    const url = getMelodyWavUrl(melodyId);
    if (url) {
      if (!sharedChimeAudio) {
        sharedChimeAudio = new Audio(url);
      } else if (sharedChimeAudio.src !== url) {
        sharedChimeAudio.pause();
        sharedChimeAudio.src = url;
      }
      sharedChimeAudio.muted = false;
      sharedChimeAudio.volume = 1.0;
      sharedChimeAudio.currentTime = 0;
      const playPromise = sharedChimeAudio.play();
      if (playPromise) {
        playPromise.catch(() => {
          playWebAudioFallback(melodyId);
        });
        return;
      }
    }
  } catch {
    // Fall back to Web Audio
  }

  playWebAudioFallback(melodyId);
}

export function triggerDeviceVibration(): void {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([250, 120, 250, 120, 350]);
    } catch {
      // Vibration not supported
    }
  }
}

export interface PhoneNotificationPayload {
  title: string;
  body: string;
  tag: string;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  melody?: NotificationMelodyId;
  data?: {
    doseKey: string;
    medicationId: string;
    date: string;
    scheduledTime: string;
    isTest?: boolean;
    afterOneHourSnooze?: boolean;
  };
}

export async function dispatchPhoneNotification(
  payload: PhoneNotificationPayload
): Promise<boolean> {
  if (payload.soundEnabled) {
    playReminderChime(payload.melody || DEFAULT_MELODY_ID);
  }
  if (payload.vibrationEnabled) {
    triggerDeviceVibration();
  }

  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }

  if (Notification.permission !== 'granted') {
    return false;
  }

  const swOptions: NotificationOptions & {
    renotify?: boolean;
    vibrate?: number[];
    actions?: { action: string; title: string }[];
  } = {
    body: payload.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: payload.tag,
    renotify: true,
    requireInteraction: true,
    silent: !payload.soundEnabled,
    vibrate: payload.vibrationEnabled ? [250, 120, 250, 120, 350] : undefined,
    data: payload.data,
    actions: payload.data?.isTest
      ? undefined
      : [
          { action: 'taken', title: tr('Прийнято', 'Taken') },
          { action: 'snooze_10', title: tr('Через 10 хв', 'In 10 min') },
        ],
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(payload.title, swOptions);
        return true;
      }
    }
  } catch {
    // Fallback to direct Notification API
  }

  try {
    new Notification(payload.title, {
      body: payload.body,
      icon: '/pwa-192x192.png',
      tag: payload.tag,
      requireInteraction: true,
      silent: !payload.soundEnabled,
    });
    return true;
  } catch {
    return false;
  }
}
