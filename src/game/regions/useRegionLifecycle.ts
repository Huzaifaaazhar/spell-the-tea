import { useEffect } from 'react';
import { useRegion, type RegionId } from './regions';
import { EncounterDirector } from '../enemies/EncounterDirector';
import { EnemyManager } from '../enemies/EnemyManager';

/**
 * Region scene modules call this: it reports when the region's scene is
 * mounted (so portals and doors can let the player in) and cleans up its
 * encounters and enemies when it unloads.
 */
export function useRegionLifecycle(id: RegionId) {
  useEffect(() => {
    // Wait two frames so colliders exist before anyone stands on them.
    let raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => useRegion.getState().markReady(id, true));
    });
    return () => {
      cancelAnimationFrame(raf);
      useRegion.getState().markReady(id, false);
      EncounterDirector.reset(id);
      EnemyManager.clear(id);
    };
  }, [id]);
}

/** Region lights are on while you are there, or while a portal looks into it. */
export function useRegionLit(id: RegionId) {
  return useRegion((s) => s.current === id || (s.pinned[id] ?? 0) > 0);
}

export function useRegionVisible(id: RegionId) {
  return useRegion((s) => s.current === id);
}
