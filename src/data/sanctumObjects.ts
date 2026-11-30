import type { DynamicObjectDef } from '../game/world/objects/defs';

const H = Math.PI / 2;
const MOVABLE = ['movable', 'telekinetic', 'portal', 'reversible'] as const;

/** Interactive physics objects in the Sanctum (furniture and training props). */
export const SANCTUM_OBJECTS: DynamicObjectDef[] = [
  // The codex on the library's highest shelf: moving it opens the hidden archive.
  { id: 'archive-codex', label: 'Sealed codex', region: 'sanctum', shape: 'book', position: [-29.4, 4.21, 11.05], kinds: ['movable', 'telekinetic', 'mission'], mass: 3 },
  { id: 'lib-chair-1', label: 'Reading chair', region: 'sanctum', shape: 'chair', position: [-23.1, 0, 5.6], rotationY: H, kinds: [...MOVABLE], mass: 12 },
  { id: 'lib-chair-2', label: 'Reading chair', region: 'sanctum', shape: 'chair', position: [-20.9, 0, 7.4], rotationY: -H, kinds: [...MOVABLE], mass: 12 },
  { id: 'lib-chair-3', label: 'Reading chair', region: 'sanctum', shape: 'chair', position: [-23.1, 0, 14.4], rotationY: H, kinds: [...MOVABLE], mass: 12 },
  { id: 'lib-chair-4', label: 'Reading chair', region: 'sanctum', shape: 'chair', position: [-20.9, 0, 12.6], rotationY: -H, kinds: [...MOVABLE], mass: 12 },
  { id: 'train-stone-1', label: 'Training stone', region: 'sanctum', shape: 'stone', position: [16.4, 0, 6.2], kinds: [...MOVABLE], mass: 18 },
  { id: 'train-stone-2', label: 'Training stone', region: 'sanctum', shape: 'stone', position: [16.4, 0, 8.0], kinds: [...MOVABLE], mass: 18 },
  { id: 'train-stone-3', label: 'Training stone', region: 'sanctum', shape: 'stone', position: [16.4, 0, 9.8], kinds: [...MOVABLE], mass: 18 },
  { id: 'train-boulder', label: 'Heavy boulder', region: 'sanctum', shape: 'boulder', position: [17.2, 0, 13.8], kinds: [...MOVABLE], mass: 90 },
  { id: 'train-crate-1', label: 'Supply crate', region: 'sanctum', shape: 'crate', position: [24.2, 0, 1.3], kinds: [...MOVABLE, 'destructible'], mass: 20, health: 30 },
  { id: 'train-crate-2', label: 'Supply crate', region: 'sanctum', shape: 'crate', position: [25.1, 0, 1.3], kinds: [...MOVABLE, 'destructible'], mass: 20, health: 30 },
  { id: 'train-urn', label: 'Cracked urn', region: 'sanctum', shape: 'urn', position: [14.2, 0, 2.2], kinds: [...MOVABLE, 'destructible'], mass: 8, health: 12 },
];
