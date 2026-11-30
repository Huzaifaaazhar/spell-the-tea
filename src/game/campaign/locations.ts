import { REGION_INFO, type RegionId } from '../regions/regions';

/** Named trigger zones: walking into one sends a `reach` event. */
export interface LocationDef {
  id: string;
  region: RegionId;
  /** World position of the zone centre. */
  center: [number, number, number];
  radius: number;
  /** Vertical tolerance (rooftops etc.). */
  height?: number;
  label: string;
}

const at = (r: RegionId, x: number, y: number, z: number): [number, number, number] => {
  const o = REGION_INFO[r].origin;
  return [o.x + x, o.y + y, o.z + z];
};

export const LOCATIONS: LocationDef[] = [
  // Sanctum
  { id: 'loc:hall', region: 'sanctum', center: [0, 0, 9], radius: 6, label: 'Great hall' },
  { id: 'loc:relics', region: 'sanctum', center: [0, 5, -14], radius: 5, height: 2, label: 'Hall of relics' },
  { id: 'loc:training', region: 'sanctum', center: [21, 0, 9], radius: 6, label: 'Training hall' },
  { id: 'loc:library', region: 'sanctum', center: [-21, 0, 10], radius: 7, label: 'Library' },
  { id: 'loc:archive', region: 'sanctum', center: [-5.1, 0, -14], radius: 3.2, label: 'Hidden archive' },
  { id: 'loc:portal-chamber', region: 'sanctum', center: [0, 0, -29], radius: 7, label: 'Portal chamber' },
  // New York
  { id: 'loc:ny-steps', region: 'newyork', center: at('newyork', 0, 0, 12), radius: 6, label: 'Sanctum steps' },
  { id: 'loc:ny-corner', region: 'newyork', center: at('newyork', 55, 0, 15), radius: 9, label: 'Bleecker & Thompson' },
  { id: 'loc:ny-police', region: 'newyork', center: at('newyork', -36, 0, 15), radius: 7, label: 'Police line' },
  { id: 'loc:ny-laurel', region: 'newyork', center: at('newyork', -55, 0, 62), radius: 12, label: 'Laurel Street' },
  { id: 'loc:ny-alley', region: 'newyork', center: at('newyork', 84, 0, 54.5), radius: 10, label: 'Mercer Alley' },
  { id: 'loc:ny-rooftop', region: 'newyork', center: at('newyork', 90, 12, 44), radius: 9, height: 3, label: 'Rooftops above Thompson Street' },
  { id: 'loc:ny-diner', region: 'newyork', center: at('newyork', -72, 0, 32), radius: 7, label: 'Night Owl Diner' },
  { id: 'loc:square', region: 'newyork', center: at('newyork', 0, 0, 61), radius: 15, label: 'Concord Square' },
  // Mystic Realm
  { id: 'loc:mystic-arrival', region: 'mystic', center: at('mystic', 0, 0, 29), radius: 6, label: 'Arrival island' },
  // Dark Dimension
  { id: 'loc:dark-arrival', region: 'dark', center: at('dark', 0, 0, 27), radius: 8, label: 'The Threshold Step' },
  { id: 'loc:dark-loom', region: 'dark', center: at('dark', 0, 18, -26), radius: 12, height: 4, label: 'The Loom' },
  // Fractured Dimension
  { id: 'loc:frac-orrery', region: 'fractured', center: at('fractured', 0, 0, -8), radius: 13, height: 4, label: 'The Broken Orrery' },
];

export const locationById = (id: string) => LOCATIONS.find((l) => l.id === id);
