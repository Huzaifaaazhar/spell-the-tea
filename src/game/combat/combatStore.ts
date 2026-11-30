import { create } from 'zustand';

export interface BossInfo {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  phase: number;
  shielded: boolean;
}

export interface Notice {
  id: number;
  kind: 'combo' | 'mastery' | 'hint' | 'info';
  title: string;
  body?: string;
}

interface CombatState {
  hp: number;
  maxHp: number;
  lastHitAt: number;
  dead: boolean;
  boss: BossInfo | null;
  /** Encounter status line, e.g. "Wave 2 of 3". */
  encounter: string | null;
  enemiesAlive: number;
  notices: Notice[];
  setHp: (hp: number) => void;
  setBoss: (b: BossInfo | null) => void;
  setEncounter: (e: string | null, alive?: number) => void;
  notify: (n: Omit<Notice, 'id'>, ttlMs?: number) => void;
  dismiss: (id: number) => void;
  set: (p: Partial<CombatState>) => void;
}

let noticeId = 0;

/** Low-frequency combat state for the HUD (never written per frame). */
export const useCombat = create<CombatState>((set, get) => ({
  hp: 100,
  maxHp: 100,
  lastHitAt: -1e9,
  dead: false,
  boss: null,
  encounter: null,
  enemiesAlive: 0,
  notices: [],
  setHp: (hp) => set({ hp }),
  setBoss: (boss) => set({ boss }),
  setEncounter: (encounter, alive) => set({ encounter, enemiesAlive: alive ?? get().enemiesAlive }),
  notify: (n, ttlMs = 4200) => {
    const id = ++noticeId;
    // Avoid duplicate hint spam.
    if (get().notices.some((x) => x.title === n.title)) return;
    set({ notices: [...get().notices.slice(-3), { ...n, id }] });
    if (typeof window !== 'undefined') window.setTimeout(() => get().dismiss(id), ttlMs);
  },
  dismiss: (id) => set({ notices: get().notices.filter((x) => x.id !== id) }),
  set: (p) => set(p),
}));
