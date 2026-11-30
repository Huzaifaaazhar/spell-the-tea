import type { ObjectKind } from './registry';

export type ObjectShape = 'stone' | 'boulder' | 'crate' | 'chair' | 'crystal' | 'plank' | 'prism' | 'urn' | 'wall' | 'orb' | 'book' | 'shard' | 'debris' | 'car';

/** Data definition for an interactive physics object. */
export interface DynamicObjectDef {
  id: string;
  label: string;
  region: string;
  shape: ObjectShape;
  position: [number, number, number];
  rotationY?: number;
  kinds: ObjectKind[];
  mass?: number;
  health?: number;
  /** Starts as a fixed body (bridge planks, walls) until released or destroyed. */
  fixed?: boolean;
  /** Box size override (walls, planks). */
  size?: [number, number, number];
  /** After a rewind that brings it home, lock it fixed again (restored structures). */
  lockHome?: boolean;
}

/** Collider half-extents / radius per shape (visuals are modelled to match). */
export function shapeExtents(def: DynamicObjectDef): { kind: 'box'; half: [number, number, number] } | { kind: 'ball'; r: number } {
  if (def.size) return { kind: 'box', half: [def.size[0] / 2, def.size[1] / 2, def.size[2] / 2] };
  switch (def.shape) {
    case 'stone':
      return { kind: 'ball', r: 0.28 };
    case 'boulder':
      return { kind: 'ball', r: 0.55 };
    case 'orb':
      return { kind: 'ball', r: 0.22 };
    case 'crate':
      return { kind: 'box', half: [0.36, 0.36, 0.36] };
    case 'chair':
      return { kind: 'box', half: [0.27, 0.5, 0.27] };
    case 'crystal':
      return { kind: 'box', half: [0.45, 0.8, 0.45] };
    case 'plank':
      return { kind: 'box', half: [1.6, 0.12, 0.62] };
    case 'prism':
      return { kind: 'box', half: [0.3, 0.42, 0.3] };
    case 'urn':
      return { kind: 'box', half: [0.25, 0.4, 0.25] };
    case 'wall':
      return { kind: 'box', half: [2, 1.6, 0.3] };
    case 'book':
      return { kind: 'box', half: [0.22, 0.06, 0.3] };
    case 'shard':
      return { kind: 'box', half: [0.22, 0.4, 0.22] };
    case 'debris':
      return { kind: 'box', half: [1.3, 0.55, 0.9] };
    case 'car':
      return { kind: 'box', half: [0.95, 0.7, 2.1] };
  }
}

export function boundingRadius(def: DynamicObjectDef) {
  const e = shapeExtents(def);
  return e.kind === 'ball' ? e.r : Math.hypot(...e.half);
}
