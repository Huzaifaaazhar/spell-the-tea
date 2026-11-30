import { useEffect, useMemo } from 'react';
import { CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { mergeParts, mat4, type Part } from '../world/batching';
import type { MaterialKey } from '../world/materials';
import { COLLISION } from '../physics/groups';

/**
 * Helpers shared by the region scene modules: static geometry is collected
 * as parts and merged per material (a handful of draw calls per region),
 * colliders are plain data, and façades use world-scaled UVs.
 */

export class RegionBuilder {
  parts: Part[] = [];
  add(geo: THREE.BufferGeometry, mat: string, matrix: THREE.Matrix4, castShadow = true) {
    this.parts.push({ geo, mat: mat as MaterialKey, matrix, castShadow });
    return this;
  }
  box(size: [number, number, number], mat: string, pos: THREE.Vector3 | [number, number, number], rot: [number, number, number] = [0, 0, 0], cast = true) {
    return this.add(new THREE.BoxGeometry(size[0], size[1], size[2]), mat, mat4(pos, rot), cast);
  }
  /** Box whose UVs are in metres / tile size (façades, pavements). */
  uvBox(size: [number, number, number], mat: string, pos: THREE.Vector3 | [number, number, number], tile: [number, number], cast = true, vOffset = 0) {
    return this.add(uvBox(size[0], size[1], size[2], tile, vOffset), mat, mat4(pos), cast);
  }
  cyl(rTop: number, rBot: number, h: number, mat: string, pos: THREE.Vector3 | [number, number, number], seg = 12, rot: [number, number, number] = [0, 0, 0], cast = true) {
    return this.add(new THREE.CylinderGeometry(rTop, rBot, h, seg), mat, mat4(pos, rot), cast);
  }
  sphere(r: number, mat: string, pos: THREE.Vector3 | [number, number, number], scale: [number, number, number] = [1, 1, 1], detail = 1) {
    return this.add(new THREE.IcosahedronGeometry(r, detail), mat, mat4(pos, [0, 0, 0], scale));
  }
  plane(w: number, h: number, mat: string, pos: THREE.Vector3 | [number, number, number], rot: [number, number, number]) {
    return this.add(new THREE.PlaneGeometry(w, h), mat, mat4(pos, rot), false);
  }
}

/** A box with per-face UVs scaled to world size divided by `tile`. */
export function uvBox(w: number, h: number, d: number, tile: [number, number], vOffset = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  // Face order: +x, -x, +y, -y, +z, -z (4 vertices each).
  const sizes: [number, number][] = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      const side = f !== 2 && f !== 3;
      uv.setXY(k, uv.getX(k) * (sizes[f][0] / tile[0]), uv.getY(k) * (sizes[f][1] / tile[1]) + (side ? vOffset / tile[1] : 0));
    }
  }
  uv.needsUpdate = true;
  return g;
}

/** Merged meshes for a builder's parts, with materials looked up by key. */
export function StaticBatches({ parts, materials, receiveShadow = true }: { parts: Part[]; materials: (key: string) => THREE.Material; receiveShadow?: boolean }) {
  const batches = useMemo(() => mergeParts(parts), [parts]);
  useEffect(() => () => batches.forEach((b) => b.geometry.dispose()), [batches]);
  return (
    <>
      {batches.map((b) => (
        <mesh key={`${b.mat}|${b.castShadow}`} geometry={b.geometry} material={materials(b.mat)} castShadow={b.castShadow} receiveShadow={receiveShadow} />
      ))}
    </>
  );
}

export interface BoxCollider {
  pos: [number, number, number];
  half: [number, number, number];
  rot?: [number, number, number];
}
export interface CylCollider {
  pos: [number, number, number];
  halfHeight: number;
  radius: number;
}

/** One fixed body holding many static colliders. */
export function Colliders({ boxes, cylinders = [], group = COLLISION.world }: { boxes: BoxCollider[]; cylinders?: CylCollider[]; group?: number }) {
  return (
    <RigidBody type="fixed" colliders={false} collisionGroups={group}>
      {boxes.map((b, i) => (
        <CuboidCollider key={`b${i}`} args={b.half} position={b.pos} rotation={b.rot} collisionGroups={group} />
      ))}
      {cylinders.map((c, i) => (
        <CylinderCollider key={`c${i}`} args={[c.halfHeight, c.radius]} position={c.pos} collisionGroups={group} />
      ))}
    </RigidBody>
  );
}

/** Canvas texture helper (procedural textures; no downloads). */
export function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, opts: { repeat?: boolean; srgb?: boolean } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  if (opts.repeat !== false) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (opts.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Material cache scoped to a region (disposed when the region unloads). */
export function useMaterialSet(make: () => Record<string, THREE.Material>) {
  const set = useMemo(make, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(
    () => () => {
      for (const m of Object.values(set)) {
        const mm = m as THREE.MeshStandardMaterial;
        mm.map?.dispose();
        mm.emissiveMap?.dispose();
        m.dispose();
      }
    },
    [set],
  );
  return set;
}

/** Gradient sky dome with optional glowing cracks (shared by regions). */
export const skyVert = /* glsl */ `varying vec3 vDir; void main() { vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w * 0.9999; }`;
