import type { RegionId } from '../regions/regions';
import type { CampaignData } from '../campaign/types';

export type HairStyle = 'short' | 'bun' | 'long' | 'bald' | 'cropped' | 'curly' | 'cap';
export type Outfit = 'robe' | 'coat' | 'casual' | 'apprentice' | 'seamwright' | 'vest';
export type Gesture = 'none' | 'wave' | 'point' | 'shrug' | 'bow' | 'think' | 'nod' | 'open' | 'cower' | 'cheer';

/** How a character looks. Everything is procedural geometry, shared between characters. */
export interface CharacterLook {
  skin: string;
  hair: string;
  hairStyle: HairStyle;
  outfit: Outfit;
  primary: string;
  secondary: string;
  accent: string;
  /** Overall scale (1 ≈ 1.78 m). */
  height: number;
  /** Shoulder/waist width multiplier. */
  build: number;
  beard?: boolean;
  glasses?: boolean;
  /** Glowing, translucent figure (spirits, projections). */
  spectral?: string;
}

export type Behaviour =
  | { kind: 'idle' }
  | { kind: 'patrol'; path: [number, number, number][]; speed?: number; pause?: number }
  | { kind: 'wander'; radius: number };

export interface Placement {
  /** First placement whose condition holds is used; none = not present. */
  when: (c: CampaignData) => boolean;
  region: RegionId;
  position: [number, number, number];
  yaw: number;
  behaviour?: Behaviour;
  /** Default pose when idle. */
  pose?: Gesture;
}

export interface NPCDef {
  id: string;
  name: string;
  title?: string;
  look: CharacterLook;
  placements: Placement[];
  /** Voice: base pitch of the dialogue murmur (Hz). */
  voice: number;
  /** Civilians react with fear to enemies and flee. */
  civilian?: boolean;
  /** Can be talked to. */
  talk?: boolean;
}
