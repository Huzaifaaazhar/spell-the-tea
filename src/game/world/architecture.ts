import * as THREE from 'three';
import {
  DOORWAYS,
  PLATFORMS,
  ROOMS,
  STAIRS,
  WALL_THICKNESS,
  WINDOWS,
  wallSolidRects,
  wallSpecs,
  type RoomDef,
  type RoomId,
  type StairDef,
  type WallSpec,
} from '../../data/sanctumLayout';
import { PartBuilder, geo, mat4, type Part } from './batching';
import type { MaterialKey } from './materials';

const T = WALL_THICKNESS;

/** Maps wall-local (u along wall, v up, d out from interior face) to a world matrix. */
export function wallFrame(room: RoomDef, w: WallSpec, u: number, v: number, d: number): THREE.Matrix4 {
  const [x0, y0, z0] = room.min;
  const [x1, , z1] = room.max;
  const a = w.start + u;
  switch (w.side) {
    case 'north':
      return mat4([a, y0 + v, z0 + T + d], [0, 0, 0]);
    case 'south':
      return mat4([a, y0 + v, z1 - T - d], [0, Math.PI, 0]);
    case 'west':
      return mat4([x0 + T + d, y0 + v, a], [0, Math.PI / 2, 0]);
    case 'east':
      return mat4([x1 - T - d, y0 + v, a], [0, -Math.PI / 2, 0]);
  }
}

function wallGeometry(w: WallSpec): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(w.length, 0);
  shape.lineTo(w.length, w.height);
  shape.lineTo(0, w.height);
  shape.closePath();
  for (const o of w.openings) {
    const hole = new THREE.Path();
    const width = o.u1 - o.u0;
    const r = width / 2;
    const spring = o.v1 - r;
    if (o.arch && spring > o.v0 + 0.5) {
      hole.moveTo(o.u0, o.v0);
      hole.lineTo(o.u1, o.v0);
      hole.lineTo(o.u1, spring);
      hole.absarc(o.u0 + r, spring, r, 0, Math.PI, false);
      hole.lineTo(o.u0, o.v0);
    } else {
      hole.moveTo(o.u0, o.v0);
      hole.lineTo(o.u1, o.v0);
      hole.lineTo(o.u1, o.v1);
      hole.lineTo(o.u0, o.v1);
      hole.lineTo(o.u0, o.v0);
    }
    shape.holes.push(hole);
  }
  for (const win of w.windows) {
    const hole = new THREE.Path();
    hole.absarc(win.u, win.v, win.r, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  return new THREE.ExtrudeGeometry(shape, { depth: T, bevelEnabled: false, curveSegments: 24 });
}

function wallMatrix(room: RoomDef, w: WallSpec): THREE.Matrix4 {
  const [x0, y0, z0] = room.min;
  const [x1, , z1] = room.max;
  switch (w.side) {
    case 'north':
      return mat4([w.start, y0, z0]);
    case 'south':
      return mat4([w.start, y0, z1 - T]);
    case 'west':
      return mat4([x0 + T, y0, w.start], [0, -Math.PI / 2, 0]);
    case 'east':
      return mat4([x1, y0, w.start], [0, -Math.PI / 2, 0]);
  }
}

/** Plane with UVs in metres so tiling textures keep a constant world scale. */
function worldPlane(w: number, h: number) {
  const g = new THREE.PlaneGeometry(w, h);
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i), pos.getY(i));
  return g;
}

export interface RoomArchitecture {
  room: RoomId;
  parts: Part[];
  flames: THREE.Vector3[];
}

function buildRoom(room: RoomDef): RoomArchitecture {
  const b = new PartBuilder();
  const [x0, y0, z0] = room.min;
  const [x1, y1, z1] = room.max;
  const w = x1 - x0;
  const d = z1 - z0;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;

  // Floor & ceiling
  b.add(worldPlane(w, d), `surface:${room.floor}`, mat4([cx, y0, cz], [-Math.PI / 2, 0, 0]), false);
  b.add(worldPlane(w, d), `surface:${room.ceiling}`, mat4([cx, y1, cz], [Math.PI / 2, 0, 0]), false);
  // Floor slab underside thickness (visible from below on upper floors)
  if (y0 > 0) b.add(geo.box(w, 0.4, d), 'stoneLight', mat4([cx, y0 - 0.2 - 0.001, cz]), false);

  const walls = wallSpecs(room);
  for (const ws of walls) {
    b.add(wallGeometry(ws), `surface:${room.wall}`, wallMatrix(room, ws));
    const solids = wallSolidRects(ws);

    // Skirting + wainscot along the floor, skipping floor-level openings.
    const ground = solids.filter((r) => r.v0 === 0);
    for (const r of ground) {
      const len = r.u1 - r.u0;
      if (len < 0.05) continue;
      const mid = (r.u0 + r.u1) / 2;
      if (room.wainscot) {
        b.add(geo.box(len, 1.15, 0.05), 'darkWood', new THREE.Matrix4().multiplyMatrices(wallFrame(room, ws, mid, 0.575, 0.025), new THREE.Matrix4()));
        b.add(geo.box(len, 0.06, 0.09), 'gold', wallFrame(room, ws, mid, 1.17, 0.045));
      }
      b.add(geo.box(len, 0.16, 0.08), 'trimDark', wallFrame(room, ws, mid, 0.08, 0.04));
    }
    // Crown moulding at the ceiling.
    b.add(geo.box(ws.length, 0.22, 0.14), room.wall === 'darkStone' ? 'iron' : 'giltPaint', wallFrame(room, ws, ws.length / 2, ws.height - 0.11, 0.07), false);
  }

  // Ceiling details per room.
  if (room.id === 'hall') {
    // Coffered beams.
    for (let x = x0 + 4; x < x1 - 1; x += 4) b.add(geo.box(0.35, 0.5, d), 'darkWood', mat4([x, y1 - 0.25, cz]), false);
    for (let z = z0 + 4; z < z1 - 1; z += 4) b.add(geo.box(w, 0.42, 0.3), 'darkWood', mat4([cx, y1 - 0.21, z]), false);
    b.add(geo.torus(3.2, 0.12, 64), 'gold', mat4([0, y1 - 0.5, 6], [Math.PI / 2, 0, 0]), false);
  }
  if (room.id === 'library' || room.id === 'training') {
    for (let x = x0 + 3; x < x1 - 1; x += 3) b.add(geo.box(0.3, 0.45, d), 'darkWood', mat4([x, y1 - 0.22, cz]), false);
  }
  if (room.id === 'corridor') {
    for (let z = z0 + 1.5; z < z1; z += 3) {
      b.add(geo.box(w, 0.3, 0.35), 'darkWood', mat4([cx, y1 - 0.15, z]), false);
      b.add(geo.box(0.3, y1, 0.35), 'stone', mat4([x0 + T + 0.15, y1 / 2 + y0, z]), true);
      b.add(geo.box(0.3, y1, 0.35), 'stone', mat4([x1 - T - 0.15, y1 / 2 + y0, z]), true);
    }
  }
  if (room.id === 'portal') {
    // Ribbed vault + ceiling oculus ring
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI;
      b.add(geo.box(0.35, 0.5, 26), 'iron', mat4([0, y1 - 0.25, -30], [0, a, 0]), false);
    }
    b.add(geo.torus(2.6, 0.18, 48), 'gold', mat4([0, y1 - 0.3, -30.5], [Math.PI / 2, 0, 0]), false);
    // Corner piers
    for (const [px, pz] of [
      [x0 + 1, z0 + 1],
      [x1 - 1, z0 + 1],
      [x0 + 1, z1 - 1],
      [x1 - 1, z1 - 1],
    ]) {
      b.add(geo.box(1.5, y1 - y0, 1.5), 'surface:darkStone', mat4([px, (y1 + y0) / 2, pz], [0, Math.PI / 4, 0]));
    }
  }
  return { room: room.id, parts: b.parts, flames: b.flames };
}

/** Archways, keystones and door trims for each doorway (built once, on both faces). */
function buildDoorways(): Map<RoomId, PartBuilder> {
  const out = new Map<RoomId, PartBuilder>();
  for (const dw of DOORWAYS) {
    const owner = dw.rooms[0];
    const b = out.get(owner) ?? new PartBuilder();
    out.set(owner, b);
    const r = dw.width / 2;
    const spring = dw.bottom + dw.height - r;
    // Origin at the doorway centre on the wall plane, facing +z (or +x)
    const rotY = dw.plane === 'z' ? 0 : Math.PI / 2;
    const origin = dw.plane === 'z' ? new THREE.Vector3(dw.center, dw.bottom, dw.at) : new THREE.Vector3(dw.at, dw.bottom, dw.center);
    const frame = (lx: number, ly: number, lz: number, rot: [number, number, number] = [0, 0, 0]) => {
      const m = mat4([0, 0, 0], [0, rotY, 0]);
      const local = mat4([lx, ly, lz], rot);
      const world = mat4(origin);
      return world.multiply(m).multiply(local);
    };
    for (const face of [-1, 1]) {
      const z = face * (T + 0.06);
      // Jambs (pilasters)
      for (const side of [-1, 1]) {
        b.add(geo.box(0.34, spring - dw.bottom, 0.12), 'stoneLight', frame(side * (r + 0.17), (spring - dw.bottom) / 2, z));
        b.add(geo.box(0.42, 0.18, 0.16), 'gold', frame(side * (r + 0.17), spring - dw.bottom, z));
      }
      // Arch moulding
      b.add(geo.torus(r + 0.17, 0.14, 32, Math.PI), 'stoneLight', frame(0, spring - dw.bottom, z));
      b.add(geo.torus(r + 0.34, 0.04, 32, Math.PI), 'gold', frame(0, spring - dw.bottom, z), false);
      // Keystone with a glowing rune
      b.add(geo.box(0.42, 0.55, 0.2), 'stoneLight', frame(0, dw.height + 0.05, z));
      b.add(geo.torus(0.1, 0.022, 20), 'rune', frame(0, dw.height + 0.05, z + face * 0.11), false);
    }
    // Threshold
    b.add(geo.box(dw.plane === 'z' ? dw.width : T * 2 + 0.1, 0.04, dw.plane === 'z' ? T * 2 + 0.1 : dw.width), 'gold', mat4([origin.x, dw.bottom + 0.02, origin.z]), false);
  }
  return out;
}

/** Solid parapet along the open side of a staircase (shared with physics). */
export function stairParapet(s: StairDef) {
  const inner = Math.abs(s.x[0]) > Math.abs(s.x[1]) ? s.x[1] : s.x[0];
  const towardStair = inner === s.x[1] ? -1 : 1;
  const len = Math.hypot(s.zEnd - s.zStart, s.y1 - s.y0);
  const angle = Math.atan2(s.y1 - s.y0, Math.abs(s.zEnd - s.zStart));
  const dir = Math.sign(s.zEnd - s.zStart);
  const midZ = (s.zStart + s.zEnd) / 2;
  const midY = (s.y0 + s.y1) / 2;
  const px = inner + towardStair * 0.12;
  return {
    pos: [px, midY + 0.62, midZ] as [number, number, number],
    rotX: dir < 0 ? angle : -angle,
    size: [0.24, 1.0, len] as [number, number, number],
    newel: [px, s.y0 + 0.7, s.zStart - dir * 0.2] as [number, number, number],
    newelHalf: [0.21, 0.7, 0.21] as [number, number, number],
  };
}

function buildStairs(): PartBuilder {
  const b = new PartBuilder();
  for (const s of STAIRS) {
    const width = s.x[1] - s.x[0];
    const cx = (s.x[0] + s.x[1]) / 2;
    const run = Math.abs(s.zEnd - s.zStart) / s.steps;
    const rise = (s.y1 - s.y0) / s.steps;
    const dir = Math.sign(s.zEnd - s.zStart);
    for (let i = 0; i < s.steps; i++) {
      const top = s.y0 + (i + 1) * rise;
      const zc = s.zStart + dir * (i + 0.5) * run;
      b.add(geo.box(width, top - s.y0, run), 'surface:marble', mat4([cx, (top + s.y0) / 2, zc]));
      b.add(geo.box(width, 0.035, 0.06), 'gold', mat4([cx, top - 0.0175, s.zStart + dir * i * run + dir * 0.03]), false);
    }
    // Parapet on the open (inner) side
    const pp = stairParapet(s);
    // Solid side panel (stringer) hiding the stepped profile, on the open side.
    const prof = new THREE.Shape();
    const zs = s.zStart;
    const ze = s.zEnd;
    prof.moveTo(0, s.y0);
    prof.lineTo(zs - ze, s.y0);
    prof.lineTo(zs - ze, s.y0 + rise);
    prof.lineTo(0, s.y1);
    prof.closePath();
    const panel = new THREE.ExtrudeGeometry(prof, { depth: 0.14, bevelEnabled: false });
    // shape x runs from zEnd(0) toward zStart; map shape x -> world +z starting at zEnd
    const towardHall = pp.pos[0] > cx ? 1 : -1;
    const outerX = towardHall > 0 ? s.x[1] + 0.14 : s.x[0];
    b.add(panel, 'stoneLight', mat4([outerX, 0, ze], [0, -Math.PI / 2, 0]));
    b.add(geo.box(0.16, 0.06, Math.hypot(zs - ze, s.y1 - s.y0)), 'gold', mat4([outerX - 0.07, (s.y0 + s.y1) / 2 - 0.25, (zs + ze) / 2], [dir < 0 ? Math.atan2(s.y1 - s.y0, zs - ze) : 0, 0, 0]), false);
    b.add(geo.box(pp.size[0], pp.size[1], pp.size[2]), 'stoneLight', mat4(pp.pos, [pp.rotX, 0, 0]));
    b.add(geo.box(0.3, 0.08, pp.size[2]), 'gold', mat4([pp.pos[0], pp.pos[1] + 0.54, pp.pos[2]], [pp.rotX, 0, 0]), false);
    // Newel post at the bottom
    b.add(geo.box(0.42, 1.4, 0.42), 'stoneLight', mat4(pp.newel, [0, 0, 0]));
    b.add(geo.sphere(0.2), 'gold', mat4([pp.newel[0], s.y0 + 1.55, pp.newel[2]]));
    b.flame([pp.newel[0], s.y0 + 1.8, pp.newel[2]]);
  }
  return b;
}

function buildPlatforms(): PartBuilder {
  const b = new PartBuilder();
  for (const p of PLATFORMS) {
    const [x0, y0, z0] = p.min;
    const [x1, y1, z1] = p.max;
    b.add(geo.box(x1 - x0, y1 - y0, z1 - z0), 'stoneLight', mat4([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]));
    b.add(worldPlane(x1 - x0, z1 - z0), 'surface:marble', mat4([(x0 + x1) / 2, y1 + 0.002, (z0 + z1) / 2], [-Math.PI / 2, 0, 0]), false);
    b.add(geo.box(x1 - x0, 0.12, 0.1), 'gold', mat4([(x0 + x1) / 2, y0 + 0.06, z1 + 0.05]), false);
    if (p.railZ !== undefined) {
      const gaps = p.railGaps ?? [];
      // Rail segments between gaps
      const segs: [number, number][] = [];
      let start = x0;
      for (const [g0, g1] of [...gaps].sort((a, c) => a[0] - c[0])) {
        if (g0 > start) segs.push([start, g0]);
        start = Math.max(start, g1);
      }
      if (start < x1) segs.push([start, x1]);
      for (const [a, c] of segs) {
        const len = c - a;
        b.add(geo.box(len, 0.1, 0.22), 'gold', mat4([(a + c) / 2, y1 + 1.0, p.railZ - 0.11]));
        b.add(geo.box(len, 0.08, 0.18), 'stoneLight', mat4([(a + c) / 2, y1 + 0.06, p.railZ - 0.11]));
        for (let x = a + 0.15; x < c - 0.05; x += 0.32) {
          b.add(geo.lathe('baluster', [[0, 0], [0.05, 0], [0.07, 0.15], [0.035, 0.35], [0.06, 0.6], [0.035, 0.85], [0.05, 0.95], [0, 0.95]], 8), 'stoneLight', mat4([x, y1, p.railZ - 0.11]));
        }
      }
    }
  }
  return b;
}

function buildWindows(): PartBuilder {
  const b = new PartBuilder();
  for (const w of WINDOWS) {
    const room = ROOMS.find((r) => r.id === w.room)!;
    const spec = wallSpecs(room).find((s) => s.side === w.side)!;
    const inner = wallFrame(room, spec, w.center - spec.start, w.y - room.min[1], 0.02);
    const outer = wallFrame(room, spec, w.center - spec.start, w.y - room.min[1], -T - 0.05);
    b.add(geo.torus(w.radius, 0.14, 64), 'gold', inner);
    b.add(geo.torus(w.radius * 0.45, 0.07, 48), 'gold', inner);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI;
      b.add(geo.box(0.07, w.radius * 2, 0.07), 'gold', inner.clone().multiply(mat4([0, 0, 0], [0, 0, a])));
    }
    b.add(geo.torus(w.radius, 0.1, 64), 'gold', outer);
    // Night sky backdrop behind the glass.
    const sky = wallFrame(room, spec, w.center - spec.start, w.y - room.min[1], -T - 1.2);
    b.add(geo.plane(w.radius * 3.2, w.radius * 3.2), 'sky', sky.multiply(mat4([0, 0, 0], [0, 0, 0])), false);
  }
  return b;
}

export interface SanctumArchitecture {
  rooms: RoomArchitecture[];
}

/** Builds every static architectural part of the Sanctum, grouped by room. */
export function buildArchitecture(): SanctumArchitecture {
  const rooms = ROOMS.map(buildRoom);
  const byId = new Map(rooms.map((r) => [r.room, r]));
  const extra: [RoomId, PartBuilder][] = [...buildDoorways().entries()];
  extra.push(['hall', buildStairs()], ['hall', buildPlatforms()], ['hall', buildWindows()]);
  for (const [id, b] of extra) {
    const r = byId.get(id)!;
    r.parts.push(...b.parts);
    r.flames.push(...b.flames);
  }
  return { rooms };
}

export type { MaterialKey };
