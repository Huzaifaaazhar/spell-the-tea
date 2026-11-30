import * as THREE from 'three';

/** Anything the player can use with E (lore objects, runes, seals…). */
export interface Interactable {
  id: string;
  region: string;
  position: THREE.Vector3;
  verb: string;
  label: string;
  /** Extra reach (big objects). */
  reach?: number;
  /** Only usable in astral form / only in the body. */
  astralOnly?: boolean;
  physicalOnly?: boolean;
  enabled?: () => boolean;
  onInteract: () => void;
}

const items = new Map<string, Interactable>();

export const Interactables = {
  add(i: Interactable) {
    items.set(i.id, i);
    return () => {
      if (items.get(i.id) === i) items.delete(i.id);
    };
  },
  all() {
    return [...items.values()];
  },
  get(id: string) {
    return items.get(id);
  },
};
