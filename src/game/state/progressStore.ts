import { create } from 'zustand';
import { dbGet, dbSet } from '../save/db';
import { SPELL_COMMANDS, type SpellCommandType } from '../spells/commands';

/** XP needed for mastery levels 1..5. */
export const MASTERY_THRESHOLDS = [0, 30, 90, 200, 380];

export function masteryLevel(xp: number) {
  let lvl = 1;
  for (let i = 0; i < MASTERY_THRESHOLDS.length; i++) if (xp >= MASTERY_THRESHOLDS[i]) lvl = i + 1;
  return lvl;
}

export function masteryProgress(xp: number) {
  const lvl = masteryLevel(xp);
  if (lvl >= MASTERY_THRESHOLDS.length) return 1;
  const a = MASTERY_THRESHOLDS[lvl - 1];
  const b = MASTERY_THRESHOLDS[lvl];
  return (xp - a) / (b - a);
}

interface ProgressState {
  xp: Record<SpellCommandType, number>;
  combos: string[];
  /** Hints already shown (so they fade out once learned). */
  hintsSeen: Record<string, number>;
  award: (type: SpellCommandType, amount: number) => number | null;
  discoverCombo: (id: string) => boolean;
  seeHint: (id: string) => number;
  load: () => Promise<void>;
  reset: () => void;
}

const KEY = 'progress';
const emptyXp = () => Object.fromEntries(SPELL_COMMANDS.map((t) => [t, 0])) as Record<SpellCommandType, number>;

export const useProgress = create<ProgressState>((set, get) => {
  const persist = () => {
    const { xp, combos, hintsSeen } = get();
    void dbSet(KEY, { xp, combos, hintsSeen });
  };
  return {
    xp: emptyXp(),
    combos: [],
    hintsSeen: {},
    /** Returns the new level if the award crossed a level boundary. */
    award: (type, amount) => {
      const before = get().xp[type] ?? 0;
      const after = before + amount;
      set({ xp: { ...get().xp, [type]: after } });
      persist();
      const l0 = masteryLevel(before);
      const l1 = masteryLevel(after);
      return l1 > l0 ? l1 : null;
    },
    discoverCombo: (id) => {
      if (get().combos.includes(id)) return false;
      set({ combos: [...get().combos, id] });
      persist();
      return true;
    },
    seeHint: (id) => {
      const n = (get().hintsSeen[id] ?? 0) + 1;
      set({ hintsSeen: { ...get().hintsSeen, [id]: n } });
      persist();
      return n;
    },
    load: async () => {
      const d = await dbGet<{ xp: Record<SpellCommandType, number>; combos: string[]; hintsSeen: Record<string, number> }>(KEY);
      if (d) set({ xp: { ...emptyXp(), ...d.xp }, combos: d.combos ?? [], hintsSeen: d.hintsSeen ?? {} });
    },
    reset: () => {
      set({ xp: emptyXp(), combos: [], hintsSeen: {} });
      persist();
    },
  };
});
