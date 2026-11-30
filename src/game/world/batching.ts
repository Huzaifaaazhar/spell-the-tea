import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MaterialKey } from './materials';

/** A piece of static geometry placed in world space with a material key. */
export interface Part {
  geo: THREE.BufferGeometry;
  mat: MaterialKey;
  matrix: THREE.Matrix4;
  castShadow?: boolean;
}

const tmpPos = new THREE.Vector3();
const tmpQuat = new THREE.Quaternion();
const tmpScale = new THREE.Vector3();
const tmpEuler = new THREE.Euler();

export function mat4(
  pos: [number, number, number] | THREE.Vector3,
  rot: [number, number, number] = [0, 0, 0],
  scale: [number, number, number] | number = 1,
) {
  if (Array.isArray(pos)) tmpPos.set(pos[0], pos[1], pos[2]);
  else tmpPos.copy(pos);
  tmpQuat.setFromEuler(tmpEuler.set(rot[0], rot[1], rot[2]));
  if (typeof scale === 'number') tmpScale.setScalar(scale);
  else tmpScale.set(scale[0], scale[1], scale[2]);
  return new THREE.Matrix4().compose(tmpPos, tmpQuat, tmpScale);
}

/**
 * Builds parts in a prop's local frame then transforms them into the world.
 * `origin` is the prop's world matrix.
 */
export class PartBuilder {
  parts: Part[] = [];
  flames: THREE.Vector3[] = [];
  constructor(private origin: THREE.Matrix4 = new THREE.Matrix4()) {}

  add(geo: THREE.BufferGeometry, mat: MaterialKey, local: THREE.Matrix4 = new THREE.Matrix4(), castShadow = true) {
    this.parts.push({ geo, mat, matrix: new THREE.Matrix4().multiplyMatrices(this.origin, local), castShadow });
    return this;
  }

  box(size: [number, number, number], mat: MaterialKey, pos: [number, number, number], rot: [number, number, number] = [0, 0, 0]) {
    return this.add(geo.box(size[0], size[1], size[2]), mat, mat4(pos, rot));
  }

  cyl(rTop: number, rBot: number, h: number, mat: MaterialKey, pos: [number, number, number], seg = 16, rot: [number, number, number] = [0, 0, 0]) {
    return this.add(geo.cyl(rTop, rBot, h, seg), mat, mat4(pos, rot));
  }

  flame(local: [number, number, number]) {
    this.flames.push(new THREE.Vector3(...local).applyMatrix4(this.origin));
    return this;
  }
}

/** Shared geometry cache keyed by dimensions, so identical shapes reuse buffers before merging. */
const geoCache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry) {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}
const r3 = (n: number) => Math.round(n * 1000) / 1000;

export const geo = {
  box: (w: number, h: number, d: number) => cached(`box:${r3(w)}:${r3(h)}:${r3(d)}`, () => new THREE.BoxGeometry(w, h, d)),
  cyl: (rt: number, rb: number, h: number, seg = 16) =>
    cached(`cyl:${r3(rt)}:${r3(rb)}:${r3(h)}:${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg)),
  sphere: (r: number, seg = 16) => cached(`sph:${r3(r)}:${seg}`, () => new THREE.SphereGeometry(r, seg, Math.max(8, seg / 2))),
  torus: (r: number, tube: number, seg = 32, arc = Math.PI * 2) =>
    cached(`tor:${r3(r)}:${r3(tube)}:${seg}:${r3(arc)}`, () => new THREE.TorusGeometry(r, tube, 8, seg, arc)),
  plane: (w: number, h: number) => cached(`pl:${r3(w)}:${r3(h)}`, () => new THREE.PlaneGeometry(w, h)),
  lathe: (key: string, pts: [number, number][], seg = 20) =>
    cached(`lathe:${key}:${seg}`, () => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg)),
};

/** Normalises a geometry so it can be merged with others (non-indexed, position/normal/uv only). */
function normalise(g: THREE.BufferGeometry): THREE.BufferGeometry {
  let out = g.index ? g.toNonIndexed() : g.clone();
  for (const name of Object.keys(out.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv') out.deleteAttribute(name);
  }
  if (!out.attributes.uv) {
    const count = out.attributes.position.count;
    out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  if (!out.attributes.normal) out.computeVertexNormals();
  out.groups = [];
  return out;
}

export interface MergedBatch {
  mat: MaterialKey;
  geometry: THREE.BufferGeometry;
  castShadow: boolean;
}

/** Merges parts sharing a material into single geometries (one draw call each). */
export function mergeParts(parts: Part[]): MergedBatch[] {
  const groups = new Map<string, Part[]>();
  for (const p of parts) {
    const k = `${p.mat}|${p.castShadow !== false}`;
    const list = groups.get(k) ?? [];
    list.push(p);
    groups.set(k, list);
  }
  const out: MergedBatch[] = [];
  for (const [k, list] of groups) {
    const geos = list.map((p) => {
      const g = normalise(p.geo);
      g.applyMatrix4(p.matrix);
      return g;
    });
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    merged.computeBoundingSphere();
    const [mat, cast] = k.split('|');
    out.push({ mat: mat as MaterialKey, geometry: merged, castShadow: cast === 'true' });
  }
  return out;
}
