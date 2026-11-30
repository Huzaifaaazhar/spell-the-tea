import { ROOMS } from '../../data/sanctumLayout';
import { REGION_INFO, type RegionId } from '../regions/regions';
import { ISLANDS, WALKWAYS } from '../regions/proving/provingLayout';
import { STREETS, PLAZA, generateBuildings, roadOf } from '../regions/newyork/nyLayout';

export interface MapShape {
  kind: 'rect' | 'circle';
  cls: string;
  x: number;
  z: number;
  w?: number;
  d?: number;
  r?: number;
}
export interface MapLabel {
  x: number;
  z: number;
  text: string;
  size?: number;
}
export interface RegionMap {
  bounds: { x0: number; x1: number; z0: number; z1: number };
  shapes: MapShape[];
  labels: MapLabel[];
}

const rect = (cls: string, x0: number, x1: number, z0: number, z1: number): MapShape => ({ kind: 'rect', cls, x: x0, z: z0, w: x1 - x0, d: z1 - z0 });
const circle = (cls: string, x: number, z: number, r: number): MapShape => ({ kind: 'circle', cls, x, z, r });

let cache: Partial<Record<RegionId, RegionMap>> = {};

/** Schematic maps in each region's local coordinates (built from the same layout data as the world). */
export function regionMap(id: RegionId, opts: { archive?: boolean } = {}): RegionMap {
  const key = `${id}${opts.archive ? '+a' : ''}` as RegionId;
  if (cache[key]) return cache[key]!;
  let m: RegionMap;
  switch (id) {
    case 'sanctum':
      m = {
        bounds: { x0: -32, x1: 32, z0: -42, z1: 32 },
        // The hidden archive stays off the map until it is found; the relics hall is upstairs.
        shapes: ROOMS.filter((r) => r.id !== 'archive' || opts.archive).map((r) => rect(r.id === 'relics' ? 'room upper' : r.id === 'archive' ? 'room secret' : 'room', r.min[0], r.max[0], r.min[2], r.max[2])),
        labels: ROOMS.filter((r) => r.id !== 'relics' && r.id !== 'archive' && r.id !== 'corridor')
          .map((r): MapLabel => ({ x: (r.min[0] + r.max[0]) / 2, z: (r.min[2] + r.max[2]) / 2, text: r.name.replace('Library of the Ancients', 'Library') }))
          .concat(opts.archive ? [{ x: -5.1, z: -14, text: 'Archive', size: 0.7 }] : []),
      };
      break;
    case 'newyork':
      m = {
        bounds: { x0: -120, x1: 120, z0: -60, z1: 160 },
        shapes: [...STREETS.map((s) => { const r = roadOf(s); return rect('road', r.x0, r.x1, r.z0, r.z1); }), rect('park', PLAZA.x0, PLAZA.x1, PLAZA.z0, PLAZA.z1), ...generateBuildings().map((b) => rect(b.id === 'diner' ? 'building key' : 'building', b.rect.x0, b.rect.x1, b.rect.z0, b.rect.z1)), rect('building key', -9, 9, -24, 7)],
        labels: [
          ...STREETS.map((s) => (s.dir === 'x' ? { x: s.id === 'bleecker' ? -90 : 90, z: (s.rect.z0 + s.rect.z1) / 2, text: s.name, size: 0.8 } : { x: (s.rect.x0 + s.rect.x1) / 2, z: -40, text: s.name, size: 0.8 })),
          { x: 0, z: 30, text: 'Concord Square' },
          { x: 0, z: -12, text: 'Sanctum' },
          { x: -72, z: 32, text: 'Diner', size: 0.8 },
          { x: 84, z: 55, text: 'Mercer Alley', size: 0.8 },
        ],
      };
      break;
    case 'mystic':
      m = {
        bounds: { x0: -36, x1: 30, z0: -46, z1: 40 },
        shapes: [...ISLANDS.map((i) => circle('island', i.center[0], i.center[1], i.radius)), ...WALKWAYS.map((w) => rect('walk', w.min[0], w.max[0], w.min[1], w.max[1])), rect('walk', -1.6, 1.6, 15.5, 24)],
        labels: [
          { x: 0, z: 30, text: 'Arrival' },
          { x: 0, z: 0, text: 'Arena' },
          { x: 0, z: -32, text: 'Warden’s dais' },
          { x: -25, z: -6, text: 'Far ledge', size: 0.8 },
          { x: 21, z: 0, text: 'Alcove', size: 0.8 },
        ],
      };
      break;
    case 'dark':
      m = {
        bounds: { x0: -24, x1: 24, z0: -52, z1: 38 },
        shapes: [circle('island', 0, 27, 9), ...[17, 13, 9, 5].map((z, i) => rect('walk', (i % 2 ? -1.5 : 1.5) - 1.5, (i % 2 ? -1.5 : 1.5) + 1.5, z - 1.5, z + 1.5)), circle('island', 0, 0, 4), circle('well', 0, 0, 2.2), rect('walk', -4, 4, -12, -2), circle('island upper', 0, -30, 18), circle('island', -10, -7, 3), circle('well', -9, -5.8, 1.3)],
        labels: [
          { x: 0, z: 31, text: 'Threshold Step' },
          { x: 0, z: 2, text: 'Gravity well', size: 0.8 },
          { x: 0, z: -32, text: 'The Loom' },
        ],
      };
      break;
    case 'fractured':
      m = {
        bounds: { x0: -28, x1: 32, z0: -50, z1: 46 },
        shapes: [circle('island', 0, 37, 7), ...[27.4, 23.2, 19, 14.8, 10.6].map((z) => rect('walk shifting', -1.7, 1.7, z - 1.7, z + 1.7)), circle('island', 0, -8, 14), circle('island', 0, -40, 5), circle('island', 24, -14, 4), rect('walk', 13.5, 20.5, -15.5, -12.5), rect('walk', -1.6, 1.6, -35, -22)],
        labels: [
          { x: 0, z: 41, text: 'Arrival' },
          { x: 0, z: -8, text: 'The Broken Orrery' },
          { x: 0, z: -44, text: 'Second ring', size: 0.8 },
          { x: 24, z: -19, text: 'Third ring', size: 0.8 },
        ],
      };
      break;
  }
  cache = { ...cache, [key]: m };
  return m;
}

/** World → local map coordinates. */
export function toLocal(id: RegionId, wx: number, wz: number) {
  const o = REGION_INFO[id].origin;
  return { x: wx - o.x, z: wz - o.z };
}
