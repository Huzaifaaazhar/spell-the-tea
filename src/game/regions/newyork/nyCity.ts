import * as THREE from 'three';
import { RegionBuilder, type BoxCollider, type CylCollider } from '../regionKit';
import { NEWYORK_ORIGIN } from '../regions';
import { BLOCKS, BOUNDS, DINER, FIRE_ESCAPE, SIDEWALK_H, STREETS, generateBuildings, lampPosts, parkedCars, plazaTrees, roadOf, rng, NA, type Rect } from './nyLayout';
import { FACADE_TILE } from './nyMaterials';

const O = NEWYORK_ORIGIN;
const W = (x: number, y: number, z: number): [number, number, number] => [O.x + x, O.y + y, O.z + z];
const S = SIDEWALK_H;

export interface CityBuild {
  builder: RegionBuilder;
  boxes: BoxCollider[];
  cylinders: CylCollider[];
}

/** Collider for a box given in local coordinates (centre + full size). */
function col(out: BoxCollider[], center: [number, number, number], size: [number, number, number], rot?: [number, number, number]) {
  out.push({ pos: W(...center), half: [size[0] / 2, size[1] / 2, size[2] / 2], rot });
}

/** Sidewalk pads: one per block group, raised to kerb height (roads stay at 0). */
const PADS: Rect[] = [
  { x0: -51, x1: 51, z0: -63, z1: 11 },
  { x0: -123, x1: -59, z0: -63, z1: 11 },
  { x0: 59, x1: 123, z0: -63, z1: 11 },
  { x0: -123, x1: -59, z0: 19, z1: 103 },
  { x0: -51, x1: 51, z0: 19, z1: 103 },
  { x0: 59, x1: 123, z0: 19, z1: 103 },
  { x0: -123, x1: -59, z0: 111, z1: 163 },
  { x0: -51, x1: 51, z0: 111, z1: 163 },
  { x0: 59, x1: 123, z0: 111, z1: 163 },
];

/**
 * The static city: ground, pavements, road markings, buildings (merged per
 * façade style), the Sanctum's street front, the diner shell, the fire
 * escape, the plaza, street furniture and the distant skyline.
 */
export function buildCity(): CityBuild {
  const b = new RegionBuilder();
  const boxes: BoxCollider[] = [];
  const cylinders: CylCollider[] = [];

  // ------------------------------------------------ ground
  b.uvBox([250, 0.5, 230], 'asphalt', W(0, -0.25, 50), [8, 8], false);
  col(boxes, [0, -0.25, 50], [250, 0.5, 230]);
  for (const p of PADS) {
    const w = p.x1 - p.x0;
    const d = p.z1 - p.z0;
    b.uvBox([w, S, d], 'sidewalk', W((p.x0 + p.x1) / 2, S / 2, (p.z0 + p.z1) / 2), [4, 4], false);
    col(boxes, [(p.x0 + p.x1) / 2, S / 2, (p.z0 + p.z1) / 2], [w, S, d]);
  }
  // Lane markings and crossings.
  for (const s of STREETS) {
    const r = roadOf(s);
    if (s.dir === 'x') {
      const z = (r.z0 + r.z1) / 2;
      for (let x = r.x0 + 2; x < r.x1 - 2; x += 6) if (!(Math.abs(x - 55) < 8 || Math.abs(x + 55) < 8)) b.plane(3, 0.14, 'marking', W(x, 0.012, z), [-Math.PI / 2, 0, 0]);
    } else {
      const x = (r.x0 + r.x1) / 2;
      for (let z = r.z0 + 2; z < r.z1 - 2; z += 6) if (!(Math.abs(z - 15) < 8 || Math.abs(z - 107) < 8)) b.plane(0.14, 3, 'marking', W(x, 0.012, z), [-Math.PI / 2, 0, 0]);
    }
  }
  for (const [cx, cz] of [
    [55, 15],
    [-55, 15],
    [55, 107],
    [-55, 107],
  ]) {
    for (let i = -3; i <= 3; i++) {
      b.plane(0.5, 3.2, 'crossing', W(cx + i * 1.0, 0.013, cz - 9.5), [-Math.PI / 2, 0, 0]);
      b.plane(0.5, 3.2, 'crossing', W(cx + i * 1.0, 0.013, cz + 9.5), [-Math.PI / 2, 0, 0]);
      b.plane(3.2, 0.5, 'crossing', W(cx - 9.5, 0.013, cz + i * 1.0), [-Math.PI / 2, 0, 0]);
      b.plane(3.2, 0.5, 'crossing', W(cx + 9.5, 0.013, cz + i * 1.0), [-Math.PI / 2, 0, 0]);
    }
  }

  // ------------------------------------------------ buildings
  const rand = rng(99);
  for (const bl of generateBuildings()) {
    if (bl.custom) continue;
    const r = bl.rect;
    const w = r.x1 - r.x0;
    const d = r.z1 - r.z0;
    const cx = (r.x0 + r.x1) / 2;
    const cz = (r.z0 + r.z1) / 2;
    b.uvBox([w, bl.height, d], `facade:${bl.style}`, W(cx, S + bl.height / 2, cz), FACADE_TILE);
    b.box([w - 0.3, 0.12, d - 0.3], 'roof', W(cx, S + bl.height + 0.06, cz), [0, 0, 0], false);
    // Cornice.
    if (bl.style !== 'glass') b.box([w + 0.3, 0.4, d + 0.3], 'darkStone', W(cx, S + bl.height - 0.2, cz));
    col(boxes, [cx, S + bl.height / 2, cz], [w, bl.height, d]);
    // Rooftop clutter: water towers and vents.
    if (bl.height < 22 && w > 9 && d > 9 && rand() < 0.35) {
      const tx = cx + (rand() - 0.5) * (w - 5);
      const tz = cz + (rand() - 0.5) * (d - 5);
      const y = S + bl.height;
      for (const [ox, oz] of [
        [-0.9, -0.9],
        [0.9, -0.9],
        [-0.9, 0.9],
        [0.9, 0.9],
      ])
        b.box([0.15, 2.2, 0.15], 'iron', W(tx + ox, y + 1.1, tz + oz));
      b.cyl(1.4, 1.4, 2.6, 'wood', W(tx, y + 3.5, tz), 14);
      b.cyl(0.2, 1.5, 1.1, 'iron', W(tx, y + 5.35, tz), 14);
    }
    if (rand() < 0.5) b.box([1.4, 0.9, 1.0], 'iron', W(cx + (rand() - 0.5) * (w - 3), S + bl.height + 0.55, cz + (rand() - 0.5) * (d - 3)));
  }

  // ------------------------------------------------ the Sanctum's street front (177A-style townhouse, original design)
  {
    const front = 6.6;
    b.uvBox([18, 16, 30], 'facade:brown', W(0, S + 8, front - 15), FACADE_TILE);
    col(boxes, [0, S + 8, front - 15], [18, 16, 30]);
    b.box([18.4, 16.2, 0.5], 'sanctumStone', W(0, S + 8.1, front + 0.1));
    b.box([19, 0.8, 1.0], 'sanctumTrim', W(0, S + 16.2, front + 0.2));
    // Door recess and frame.
    b.box([2.6, 3.6, 0.3], 'glassDark', W(0, S + 0.6 + 1.8, front + 0.37));
    b.box([3.2, 0.3, 0.5], 'sanctumTrim', W(0, S + 0.6 + 3.75, front + 0.4));
    for (const s of [-1, 1]) {
      b.box([0.3, 3.9, 0.5], 'sanctumTrim', W(s * 1.45, S + 0.6 + 1.95, front + 0.4));
      b.cyl(0.32, 0.36, 5.2, 'sanctumStone', W(s * 2.6, S + 0.6 + 2.6, front + 0.7), 12);
    }
    // The great round window.
    b.add(new THREE.TorusGeometry(2.3, 0.22, 10, 48), 'sanctumTrim', new THREE.Matrix4().makeTranslation(...W(0, S + 10, front + 0.45)));
    b.add(new THREE.CircleGeometry(2.25, 48), 'sanctumWindow', new THREE.Matrix4().makeTranslation(...W(0, S + 10, front + 0.37)), false);
    for (let i = 0; i < 4; i++) b.add(new THREE.BoxGeometry(0.12, 4.5, 0.08), 'sanctumTrim', new THREE.Matrix4().compose(new THREE.Vector3(...W(0, S + 10, front + 0.42)), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, (i * Math.PI) / 4)), new THREE.Vector3(1, 1, 1)));
    // Ground-floor windows.
    for (const x of [-6, -3.8, 3.8, 6]) b.box([1.3, 2.4, 0.1], 'warmWindow', W(x, S + 2.4, front + 0.38), [0, 0, 0], false);
    // Steps up to the door.
    [0.45, 0.3, 0.15].forEach((h, i) => {
      b.box([4.4 - i * 0.4, h, 0.5], 'stone', W(0, S + h / 2, front + 0.6 + i * 0.5));
      col(boxes, [0, S + h / 2, front + 0.6 + i * 0.5], [4.4 - i * 0.4, h, 0.5]);
    });
  }

  // ------------------------------------------------ the diner shell (walk-in interior)
  {
    const i = DINER.interior;
    const H = DINER.ceiling;
    const wallBox = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, mat = 'facade:brick') => {
      const size: [number, number, number] = [x1 - x0, y1 - y0, z1 - z0];
      const c: [number, number, number] = [(x0 + x1) / 2, S + (y0 + y1) / 2, (z0 + z1) / 2];
      b.uvBox(size, mat, W(...c), FACADE_TILE);
      col(boxes, c, size);
    };
    wallBox(-82, i.x0, 22, 42, 0, H); // west
    wallBox(i.x0, -62, i.z1, 42, 0, H); // north
    wallBox(i.x0, -62, 22, i.z0, 0, H); // south
    wallBox(i.x1, -62, i.z0, DINER.door.z0, 0, H, 'diner'); // east, left of door
    wallBox(i.x1, -62, DINER.door.z1, i.z1, 0, H, 'diner'); // east, right of door
    wallBox(i.x1, -62, DINER.door.z0, DINER.door.z1, 2.7, H, 'diner'); // lintel
    b.uvBox([20, 15 - H, 20], 'facade:brick', W(-72, S + H + (15 - H) / 2, 32), FACADE_TILE, true, H);
    col(boxes, [-72, S + H + (15 - H) / 2, 32], [20, 15 - H, 20]);
    b.box([19.7, 0.12, 19.7], 'roof', W(-72, S + 15.06, 32), [0, 0, 0], false);
    // Big windows either side of the door (inside and out).
    for (const [z0, z1] of [
      [27, 31],
      [34.5, 39],
    ]) {
      b.box([0.04, 1.7, z1 - z0], 'warmWindow', W(-61.96, S + 1.9, (z0 + z1) / 2), [0, 0, 0], false);
      b.box([0.04, 1.7, z1 - z0], 'glassDark', W(-62.34, S + 1.9, (z0 + z1) / 2), [0, 0, 0], false);
    }
    // Floor, counter, stools, booths, tables, jukebox.
    b.uvBox([i.x1 - i.x0, 0.04, i.z1 - i.z0], 'floorTile', W((i.x0 + i.x1) / 2, S + 0.02, (i.z0 + i.z1) / 2), [2, 2], false);
    b.box([1.0, 1.05, 10], 'dinerRed', W(-77.5, S + 0.52, 33));
    b.box([1.2, 0.08, 10.2], 'chrome', W(-77.5, S + 1.09, 33));
    col(boxes, [-77.5, S + 0.55, 33], [1.0, 1.1, 10]);
    for (let z = 28.6; z <= 37.4; z += 1.6) {
      b.cyl(0.25, 0.25, 0.08, 'dinerRed', W(-76.3, S + 0.75, z), 12);
      b.cyl(0.04, 0.04, 0.7, 'chrome', W(-76.3, S + 0.36, z), 6);
    }
    for (const z of [28, 31.5, 35]) {
      b.box([1.8, 0.75, 0.5], 'dinerRed', W(-64.4, S + 0.375, z - 0.9));
      b.box([1.8, 0.75, 0.5], 'dinerRed', W(-64.4, S + 0.375, z + 0.9));
      b.box([1.0, 0.06, 1.0], 'chrome', W(-64.4, S + 0.75, z));
      col(boxes, [-64.4, S + 0.4, z], [1.8, 0.8, 2.3]);
    }
    b.box([1.2, 0.05, 1.2], 'white', W(-70, S + 0.9, 28.4));
    b.cyl(0.06, 0.06, 0.88, 'chrome', W(-70, S + 0.44, 28.4), 6);
    b.box([1.0, 1.6, 0.6], 'neon', W(-79.5, S + 0.8, 39.4), [0, 0, 0], false);
  }

  // ------------------------------------------------ fire escape (alley face of the fire-escape building)
  {
    const fe = FIRE_ESCAPE;
    const zc = (fe.z0 + fe.z1) / 2;
    const dz = fe.z1 - fe.z0;
    for (const [x0, y0, x1, y1] of fe.flights) {
      const len = Math.hypot(x1 - x0, y1 - y0);
      const ang = Math.atan2(y1 - y0, x1 - x0);
      const c: [number, number, number] = [(x0 + x1) / 2, S + (y0 + y1) / 2 - 0.06, zc];
      b.box([len, 0.12, dz], 'iron', W(...c), [0, 0, ang]);
      col(boxes, c, [len, 0.12, dz], [0, 0, ang]);
      // Treads and rails.
      const n = 10;
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n;
        b.box([0.06, 0.05, dz], 'iron', W(x0 + (x1 - x0) * t, S + y0 + (y1 - y0) * t + 0.03, zc));
      }
      b.box([len, 0.05, 0.05], 'iron', W(c[0], c[1] + 0.95, fe.z1), [0, 0, ang]);
    }
    for (const [x0, x1, y] of fe.landings) {
      const c: [number, number, number] = [(x0 + x1) / 2, S + y - 0.06, zc];
      b.box([x1 - x0, 0.12, dz], 'iron', W(...c));
      col(boxes, c, [x1 - x0, 0.12, dz]);
      b.box([x1 - x0, 0.05, 0.05], 'iron', W(c[0], c[1] + 1.0, fe.z1));
    }
  }

  // ------------------------------------------------ rooftop parapets of the fire-escape building
  {
    const y = S + 12;
    b.box([0.3, 0.55, 14], 'darkStone', W(103.85, y + 0.27, 45));
    col(boxes, [103.85, y + 0.27, 45], [0.3, 0.55, 14]);
    b.box([17.5, 0.9, 0.3], 'darkStone', W(95.25, y + 0.45, 51.85));
    col(boxes, [95.25, y + 0.45, 51.85], [17.5, 0.9, 0.3]);
    // Alley dead end and the yard fence.
    b.box([0.6, 4, 5], 'facade:brick', W(104.3, S + 2, 54.5));
    col(boxes, [104.3, S + 2, 54.5], [0.6, 4, 5]);
    b.box([0.1, 2.2, 61], 'iron', W(108.95, S + 1.1, 69.5));
    col(boxes, [108.95, S + 1.1, 69.5], [0.1, 2.2, 61]);
    // Dumpsters and crates in the alley.
    for (const [x, z] of [
      [66, 56],
      [74, 52.9],
    ]) {
      b.box([2.0, 1.3, 1.1], 'dumpster', W(x, S + 0.65, z));
      col(boxes, [x, S + 0.65, z], [2.0, 1.3, 1.1]);
    }
    b.box([1.0, 0.9, 1.0], 'wood', W(70, S + 0.45, 56.2));
    col(boxes, [70, S + 0.45, 56.2], [1.0, 0.9, 1.0]);
  }

  // ------------------------------------------------ Concord Square
  {
    // Grass quarters either side of a cross of paths.
    for (const [x0, x1, z0, z1] of [
      [-45, -3.5, 25, 57.5],
      [3.5, 45, 25, 57.5],
      [-45, -3.5, 64.5, 97],
      [3.5, 45, 64.5, 97],
    ])
      b.uvBox([x1 - x0, 0.04, z1 - z0], 'grass', W((x0 + x1) / 2, S + 0.02, (z0 + z1) / 2), [6, 6], false);
    // Fountain: basin ring, water, tiers.
    const fc = [0, 61] as const;
    const ring = new THREE.LatheGeometry([new THREE.Vector2(3.6, 0), new THREE.Vector2(4.3, 0), new THREE.Vector2(4.3, 0.75), new THREE.Vector2(3.9, 0.8), new THREE.Vector2(3.6, 0.5)], 40);
    b.add(ring, 'stone', new THREE.Matrix4().makeTranslation(...W(fc[0], S, fc[1])));
    b.add(new THREE.CircleGeometry(3.65, 40), 'water', new THREE.Matrix4().compose(new THREE.Vector3(...W(fc[0], S + 0.5, fc[1])), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), new THREE.Vector3(1, 1, 1)), false);
    b.cyl(0.6, 0.8, 2.4, 'stone', W(fc[0], S + 1.2, fc[1]), 16);
    b.cyl(1.6, 1.2, 0.3, 'stone', W(fc[0], S + 2.3, fc[1]), 24);
    b.cyl(0.25, 0.35, 1.2, 'stone', W(fc[0], S + 3.0, fc[1]), 12);
    cylinders.push({ pos: W(fc[0], S + 0.4, fc[1]), halfHeight: 0.4, radius: 4.3 });
    cylinders.push({ pos: W(fc[0], S + 1.6, fc[1]), halfHeight: 1.6, radius: 0.85 });
    // Statue plinth (the statue itself is time-reversible and drawn separately).
    b.box([2.4, 1.6, 2.4], 'stone', W(0, S + 0.8, 79));
    b.box([2.8, 0.25, 2.8], 'darkStone', W(0, S + 0.12, 79));
    col(boxes, [0, S + 0.8, 79], [2.4, 1.6, 2.4]);
    // Railings around the square, with openings on each side.
    const rail = (x0: number, z0: number, x1: number, z1: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const ang = Math.atan2(z1 - z0, x1 - x0);
      const c: [number, number, number] = [(x0 + x1) / 2, S + 0.55, (z0 + z1) / 2];
      b.box([len, 0.06, 0.06], 'iron', W(c[0], S + 1.05, c[2]), [0, -ang, 0]);
      b.box([len, 0.06, 0.06], 'iron', W(c[0], S + 0.2, c[2]), [0, -ang, 0]);
      for (let t = 0; t <= len; t += 0.6) b.box([0.04, 1.1, 0.04], 'iron', W(x0 + ((x1 - x0) * t) / len, S + 0.55, z0 + ((z1 - z0) * t) / len));
      col(boxes, c, [len, 1.1, 0.12], [0, -ang, 0]);
    };
    rail(-47.5, 22.5, -4, 22.5);
    rail(4, 22.5, 47.5, 22.5);
    rail(-47.5, 99.5, -4, 99.5);
    rail(4, 99.5, 47.5, 99.5);
    rail(-47.5, 22.5, -47.5, 57);
    rail(-47.5, 65, -47.5, 99.5);
    rail(47.5, 22.5, 47.5, 57);
    rail(47.5, 65, 47.5, 99.5);
    // Trees.
    for (const [x, z, s] of plazaTrees()) {
      b.cyl(0.18 * s, 0.28 * s, 3.2 * s, 'trunk', W(x, S + 1.6 * s, z), 8);
      const leaf = rand() < 0.3 ? 'leafAutumn' : 'leaf';
      b.sphere(1.8 * s, leaf, W(x, S + 3.8 * s, z), [1, 0.85, 1]);
      b.sphere(1.3 * s, leaf, W(x + 0.9 * s, S + 4.4 * s, z + 0.3 * s), [1, 0.85, 1]);
      b.sphere(1.2 * s, leaf, W(x - 0.8 * s, S + 4.2 * s, z - 0.6 * s), [1, 0.85, 1]);
      cylinders.push({ pos: W(x, S + 1.5, z), halfHeight: 1.5, radius: 0.3 * s });
    }
    // Benches along the paths.
    for (const [x, z, r] of [
      [-6, 40, Math.PI / 2],
      [6, 40, -Math.PI / 2],
      [-6, 82, Math.PI / 2],
      [6, 82, -Math.PI / 2],
      [-20, 58.5, 0],
      [20, 63.5, Math.PI],
    ] as [number, number, number][]) {
      b.box([1.8, 0.08, 0.5], 'wood', W(x, S + 0.48, z), [0, r, 0]);
      b.box([1.8, 0.45, 0.06], 'wood', W(x - Math.sin(r) * 0.25, S + 0.75, z - Math.cos(r) * 0.25), [0, r, 0]);
      col(boxes, [x, S + 0.4, z], [Math.abs(Math.cos(r)) * 1.8 + 0.5, 0.8, Math.abs(Math.sin(r)) * 1.8 + 0.5]);
    }
  }

  // ------------------------------------------------ street furniture
  for (const [x, z] of lampPosts()) {
    const y = S;
    b.cyl(0.07, 0.1, 4.6, 'iron', W(x, y + 2.3, z), 8);
    b.box([0.9, 0.06, 0.06], 'iron', W(x, y + 4.5, z));
    b.box([0.34, 0.14, 0.34], 'lampGlow', W(x + 0.4, y + 4.4, z), [0, 0, 0], false);
    b.plane(7, 7, 'pool', W(x + 0.4, y + 0.02, z), [-Math.PI / 2, 0, 0]);
    cylinders.push({ pos: W(x, y + 2.3, z), halfHeight: 2.3, radius: 0.12 });
  }
  for (const [x, z, yaw, ci] of parkedCars()) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...W(x, 0, z)), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(1, 1, 1));
    const part = (geo: THREE.BufferGeometry, mat: string, local: [number, number, number]) => b.add(geo, mat, m.clone().multiply(new THREE.Matrix4().makeTranslation(...local)));
    part(new THREE.BoxGeometry(1.85, 0.7, 4.3), `car:${ci}`, [0, 0.62, 0]);
    part(new THREE.BoxGeometry(1.65, 0.6, 2.2), 'glassDark', [0, 1.25, -0.2]);
    for (const sx of [-0.85, 0.85]) for (const sz of [-1.35, 1.35]) part(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 10).rotateZ(Math.PI / 2), 'tyre', [sx, 0.34, sz]);
    for (const sx of [-0.6, 0.6]) {
      part(new THREE.BoxGeometry(0.32, 0.14, 0.04), 'headlight', [sx, 0.72, 2.16]);
      part(new THREE.BoxGeometry(0.32, 0.12, 0.04), 'taillight', [sx, 0.75, -2.16]);
    }
    boxes.push({ pos: W(x, 0.75, z), half: [Math.abs(Math.sin(yaw)) * 2.15 + Math.abs(Math.cos(yaw)) * 0.95, 0.75, Math.abs(Math.cos(yaw)) * 2.15 + Math.abs(Math.sin(yaw)) * 0.95] });
  }
  // Hydrants and bins.
  for (const [x, z] of [
    [-22, 9.2],
    [33, 20.8],
    [-60.2, 50],
    [60.4, 30],
    [20, 112.9],
  ]) {
    b.cyl(0.16, 0.2, 0.7, 'dinerRed', W(x, S + 0.35, z), 10);
    b.sphere(0.17, 'dinerRed', W(x, S + 0.72, z));
  }
  // Theo's newsstand.
  {
    const [x, , z] = NA(15.4, 0, 9.4).map((v, i) => v - [O.x, O.y, O.z][i]) as [number, number, number];
    b.box([2.6, 2.3, 1.5], 'awningGreen', W(x, S + 1.15, z - 0.15));
    b.box([2.9, 0.12, 2.0], 'awningGreen', W(x, S + 2.45, z + 0.1));
    for (let k = 0; k < 6; k++) b.box([0.32, 0.42, 0.04], `car:${k % 5}`, W(x - 1.0 + k * 0.4, S + 1.5, z + 0.62), [-0.2, 0, 0], false);
    col(boxes, [x, S + 1.15, z - 0.15], [2.6, 2.3, 1.5]);
  }
  // Subway entrance (closed).
  {
    const [x, z] = [-44, 9.4];
    b.box([3.4, 1.0, 0.08], 'iron', W(x, S + 0.5, z - 1.6));
    b.box([0.08, 1.0, 3.2], 'iron', W(x - 1.7, S + 0.5, z));
    b.box([0.08, 1.0, 3.2], 'iron', W(x + 1.7, S + 0.5, z));
    b.box([3.3, 0.06, 3.1], 'glassDark', W(x, S - 0.02, z), [0, 0, 0], false);
    for (const s of [-1, 1]) b.sphere(0.18, 'lampGlow', W(x + s * 1.7, S + 1.5, z + 1.5));
    col(boxes, [x, S + 0.5, z], [3.5, 1.0, 3.3]);
  }

  // ------------------------------------------------ city edge: invisible walls + distant skyline
  const B = BOUNDS;
  col(boxes, [B.x0 - 0.5, 15, (B.z0 + B.z1) / 2], [1, 30, B.z1 - B.z0]);
  col(boxes, [B.x1 + 0.5, 15, (B.z0 + B.z1) / 2], [1, 30, B.z1 - B.z0]);
  col(boxes, [(B.x0 + B.x1) / 2, 15, B.z0 - 0.5], [B.x1 - B.x0, 30, 1]);
  col(boxes, [(B.x0 + B.x1) / 2, 15, B.z1 + 0.5], [B.x1 - B.x0, 30, 1]);
  const sr = rng(5);
  for (let i = 0; i < 70; i++) {
    const a = (i / 70) * Math.PI * 2;
    const rr = 190 + sr() * 70;
    const h = 30 + sr() * 70;
    const w = 14 + sr() * 18;
    const style = ['glass', 'lime', 'brick', 'brown'][Math.floor(sr() * 4)];
    b.uvBox([w, h, w], `facade:${style}`, W(Math.cos(a) * rr, h / 2, 50 + Math.sin(a) * rr), FACADE_TILE, false);
  }
  void BLOCKS;
  return { builder: b, boxes, cylinders };
}
