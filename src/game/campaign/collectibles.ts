import { REGION_INFO, type RegionId } from '../regions/regions';
import type { CampaignData } from './types';
import { missionById } from './missions';

export type CollectibleKind = 'artefact' | 'journal' | 'shard';

/** How a collectible is made reachable. */
export type Gate =
  | { kind: 'none' }
  | { kind: 'flag'; flag: string; hint: string }
  | { kind: 'astral'; hint: string }
  | { kind: 'objective'; mission: string; objective: string };

export interface CollectibleDef {
  id: string;
  kind: CollectibleKind;
  name: string;
  region: RegionId;
  position: [number, number, number];
  /** Shown in the collection screen (and as a journal page when picked up). */
  text: string;
  gate: Gate;
  xp: number;
}

const L = (r: RegionId, x: number, y: number, z: number): [number, number, number] => {
  const o = REGION_INFO[r].origin;
  return [o.x + x, o.y + y, o.z + z];
};

export const COLLECTIBLES: CollectibleDef[] = [
  // ---------------------------------------------------------------- Concord shards (story)
  { id: 'shard-1', kind: 'shard', name: 'First Concord shard', region: 'newyork', position: L('newyork', 55, 0.9, 15), text: 'A sliver of the Orrery’s seventh ring, warm to the touch, its edge cut perfectly straight.', gate: { kind: 'objective', mission: 'm1-street', objective: 'shard' }, xp: 0 },
  { id: 'shard-2', kind: 'shard', name: 'Second Concord shard', region: 'mystic', position: L('mystic', 0, 1.1, -38.5), text: 'Kept by the Warden for eleven years. It hums the same note as the Orrery.', gate: { kind: 'objective', mission: 'm4-mystic', objective: 'shard' }, xp: 0 },
  { id: 'shard-3', kind: 'shard', name: 'Last Concord shard', region: 'dark', position: L('dark', 0, 19.6, -40), text: 'Voss wove this into the heart of his loom. Without it, the Orrery cannot close.', gate: { kind: 'objective', mission: 'm4-dark', objective: 'shard' }, xp: 0 },
  { id: 'relic-seam-sigil', kind: 'artefact', name: 'The stitched sigil', region: 'sanctum', position: [-6.8, 1.05, -11.2], text: 'A Kamar-Taj training mark, unpicked and re-sewn with silver thread. It belonged to Kaelen Voss.', gate: { kind: 'flag', flag: 'archive-open', hint: 'Locked in the hidden archive.' }, xp: 10 },

  // ---------------------------------------------------------------- Sanctum
  { id: 'relic-mezz-bell', kind: 'artefact', name: 'Bell of Quiet Hours', region: 'sanctum', position: [-10.6, 5.8, -6.6], text: 'Rung once, it silences a room for an hour. Wong keeps it behind a warded grate “for everyone’s sake”.', gate: { kind: 'flag', flag: 'grate-open', hint: 'Behind a warded grate. A quick lash might pull it open.' }, xp: 25 },
  { id: 'relic-astral-feather', kind: 'artefact', name: 'Feather of the Astral Heron', region: 'sanctum', position: [9.2, 1.2, -38.2], text: 'Visible only to a spirit. It weighs nothing, even in the hand of the body.', gate: { kind: 'astral', hint: 'Something here can only be touched out of body.' }, xp: 25 },
  { id: 'journal-wong', kind: 'journal', name: 'Wong’s kitchen notebook', region: 'sanctum', position: [-26.2, 0.86, 6.6], text: '“Day 4,012. The Orrery’s seventh ring has a hairline crack. I polished it. It did not like that. Note: buy more rice.”', gate: { kind: 'none' }, xp: 10 },

  // ---------------------------------------------------------------- New York
  { id: 'relic-rooftop-compass', kind: 'artefact', name: 'Brass compass that points home', region: 'newyork', position: L('newyork', 114, 9.8, 55), text: 'Left on a rooftop by someone who walks the city at night. The needle always points to the Sanctum.', gate: { kind: 'none' }, xp: 30 },
  { id: 'relic-statue-hourglass', kind: 'artefact', name: 'Hourglass of the Founder', region: 'newyork', position: L('newyork', 0, 2.3, 79.2), text: 'Held in the statue’s hands before it broke. The sand falls upward.', gate: { kind: 'flag', flag: 'statue-restored', hint: 'The statue broke last winter. If only it could be unbroken.' }, xp: 30 },
  { id: 'relic-garden-lantern', kind: 'artefact', name: 'Lantern of the Hidden Garden', region: 'newyork', position: L('newyork', -30, 30.9, -52), text: 'It lights only things that do not want to be seen.', gate: { kind: 'none' }, xp: 30 },
  { id: 'journal-voss-1', kind: 'journal', name: 'Voss’s notes, page 1', region: 'newyork', position: L('newyork', -70, 1.08, 28.4), text: '“The walls between worlds were drawn by frightened people. Every famine, every war, began with a wall. I will take the walls down.”', gate: { kind: 'none' }, xp: 15 },
  { id: 'journal-voss-2', kind: 'journal', name: 'Voss’s notes, page 2', region: 'newyork', position: L('newyork', 70, 1.02, 56.2), text: '“Testing seams in the Village. Small ones first. The city hardly notices; it is used to things that should not be possible.”', gate: { kind: 'none' }, xp: 15 },

  // ---------------------------------------------------------------- Mystic Realm
  { id: 'relic-ledge-bowl', kind: 'artefact', name: 'Begging bowl of the first master', region: 'mystic', position: L('mystic', -24.4, 0.6, -0.4), text: 'The first master of the Proving Grounds owned nothing but this bowl. Students still leave it full.', gate: { kind: 'none' }, xp: 30 },
  { id: 'journal-archivist', kind: 'journal', name: 'The Archivist’s register', region: 'mystic', position: L('mystic', 4.2, 1.15, 26.8), text: '“Kaelen Voss. Gifted. Impatient. Broke four seals in a single night and wept when he did it. I did not stop him. I should have.”', gate: { kind: 'none' }, xp: 15 },

  // ---------------------------------------------------------------- Dark Dimension
  { id: 'relic-dark-eye', kind: 'artefact', name: 'Unblinking eye-stone', region: 'dark', position: L('dark', -10.8, 13.6, -8), text: 'Grown inside a crystal of the Dark Dimension. It watches whoever holds it, politely.', gate: { kind: 'flag', flag: 'eye-freed', hint: 'Sealed inside a crystal that is not quite here. Tear it loose.' }, xp: 30 },
  { id: 'journal-voss-3', kind: 'journal', name: 'Voss’s notes, page 3', region: 'dark', position: L('dark', 6.5, 18.9, -22), text: '“Nine threads, nine worlds. When the loom pulls them together there will be no more outside. Everyone will be home.”', gate: { kind: 'none' }, xp: 15 },

  // ---------------------------------------------------------------- Fractured Dimension
  { id: 'relic-echo-mirror', kind: 'artefact', name: 'Mirror of echoes', region: 'fractured', position: L('fractured', 0, 1.2, -42.5), text: 'It shows the room it was in, in a world that no longer exists.', gate: { kind: 'none' }, xp: 30 },
  { id: 'journal-voss-4', kind: 'journal', name: 'Voss’s notes, last page', region: 'fractured', position: L('fractured', 3.6, 1.05, 35.4), text: '“If Strange reads this, he will think I am cruel. I am the only one of us who is trying to be kind.”', gate: { kind: 'none' }, xp: 15 },
];

export const collectibleById = (id: string) => COLLECTIBLES.find((c) => c.id === id);

export function isReachable(c: CollectibleDef, data: CampaignData) {
  switch (c.gate.kind) {
    case 'none':
    case 'astral':
      return true;
    case 'flag':
      return data.flags.includes(c.gate.flag);
    case 'objective': {
      // Mission items appear once the mission reaches the stage that asks for them.
      const st = data.missions[c.gate.mission];
      const o = missionById(c.gate.mission)?.objectives.find((x) => x.id === (c.gate as { objective: string }).objective);
      return !!st && !!o && st.status === 'active' && st.stage >= o.stage && !st.objectives[o.id]?.done;
    }
  }
}

export const ARTEFACT_COUNT = COLLECTIBLES.filter((c) => c.kind === 'artefact').length;
