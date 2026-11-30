import * as THREE from 'three';
import { NEWYORK_ORIGIN } from '../regions';

/**
 * Greenwich Village around the Sanctum (local coordinates; the region sits
 * at NEWYORK_ORIGIN). One source of truth for rendering, colliders and the
 * map. Streets run east–west (Bleecker, Concord Ave) and north–south
 * (Laurel St, Thompson St); Concord Square fills the block opposite the
 * Sanctum.
 */
export const N = (x: number, y: number, z: number) => new THREE.Vector3(NEWYORK_ORIGIN.x + x, NEWYORK_ORIGIN.y + y, NEWYORK_ORIGIN.z + z);
export const NA = (x: number, y: number, z: number): [number, number, number] => [NEWYORK_ORIGIN.x + x, NEWYORK_ORIGIN.y + y, NEWYORK_ORIGIN.z + z];

export interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}
const R = (x0: number, x1: number, z0: number, z1: number): Rect => ({ x0, x1, z0, z1 });

export const BOUNDS = R(-120, 120, -60, 160);
export const SIDEWALK_H = 0.15;

/** Street strips (curb to curb, including both sidewalks). */
export const STREETS: { id: string; name: string; rect: Rect; dir: 'x' | 'z' }[] = [
  { id: 'bleecker', name: 'Bleecker St', rect: R(-120, 120, 8, 22), dir: 'x' },
  { id: 'concord', name: 'Concord Ave', rect: R(-120, 120, 100, 114), dir: 'x' },
  { id: 'laurel', name: 'Laurel St', rect: R(-62, -48, -60, 160), dir: 'z' },
  { id: 'thompson', name: 'Thompson St', rect: R(48, 62, -60, 160), dir: 'z' },
];
/** Roadway inside each street strip (sidewalks are the 3 m either side). */
export const roadOf = (s: (typeof STREETS)[number]): Rect => (s.dir === 'x' ? R(s.rect.x0, s.rect.x1, s.rect.z0 + 3, s.rect.z1 - 3) : R(s.rect.x0 + 3, s.rect.x1 - 3, s.rect.z0, s.rect.z1));

/** City blocks (property lines). */
export const BLOCKS: { id: string; rect: Rect }[] = [
  { id: 'nw', rect: R(-120, -62, -60, 8) },
  { id: 'n-west', rect: R(-48, -9, -60, 8) },
  { id: 'n-east', rect: R(9, 48, -60, 8) },
  { id: 'ne', rect: R(62, 120, -60, 8) },
  { id: 'w', rect: R(-120, -62, 22, 100) },
  { id: 'e', rect: R(62, 120, 22, 100) },
  { id: 'sw', rect: R(-120, -62, 114, 160) },
  { id: 's', rect: R(-48, 48, 114, 160) },
  { id: 'se', rect: R(62, 120, 114, 160) },
];
export const SANCTUM_LOT = R(-9, 9, -26, 8);
export const PLAZA = R(-48, 48, 22, 100);

export type Style = 'brick' | 'brown' | 'lime' | 'glass';
export interface Building {
  id: string;
  rect: Rect;
  height: number;
  style: Style;
  /** Ground floor shop sign. */
  sign?: string;
  /** Not drawn as a plain box (special geometry elsewhere). */
  custom?: boolean;
}

/** Hand-placed buildings the story uses; the rest is generated around them. */
export const LANDMARKS: Building[] = [
  // Mercer Alley and the rooftops above Thompson Street.
  { id: 'thompson-tower', rect: R(62, 82, 22, 52), height: 17, style: 'lime', sign: 'Village Hardware' },
  { id: 'fire-escape', rect: R(82, 104, 38, 52), height: 12, style: 'brick' },
  { id: 'e-north', rect: R(82, 120, 22, 38), height: 22, style: 'brown', sign: 'Laundromat' },
  { id: 'low-roof', rect: R(109, 120, 38, 70), height: 9, style: 'brick' },
  { id: 'e-tall', rect: R(104, 120, 70, 100), height: 26, style: 'glass' },
  { id: 'alley-south-1', rect: R(62, 80, 57, 100), height: 18, style: 'brown', sign: 'Bleecker Books' },
  { id: 'alley-south-2', rect: R(80, 104, 57, 100), height: 14, style: 'brick' },
  // The Night Owl Diner (walk-in interior) with apartments above.
  { id: 'diner', rect: R(-82, -62, 22, 42), height: 15, style: 'brick', sign: 'Night Owl Diner', custom: true },
  // Bleecker Street, either side of the Sanctum.
  { id: 'bleecker-w1', rect: R(-30, -9, -14, 8), height: 13, style: 'brown', sign: 'Ozzie’s Pizza' },
  { id: 'bleecker-w2', rect: R(-48, -30, -14, 8), height: 18, style: 'brick', custom: false },
  { id: 'bleecker-e1', rect: R(9, 30, -14, 8), height: 14, style: 'brown', sign: 'Café Meridian' },
  { id: 'bleecker-e2', rect: R(30, 48, -14, 8), height: 21, style: 'lime' },
];

export const DINER = {
  interior: R(-80, -62.3, 26, 40),
  door: { z0: 31.5, z1: 34, x: -62 },
  ceiling: 4.6,
};

export const ALLEY = R(62, 104, 52, 57);
export const YARD = R(104, 109, 38, 100);

/** Fire escape flights on the alley face of the fire-escape building: [x0, y0, x1, y1]. */
export const FIRE_ESCAPE = { z0: 52.1, z1: 53.6, flights: [[84, 0, 90, 3], [90, 3, 84, 6], [84, 6, 90, 9], [90, 9, 84, 12]] as [number, number, number, number][], landings: [[90, 91.6, 3], [82.4, 84, 6], [90, 91.6, 9], [82.4, 84, 12]] as [number, number, number][] };

/** Story points. */
export const SPOTS = {
  spawn: N(0, 0.05, 10),
  sanctumDoor: N(0, 1.6, 7.6),
  newsstand: N(15.4, 0, 9.4),
  fractureBleecker: N(55, 0, 15),
  fractureLaurel: N(-55, 0, 66),
  fractureAlley: N(88, 0, 54.5),
  fractureRoof: N(93, 12, 45),
  alleyRubble: NA(95.5, 0, 54.5),
  trapped: N(100.5, 0, 54.5),
  dinerDoor: N(-61.2, 0, 32.75),
  fountain: N(0, 0, 61),
  statue: N(0, 0, 79),
  sigil: N(0, 0.05, 66),
  hiddenDoor: N(-26, 1.3, 7.85),
  garden: N(-30, 30, -52),
  portalAnchor: N(0, 1.4, 40),
};

/** Where ward stones must be set around the rooftop fracture. */
export const ROOF_SOCKETS = [N(90, 12, 44), N(96, 12, 44), N(93, 12, 48.6)];
export const WARD_STONES: [number, number, number][] = [NA(85, 12, 40), NA(101.5, 12, 40), NA(101.5, 12, 50.2)];

/** Police barricades that hold the line in chapter one. */
export const BARRICADES: Rect[] = [R(-45, -44, 8, 22), R(66, 67, 8, 22), R(48, 62, 3, 4), R(48, 62, 26, 27)];

/** Deterministic pseudo-random. */
export function rng(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;

/** Fills each block's street frontage with buildings, around the landmarks. */
export function generateBuildings(): Building[] {
  const out: Building[] = [...LANDMARKS];
  const reserved = [...LANDMARKS.map((l) => l.rect), SANCTUM_LOT, ALLEY, YARD, PLAZA];
  const styles: Style[] = ['brick', 'brown', 'lime', 'brick', 'brown', 'glass'];
  const rand = rng(1977);
  for (const b of BLOCKS) {
    const r = b.rect;
    // Walk the four edges, laying out lots 8–16 m wide and 10–18 m deep.
    const edges: { along: 'x' | 'z'; fixed: number; inward: number; from: number; to: number }[] = [
      { along: 'x', fixed: r.z1, inward: -1, from: r.x0, to: r.x1 },
      { along: 'x', fixed: r.z0, inward: 1, from: r.x0, to: r.x1 },
      { along: 'z', fixed: r.x0, inward: 1, from: r.z0, to: r.z1 },
      { along: 'z', fixed: r.x1, inward: -1, from: r.z0, to: r.z1 },
    ];
    for (const e of edges) {
      let p = e.from;
      while (p < e.to - 4) {
        const w = Math.min(e.to - p, 8 + Math.floor(rand() * 9));
        const d = 10 + Math.floor(rand() * 9);
        const rect = e.along === 'x' ? R(p, p + w, e.inward < 0 ? e.fixed - d : e.fixed, e.inward < 0 ? e.fixed : e.fixed + d) : R(e.inward > 0 ? e.fixed : e.fixed - d, e.inward > 0 ? e.fixed + d : e.fixed, p, p + w);
        p += w;
        const clipped = R(Math.max(rect.x0, r.x0), Math.min(rect.x1, r.x1), Math.max(rect.z0, r.z0), Math.min(rect.z1, r.z1));
        if (clipped.x1 - clipped.x0 < 4 || clipped.z1 - clipped.z0 < 4) continue;
        if (reserved.some((q) => overlaps(q, clipped))) continue;
        const style = styles[Math.floor(rand() * styles.length)];
        const height = style === 'glass' ? 28 + rand() * 20 : style === 'lime' ? 18 + rand() * 14 : 10 + rand() * 12;
        out.push({ id: `b-${b.id}-${out.length}`, rect: clipped, height: Math.round(height), style });
        reserved.push(clipped);
      }
    }
    // Fill each block's courtyard so no gaps show from the street.
    const inner = R(r.x0 + 17, r.x1 - 17, r.z0 + 17, r.z1 - 17);
    if (inner.x1 - inner.x0 > 4 && inner.z1 - inner.z0 > 4 && !reserved.some((q) => overlaps(q, inner))) out.push({ id: `b-${b.id}-core`, rect: inner, height: 9, style: 'brick' });
  }
  return out;
}

/** Parked cars along the kerbs: [x, z, yaw, colour index]. */
export function parkedCars(): [number, number, number, number][] {
  const rand = rng(42);
  const out: [number, number, number, number][] = [];
  for (let x = -110; x < 110; x += 9 + rand() * 6) {
    if (Math.abs(x) < 12 || Math.abs(x - 55) < 14 || Math.abs(x + 55) < 14) continue;
    if (rand() < 0.6) out.push([x, 12.1, Math.PI / 2, Math.floor(rand() * 5)]);
    if (rand() < 0.5) out.push([x + 3, 17.9, -Math.PI / 2, Math.floor(rand() * 5)]);
    if (rand() < 0.4) out.push([x, 104.1, Math.PI / 2, Math.floor(rand() * 5)]);
  }
  for (let z = -50; z < 150; z += 10 + rand() * 6) {
    if (Math.abs(z - 15) < 14 || Math.abs(z - 107) < 12 || Math.abs(z - 66) < 12) continue;
    if (rand() < 0.5) out.push([-58, z, 0, Math.floor(rand() * 5)]);
    if (rand() < 0.5) out.push([58.1, z, Math.PI, Math.floor(rand() * 5)]);
  }
  return out;
}

/** Street lamps along the sidewalks. */
export function lampPosts(): [number, number][] {
  const out: [number, number][] = [];
  for (let x = -110; x <= 110; x += 22) {
    out.push([x + 5, 8.8]);
    out.push([x - 4, 21.2]);
    out.push([x, 113.2]);
  }
  for (let z = -50; z <= 150; z += 24) {
    out.push([-61.2, z]);
    out.push([61.2, z + 8]);
  }
  return out.filter(([x, z]) => !(Math.abs(x) < 10 && z < 10));
}

/** Plaza trees: [x, z, scale]. */
export function plazaTrees(): [number, number, number][] {
  const rand = rng(7);
  const out: [number, number, number][] = [];
  for (let i = 0; i < 26; i++) {
    const x = -42 + rand() * 84;
    const z = 27 + rand() * 68;
    if (Math.hypot(x, z - 61) < 11 || Math.abs(x) < 4 || Math.abs(z - 61) < 3.5 || Math.hypot(x, z - 40) < 6 || Math.hypot(x, z - 79) < 5) continue;
    out.push([x, z, 0.8 + rand() * 0.5]);
  }
  return out;
}
