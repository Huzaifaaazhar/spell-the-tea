import { create } from 'zustand';
import { useRegion, isRegionReady, type RegionId, REGION_INFO } from './regions';
import { playerState } from '../player/playerState';
import { PortalStore } from './portals';
import { SpellSystem } from '../spells/SpellSystem';
import { AudioManager } from '../audio/AudioManager';
import { getGame } from '../state/gameStore';

/** Full-screen fade used for door transitions and arrivals. */
export const useFade = create<{ opacity: number; label: string | null; set: (o: number, label?: string | null) => void }>((set) => ({
  opacity: 0,
  label: null,
  set: (opacity, label = null) => set({ opacity, label }),
}));

const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

/** Resolves when a region's scene has mounted (its colliders exist), or after a timeout. */
export async function whenReady(r: RegionId, timeoutMs = 15000) {
  useRegion.getState().request(r);
  const t0 = performance.now();
  while (!isRegionReady(r) && performance.now() - t0 < timeoutMs) await wait(50);
  // One more frame so physics colliders are registered before we stand on them.
  await wait(80);
  return isRegionReady(r);
}

let travelling = false;
export const isTravelling = () => travelling;

/**
 * Walks the player through a door into another region: fade out, load the
 * destination (code-split, built while the screen is dark), place the
 * player, fade in. Sling-ring portals close behind you.
 */
export async function travelTo(region: RegionId, spawn?: { position: [number, number, number]; yaw: number }, label?: string) {
  if (travelling) return;
  travelling = true;
  const fade = useFade.getState();
  try {
    useRegion.getState().pin(region, true);
    AudioManager.door();
    fade.set(1, label ?? REGION_INFO[region].name);
    SpellSystem.releaseAll();
    await wait(450);
    await whenReady(region);
    for (const p of PortalStore.all()) if (p.kind === 'sling') PortalStore.close(p.id);
    const s = spawn ?? REGION_INFO[region].spawn;
    playerState.teleport = { position: s.position, yaw: s.yaw, pitch: 0 };
    useRegion.getState().setCurrent(region);
    getGame().setInspect(null);
    await wait(250);
    useFade.getState().set(0);
  } finally {
    useRegion.getState().pin(region, false);
    travelling = false;
  }
}
