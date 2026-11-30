import { create } from 'zustand';
import * as THREE from 'three';
import { getGame } from '../state/gameStore';
import { useSettings } from '../state/settingsStore';

export interface Shot {
  from: THREE.Vector3;
  to: THREE.Vector3;
  lookFrom: THREE.Vector3;
  lookTo: THREE.Vector3;
  fov?: number;
  /** Seconds. */
  dur: number;
  /** Cut into this shot instead of blending from the previous one. */
  cut?: boolean;
}

export type CardStyle = 'chapter' | 'region' | 'boss' | 'discovery' | 'ending' | 'credits';

export interface Card {
  at: number;
  dur: number;
  style: CardStyle;
  kicker?: string;
  title: string;
  sub?: string;
}

export interface Line {
  at: number;
  dur: number;
  speaker?: string;
  text: string;
}

export interface Cinematic {
  id: string;
  shots: Shot[];
  cards?: Card[];
  lines?: Line[];
  calls?: { at: number; fn: () => void }[];
  /** Run when the cinematic ends or is skipped. */
  onEnd?: () => void;
  /** Fade from / to black at the ends. */
  fadeIn?: boolean;
  fadeOut?: boolean;
  /** Ignore the "skip cinematics" setting (the ending). */
  essential?: boolean;
}

interface CinematicState {
  current: Cinematic | null;
  startedAt: number;
  queue: Cinematic[];
  /** Cinematics already seen (so repeats can be skipped automatically). */
  seen: string[];
  play: (c: Cinematic, opts?: { once?: boolean }) => void;
  skip: () => void;
  finish: () => void;
  clear: () => void;
}

export const cinematicDuration = (c: Cinematic) => c.shots.reduce((s, x) => s + x.dur, 0);

export const useCinematic = create<CinematicState>((set, get) => ({
  current: null,
  startedAt: 0,
  queue: [],
  seen: [],
  play: (c, opts) => {
    if (opts?.once && get().seen.includes(c.id)) return;
    if (!useSettings.getState().cinematics && !c.essential) {
      // Cinematics switched off: apply what the scene does, without showing it.
      for (const call of c.calls ?? []) call.fn();
      c.onEnd?.();
      return;
    }
    if (get().current) {
      set({ queue: [...get().queue, c] });
      return;
    }
    set({ current: c, startedAt: performance.now(), seen: get().seen.includes(c.id) ? get().seen : [...get().seen, c.id] });
    getGame().setStory('cinematic');
  },
  skip: () => {
    const c = get().current;
    if (!c) return;
    // Run every call that had not fired yet, so skipping never breaks the story.
    const t = (performance.now() - get().startedAt) / 1000;
    for (const call of c.calls ?? []) if (call.at > t) call.fn();
    get().finish();
  },
  finish: () => {
    const c = get().current;
    set({ current: null });
    c?.onEnd?.();
    const [next, ...rest] = get().queue;
    if (next) {
      set({ queue: rest });
      get().play(next);
    } else if (getGame().story === 'cinematic') getGame().setStory(null);
  },
  clear: () => {
    set({ current: null, queue: [] });
    if (getGame().story === 'cinematic') getGame().setStory(null);
  },
}));
