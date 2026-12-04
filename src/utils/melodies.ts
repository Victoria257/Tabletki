import { NotificationMelodyId } from '../types/medication';

export interface MelodyNote {
  start: number;
  dur: number;
  freq: number;
  decay?: number;
  harmonic2?: number;
  harmonic3?: number;
}

export interface MelodyDefinition {
  id: NotificationMelodyId;
  label: string;
  description: string;
  rawName: string; // Android res/raw filename without extension
  durationSec: number;
  notes: MelodyNote[];
}

export const REMINDER_MELODIES: MelodyDefinition[] = [
  {
    id: 'bell',
    label: "М'який дзвіночок",
    description: 'Теплий подвійний передзвін',
    rawName: 'melody_bell',
    durationSec: 1.3,
    notes: [
      { start: 0.0, dur: 0.34, freq: 587.33, decay: 6.0, harmonic2: 0.25 },
      { start: 0.14, dur: 0.34, freq: 880.0, decay: 6.0, harmonic2: 0.22 },
      { start: 0.28, dur: 0.42, freq: 1174.66, decay: 5.5, harmonic2: 0.2 },
      { start: 0.72, dur: 0.32, freq: 880.0, decay: 6.0, harmonic2: 0.22 },
      { start: 0.86, dur: 0.44, freq: 1174.66, decay: 5.2, harmonic2: 0.2 },
    ],
  },
  {
    id: 'marimba',
    label: 'Марімба',
    description: 'Спокійна дерев’яна мелодія',
    rawName: 'melody_marimba',
    durationSec: 1.05,
    notes: [
      { start: 0.0, dur: 0.26, freq: 523.25, decay: 11.0, harmonic2: 0.12, harmonic3: 0.18 },
      { start: 0.15, dur: 0.26, freq: 659.25, decay: 11.0, harmonic2: 0.12, harmonic3: 0.18 },
      { start: 0.3, dur: 0.26, freq: 783.99, decay: 10.5, harmonic2: 0.12, harmonic3: 0.18 },
      { start: 0.46, dur: 0.52, freq: 1046.5, decay: 7.5, harmonic2: 0.15, harmonic3: 0.12 },
    ],
  },
  {
    id: 'crystal',
    label: 'Кришталь',
    description: 'Дзвінкий прозорий перелив',
    rawName: 'melody_crystal',
    durationSec: 1.15,
    notes: [
      { start: 0.0, dur: 0.38, freq: 1318.51, decay: 6.5, harmonic2: 0.32 },
      { start: 0.16, dur: 0.38, freq: 987.77, decay: 6.5, harmonic2: 0.28 },
      { start: 0.32, dur: 0.42, freq: 1318.51, decay: 6.0, harmonic2: 0.3 },
      { start: 0.5, dur: 0.6, freq: 1661.22, decay: 5.0, harmonic2: 0.26 },
    ],
  },
  {
    id: 'morning',
    label: 'Ранкова нота',
    description: 'Ніжний висхідний акорд',
    rawName: 'melody_morning',
    durationSec: 1.25,
    notes: [
      { start: 0.0, dur: 0.5, freq: 698.46, decay: 4.5, harmonic2: 0.18 },
      { start: 0.16, dur: 0.5, freq: 880.0, decay: 4.5, harmonic2: 0.18 },
      { start: 0.32, dur: 0.52, freq: 1046.5, decay: 4.2, harmonic2: 0.18 },
      { start: 0.48, dur: 0.72, freq: 1396.91, decay: 3.8, harmonic2: 0.16 },
    ],
  },
  {
    id: 'alert',
    label: 'Чіткий сигнал',
    description: 'Виразний короткий подвійний тон',
    rawName: 'melody_alert',
    durationSec: 1.1,
    notes: [
      { start: 0.0, dur: 0.2, freq: 880.0, decay: 8.0, harmonic2: 0.35, harmonic3: 0.14 },
      { start: 0.16, dur: 0.24, freq: 1318.51, decay: 7.5, harmonic2: 0.32, harmonic3: 0.12 },
      { start: 0.52, dur: 0.2, freq: 880.0, decay: 8.0, harmonic2: 0.35, harmonic3: 0.14 },
      { start: 0.68, dur: 0.34, freq: 1318.51, decay: 6.5, harmonic2: 0.32, harmonic3: 0.12 },
    ],
  },
];

export const DEFAULT_MELODY_ID: NotificationMelodyId = 'bell';

export function isValidMelodyId(value: unknown): value is NotificationMelodyId {
  return REMINDER_MELODIES.some((m) => m.id === value);
}

export function getMelodyDefinition(id?: NotificationMelodyId): MelodyDefinition {
  return REMINDER_MELODIES.find((m) => m.id === id) || REMINDER_MELODIES[0];
}

export function synthesizeMelodyWavBuffer(melody: MelodyDefinition, sampleRate = 22050): ArrayBuffer {
  const numSamples = Math.floor(sampleRate * melody.durationSec);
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

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;

    for (const note of melody.notes) {
      const localT = t - note.start;
      if (localT >= 0 && localT <= note.dur) {
        const attack = Math.min(1, localT / 0.012);
        const release = localT > note.dur - 0.04 ? Math.max(0, (note.dur - localT) / 0.04) : 1;
        const decay = Math.exp(-localT * (note.decay ?? 6.5));
        const env = attack * decay * release;
        const h2 = note.harmonic2 ?? 0.22;
        const h3 = note.harmonic3 ?? 0;

        sample +=
          env *
          (0.68 * Math.sin(2 * Math.PI * note.freq * localT) +
            h2 * Math.sin(2 * Math.PI * note.freq * 2 * localT) +
            h3 * Math.sin(2 * Math.PI * note.freq * 3 * localT));
      }
    }

    const clamped = Math.max(-0.96, Math.min(0.96, sample * 0.78));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }

  return buffer;
}
