/**
 * Central world-layout definition for the Sanctum Sanctorum.
 *
 * Every room, doorway, staircase, prop and light is described here once.
 * Rendering (game/world) and collision (game/physics) are both generated
 * from this data, so geometry and colliders can never drift apart.
 *
 * Units are metres. +X east, +Y up, -Z north. The player is 1.8 m tall.
 */

export const WALL_THICKNESS = 0.25;
export const PLAYER_HEIGHT = 1.8;
export const PLAYER_RADIUS = 0.32;

export type RoomId = 'foyer' | 'hall' | 'library' | 'training' | 'corridor' | 'portal' | 'relics' | 'archive';
export type Surface = 'stone' | 'marble' | 'wood' | 'parquet' | 'damask' | 'plaster' | 'darkStone' | 'panel';

export interface RoomDef {
  id: RoomId;
  name: string;
  /** Interior bounds including walls: [minX, minY(floor), minZ], [maxX, maxY(ceiling), maxZ]. */
  min: [number, number, number];
  max: [number, number, number];
  floor: Surface;
  wall: Surface;
  ceiling: Surface;
  /** Rooms whose detail stays visible from here (simple portal culling). */
  visibleFrom: RoomId[];
  wainscot: boolean;
  ambience: string;
}

export const ROOMS: RoomDef[] = [
  {
    id: 'foyer',
    name: 'Entrance foyer',
    min: [-5, 0, 20],
    max: [5, 6, 30],
    floor: 'marble',
    wall: 'damask',
    ceiling: 'plaster',
    visibleFrom: ['hall'],
    wainscot: true,
    ambience: 'The city is muffled here, as if the doors were miles thick.',
  },
  {
    id: 'hall',
    name: 'Great hall',
    min: [-12, 0, -8],
    max: [12, 11, 20],
    floor: 'marble',
    wall: 'damask',
    ceiling: 'plaster',
    visibleFrom: ['foyer', 'library', 'training', 'corridor', 'relics'],
    wainscot: true,
    ambience: 'Every corridor of the Sanctum begins here.',
  },
  {
    id: 'library',
    name: 'Library of the Ancients',
    min: [-30, 0, 0],
    max: [-12, 7, 20],
    floor: 'parquet',
    wall: 'panel',
    ceiling: 'wood',
    visibleFrom: ['hall'],
    wainscot: false,
    ambience: 'Some of these books are reading you back.',
  },
  {
    id: 'training',
    name: 'Training hall',
    min: [12, 0, 0],
    max: [30, 7, 20],
    floor: 'wood',
    wall: 'plaster',
    ceiling: 'wood',
    visibleFrom: ['hall'],
    wainscot: true,
    ambience: 'Scorch marks on the floor tell of earlier lessons.',
  },
  {
    id: 'corridor',
    name: 'North passage',
    min: [-2.2, 0, -20],
    max: [2.2, 4.2, -8],
    floor: 'stone',
    wall: 'darkStone',
    ceiling: 'darkStone',
    visibleFrom: ['hall', 'portal', 'archive'],
    wainscot: false,
    ambience: 'The air grows warmer, and smells faintly of ozone.',
  },
  {
    id: 'portal',
    name: 'Portal chamber',
    min: [-11, 0, -40],
    max: [11, 10, -20],
    floor: 'darkStone',
    wall: 'darkStone',
    ceiling: 'darkStone',
    visibleFrom: ['corridor'],
    wainscot: false,
    ambience: 'Doors to other worlds wait here, sealed for now.',
  },
  {
    id: 'relics',
    name: 'Hall of relics',
    min: [-8, 5, -20],
    max: [8, 10, -8],
    floor: 'marble',
    wall: 'damask',
    ceiling: 'plaster',
    visibleFrom: ['hall'],
    wainscot: true,
    ambience: 'Dangerous things, resting behind glass and wards.',
  },
  {
    // Hidden beneath the hall of relics, behind a panel in the north corridor.
    id: 'archive',
    name: 'The hidden archive',
    min: [-8, 0, -20],
    max: [-2.2, 4.6, -8],
    floor: 'parquet',
    wall: 'darkStone',
    ceiling: 'darkStone',
    visibleFrom: ['corridor'],
    wainscot: false,
    ambience: 'Records the Sanctum would rather nobody read.',
  },
];

export type WallSide = 'north' | 'south' | 'west' | 'east';

export interface DoorwayDef {
  id: string;
  rooms: [RoomId, RoomId];
  /** The wall plane: 'x' means a wall at constant x, 'z' at constant z. */
  plane: 'x' | 'z';
  at: number;
  /** Centre of the opening along the wall. */
  center: number;
  width: number;
  /** World-space bottom (Y) of the opening. */
  bottom: number;
  height: number;
  arch: boolean;
}

export const DOORWAYS: DoorwayDef[] = [
  { id: 'foyer-hall', rooms: ['foyer', 'hall'], plane: 'z', at: 20, center: 0, width: 4, bottom: 0, height: 4.6, arch: true },
  { id: 'hall-library', rooms: ['hall', 'library'], plane: 'x', at: -12, center: 16.5, width: 3.2, bottom: 0, height: 4, arch: true },
  { id: 'hall-training', rooms: ['hall', 'training'], plane: 'x', at: 12, center: 16.5, width: 3.2, bottom: 0, height: 4, arch: true },
  { id: 'hall-corridor', rooms: ['hall', 'corridor'], plane: 'z', at: -8, center: 0, width: 3, bottom: 0, height: 3.6, arch: true },
  { id: 'hall-relics', rooms: ['hall', 'relics'], plane: 'z', at: -8, center: 0, width: 3, bottom: 5, height: 3.4, arch: true },
  { id: 'corridor-portal', rooms: ['corridor', 'portal'], plane: 'z', at: -20, center: 0, width: 3, bottom: 0, height: 3.6, arch: true },
  { id: 'corridor-archive', rooms: ['corridor', 'archive'], plane: 'x', at: -2.2, center: -14, width: 2.0, bottom: 0, height: 2.6, arch: false },
];

/** Circular windows cut into walls (visual only; collision stays solid). */
export interface WindowDef {
  id: string;
  room: RoomId;
  side: WallSide;
  center: number;
  y: number;
  radius: number;
}

export const WINDOWS: WindowDef[] = [{ id: 'great-window', room: 'hall', side: 'south', center: 0, y: 8.4, radius: 2.2 }];

/** Straight staircases: a run from (start, y0) to (end, y1) along Z. */
export interface StairDef {
  id: string;
  room: RoomId;
  x: [number, number];
  zStart: number;
  zEnd: number;
  y0: number;
  y1: number;
  steps: number;
}

export const STAIRS: StairDef[] = [
  { id: 'stair-west', room: 'hall', x: [-11.6, -8.6], zStart: 13, zEnd: -3, y0: 0, y1: 5, steps: 25 },
  { id: 'stair-east', room: 'hall', x: [8.6, 11.6], zStart: 13, zEnd: -3, y0: 0, y1: 5, steps: 25 },
];

/** Raised walkable slabs (mezzanines, balconies). */
export interface PlatformDef {
  id: string;
  room: RoomId;
  min: [number, number, number];
  max: [number, number, number];
  /** Balustrade along the platform's +Z edge, with gaps (x ranges) for stairs. */
  railZ?: number;
  railGaps?: [number, number][];
}

export const PLATFORMS: PlatformDef[] = [
  {
    id: 'mezzanine',
    room: 'hall',
    min: [-11.75, 4.6, -7.75],
    max: [11.75, 5, -3],
    railZ: -3,
    railGaps: [
      [-11.75, -8.6],
      [8.6, 11.75],
    ],
  },
];

// ------------------------------------------------------------------ props

export type PropType =
  | 'column'
  | 'bookshelf'
  | 'readingTable'
  | 'chair'
  | 'lectern'
  | 'trainingDummy'
  | 'weaponRack'
  | 'relicCase'
  | 'cloakStand'
  | 'obelisk'
  | 'portalRing'
  | 'dais'
  | 'orrery'
  | 'bench'
  | 'urn'
  | 'candelabra'
  | 'frontDoor'
  | 'tablet'
  | 'cushion'
  | 'gong'
  | 'rug'
  | 'banner'
  | 'stainedGlass'
  | 'ladder'
  | 'chandelier'
  | 'mat'
  | 'globe'
  | 'floatingBooks'
  | 'sconce'
  | 'painting';

export type ColliderShape =
  | { kind: 'box'; half: [number, number, number] }
  | { kind: 'cylinder'; radius: number; halfHeight: number }
  | { kind: 'none' };

/**
 * Physical footprint per prop type. Visual components are modelled to these
 * dimensions; colliders are generated from them; layout tests validate them.
 * Box half-extents are unrotated: x = width, z = depth. Shapes sit on the floor.
 */
export const PROP_FOOTPRINTS: Record<PropType, ColliderShape> = {
  column: { kind: 'cylinder', radius: 0.55, halfHeight: 5.5 },
  bookshelf: { kind: 'box', half: [1.2, 2.1, 0.27] },
  readingTable: { kind: 'box', half: [1.6, 0.4, 0.6] },
  chair: { kind: 'box', half: [0.28, 0.5, 0.28] },
  lectern: { kind: 'box', half: [0.35, 0.62, 0.32] },
  trainingDummy: { kind: 'cylinder', radius: 0.35, halfHeight: 0.95 },
  weaponRack: { kind: 'box', half: [1.1, 1.0, 0.25] },
  relicCase: { kind: 'box', half: [0.55, 1.15, 0.55] },
  cloakStand: { kind: 'box', half: [0.6, 1.2, 0.45] },
  obelisk: { kind: 'box', half: [0.5, 1.8, 0.5] },
  portalRing: { kind: 'box', half: [3.0, 3.1, 0.35] },
  dais: { kind: 'none' }, // special-cased: stepped cylinders
  orrery: { kind: 'cylinder', radius: 1.35, halfHeight: 0.6 },
  bench: { kind: 'box', half: [1.0, 0.25, 0.3] },
  urn: { kind: 'cylinder', radius: 0.35, halfHeight: 0.45 },
  candelabra: { kind: 'cylinder', radius: 0.25, halfHeight: 0.9 },
  frontDoor: { kind: 'none' },
  tablet: { kind: 'box', half: [0.6, 0.9, 0.2] },
  cushion: { kind: 'none' },
  gong: { kind: 'box', half: [0.9, 1.1, 0.25] },
  rug: { kind: 'none' },
  banner: { kind: 'none' },
  stainedGlass: { kind: 'none' },
  ladder: { kind: 'none' },
  chandelier: { kind: 'none' },
  mat: { kind: 'none' },
  globe: { kind: 'cylinder', radius: 0.45, halfHeight: 0.6 },
  floatingBooks: { kind: 'none' },
  sconce: { kind: 'none' },
  painting: { kind: 'none' },
};

export type InteractAction = 'lore' | 'portal' | 'door' | 'tablet' | 'dummy' | 'gong' | 'orrery';

export interface InteractDef {
  verb: string;
  label: string;
  action: InteractAction;
  loreId?: string;
}

export interface PropDef {
  id: string;
  type: PropType;
  room: RoomId;
  pos: [number, number, number];
  /** Rotation about Y in radians. Colliders support multiples of π/2. */
  rotY?: number;
  /** Free-form visual variant (colour, size); e.g. rug radius or size. */
  variant?: number;
  size?: [number, number];
  interact?: InteractDef;
}

const H = Math.PI / 2;
const P = Math.PI;

function shelves(room: RoomId, start: [number, number], step: [number, number], count: number, rotY: number, prefix: string): PropDef[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `${prefix}-${i}`,
    type: 'bookshelf' as const,
    room,
    pos: [start[0] + step[0] * i, 0, start[1] + step[1] * i] as [number, number, number],
    rotY,
    variant: i,
  }));
}

export const PROPS: PropDef[] = [
  // ---------------------------------------------------------------- foyer
  { id: 'front-door', type: 'frontDoor', room: 'foyer', pos: [0, 0, 29.74], rotY: P, interact: { verb: 'Open', label: 'Front doors', action: 'door' } },
  { id: 'foyer-rug', type: 'rug', room: 'foyer', pos: [0, 0, 25], size: [3.2, 7], variant: 0 },
  { id: 'foyer-urn-w', type: 'urn', room: 'foyer', pos: [-4.2, 0, 28.9] },
  { id: 'foyer-urn-e', type: 'urn', room: 'foyer', pos: [4.2, 0, 28.9] },
  { id: 'foyer-bench-w', type: 'bench', room: 'foyer', pos: [-4.35, 0, 24.5], rotY: H },
  { id: 'foyer-bench-e', type: 'bench', room: 'foyer', pos: [4.35, 0, 24.5], rotY: -H },
  { id: 'foyer-painting-w', type: 'painting', room: 'foyer', pos: [-4.73, 2.8, 24.5], rotY: H, variant: 0 },
  { id: 'foyer-painting-e', type: 'painting', room: 'foyer', pos: [4.73, 2.8, 24.5], rotY: -H, variant: 1, interact: { verb: 'Study', label: 'Portrait of a former master', action: 'lore', loreId: 'portrait' } },
  { id: 'foyer-sconce-1', type: 'sconce', room: 'foyer', pos: [-4.72, 2.6, 21.6], rotY: H },
  { id: 'foyer-sconce-2', type: 'sconce', room: 'foyer', pos: [4.72, 2.6, 21.6], rotY: -H },
  { id: 'foyer-chandelier', type: 'chandelier', room: 'foyer', pos: [0, 4.6, 25], variant: 0 },

  // ---------------------------------------------------------------- great hall
  ...[16, 10.5, 1.5].flatMap((z) =>
    [-6.5, 6.5].map((x) => ({ id: `hall-col-${x}-${z}`, type: 'column' as const, room: 'hall' as const, pos: [x, 0, z] as [number, number, number] })),
  ),
  ...[-6.5, -3.2, 3.2, 6.5].map((x) => ({ id: `mezz-col-${x}`, type: 'column' as const, room: 'hall' as const, pos: [x, 0, -3.5] as [number, number, number], variant: 1 })),
  { id: 'hall-orrery', type: 'orrery', room: 'hall', pos: [0, 0, 6], interact: { verb: 'Turn', label: 'Orrery of the Nine Spheres', action: 'orrery', loreId: 'orrery' } },
  { id: 'hall-rug', type: 'rug', room: 'hall', pos: [0, 0, 13.5], size: [3.4, 9], variant: 0 },
  { id: 'hall-chandelier', type: 'chandelier', room: 'hall', pos: [0, 7.4, 6], variant: 1 },
  { id: 'hall-candelabra-w', type: 'candelabra', room: 'hall', pos: [-3.3, 0, 19.2] },
  { id: 'hall-candelabra-e', type: 'candelabra', room: 'hall', pos: [3.3, 0, 19.2] },
  { id: 'hall-banner-w', type: 'banner', room: 'hall', pos: [-11.72, 6.8, 5], rotY: H, variant: 0 },
  { id: 'hall-banner-e', type: 'banner', room: 'hall', pos: [11.72, 6.8, 5], rotY: -H, variant: 1 },
  { id: 'hall-banner-n1', type: 'banner', room: 'hall', pos: [-6, 8.4, -7.72], variant: 2 },
  { id: 'hall-banner-n2', type: 'banner', room: 'hall', pos: [6, 8.4, -7.72], variant: 2 },
  { id: 'hall-bench-1', type: 'bench', room: 'hall', pos: [-6.5, 0, 6], rotY: H },
  { id: 'hall-bench-2', type: 'bench', room: 'hall', pos: [6.5, 0, 6], rotY: -H },
  { id: 'hall-urn-1', type: 'urn', room: 'hall', pos: [-2.3, 0, -7.3] },
  { id: 'hall-urn-2', type: 'urn', room: 'hall', pos: [2.3, 0, -7.3] },
  { id: 'mezz-candelabra-1', type: 'candelabra', room: 'hall', pos: [-2.2, 5, -7.2] },
  { id: 'mezz-candelabra-2', type: 'candelabra', room: 'hall', pos: [2.2, 5, -7.2] },
  { id: 'hall-sconce-1', type: 'sconce', room: 'hall', pos: [-11.72, 3.2, 17.9], rotY: H },
  { id: 'hall-sconce-2', type: 'sconce', room: 'hall', pos: [11.72, 3.2, 17.9], rotY: -H },

  // ---------------------------------------------------------------- library
  ...shelves('library', [-29.48, 1.45], [0, 2.4], 8, H, 'lib-shelf-w'),
  ...shelves('library', [-27.6, 0.52], [2.4, 0], 6, 0, 'lib-shelf-n'),
  ...shelves('library', [-27.6, 19.48], [2.4, 0], 6, P, 'lib-shelf-s'),
  { id: 'lib-table-1', type: 'readingTable', room: 'library', pos: [-22, 0, 6.5], rotY: H },
  { id: 'lib-table-2', type: 'readingTable', room: 'library', pos: [-22, 0, 13.5], rotY: H },
  { id: 'lib-lectern', type: 'lectern', room: 'library', pos: [-16, 0, 10], rotY: -H, interact: { verb: 'Read', label: 'The Codex of Quiet Doors', action: 'lore', loreId: 'codex' } },
  { id: 'lib-floating', type: 'floatingBooks', room: 'library', pos: [-16, 2.6, 10] },
  { id: 'lib-globe', type: 'globe', room: 'library', pos: [-16, 0, 3.2], interact: { verb: 'Spin', label: 'Celestial globe', action: 'lore', loreId: 'globe' } },
  { id: 'lib-ladder', type: 'ladder', room: 'library', pos: [-28.7, 0, 8.5], rotY: H },
  { id: 'lib-rug', type: 'rug', room: 'library', pos: [-22, 0, 10], size: [5, 12], variant: 1 },
  { id: 'lib-chandelier-1', type: 'chandelier', room: 'library', pos: [-22, 5.4, 6.5], variant: 0 },
  { id: 'lib-chandelier-2', type: 'chandelier', room: 'library', pos: [-22, 5.4, 13.5], variant: 0 },
  { id: 'lib-book-1', type: 'lectern', room: 'library', pos: [-16, 0, 6.5], rotY: -H, variant: 1, interact: { verb: 'Read', label: 'Treatise on Sling Rings', action: 'lore', loreId: 'slingring' } },

  // ---------------------------------------------------------------- training hall
  { id: 'train-circle', type: 'mat', room: 'training', pos: [21, 0, 9], variant: 0 },
  { id: 'train-dummy-1', type: 'trainingDummy', room: 'training', pos: [26.5, 0, 4.5], interact: { verb: 'Strike', label: 'Training dummy', action: 'dummy' } },
  { id: 'train-dummy-2', type: 'trainingDummy', room: 'training', pos: [27.5, 0, 9], interact: { verb: 'Strike', label: 'Training dummy', action: 'dummy' } },
  { id: 'train-dummy-3', type: 'trainingDummy', room: 'training', pos: [26.5, 0, 13.5], interact: { verb: 'Strike', label: 'Training dummy', action: 'dummy' } },
  { id: 'train-rack', type: 'weaponRack', room: 'training', pos: [21, 0, 0.55] },
  { id: 'train-tablet', type: 'tablet', room: 'training', pos: [14.6, 0, 12.2], rotY: H, interact: { verb: 'Study', label: 'Tablet of the Seven Forms', action: 'tablet' } },
  { id: 'train-gong', type: 'gong', room: 'training', pos: [29.45, 0, 9], rotY: -H, interact: { verb: 'Strike', label: 'Meditation gong', action: 'gong' } },
  { id: 'train-cushion-1', type: 'cushion', room: 'training', pos: [17, 0, 18.4] },
  { id: 'train-cushion-2', type: 'cushion', room: 'training', pos: [19, 0, 18.4] },
  { id: 'train-cushion-3', type: 'cushion', room: 'training', pos: [21, 0, 18.4] },
  { id: 'train-glass-1', type: 'stainedGlass', room: 'training', pos: [29.73, 3.6, 3.5], rotY: -H, variant: 0 },
  { id: 'train-glass-2', type: 'stainedGlass', room: 'training', pos: [29.73, 3.6, 14.5], rotY: -H, variant: 1 },
  { id: 'train-glass-3', type: 'stainedGlass', room: 'training', pos: [24, 3.6, 19.73], rotY: P, variant: 2 },
  { id: 'train-sconce-1', type: 'sconce', room: 'training', pos: [12.28, 3, 5], rotY: H },
  { id: 'train-sconce-2', type: 'sconce', room: 'training', pos: [12.28, 3, 11], rotY: H },
  { id: 'train-chandelier', type: 'chandelier', room: 'training', pos: [21, 5.4, 9], variant: 0 },

  // ---------------------------------------------------------------- corridor
  { id: 'corr-rug', type: 'rug', room: 'corridor', pos: [0, 0, -14], size: [1.6, 10], variant: 2 },
  { id: 'corr-sconce-1', type: 'sconce', room: 'corridor', pos: [-1.93, 2.4, -11], rotY: H },
  { id: 'corr-sconce-2', type: 'sconce', room: 'corridor', pos: [1.93, 2.4, -11], rotY: -H },
  { id: 'corr-sconce-3', type: 'sconce', room: 'corridor', pos: [-1.93, 2.4, -17], rotY: H },
  { id: 'corr-sconce-4', type: 'sconce', room: 'corridor', pos: [1.93, 2.4, -17], rotY: -H },
  { id: 'corr-painting', type: 'painting', room: 'corridor', pos: [1.93, 2.3, -14], rotY: -H, variant: 2 },

  // ----- Hidden archive
  ...shelves('archive', [-7.48, -17.6], [0, 2.6], 2, H, 'archive-shelf'),
  { id: 'archive-table', type: 'readingTable', room: 'archive', pos: [-5.2, 0, -16.4], rotY: 0 },
  { id: 'archive-rug', type: 'rug', room: 'archive', pos: [-5, 0, -14], size: [2.4, 8], variant: 2 },

  // ---------------------------------------------------------------- portal chamber
  { id: 'portal-dais', type: 'dais', room: 'portal', pos: [0, 0, -31] },
  { id: 'portal-ring', type: 'portalRing', room: 'portal', pos: [0, 0.3, -32.5], interact: { verb: 'Touch', label: 'The Gate of Many Worlds', action: 'portal', loreId: 'gate' } },
  { id: 'portal-obelisk-1', type: 'obelisk', room: 'portal', pos: [-8, 0, -24] },
  { id: 'portal-obelisk-2', type: 'obelisk', room: 'portal', pos: [8, 0, -24] },
  { id: 'portal-obelisk-3', type: 'obelisk', room: 'portal', pos: [-8, 0, -37] },
  { id: 'portal-obelisk-4', type: 'obelisk', room: 'portal', pos: [8, 0, -37] },
  { id: 'portal-glass-w', type: 'stainedGlass', room: 'portal', pos: [-10.73, 4.5, -30.5], rotY: H, variant: 3 },
  { id: 'portal-glass-e', type: 'stainedGlass', room: 'portal', pos: [10.73, 4.5, -30.5], rotY: -H, variant: 3 },

  // ---------------------------------------------------------------- relics (upper floor)
  { id: 'relic-orb', type: 'relicCase', room: 'relics', pos: [-4.5, 5, -11.5], variant: 0, interact: { verb: 'Examine', label: 'Orb of Tamed Storms', action: 'lore', loreId: 'orb' } },
  { id: 'relic-staff', type: 'relicCase', room: 'relics', pos: [4.5, 5, -11.5], variant: 1, interact: { verb: 'Examine', label: 'Staff of the Watchful Moon', action: 'lore', loreId: 'staff' } },
  { id: 'relic-gauntlet', type: 'relicCase', room: 'relics', pos: [-4.5, 5, -15.5], variant: 2, interact: { verb: 'Examine', label: 'Gauntlet of Ashen Hours', action: 'lore', loreId: 'gauntlet' } },
  { id: 'relic-mask', type: 'relicCase', room: 'relics', pos: [4.5, 5, -15.5], variant: 3, interact: { verb: 'Examine', label: 'Mask of the Quiet King', action: 'lore', loreId: 'mask' } },
  { id: 'relic-cloak', type: 'cloakStand', room: 'relics', pos: [0, 5, -19.1], interact: { verb: 'Examine', label: 'The crimson cloak', action: 'lore', loreId: 'cloak' } },
  { id: 'relic-rug', type: 'rug', room: 'relics', pos: [0, 5, -13.5], size: [2.4, 9], variant: 0 },
  { id: 'relic-sconce-1', type: 'sconce', room: 'relics', pos: [-7.72, 7.4, -13.5], rotY: H },
  { id: 'relic-sconce-2', type: 'sconce', room: 'relics', pos: [7.72, 7.4, -13.5], rotY: -H },
];

// ------------------------------------------------------------------ lights

export interface LightDef {
  id: string;
  room: RoomId;
  pos: [number, number, number];
  color: string;
  intensity: number;
  distance: number;
  flicker?: boolean;
}

export const LIGHTS: LightDef[] = [
  { id: 'l-foyer', room: 'foyer', pos: [0, 3.9, 25.5], color: '#ffb36b', intensity: 18, distance: 12, flicker: true },
  { id: 'l-hall-chandelier', room: 'hall', pos: [0, 6.8, 6], color: '#ffb36b', intensity: 90, distance: 26, flicker: true },
  { id: 'l-hall-south', room: 'hall', pos: [0, 3.5, 17], color: '#ff9f55', intensity: 22, distance: 12 },
  { id: 'l-hall-mezz', room: 'hall', pos: [0, 7.0, -4.5], color: '#ffae66', intensity: 18, distance: 12 },
  { id: 'l-library-1', room: 'library', pos: [-22, 4.8, 6.5], color: '#ffb066', intensity: 34, distance: 15, flicker: true },
  { id: 'l-library-2', room: 'library', pos: [-22, 4.8, 13.5], color: '#ffb066', intensity: 34, distance: 15, flicker: true },
  { id: 'l-training', room: 'training', pos: [21, 4.8, 9], color: '#ffc58a', intensity: 48, distance: 20 },
  { id: 'l-corridor', room: 'corridor', pos: [0, 3.2, -14], color: '#ff9446', intensity: 14, distance: 10, flicker: true },
  { id: 'l-archive', room: 'archive', pos: [-5, 3.4, -14], color: '#ffb070', intensity: 10, distance: 9, flicker: true },
  { id: 'l-portal', room: 'portal', pos: [0, 3.2, -30.5], color: '#ff7a1a', intensity: 70, distance: 22, flicker: true },
  { id: 'l-relics', room: 'relics', pos: [0, 8.6, -14], color: '#ffc58a', intensity: 34, distance: 14 },
];

export const PLAYER_SPAWN = { position: [0, 0.05, 27.6] as [number, number, number], yaw: 0 };

// ------------------------------------------------------------------ helpers

export function roomById(id: RoomId): RoomDef {
  const r = ROOMS.find((r) => r.id === id);
  if (!r) throw new Error(`Unknown room ${id}`);
  return r;
}

/** Find the room containing a world position (feet position). */
export function roomAt(x: number, y: number, z: number): RoomDef | null {
  let best: RoomDef | null = null;
  for (const r of ROOMS) {
    if (x >= r.min[0] && x <= r.max[0] && z >= r.min[2] && z <= r.max[2] && y >= r.min[1] - 0.5 && y < r.max[1]) {
      // Prefer the room whose floor is closest below the player (upper floors).
      if (!best || r.min[1] > best.min[1]) best = r;
    }
  }
  return best;
}

export interface Aabb {
  min: [number, number, number];
  max: [number, number, number];
}

/** World-space AABB of a prop's collider, or null if it has none. */
export function propAabb(p: PropDef): Aabb | null {
  const fp = PROP_FOOTPRINTS[p.type];
  if (fp.kind === 'none') return null;
  let hx: number, hy: number, hz: number;
  if (fp.kind === 'box') [hx, hy, hz] = fp.half;
  else {
    hx = hz = fp.radius;
    hy = fp.halfHeight;
  }
  const quarterTurns = Math.round((p.rotY ?? 0) / (Math.PI / 2));
  if (Math.abs(quarterTurns) % 2 === 1) [hx, hz] = [hz, hx];
  return {
    min: [p.pos[0] - hx, p.pos[1], p.pos[2] - hz],
    max: [p.pos[0] + hx, p.pos[1] + hy * 2, p.pos[2] + hz],
  };
}

/** Walls of a room with their openings, in wall-local coordinates. */
export interface WallSpec {
  room: RoomId;
  side: WallSide;
  /** World origin of the wall's local (u=0, v=0) corner at the interior face plane line. */
  length: number;
  height: number;
  /** Start of the wall along its axis in world coords. */
  start: number;
  openings: { u0: number; u1: number; v0: number; v1: number; arch: boolean; doorway: string }[];
  windows: { u: number; v: number; r: number; id: string }[];
}

export function wallSpecs(room: RoomDef): WallSpec[] {
  const T = WALL_THICKNESS;
  const [x0, y0, z0] = room.min;
  const [x1, y1, z1] = room.max;
  const height = y1 - y0;
  const sides: { side: WallSide; plane: 'x' | 'z'; at: number; start: number; end: number }[] = [
    { side: 'north', plane: 'z', at: z0, start: x0, end: x1 },
    { side: 'south', plane: 'z', at: z1, start: x0, end: x1 },
    { side: 'west', plane: 'x', at: x0, start: z0 + T, end: z1 - T },
    { side: 'east', plane: 'x', at: x1, start: z0 + T, end: z1 - T },
  ];
  return sides.map((s) => {
    const openings = DOORWAYS.filter(
      (d) => d.rooms.includes(room.id) && d.plane === s.plane && Math.abs(d.at - s.at) < 1e-6,
    ).map((d) => ({
      u0: d.center - d.width / 2 - s.start,
      u1: d.center + d.width / 2 - s.start,
      v0: Math.max(0, d.bottom - y0),
      v1: Math.min(height, d.bottom - y0 + d.height),
      arch: d.arch,
      doorway: d.id,
    }));
    const windows = WINDOWS.filter((w) => w.room === room.id && w.side === s.side).map((w) => ({
      u: w.center - s.start,
      v: w.y - y0,
      r: w.radius,
      id: w.id,
    }));
    return { room: room.id, side: s.side, length: s.end - s.start, height, start: s.start, openings, windows };
  });
}

/**
 * Splits a wall into solid boxes around its openings (for collision and
 * for wainscot/trim placement). Returned in wall-local u/v coordinates.
 */
export function wallSolidRects(w: WallSpec): { u0: number; u1: number; v0: number; v1: number }[] {
  const ops = [...w.openings].sort((a, b) => a.u0 - b.u0);
  const rects: { u0: number; u1: number; v0: number; v1: number }[] = [];
  // Vertical strips between openings (full height).
  const cuts = ops.map((o) => [o.u0, o.u1] as [number, number]);
  // Merge overlapping opening spans (e.g. stacked doors on one wall).
  const merged: [number, number][] = [];
  for (const c of cuts) {
    const last = merged[merged.length - 1];
    if (last && c[0] <= last[1]) last[1] = Math.max(last[1], c[1]);
    else merged.push([...c] as [number, number]);
  }
  let u = 0;
  for (const [a, b] of merged) {
    if (a > u) rects.push({ u0: u, u1: a, v0: 0, v1: w.height });
    u = b;
  }
  if (u < w.length) rects.push({ u0: u, u1: w.length, v0: 0, v1: w.height });
  // Above/below each merged span, fill the vertical gaps between openings.
  for (const [a, b] of merged) {
    const inSpan = ops.filter((o) => o.u0 < b && o.u1 > a).sort((p, q) => p.v0 - q.v0);
    let v = 0;
    for (const o of inSpan) {
      if (o.v0 > v) rects.push({ u0: a, u1: b, v0: v, v1: o.v0 });
      v = Math.max(v, o.v1);
    }
    if (v < w.height) rects.push({ u0: a, u1: b, v0: v, v1: w.height });
  }
  return rects;
}

/** Converts a wall-local rect into a world-space AABB. */
export function wallRectToAabb(room: RoomDef, w: WallSpec, r: { u0: number; u1: number; v0: number; v1: number }): Aabb {
  const T = WALL_THICKNESS;
  const y0 = room.min[1];
  const [x0, , z0] = room.min;
  const [x1, , z1] = room.max;
  const a = w.start + r.u0;
  const b = w.start + r.u1;
  switch (w.side) {
    case 'north':
      return { min: [a, y0 + r.v0, z0], max: [b, y0 + r.v1, z0 + T] };
    case 'south':
      return { min: [a, y0 + r.v0, z1 - T], max: [b, y0 + r.v1, z1] };
    case 'west':
      return { min: [x0, y0 + r.v0, a], max: [x0 + T, y0 + r.v1, b] };
    case 'east':
      return { min: [x1 - T, y0 + r.v0, a], max: [x1, y0 + r.v1, b] };
  }
}
