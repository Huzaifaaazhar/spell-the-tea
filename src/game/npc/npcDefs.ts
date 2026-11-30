import type { NPCDef } from './types';
import type { CampaignData } from '../campaign/types';
import { REGION_INFO, type RegionId } from '../regions/regions';

const L = (r: RegionId, x: number, y: number, z: number): [number, number, number] => {
  const o = REGION_INFO[r].origin;
  return [o.x + x, o.y + y, o.z + z];
};
const done = (c: CampaignData, id: string) => c.missions[id]?.status === 'completed';
const active = (c: CampaignData, id: string) => c.missions[id]?.status === 'active';
const stage = (c: CampaignData, id: string) => (active(c, id) ? c.missions[id].stage : -1);
const flag = (c: CampaignData, f: string) => c.flags.includes(f);

/** The cast. Characters are original apart from Wong, the Sanctum's librarian. */
export const NPCS: NPCDef[] = [
  {
    id: 'wong',
    name: 'Wong',
    title: 'Librarian of the Sanctum',
    voice: 118,
    talk: true,
    look: { skin: '#b98a64', hair: '#151110', hairStyle: 'bald', outfit: 'robe', primary: '#5a2a18', secondary: '#c48a3c', accent: '#2a1610', height: 1.02, build: 1.22 },
    placements: [
      // In the training hall while teaching the first wards.
      { when: (c) => active(c, 'm1-wards'), region: 'sanctum', position: [19.5, 0, 3.6], yaw: -Math.PI / 2 - 0.4, pose: 'none' },
      // By the Orrery in the epilogue.
      { when: (c) => done(c, 'm5-seamwright'), region: 'sanctum', position: [-3.2, 0, 8.6], yaw: Math.PI / 2 + 0.3, pose: 'none' },
      // Usually: the great hall, keeping an eye on the Orrery.
      { when: () => true, region: 'sanctum', position: [-4.2, 0, 2.2], yaw: 0.5, pose: 'none' },
    ],
  },
  {
    id: 'maya',
    name: 'Maya Okafor',
    title: 'Apprentice of the Sanctum',
    voice: 205,
    talk: true,
    look: { skin: '#6b4430', hair: '#1c1210', hairStyle: 'curly', outfit: 'apprentice', primary: '#2e4a6a', secondary: '#d9b36a', accent: '#a83a2a', height: 0.95, build: 0.92 },
    placements: [
      { when: (c) => stage(c, 'm2-library') >= 2 || done(c, 'm2-library'), region: 'sanctum', position: [17.2, 0, 15.4], yaw: 2.5, pose: 'none' },
    ],
  },
  {
    id: 'theo',
    name: 'Theo Marchetti',
    title: 'Newsstand owner, Bleecker Street',
    voice: 140,
    talk: true,
    civilian: true,
    look: { skin: '#d8a67e', hair: '#d8d2c6', hairStyle: 'cap', outfit: 'vest', primary: '#3e5a3a', secondary: '#6a5a48', accent: '#c8a040', height: 0.96, build: 1.12, glasses: true },
    placements: [{ when: () => true, region: 'newyork', position: L('newyork', 13.2, 0, 9.4), yaw: 0.4, pose: 'none' }],
  },
  {
    id: 'ruiz',
    name: 'Det. Lena Ruiz',
    title: 'NYPD, Sixth Precinct',
    voice: 182,
    talk: true,
    look: { skin: '#a87452', hair: '#2a1a12', hairStyle: 'bun', outfit: 'coat', primary: '#6a5a44', secondary: '#25262e', accent: '#c8b070', height: 0.99, build: 0.98 },
    placements: [
      { when: (c) => c.chapter >= 3 || flag(c, 'ny-open'), region: 'newyork', position: L('newyork', -35, 0, 13.6), yaw: Math.PI / 2 + 0.3, pose: 'none' },
      { when: (c) => done(c, 'm1-wards'), region: 'newyork', position: L('newyork', -40, 0, 13.6), yaw: Math.PI / 2, pose: 'none' },
    ],
  },
  {
    id: 'archivist',
    name: 'The Archivist',
    title: 'Keeper of the Proving Grounds',
    voice: 96,
    talk: true,
    look: { skin: '#cfe6ff', hair: '#e8f4ff', hairStyle: 'long', outfit: 'robe', primary: '#4a6a9a', secondary: '#bcd8ff', accent: '#ffffff', height: 1.08, build: 1.0, beard: true, spectral: '#8ac4ff' },
    placements: [{ when: () => true, region: 'mystic', position: L('mystic', 6.2, 0, 24.6), yaw: -0.95, pose: 'none' }],
  },
  // ---------------------------------------------------------------- civilians of the Village
  {
    id: 'civ-jogger',
    name: 'Jogger',
    voice: 170,
    civilian: true,
    look: { skin: '#e0b090', hair: '#8a5a2a', hairStyle: 'cropped', outfit: 'casual', primary: '#d24a5a', secondary: '#2a2a36', accent: '#ffffff', height: 0.98, build: 0.95 },
    placements: [
      {
        when: () => true,
        region: 'newyork',
        position: L('newyork', -30, 0, 20.5),
        yaw: 0,
        behaviour: { kind: 'patrol', speed: 2.6, pause: 0.5, path: [L('newyork', -30, 0, 20.6), L('newyork', 36, 0, 20.6), L('newyork', 36, 0, 21.2), L('newyork', -30, 0, 21.2)] },
      },
    ],
  },
  {
    id: 'civ-reader',
    name: 'Commuter',
    voice: 150,
    civilian: true,
    look: { skin: '#8a5a3c', hair: '#151010', hairStyle: 'short', outfit: 'casual', primary: '#2a3a5a', secondary: '#3a3430', accent: '#c8c0b0', height: 1.03, build: 1.05 },
    placements: [
      {
        when: () => true,
        region: 'newyork',
        position: L('newyork', 26, 0, 9.6),
        yaw: 0,
        behaviour: { kind: 'patrol', speed: 1.2, pause: 2.5, path: [L('newyork', 26, 0, 9.6), L('newyork', 40, 0, 9.6), L('newyork', 26, 0, 9.6), L('newyork', 20, 0, 9.8)] },
      },
    ],
  },
  {
    id: 'civ-walker',
    name: 'Dog walker',
    voice: 190,
    civilian: true,
    look: { skin: '#f0c8a8', hair: '#c89048', hairStyle: 'long', outfit: 'casual', primary: '#7a5a9a', secondary: '#3a3a44', accent: '#f0e0c0', height: 0.94, build: 0.9 },
    placements: [
      {
        when: (c) => c.chapter >= 3,
        region: 'newyork',
        position: L('newyork', -20, 0, 34),
        yaw: 0,
        behaviour: { kind: 'patrol', speed: 1.1, pause: 3, path: [L('newyork', -20, 0, 34), L('newyork', -12, 0, 48), L('newyork', -24, 0, 54), L('newyork', -28, 0, 40)] },
      },
    ],
  },
  // Trapped in Mercer Alley until the rubble is lifted.
  ...[0, 1].map(
    (i): NPCDef => ({
      id: `civ-trapped-${i}`,
      name: i === 0 ? 'Frightened cook' : 'Delivery rider',
      voice: 160 + i * 30,
      civilian: true,
      talk: true,
      look: i === 0 ? { skin: '#c8906a', hair: '#2a2018', hairStyle: 'short', outfit: 'casual', primary: '#efefe6', secondary: '#3a3a3a', accent: '#c84a3a', height: 1.0, build: 1.1 } : { skin: '#5a3a2a', hair: '#0e0a08', hairStyle: 'cap', outfit: 'casual', primary: '#e6a23a', secondary: '#2a3040', accent: '#1a1a1a', height: 0.97, build: 0.95 },
      placements: [
        { when: (c) => c.flags.includes('alley-freed'), region: 'newyork', position: L('newyork', 66 - i * 1.4, 0, 53.4 + i * 1.6), yaw: Math.PI / 2, pose: 'wave' },
        { when: () => true, region: 'newyork', position: L('newyork', 99.5, 0, 53.6 + i * 1.8), yaw: -Math.PI / 2, pose: 'cower' },
      ],
    }),
  ),
  // Sheltering in the Night Owl Diner.
  ...[0, 1, 2].map(
    (i): NPCDef => ({
      id: `civ-diner-${i}`,
      name: ['Waitress', 'Night-shift nurse', 'Student'][i],
      voice: [210, 175, 150][i],
      civilian: true,
      look: [
        { skin: '#e8b898', hair: '#a8382a', hairStyle: 'bun', outfit: 'casual', primary: '#5aa0a8', secondary: '#f0f0f0', accent: '#d84a5a', height: 0.95, build: 0.92 },
        { skin: '#7a4a32', hair: '#1a1210', hairStyle: 'curly', outfit: 'casual', primary: '#4a8a7a', secondary: '#4a8a7a', accent: '#ffffff', height: 0.97, build: 1.0 },
        { skin: '#f2d2b2', hair: '#3a2a1a', hairStyle: 'cropped', outfit: 'casual', primary: '#3a4a2a', secondary: '#5a4a3a', accent: '#e0c040', height: 1.0, build: 0.96 },
      ][i] as NPCDef['look'],
      placements: [{ when: (c) => c.chapter >= 3, region: 'newyork', position: L('newyork', -76 + i * 2.2, 0, 34.6 - (i % 2) * 1.6), yaw: Math.PI / 2 + (i - 1) * 0.5, pose: 'none' }],
    }),
  ),
];

export const npcById = (id: string) => NPCS.find((n) => n.id === id);
