import * as THREE from 'three';
import type { RegionId } from './regions';

export interface Portal {
  id: string;
  region: RegionId;
  center: THREE.Vector3;
  /** Faces the side you enter from. */
  normal: THREE.Vector3;
  radius: number;
  openedAt: number;
  closesAt: number;
  linkId: string;
  /** 0..1 open amount (animated by the renderer). */
  open: number;
  closing: boolean;
}

let nextId = 1;
const portals = new Map<string, Portal>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

/** Yaw (camera convention: forward = (-sin, 0, -cos)) that looks along `d`. */
export function yawOf(d: THREE.Vector3) {
  return Math.atan2(-d.x, -d.z);
}

/** Maps a point/direction through portal a → b (entering a's front, leaving b's front). */
export function throughPortal(a: Portal, b: Portal) {
  const qa = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), a.normal.clone().setY(0).normalize());
  const qb = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), b.normal.clone().setY(0).normalize());
  const flip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
  // rotation taking a-local to b-local with a 180° turn (you exit facing out of b)
  const rot = qb.clone().multiply(flip).multiply(qa.clone().invert());
  return {
    rot,
    point: (p: THREE.Vector3) => p.clone().sub(a.center).applyQuaternion(rot).add(b.center),
    dir: (d: THREE.Vector3) => d.clone().applyQuaternion(rot),
    yawDelta: yawOf(b.normal) - yawOf(a.normal.clone().negate()),
  };
}

export const PortalStore = {
  all() {
    return [...portals.values()];
  },
  get(id: string) {
    return portals.get(id);
  },
  onChange(fn: () => void) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
  openPair(a: { region: RegionId; center: THREE.Vector3; normal: THREE.Vector3 }, b: { region: RegionId; center: THREE.Vector3; normal: THREE.Vector3 }, lifetimeMs: number) {
    const now = performance.now();
    const ida = `portal-${nextId++}`;
    const idb = `portal-${nextId++}`;
    const base = { radius: 1.25, openedAt: now, closesAt: now + lifetimeMs, open: 0, closing: false };
    portals.set(ida, { ...base, id: ida, region: a.region, center: a.center.clone(), normal: a.normal.clone().normalize(), linkId: idb });
    portals.set(idb, { ...base, id: idb, region: b.region, center: b.center.clone(), normal: b.normal.clone().normalize(), linkId: ida });
    emit();
    return [ida, idb] as const;
  },
  /** Starts closing a portal and its partner. */
  close(id: string) {
    const p = portals.get(id);
    if (!p) return;
    for (const q of [p, portals.get(p.linkId)]) if (q) q.closing = true;
  },
  remove(id: string) {
    const p = portals.get(id);
    if (!p) return;
    portals.delete(id);
    portals.delete(p.linkId);
    emit();
  },
  clear() {
    portals.clear();
    emit();
  },
};
