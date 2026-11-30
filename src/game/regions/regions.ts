import * as THREE from 'three';
import { create } from 'zustand';
import { PLAYER_SPAWN } from '../../data/sanctumLayout';

/**
 * World regions. All regions live in one physics world, far apart, and are
 * mounted on demand: the Sanctum (hub) is always present, others load when
 * the player travels (or a portal is about to open) and unload when nothing
 * links to them any more.
 */
export type RegionId = 'sanctum' | 'newyork' | 'mystic' | 'dark' | 'fractured';
export const REGION_IDS: RegionId[] = ['sanctum', 'newyork', 'mystic', 'dark', 'fractured'];

export interface RegionPalette {
  background: string;
  fog: string;
  fogDensity: number;
  /** Camera far plane while here. */
  far: number;
}

export interface RegionInfo {
  id: RegionId;
  name: string;
  /** One-line flavour shown when you arrive. */
  tagline: string;
  origin: THREE.Vector3;
  /** Half extents (x, z) of the region's footprint around its origin. */
  extent: [number, number];
  spawn: { position: [number, number, number]; yaw: number };
  /** Falling below this height returns you to the spawn point. */
  killY: number;
  /** Where portals from other regions arrive (centre of the portal disc). */
  portalAnchor: { position: THREE.Vector3; normal: THREE.Vector3 };
  palette: RegionPalette;
  music: 'sanctum' | 'city' | 'mystic' | 'dark' | 'fractured';
  /** Gravity multiplier for the whole region (zones can change it locally). */
  gravity: number;
}

export const NEWYORK_ORIGIN = new THREE.Vector3(-500, 0, 0);
export const MYSTIC_ORIGIN = new THREE.Vector3(400, 0, 0);
/** Back-compat alias (the Proving Grounds are the Mystic Realm's trial grounds). */
export const PROVING_ORIGIN = MYSTIC_ORIGIN;
export const DARK_ORIGIN = new THREE.Vector3(0, 0, 500);
export const FRACTURED_ORIGIN = new THREE.Vector3(0, 0, -500);

const v = (o: THREE.Vector3, x: number, y: number, z: number) => new THREE.Vector3(o.x + x, o.y + y, o.z + z);
const a = (o: THREE.Vector3, x: number, y: number, z: number): [number, number, number] => [o.x + x, o.y + y, o.z + z];

export const REGION_INFO: Record<RegionId, RegionInfo> = {
  sanctum: {
    id: 'sanctum',
    name: 'Sanctum Sanctorum',
    tagline: 'Every corridor of the Sanctum begins here.',
    origin: new THREE.Vector3(),
    extent: [70, 70],
    spawn: PLAYER_SPAWN,
    killY: -20,
    portalAnchor: { position: new THREE.Vector3(0, 1.4, -23.6), normal: new THREE.Vector3(0, 0, -1) },
    palette: { background: '#0c0a1c', fog: '#0c0a1c', fogDensity: 0, far: 160 },
    music: 'sanctum',
    gravity: 1,
  },
  newyork: {
    id: 'newyork',
    name: 'Greenwich Village, New York',
    tagline: 'Bleecker Street at dusk, and the sky is cracking.',
    origin: NEWYORK_ORIGIN,
    extent: [140, 160],
    spawn: { position: a(NEWYORK_ORIGIN, 0, 0.2, 9.6), yaw: Math.PI },
    killY: -12,
    portalAnchor: { position: v(NEWYORK_ORIGIN, 0, 1.55, 40), normal: new THREE.Vector3(0, 0, 1) },
    palette: { background: '#140f2a', fog: '#1b1636', fogDensity: 0.012, far: 260 },
    music: 'city',
    gravity: 1,
  },
  mystic: {
    id: 'mystic',
    name: 'The Mystic Realm',
    tagline: 'The Proving Grounds, where the old masters tested their students.',
    origin: MYSTIC_ORIGIN,
    extent: [80, 80],
    spawn: { position: a(MYSTIC_ORIGIN, 0, 0.05, 29.5), yaw: 0 },
    killY: -16,
    portalAnchor: { position: v(MYSTIC_ORIGIN, 0, 1.4, 32.6), normal: new THREE.Vector3(0, 0, -1) },
    palette: { background: '#1a1030', fog: '#2a1840', fogDensity: 0.006, far: 220 },
    music: 'mystic',
    gravity: 1,
  },
  dark: {
    id: 'dark',
    name: 'The Dark Dimension',
    tagline: 'A realm without a sun, where every stair leads somewhere else.',
    origin: DARK_ORIGIN,
    extent: [110, 110],
    spawn: { position: a(DARK_ORIGIN, 0, 0.05, 27), yaw: 0 },
    killY: -30,
    portalAnchor: { position: v(DARK_ORIGIN, 0, 1.4, 30), normal: new THREE.Vector3(0, 0, -1) },
    palette: { background: '#07020c', fog: '#1a0626', fogDensity: 0.014, far: 220 },
    music: 'dark',
    gravity: 0.72,
  },
  fractured: {
    id: 'fractured',
    name: 'The Fractured Dimension',
    tagline: 'Where every world Voss has stitched together comes apart.',
    origin: FRACTURED_ORIGIN,
    extent: [110, 110],
    spawn: { position: a(FRACTURED_ORIGIN, 0, 0.05, 37), yaw: 0 },
    killY: -28,
    portalAnchor: { position: v(FRACTURED_ORIGIN, 0, 1.4, 40), normal: new THREE.Vector3(0, 0, -1) },
    palette: { background: '#060a14', fog: '#121a2e', fogDensity: 0.01, far: 240 },
    music: 'fractured',
    gravity: 1,
  },
};

/** Which region a world position belongs to. */
export function regionAt(x: number, z = 0): RegionId {
  let best: RegionId = 'sanctum';
  let bestD = Infinity;
  for (const id of REGION_IDS) {
    const r = REGION_INFO[id];
    const dx = Math.abs(x - r.origin.x) / r.extent[0];
    const dz = Math.abs(z - r.origin.z) / r.extent[1];
    const d = Math.max(dx, dz);
    if (d < bestD) {
      bestD = d;
      best = id;
    }
  }
  return best;
}

/** Local → world helpers for a region's layout code. */
export function regionPoint(id: RegionId) {
  const o = REGION_INFO[id].origin;
  return {
    P: (x: number, y: number, z: number) => new THREE.Vector3(o.x + x, o.y + y, o.z + z),
    PA: (x: number, y: number, z: number): [number, number, number] => [o.x + x, o.y + y, o.z + z],
  };
}

interface RegionState {
  current: RegionId;
  /** Regions whose content is mounted. */
  loaded: RegionId[];
  /** Regions that finished mounting (geometry built, colliders live). */
  ready: RegionId[];
  /** Regions kept mounted by something other than the player (open portals, transitions). */
  pinned: Partial<Record<RegionId, number>>;
  setCurrent: (r: RegionId) => void;
  request: (r: RegionId) => void;
  markReady: (r: RegionId, ready: boolean) => void;
  pin: (r: RegionId, on: boolean) => void;
  /** Drops regions nothing needs (called periodically). */
  prune: () => void;
  reset: () => void;
}

const requestedAt = new Map<RegionId, number>();

export const useRegion = create<RegionState>((set, get) => ({
  current: 'sanctum',
  loaded: ['sanctum'],
  ready: [],
  pinned: {},
  setCurrent: (current) => {
    if (get().current === current) return;
    set({ current, loaded: get().loaded.includes(current) ? get().loaded : [...get().loaded, current] });
  },
  request: (r) => {
    requestedAt.set(r, performance.now());
    if (!get().loaded.includes(r)) set({ loaded: [...get().loaded, r] });
  },
  markReady: (r, ready) => {
    const has = get().ready.includes(r);
    if (ready && !has) set({ ready: [...get().ready, r] });
    if (!ready && has) set({ ready: get().ready.filter((x) => x !== r) });
  },
  pin: (r, on) => {
    const pinned = { ...get().pinned };
    pinned[r] = Math.max(0, (pinned[r] ?? 0) + (on ? 1 : -1));
    set({ pinned });
    if (on) get().request(r);
  },
  prune: () => {
    const { loaded, current, pinned } = get();
    const now = performance.now();
    // Keep the hub, where you are, anything a portal holds open, and anything asked for recently.
    const keep = loaded.filter((r) => r === 'sanctum' || r === current || (pinned[r] ?? 0) > 0 || now - (requestedAt.get(r) ?? -1e9) < 20000);
    if (keep.length !== loaded.length) set({ loaded: keep });
  },
  reset: () => set({ current: 'sanctum', loaded: ['sanctum'], pinned: {} }),
}));

export const isRegionReady = (r: RegionId) => useRegion.getState().ready.includes(r);
