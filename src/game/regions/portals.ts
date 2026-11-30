import * as THREE from 'three';
import { useRegion, type RegionId } from './regions';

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
  /** 'sling' = cast with the Sling Ring (temporary); 'gate' = the Sanctum's Gate of Many Worlds (stable). */
  kind: 'sling' | 'gate';
  /** Height of the ground below the portal (where travellers land). */
  floor: number;
}

type PortalEnd = { region: RegionId; center: THREE.Vector3; normal: THREE.Vector3; radius?: number; floor?: number };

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
  openPair(a: PortalEnd, b: PortalEnd, lifetimeMs: number, kind: Portal['kind'] = 'sling') {
    const now = performance.now();
    const ida = `portal-${nextId++}`;
    const idb = `portal-${nextId++}`;
    const base = { openedAt: now, closesAt: now + lifetimeMs, open: 0, closing: false, kind };
    const mk = (id: string, e: PortalEnd, link: string): Portal => ({ ...base, id, region: e.region, center: e.center.clone(), normal: e.normal.clone().normalize(), linkId: link, radius: e.radius ?? 1.25, floor: e.floor ?? e.center.y - 1.4 });
    portals.set(ida, mk(ida, a, idb));
    portals.set(idb, mk(idb, b, ida));
    // Keep both ends' regions loaded while the portal exists.
    useRegion.getState().pin(a.region, true);
    useRegion.getState().pin(b.region, true);
    emit();
    return [ida, idb] as const;
  },
  ofKind(kind: Portal['kind']) {
    return [...portals.values()].filter((p) => p.kind === kind);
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
    const q = portals.get(p.linkId);
    portals.delete(id);
    portals.delete(p.linkId);
    useRegion.getState().pin(p.region, false);
    if (q) useRegion.getState().pin(q.region, false);
    emit();
  },
  clear() {
    for (const p of portals.values()) useRegion.getState().pin(p.region, false);
    portals.clear();
    emit();
  },
};
