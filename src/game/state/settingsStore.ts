import { create } from 'zustand';
import { dbGet, dbSet } from '../save/db';
import { isTouchDevice } from '../input/touch';

export type QualityLevel = 'low' | 'medium' | 'high';

export interface Settings {
  mouseSensitivity: number; // multiplier, 0.2 – 3
  invertY: boolean;
  fov: number; // degrees
  headBob: boolean;
  gestureCasting: boolean; // use webcam gestures for spells
  mirrorHands: boolean; // drive in-game fingers from tracked fingers
  swapHandedness: boolean; // fix cameras that report mirrored frames
  showTrackingPreview: boolean;
  quality: QualityLevel;
  reduceEffects: boolean;
  masterVolume: number; // 0 – 1
  debugOverlay: boolean; // developer setting
  cameraDeviceId: string | null;
  /** Two-hand spell gestures; off = one-hand alternatives where available. */
  twoHandedSpells: boolean;
  /** Recognise gestures and show them without casting. */
  gesturePreview: boolean;
  cameraShake: boolean;
  /** Movement speed multiplier (accessibility). */
  moveSpeed: number;
  musicVolume: number;
  sfxVolume: number;
  ambienceVolume: number;
  voiceVolume: number;
  /** Global gesture sensitivity: <1 stricter, >1 more forgiving. */
  gestureSensitivity: number;
  /** Number keys / mouse buttons cast spells. */
  keyboardSpells: boolean;
  /** Skip story cinematics automatically after the first viewing. */
  skipSeenCinematics: boolean;
  /** Play story cinematics at all (off: they resolve instantly; the ending still plays). */
  cinematics: boolean;
  /** Subtitles and objective text size. */
  textScale: number;
  /** Hand-gesture camera: ask when play starts, turn it on automatically, or leave it off. */
  cameraChoice: 'ask' | 'on' | 'off';
}

export const DEFAULT_SETTINGS: Settings = {
  mouseSensitivity: 1,
  invertY: false,
  fov: 78,
  headBob: true,
  gestureCasting: false,
  mirrorHands: true,
  swapHandedness: false,
  showTrackingPreview: true,
  quality: 'high',
  reduceEffects: false,
  masterVolume: 0.7,
  debugOverlay: false,
  cameraDeviceId: null,
  twoHandedSpells: true,
  gesturePreview: false,
  cameraShake: true,
  moveSpeed: 1,
  musicVolume: 0.6,
  sfxVolume: 0.9,
  ambienceVolume: 0.7,
  voiceVolume: 0.8,
  gestureSensitivity: 1,
  keyboardSpells: true,
  skipSeenCinematics: false,
  cinematics: true,
  textScale: 1,
  cameraChoice: 'ask',
};

interface SettingsState extends Settings {
  loaded: boolean;
  set: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  reset: () => void;
  load: () => Promise<void>;
}

const KEY = 'settings';

function pickSettings(s: SettingsState): Settings {
  const out = {} as Settings;
  for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    (out as unknown as Record<string, unknown>)[k] = s[k];
  }
  return out;
}

export const useSettings = create<SettingsState>((set, get) => ({
  ...DEFAULT_SETTINGS,
  loaded: false,
  set: (key, value) => {
    set({ [key]: value } as Partial<SettingsState>);
    void dbSet(KEY, pickSettings(get()));
  },
  reset: () => {
    set({ ...DEFAULT_SETTINGS });
    void dbSet(KEY, DEFAULT_SETTINGS);
  },
  load: async () => {
    const stored = await dbGet<Partial<Settings>>(KEY);
    // First run on a phone or tablet: lighter graphics, and one-hand spell gestures
    // (the other hand is usually holding the device).
    const phone = !stored && isTouchDevice() ? { quality: 'low' as const, twoHandedSpells: false } : {};
    const merged = { ...DEFAULT_SETTINGS, ...phone, ...(stored ?? {}) };
    // Gesture casting needs an explicit opt-in each session so we never
    // trigger a camera prompt on load.
    set({ ...merged, gestureCasting: false, loaded: true });
  },
}));

/** Non-reactive accessor for hot loops (useFrame etc). */
export const getSettings = () => useSettings.getState();
