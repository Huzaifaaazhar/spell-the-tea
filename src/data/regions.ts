import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

/**
 * World regions are code-split and loaded on demand so future dimensions
 * (Part 2+) never load until the player travels there.
 */
export interface RegionDef {
  id: string;
  name: string;
  component: LazyExoticComponent<ComponentType>;
}

export const REGIONS: Record<string, RegionDef> = {
  sanctum: {
    id: 'sanctum',
    name: 'Sanctum Sanctorum',
    component: lazy(() => import('../game/world/Sanctum')),
  },
};

export const DEFAULT_REGION = 'sanctum';
