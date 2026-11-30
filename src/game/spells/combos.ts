import { useProgress } from '../state/progressStore';
import { useCombat } from '../combat/combatStore';
import { AudioManager } from '../audio/AudioManager';

export interface ComboDef {
  id: string;
  name: string;
  recipe: string;
  description: string;
}

/** Spell combinations. Discovered through play and recorded in the grimoire. */
export const COMBOS: ComboDef[] = [
  { id: 'aegis-bolt', name: 'Aegis Bolt', recipe: 'Eldritch Shield, then Energy Blast', description: 'A blast cast while (or just after) shielding carries the shield’s stored force: bigger, stronger, and it pierces a guardian’s shield. Each hit your shield absorbed adds power.' },
  { id: 'hurl', name: 'Hurl', recipe: 'Telekinesis, then throw', description: 'A thrown object strikes enemies with real weight and smashes fragile things.' },
  { id: 'shatter', name: 'Shatter', recipe: 'Crimson Bands, then Energy Blast', description: 'Blasting a bound enemy breaks the bands outward for two and a half times the damage and a burst that catches anything nearby.' },
  { id: 'looking-ring', name: 'Through the Looking Ring', recipe: 'Sling Ring Portal with Telekinesis', description: 'Carry or throw an object through a portal and it arrives on the other side, still moving.' },
  { id: 'unbroken', name: 'Unbroken', recipe: 'Time Manipulation on a broken structure', description: 'Rewind something that fell or shattered and it restores itself — bridges included.' },
];

export const combos = {
  discover(id: string) {
    const def = COMBOS.find((c) => c.id === id);
    if (!def) return;
    if (useProgress.getState().discoverCombo(id)) {
      useCombat.getState().notify({ kind: 'combo', title: `Combination discovered: ${def.name}`, body: def.recipe }, 5200);
      AudioManager.discovery();
    }
  },
  known(id: string) {
    return useProgress.getState().combos.includes(id);
  },
  /** Contextual hint, shown at most `times` times per player. */
  hint(id: string, title: string, body?: string, times = 2) {
    const seen = useProgress.getState().hintsSeen[id] ?? 0;
    if (seen >= times) return;
    useProgress.getState().seeHint(id);
    useCombat.getState().notify({ kind: 'hint', title, body }, 4600);
  },
};
