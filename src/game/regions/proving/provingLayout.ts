import * as THREE from 'three';
import { PROVING_ORIGIN } from '../regions';
import type { DynamicObjectDef } from '../../world/objects/defs';

/** Local → world (the Proving Grounds sit far from the Sanctum in the same physics world). */
export const P = (x: number, y: number, z: number) => new THREE.Vector3(PROVING_ORIGIN.x + x, PROVING_ORIGIN.y + y, PROVING_ORIGIN.z + z);
export const PA = (x: number, y: number, z: number): [number, number, number] => P(x, y, z).toArray() as [number, number, number];

/** Floating island platforms (top surface at y = 0). */
export interface IslandDef {
  id: string;
  center: [number, number];
  radius: number;
  depth: number;
}

export const ISLANDS: IslandDef[] = [
  { id: 'arrival', center: [0, 30], radius: 6, depth: 7 },
  { id: 'arena', center: [0, 0], radius: 16, depth: 12 },
  { id: 'alcove', center: [21, 4], radius: 3, depth: 4 },
  { id: 'ledge', center: [-25, -2], radius: 3, depth: 5 },
  { id: 'spirit', center: [-6.6, -19.5], radius: 2.4, depth: 3 },
  { id: 'dais', center: [0, -32], radius: 10, depth: 9 },
];

/** Straight walkways: [x0, z0, x1, z1] footprint, top at y = 0. */
export const WALKWAYS: { id: string; min: [number, number]; max: [number, number] }[] = [
  { id: 'to-alcove', min: [15.4, 2.6], max: [18.6, 5.4] },
  { id: 'to-gate', min: [-2, -22.6], max: [2, -15.5] },
  { id: 'to-spirit', min: [-4.4, -20.4], max: [-1.8, -18.6] },
];

export const PILLARS: [number, number][] = [
  [11.7, 6.75],
  [-11.7, 6.75],
  [11.7, -6.75],
  [-11.7, -6.75],
];

const MOVABLE = ['movable', 'telekinetic', 'portal', 'reversible'] as const;

export const PROVING_OBJECTS: DynamicObjectDef[] = [
  ...[
    [5, 6],
    [-5, 5],
    [7.5, -2.5],
    [-8, -1.5],
    [3, -9],
    [-3, 9.5],
  ].map(([x, z], i): DynamicObjectDef => ({ id: `pg-stone-${i}`, label: 'Floating stone', region: 'proving', shape: 'stone', position: PA(x, 0, z), kinds: [...MOVABLE], mass: 20 })),
  { id: 'pg-boulder', label: 'Rune boulder', region: 'proving', shape: 'boulder', position: PA(-6, 0, -7.5), kinds: [...MOVABLE], mass: 80 },
  { id: 'pg-crate-1', label: 'Old crate', region: 'proving', shape: 'crate', position: PA(8.6, 0, 9.4), kinds: [...MOVABLE, 'destructible'], mass: 18, health: 25 },
  { id: 'pg-crate-2', label: 'Old crate', region: 'proving', shape: 'crate', position: PA(9.5, 0, 9.0), kinds: [...MOVABLE, 'destructible'], mass: 18, health: 25 },
  { id: 'pg-crate-3', label: 'Old crate', region: 'proving', shape: 'crate', position: PA(-9.4, 0, 9.5), kinds: [...MOVABLE, 'destructible', 'hookable'], mass: 18, health: 25 },
  { id: 'pg-crystal-1', label: 'Void crystal', region: 'proving', shape: 'crystal', position: PA(-13, 0, 1.5), kinds: ['destructible', 'reversible'], fixed: true, health: 30, mass: 40 },
  { id: 'pg-crystal-2', label: 'Void crystal', region: 'proving', shape: 'crystal', position: PA(9.6, 0, -11), kinds: ['destructible', 'reversible'], fixed: true, health: 30, mass: 40 },
  { id: 'pg-wall', label: 'Cracked wall', region: 'proving', shape: 'wall', position: PA(17.4, 0, 4), rotationY: Math.PI / 2, size: [3.4, 3.2, 0.6], kinds: ['destructible', 'reversible', 'static'], fixed: true, health: 45, mass: 300 },
  { id: 'pg-prism', label: 'Light prism', region: 'proving', shape: 'prism', position: PA(-3.5, 0, 2.5), kinds: [...MOVABLE, 'mission', 'hookable'], mass: 10 },
  // The bridge: fixed planks that collapse once crossed; rewinding time restores them.
  ...Array.from({ length: 7 }, (_, i): DynamicObjectDef => ({
    id: `pg-plank-${i}`,
    label: 'Bridge stone',
    region: 'proving',
    shape: 'plank',
    position: PA(0, -0.24, 23.38 - i * 1.24),
    size: [3.2, 0.24, 1.22],
    kinds: ['reversible', 'portal'],
    fixed: true,
    lockHome: true,
    mass: 60,
  })),
];

/** Enemy spawn points for the trial (local coords). */
export const TRIAL_WAVES = [
  { spawns: [{ archetype: 'ravager' as const, at: [9, 0, -9] }, { archetype: 'ravager' as const, at: [-9, 0, -9] }, { archetype: 'ravager' as const, at: [0, 0, -12] }] },
  { spawns: [{ archetype: 'zealot' as const, at: [12, 0, 0] }, { archetype: 'zealot' as const, at: [-12, 0, 0] }, { archetype: 'ravager' as const, at: [6, 0, -11] }, { archetype: 'ravager' as const, at: [-6, 0, -11] }] },
  { spawns: [{ archetype: 'zealot' as const, at: [0, 0, -13] }, { archetype: 'ravager' as const, at: [11, 0, -5] }, { archetype: 'ravager' as const, at: [-11, 0, -5] }, { archetype: 'ravager' as const, at: [0, 0, 12] }] },
];

export const BEAM = { from: P(-10.7, 0.62, -6.75), dir: new THREE.Vector3(1, 0, 0), length: 22 };
export const RECEPTOR = P(5.5, 0.95, -14.2);
