import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { RegionId } from '../game/regions/regions';

/**
 * Region scene modules. Each is code-split and only downloaded / built when
 * the player is about to go there, so the whole multiverse is never in
 * memory at once. The Sanctum (the hub) is always mounted.
 */
export interface RegionDef {
  id: RegionId;
  name: string;
  component: LazyExoticComponent<ComponentType>;
}

export const REGIONS: Record<RegionId, RegionDef> = {
  sanctum: { id: 'sanctum', name: 'Sanctum Sanctorum', component: lazy(() => import('../game/world/Sanctum')) },
  newyork: { id: 'newyork', name: 'New York', component: lazy(() => import('../game/regions/newyork/NewYork')) },
  mystic: { id: 'mystic', name: 'The Mystic Realm', component: lazy(() => import('../game/regions/proving/ProvingGrounds')) },
  dark: { id: 'dark', name: 'The Dark Dimension', component: lazy(() => import('../game/regions/dark/DarkDimension')) },
  fractured: { id: 'fractured', name: 'The Fractured Dimension', component: lazy(() => import('../game/regions/fractured/FracturedDimension')) },
};

export const DEFAULT_REGION: RegionId = 'sanctum';
