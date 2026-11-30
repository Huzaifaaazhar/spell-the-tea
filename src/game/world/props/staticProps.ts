import * as THREE from 'three';
import type { PropDef, PropType } from '../../../data/sanctumLayout';
import { PartBuilder, geo, mat4 } from '../batching';

/**
 * Static (non-animated) prop geometry. Each builder models a prop in its
 * local frame using the footprint dimensions from the layout, so visuals
 * and colliders match. Results are merged per material.
 */
type Builder = (b: PartBuilder, p: PropDef) => void;

const urnProfile: [number, number][] = [
  [0, 0], [0.2, 0], [0.22, 0.06], [0.14, 0.12], [0.3, 0.35], [0.34, 0.55], [0.24, 0.78], [0.16, 0.84], [0.2, 0.9], [0, 0.9],
];
const columnBase: [number, number][] = [[0, 0], [0.62, 0], [0.62, 0.22], [0.52, 0.3], [0.56, 0.38], [0.46, 0.46], [0, 0.46]];
const candleStick: [number, number][] = [[0, 0], [0.22, 0], [0.24, 0.05], [0.08, 0.12], [0.05, 0.5], [0.08, 0.55], [0.04, 0.6], [0.04, 1.55], [0.12, 1.6], [0, 1.6]];

const builders: Partial<Record<PropType, Builder>> = {
  column: (b) => {
    const h = 11;
    b.add(geo.lathe('colbase', columnBase, 24), 'stoneLight');
    b.cyl(0.42, 0.46, h - 1.1, 'stoneLight', [0, 0.46 + (h - 1.1) / 2, 0], 20);
    // Fluting rings & gilded bands
    b.add(geo.torus(0.45, 0.04, 28), 'gold', mat4([0, 1.4, 0], [Math.PI / 2, 0, 0]));
    b.add(geo.torus(0.43, 0.04, 28), 'gold', mat4([0, h - 1.4, 0], [Math.PI / 2, 0, 0]));
    b.add(geo.lathe('colcap', [[0, 0], [0.44, 0], [0.6, 0.3], [0.72, 0.45], [0.72, 0.64], [0, 0.64]], 24), 'stoneLight', mat4([0, h - 0.64, 0]));
  },
  bookshelf: (b) => {
    const W = 2.4, Ht = 4.2, D = 0.54;
    b.box([W, Ht, 0.04], 'darkWood', [0, Ht / 2, -D / 2 + 0.02]);
    b.box([0.08, Ht, D], 'darkWood', [-W / 2 + 0.04, Ht / 2, 0]);
    b.box([0.08, Ht, D], 'darkWood', [W / 2 - 0.04, Ht / 2, 0]);
    for (let i = 0; i <= 7; i++) b.box([W - 0.08, 0.05, D - 0.04], 'darkWood', [0, 0.12 + i * 0.57, 0]);
    b.box([W + 0.1, 0.16, D + 0.08], 'darkWood', [0, Ht - 0.08, 0.02]);
    b.box([W + 0.12, 0.04, D + 0.1], 'gold', [0, Ht - 0.17, 0.02]);
    b.box([W, 0.12, D], 'trimDark', [0, 0.06, 0]);
  },
  readingTable: (b) => {
    b.box([3.2, 0.08, 1.2], 'darkWood', [0, 0.78, 0]);
    b.box([3.24, 0.03, 1.24], 'gold', [0, 0.735, 0]);
    for (const x of [-1.4, 1.4]) for (const z of [-0.45, 0.45]) b.box([0.1, 0.74, 0.1], 'darkWood', [x, 0.37, z]);
    b.box([2.9, 0.06, 0.06], 'darkWood', [0, 0.2, 0]);
    // Books & candle on top
    b.box([0.32, 0.06, 0.24], 'wine', [-0.8, 0.85, 0.1], [0, 0.3, 0]);
    b.box([0.3, 0.05, 0.22], 'navy', [-0.78, 0.9, 0.12], [0, -0.1, 0]);
    b.box([0.42, 0.012, 0.3], 'parchment', [0.4, 0.825, -0.1], [0, 0.2, 0]);
    b.cyl(0.03, 0.035, 0.18, 'wax', [1.1, 0.91, 0.2], 10);
    b.cyl(0.07, 0.07, 0.02, 'brass', [1.1, 0.83, 0.2], 12);
    b.flame([1.1, 1.04, 0.2]);
  },
  chair: (b) => {
    b.box([0.5, 0.06, 0.5], 'darkWood', [0, 0.46, 0]);
    b.box([0.46, 0.05, 0.46], 'wine', [0, 0.5, 0]);
    for (const x of [-0.21, 0.21]) for (const z of [-0.21, 0.21]) b.box([0.05, 0.46, 0.05], 'darkWood', [x, 0.23, z]);
    b.box([0.5, 0.55, 0.05], 'darkWood', [0, 0.78, -0.23]);
    b.box([0.4, 0.4, 0.02], 'wine', [0, 0.78, -0.2]);
  },
  lectern: (b) => {
    b.add(geo.lathe('lecternBase', [[0, 0], [0.3, 0], [0.3, 0.06], [0.08, 0.12], [0.06, 0.95], [0, 0.95]], 16), 'darkWood');
    b.box([0.62, 0.05, 0.5], 'darkWood', [0, 1.05, 0], [-0.4, 0, 0]);
    b.box([0.66, 0.02, 0.54], 'gold', [0, 1.025, 0], [-0.4, 0, 0]);
    // Open book
    b.box([0.26, 0.03, 0.36], 'parchment', [-0.135, 1.1, 0.01], [-0.4, 0, 0.08]);
    b.box([0.26, 0.03, 0.36], 'parchment', [0.135, 1.1, 0.01], [-0.4, 0, -0.08]);
    b.box([0.56, 0.02, 0.38], 'leather', [0, 1.08, 0.01], [-0.4, 0, 0]);
  },
  weaponRack: (b) => {
    b.box([2.2, 0.08, 0.4], 'darkWood', [0, 0.04, 0]);
    for (const x of [-1.05, 1.05]) b.box([0.08, 2, 0.12], 'darkWood', [x, 1, -0.1]);
    b.box([2.2, 0.08, 0.12], 'darkWood', [0, 1.9, -0.1]);
    b.box([2.2, 0.06, 0.25], 'darkWood', [0, 0.9, 0.02]);
    for (let i = 0; i < 6; i++) {
      const x = -0.8 + i * 0.32;
      b.cyl(0.025, 0.025, 1.85, i % 2 ? 'lightWood' : 'wood', [x, 0.98, 0.02], 8, [0.1, 0, 0]);
      b.cyl(0.035, 0.035, 0.08, 'brass', [x, 1.8, 0.0], 8);
    }
  },
  relicCase: (b) => {
    b.box([1.1, 0.9, 1.1], 'stoneLight', [0, 0.45, 0]);
    b.box([1.18, 0.08, 1.18], 'gold', [0, 0.92, 0]);
    b.box([1.18, 0.08, 1.18], 'gold', [0, 0.04, 0]);
    // Glass case with gold edges
    b.add(geo.box(1, 1.3, 1), 'glass', mat4([0, 1.61, 0]), false);
    for (const x of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) b.box([0.04, 1.3, 0.04], 'gold', [x, 1.61, z]);
    b.box([1.06, 0.06, 1.06], 'gold', [0, 2.28, 0]);
    b.cyl(0.18, 0.24, 0.12, 'gold', [0, 1.02, 0], 20);
  },
  cloakStand: (b) => {
    b.box([1.2, 0.1, 0.9], 'stoneLight', [0, 0.05, 0]);
    b.box([1.24, 0.04, 0.94], 'gold', [0, 0.11, 0]);
    b.cyl(0.04, 0.05, 1.9, 'darkWood', [0, 1.05, 0], 10);
    b.box([0.7, 0.05, 0.05], 'darkWood', [0, 1.95, 0]);
  },
  obelisk: (b) => {
    b.box([1, 0.3, 1], 'surface:darkStone', [0, 0.15, 0]);
    b.cyl(0.32, 0.46, 3.1, 'surface:darkStone', [0, 1.85, 0], 4, [0, Math.PI / 4, 0]);
    b.cyl(0, 0.32, 0.5, 'gold', [0, 3.65, 0], 4, [0, Math.PI / 4, 0]);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      b.add(geo.box(0.05, 1.9, 0.02), 'rune', mat4([Math.sin(a) * 0.33, 1.9, Math.cos(a) * 0.33], [0, a, -0.04]), false);
    }
  },
  dais: (b) => {
    b.cyl(5, 5.05, 0.15, 'surface:darkStone', [0, 0.075, 0], 64);
    b.cyl(4, 4.05, 0.15, 'surface:darkStone', [0, 0.225, 0], 64);
    b.add(geo.torus(5.02, 0.035, 96), 'gold', mat4([0, 0.15, 0], [Math.PI / 2, 0, 0]), false);
    b.add(geo.torus(4.02, 0.035, 96), 'gold', mat4([0, 0.3, 0], [Math.PI / 2, 0, 0]), false);
  },
  bench: (b) => {
    b.box([2, 0.08, 0.6], 'darkWood', [0, 0.46, 0]);
    b.box([1.9, 0.07, 0.52], 'wine', [0, 0.53, 0]);
    for (const x of [-0.9, 0.9]) b.box([0.12, 0.42, 0.5], 'darkWood', [x, 0.21, 0]);
    b.box([2.02, 0.03, 0.62], 'gold', [0, 0.42, 0]);
  },
  urn: (b) => {
    b.add(geo.lathe('urn', urnProfile, 24), 'brass');
    b.add(geo.torus(0.33, 0.02, 24), 'gold', mat4([0, 0.55, 0], [Math.PI / 2, 0, 0]));
  },
  candelabra: (b) => {
    b.add(geo.lathe('candlestick', candleStick, 16), 'brass');
    for (const a of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
      const x = Math.cos(a) * 0.2;
      const z = Math.sin(a) * 0.2;
      b.box([0.42, 0.03, 0.03], 'brass', [x / 2, 1.5, z / 2], [0, -a, 0]);
      b.cyl(0.03, 0.03, 0.2, 'wax', [x, 1.65, z], 8);
      b.flame([x, 1.8, z]);
    }
    b.cyl(0.03, 0.03, 0.25, 'wax', [0, 1.72, 0], 8);
    b.flame([0, 1.9, 0]);
  },
  frontDoor: (b) => {
    // Double doors set into the wall, facing into the foyer.
    for (const s of [-1, 1]) {
      b.box([1.35, 3.8, 0.12], 'darkWood', [s * 0.69, 1.9, 0]);
      for (const y of [0.9, 2.6]) b.box([1.05, 1.2, 0.04], 'wood', [s * 0.69, y, 0.07]);
      b.add(geo.torus(0.09, 0.015, 20), 'brass', mat4([s * 0.18, 1.5, 0.1]));
    }
    b.box([3.1, 0.25, 0.3], 'stoneLight', [0, 3.92, 0]);
    for (const s of [-1, 1]) b.box([0.25, 4, 0.3], 'stoneLight', [s * 1.52, 2, 0]);
    b.add(geo.torus(0.45, 0.04, 40), 'gold', mat4([0, 4.6, 0.02]));
    b.add(geo.torus(0.22, 0.03, 32), 'rune', mat4([0, 4.6, 0.04]), false);
  },
  tablet: (b) => {
    b.box([1.2, 0.2, 0.4], 'surface:darkStone', [0, 0.1, 0]);
    b.box([1.0, 1.6, 0.18], 'surface:darkStone', [0, 1.0, 0], [-0.08, 0, 0]);
    for (let i = 0; i < 5; i++) b.add(geo.torus(0.07, 0.012, 20), 'rune', mat4([-0.3 + (i % 3) * 0.3, 1.45 - Math.floor(i / 3) * 0.45, 0.1], [-0.08, 0, 0]), false);
    b.add(geo.box(0.7, 0.015, 0.01), 'rune', mat4([0, 0.6, 0.1], [-0.08, 0, 0]), false);
  },
  cushion: (b) => {
    b.cyl(0.32, 0.34, 0.14, 'cushion', [0, 0.07, 0], 20);
    b.add(geo.torus(0.33, 0.02, 24), 'gold', mat4([0, 0.07, 0], [Math.PI / 2, 0, 0]));
  },
  gong: (b) => {
    for (const x of [-0.8, 0.8]) b.box([0.12, 2.1, 0.16], 'darkWood', [x, 1.05, 0]);
    b.box([1.9, 0.14, 0.18], 'darkWood', [0, 2.12, 0]);
    b.box([1.9, 0.1, 0.4], 'darkWood', [0, 0.05, 0]);
    b.cyl(0.6, 0.6, 0.04, 'brass', [0, 1.15, 0.05], 40, [Math.PI / 2, 0, 0]);
    b.add(geo.torus(0.6, 0.035, 48), 'gold', mat4([0, 1.15, 0.05]));
    b.add(geo.torus(0.18, 0.02, 32), 'gold', mat4([0, 1.15, 0.08]));
  },
  rug: (b, p) => {
    const [w, d] = p.size ?? [2, 3];
    b.add(geo.plane(w, d), `rug:${p.variant ?? 0}`, mat4([0, 0.012, 0], [-Math.PI / 2, 0, 0]), false);
  },
  banner: (b, p) => {
    const v = p.variant ?? 0;
    const cloth = v === 1 ? 'navy' : 'wine';
    b.cyl(0.04, 0.04, 1.9, 'gold', [0, 2.05, 0.08], 8, [0, 0, Math.PI / 2]);
    b.add(geo.box(1.6, 3.8, 0.03), cloth, mat4([0, 0.1, 0.06]), false);
    b.add(geo.box(1.4, 3.6, 0.01), 'trimDark', mat4([0, 0.15, 0.075]), false);
    b.add(geo.torus(0.45, 0.04, 40), 'gold', mat4([0, 0.6, 0.09]), false);
    b.add(geo.torus(0.25, 0.025, 32), 'gold', mat4([0, 0.6, 0.09]), false);
    b.add(geo.box(0.05, 1.6, 0.01), 'gold', mat4([0, -0.9, 0.085]), false);
  },
  stainedGlass: (b, p) => {
    b.add(geo.plane(2, 4), `stained:${p.variant ?? 0}`, mat4([0, 0, 0.02]), false);
    b.box([2.2, 0.16, 0.12], 'surface:darkStone', [0, -2.05, 0.04]);
  },
  ladder: (b) => {
    // Leaning against the shelf behind it (local -z).
    const lean = 0.18;
    for (const x of [-0.25, 0.25]) b.box([0.06, 4.1, 0.06], 'lightWood', [x, 2.03, -0.1], [-lean, 0, 0]);
    for (let i = 0; i < 12; i++) {
      const y = 0.3 + i * 0.32;
      b.box([0.5, 0.04, 0.04], 'lightWood', [0, y, -0.1 - Math.sin(lean) * (y - 2.03)]);
    }
  },
  chandelier: (b, p) => {
    const big = p.variant === 1;
    const R = big ? 2.2 : 1.1;
    const chain = big ? 3.2 : 1.2;
    b.cyl(0.03, 0.03, chain, 'iron', [0, chain / 2 + 0.2, 0], 6);
    b.add(geo.torus(R, big ? 0.07 : 0.045, 48), 'brass', mat4([0, 0, 0], [Math.PI / 2, 0, 0]));
    b.add(geo.torus(R * 0.55, 0.04, 32), 'gold', mat4([0, 0.35, 0], [Math.PI / 2, 0, 0]));
    b.add(geo.sphere(big ? 0.28 : 0.16, 16), 'gold', mat4([0, 0.2, 0]));
    const n = big ? 16 : 8;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const x = Math.cos(a) * R;
      const z = Math.sin(a) * R;
      b.cyl(0.035, 0.035, 0.16, 'wax', [x, 0.1, z], 8);
      b.flame([x, 0.24, z]);
      b.box([0.02, 0.02, R], 'brass', [x / 2, 0.15, z / 2], [0, -a + Math.PI / 2, 0]);
    }
  },
  mat: (b) => {
    b.cyl(3.6, 3.6, 0.03, 'surface:panel', [0, 0.015, 0], 64);
    b.add(geo.torus(3.6, 0.04, 96), 'gold', mat4([0, 0.03, 0], [Math.PI / 2, 0, 0]), false);
    b.add(geo.plane(6.8, 6.8), 'seal', mat4([0, 0.035, 0], [-Math.PI / 2, 0, 0]), false);
  },
  globe: (b) => {
    b.add(geo.lathe('globeBase', [[0, 0], [0.4, 0], [0.42, 0.06], [0.1, 0.15], [0.06, 0.7], [0, 0.7]], 16), 'darkWood');
    b.add(geo.torus(0.42, 0.025, 40), 'brass', mat4([0, 1.0, 0], [0, Math.PI / 2, 0.4]));
    b.add(geo.sphere(0.36, 24), 'navy', mat4([0, 1.0, 0]));
    b.add(geo.torus(0.37, 0.012, 40), 'gold', mat4([0, 1.0, 0], [Math.PI / 2, 0, 0]));
  },
  sconce: (b) => {
    b.box([0.16, 0.36, 0.06], 'brass', [0, 0, 0.03]);
    b.box([0.04, 0.04, 0.24], 'brass', [0, -0.05, 0.14]);
    b.cyl(0.07, 0.04, 0.06, 'brass', [0, -0.02, 0.26], 12);
    b.cyl(0.03, 0.03, 0.16, 'wax', [0, 0.08, 0.26], 8);
    b.flame([0, 0.22, 0.26]);
  },
  painting: (b, p) => {
    b.box([1.3, 1.6, 0.06], 'gold', [0, 0, 0.03]);
    b.add(geo.plane(1.1, 1.38), `painting:${p.variant ?? 0}`, mat4([0, 0, 0.065]), false);
  },
};

export interface StaticPropResult {
  builder: PartBuilder;
}

/** Builds the static geometry for one prop into a builder (in world space). */
export function buildStaticProp(p: PropDef, b?: PartBuilder): PartBuilder {
  const origin = mat4(p.pos, [0, p.rotY ?? 0, 0]);
  const builder = b ?? new PartBuilder(origin);
  const fn = builders[p.type];
  if (fn) {
    const local = new PartBuilder(origin);
    fn(local, p);
    builder.parts.push(...local.parts);
    builder.flames.push(...local.flames);
  }
  return builder;
}

export const ANIMATED_PROP_TYPES: PropType[] = ['orrery', 'floatingBooks', 'portalRing', 'trainingDummy'];

export function propHasStatic(type: PropType) {
  return !!builders[type];
}

export { THREE };
