import { create } from 'zustand';
import { useCombat } from '../../combat/combatStore';
import { AudioManager } from '../../audio/AudioManager';

export type RuneId = 'ember' | 'tide' | 'prism';

export const RUNE_NAMES: Record<RuneId, string> = {
  ember: 'Rune of Embers',
  tide: 'Rune of the Far Ledge',
  prism: 'Rune of Light',
};

interface MechanismState {
  runes: Record<RuneId, boolean>;
  seal: boolean;
  gateOpen: boolean;
  platformActive: boolean;
  bridgeCollapsed: boolean;
  bridgeRestored: boolean;
  activateRune: (id: RuneId) => void;
  dispelSeal: () => void;
  setPlatform: (v: boolean) => void;
  set: (p: Partial<MechanismState>) => void;
  reset: () => void;
}

const initial = { runes: { ember: false, tide: false, prism: false }, seal: false, gateOpen: false, platformActive: false, bridgeCollapsed: false, bridgeRestored: false };

/** Puzzle state for the Proving Grounds (runes, astral seal, gate, platform, bridge). */
export const useMechanisms = create<MechanismState>((set, get) => {
  const checkGate = () => {
    const s = get();
    const all = Object.values(s.runes).every(Boolean) && s.seal;
    if (all && !s.gateOpen) {
      set({ gateOpen: true });
      AudioManager.mechanism('gate');
      useCombat.getState().notify({ kind: 'info', title: 'The sealed gate opens', body: 'Something vast stirs on the far dais.' }, 5000);
    }
  };
  const progressLine = () => {
    const s = get();
    const n = Object.values(s.runes).filter(Boolean).length + (s.seal ? 1 : 0);
    return `${n} of 4 seals broken`;
  };
  return {
    ...initial,
    activateRune: (id) => {
      if (get().runes[id]) return;
      set({ runes: { ...get().runes, [id]: true } });
      AudioManager.mechanism('rune');
      useCombat.getState().notify({ kind: 'info', title: `${RUNE_NAMES[id]} awakens`, body: progressLine() }, 3800);
      checkGate();
    },
    dispelSeal: () => {
      if (get().seal) return;
      set({ seal: true });
      AudioManager.mechanism('seal');
      useCombat.getState().notify({ kind: 'info', title: 'The astral seal dissolves', body: progressLine() }, 3800);
      checkGate();
    },
    setPlatform: (v) => {
      if (get().platformActive === v) return;
      set({ platformActive: v });
      AudioManager.mechanism('platform');
    },
    set: (p) => set(p),
    reset: () => set({ ...initial, runes: { ...initial.runes } }),
  };
});
