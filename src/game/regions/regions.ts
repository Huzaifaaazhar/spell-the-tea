import * as THREE from 'three';
import { create } from 'zustand';
import { PLAYER_SPAWN } from '../../data/sanctumLayout';

export type RegionId = 'sanctum' | 'proving';

export interface RegionInfo {
  id: RegionId;
  name: string;
  origin: THREE.Vector3;
  spawn: { position: [number, number, number]; yaw: number };
  /** Falling below this height returns you to the spawn point. */
  killY: number;
  /** Where portals from the other region arrive (centre of the portal disc). */
  portalAnchor: { position: THREE.Vector3; normal: THREE.Vector3 };
}

export const PROVING_ORIGIN = new THREE.Vector3(400, 0, 0);

export const REGION_INFO: Record<RegionId, RegionInfo> = {
  sanctum: {
    id: 'sanctum',
    name: 'Sanctum Sanctorum',
    origin: new THREE.Vector3(),
    spawn: PLAYER_SPAWN,
    killY: -20,
    portalAnchor: { position: new THREE.Vector3(0, 1.4, -23.6), normal: new THREE.Vector3(0, 0, -1) },
  },
  proving: {
    id: 'proving',
    name: 'The Proving Grounds',
    origin: PROVING_ORIGIN,
    spawn: { position: [PROVING_ORIGIN.x, 0.05, 29.5], yaw: 0 },
    killY: -16,
    portalAnchor: { position: new THREE.Vector3(PROVING_ORIGIN.x, 1.4, 32.6), normal: new THREE.Vector3(0, 0, -1) },
  },
};

export function regionAt(x: number): RegionId {
  return x > 200 ? 'proving' : 'sanctum';
}

export function otherRegion(r: RegionId): RegionId {
  return r === 'sanctum' ? 'proving' : 'sanctum';
}

interface RegionState {
  current: RegionId;
  /** Regions whose content has been requested (lazy-loaded once). */
  loaded: RegionId[];
  setCurrent: (r: RegionId) => void;
  request: (r: RegionId) => void;
}

export const useRegion = create<RegionState>((set, get) => ({
  current: 'sanctum',
  loaded: ['sanctum'],
  setCurrent: (current) => {
    if (get().current === current) return;
    set({ current, loaded: get().loaded.includes(current) ? get().loaded : [...get().loaded, current] });
  },
  request: (r) => {
    if (!get().loaded.includes(r)) set({ loaded: [...get().loaded, r] });
  },
}));
