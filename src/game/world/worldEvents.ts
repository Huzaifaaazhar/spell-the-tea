/** Lightweight event channel between gameplay systems and world props. */
export type WorldEvent =
  | { type: 'interact'; propId: string }
  | { type: 'hit'; propId: string; strength: number }
  | { type: 'spellImpact'; position: [number, number, number]; color: string };

type Listener = (e: WorldEvent) => void;
const listeners = new Set<Listener>();

export const worldEvents = {
  emit(e: WorldEvent) {
    for (const fn of listeners) fn(e);
  },
  on(fn: Listener) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
};

/** World positions of things spells can hit (dummies etc.), registered by props. */
export const hittables = new Map<string, { position: [number, number, number]; radius: number; height: number }>();
