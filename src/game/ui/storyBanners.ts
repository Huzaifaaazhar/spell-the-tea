import { create } from 'zustand';
import type { SpellCommandType } from '../spells/commands';

export type BannerKind = 'mission-start' | 'mission-complete' | 'spell' | 'relic' | 'rank' | 'discovery' | 'region';

export interface Banner {
  id: number;
  kind: BannerKind;
  kicker: string;
  title: string;
  body?: string;
  spell?: SpellCommandType;
  ms: number;
}

interface BannerState {
  current: Banner | null;
  queue: Banner[];
  push: (b: Omit<Banner, 'id' | 'ms'> & { ms?: number }) => void;
  next: () => void;
  clear: () => void;
}

let id = 0;
let timer = 0;

/** One story banner at a time (mission started, spell learned, relic found…), queued. */
export const useBanners = create<BannerState>((set, get) => ({
  current: null,
  queue: [],
  push: (b) => {
    const banner: Banner = { ms: 4200, ...b, id: ++id };
    if (get().current) set({ queue: [...get().queue, banner].slice(-6) });
    else {
      set({ current: banner });
      if (typeof window !== 'undefined') timer = window.setTimeout(() => get().next(), banner.ms);
    }
  },
  next: () => {
    window.clearTimeout(timer);
    const [n, ...rest] = get().queue;
    set({ current: n ?? null, queue: rest });
    if (n) timer = window.setTimeout(() => get().next(), n.ms);
  },
  clear: () => {
    window.clearTimeout(timer);
    set({ current: null, queue: [] });
  },
}));
