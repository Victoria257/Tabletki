export type NotificationPermissionState = NotificationPermission | 'unsupported';

let sharedAudioCtx: AudioContext | null = null;
let sharedChimeAudio: HTMLAudioElement | null = null;
let chimeBlobUrl: string | null = null;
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

/**
 * Generates an unmistakable, warm double-chime 16-bit PCM WAV Blob URL in memory.
 * Playing through an unlocked HTMLAudioElement works reliably even from timers on mobile browsers.
 */
function getChimeWavUrl(): string | null {
  if (chimeBlobUrl) return chimeBlobUrl;
  if (typeof window === 'undefined') return null;

  try {
    const sampleRate = 22050;
    const durationSec = 1.35;
    const numSamples = Math.floor(sampleRate * durationSec);
    const buffer = new ArrayBuffer(44 + numSamples * 2);
    const view = new DataView(buffer);

    const writeString = (offset: number, str: string) => {
      for (let i = 0; i < str.length; i++) {
        view.setUint8(offset + i, str.charCodeAt(i));
      }
    };

    writeString(0, 'RIFF');
    view.setUint32(4, 36 + numSamples * 2, true);
    writeString(8, 'WAVE');
    writeString(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 1, true); // Mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeString(36, 'data');
    view.setUint32(40, numSamples * 2, true);

    // Two gentle bell phrases: D5-A5-D6 then A5-D6
    const notes = [
      { start: 0.0, dur: 0.34, freq: 587.33 },
      { start: 0.14, dur: 0.34, freq: 880.0 },
      { start: 0.28, dur: 0.42, freq: 1174.66 },
      { start: 0.72, dur: 0.34, freq: 880.0 },
      { start: 0.86, dur: 0.46, freq: 1174.66 },
    ];

    for (let i = 0; i < numSamples; i++) {
      const t = i / sampleRate;
      let sample = 0;

      for (const note of notes) {
        const localT = t - note.start;
        if (localT >= 0 && localT <= note.dur) {
          const attack = Math.min(1, localT / 0.015);
          const decay = Math.exp(-localT * 6.5);
          const env = attack * decay;
          // Fundamental + soft 2nd harmonic for crisp phone speaker clarity
          sample +=
            env *
            (0.65 * Math.sin(2 * Math.PI * note.freq * localT) +
              0.22 * Math.sin(2 * Math.PI * note.freq * 2 * localT));
        }
      }

      const clamped = Math.max(-0.95, Math.min(0.95, sample * 0.65));
      view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
    }

    const blob = new Blob([buffer], { type: 'audio/wav' });
    chimeBlobUrl = URL.createObjectURL(blob);
    return chimeBlobUrl;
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
      // Play 1-sample silent buffer to unlock iOS Safari Web Audio
      const silentBuf = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = silentBuf;
      src.connect(ctx.destination);
      src.start(0);
    }
  } catch {}

  try {
    const url = getChimeWavUrl();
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

function playWebAudioFallback(): void {
  const ctx = getSharedAudioContext();
  if (!ctx) return;

  const scheduleNotes = () => {
    const notes = [
      { delay: 0.0, freq: 587.33 },
      { delay: 0.14, freq: 880.0 },
      { delay: 0.28, freq: 1174.66 },
      { delay: 0.72, freq: 880.0 },
      { delay: 0.86, freq: 1174.66 },
    ];
    const startTime = ctx.currentTime + 0.02;

    notes.forEach(({ delay, freq }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, startTime + delay);

      gain.gain.setValueAtTime(0.001, startTime + delay);
      gain.gain.exponentialRampToValueAtTime(0.45, startTime + delay + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + delay + 0.4);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(startTime + delay);
      osc.stop(startTime + delay + 0.42);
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

export function playReminderChime(): void {
  if (typeof window === 'undefined') return;

  try {
    const url = getChimeWavUrl();
    if (url) {
      if (!sharedChimeAudio) {
        sharedChimeAudio = new Audio(url);
      }
      sharedChimeAudio.muted = false;
      sharedChimeAudio.volume = 1.0;
      sharedChimeAudio.currentTime = 0;
      const playPromise = sharedChimeAudio.play();
      if (playPromise) {
        playPromise.catch(() => {
          playWebAudioFallback();
        });
        return;
      }
    }
  } catch {
    // Fall back to Web Audio
  }

  playWebAudioFallback();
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
    playReminderChime();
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
          { action: 'taken', title: 'Прийнято' },
          { action: 'snooze_10', title: 'Через 10 хв' },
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
