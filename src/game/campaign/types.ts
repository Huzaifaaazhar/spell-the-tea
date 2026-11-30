import type { SpellCommandType } from '../spells/commands';
import type { RegionId } from '../regions/regions';

/** Things that happen in the world which objectives listen for. */
export type CampaignEventType =
  | 'reach' // entered a named location zone
  | 'investigate' // interacted with / examined an object
  | 'talk' // finished a conversation (id = npc id, or `npc:node`)
  | 'defeat' // an encounter was cleared (id = encounter id)
  | 'kill' // an enemy died (id = archetype)
  | 'protect-fail' // a protected character went down (id = character id)
  | 'portal' // a portal opened to / was crossed into a region (id = region)
  | 'puzzle' // a puzzle or mechanism was solved (id = puzzle id)
  | 'relic' // a relic or collectible was picked up (id = item id)
  | 'survive' // survived an encounter (id = encounter id)
  | 'cast' // a spell activated (id = spell type)
  | 'enter' // arrived in a region (id = region)
  | 'flag' // a script set a story flag (id = flag)
  | 'training'; // a training challenge finished (id = challenge id, value = rank 0..3)

export interface CampaignEvent {
  type: CampaignEventType;
  id: string;
  value?: number;
}

export type ObjectiveType = 'reach' | 'investigate' | 'talk' | 'defeat' | 'protect' | 'portal' | 'puzzle' | 'relic' | 'survive' | 'timed' | 'cast' | 'enter' | 'flag' | 'training';

export interface Marker {
  region: RegionId;
  position: [number, number, number];
}

export interface ObjectiveDef {
  id: string;
  type: ObjectiveType;
  text: string;
  /** What completes it: a location / object / npc / encounter / puzzle / relic / region / spell / flag id. */
  target: string;
  /** Any of these targets counts (with `count`, each distinct target counts once). */
  targets?: string[];
  count?: number;
  optional?: boolean;
  /** Objectives sharing a stage run in parallel; the next stage starts when the required ones are done. */
  stage: number;
  /** Timed objectives fail (and reset) if not completed in time. */
  timeLimitSec?: number;
  /** For 'training': minimum rank (1 bronze, 2 silver, 3 gold). */
  minRank?: number;
  marker?: Marker;
  hint?: string;
}

export interface MissionRewards {
  xp: number;
  unlockSpells?: SpellCommandType[];
  unlockRegions?: RegionId[];
  flags?: string[];
  /** Mastery XP granted per spell. */
  mastery?: Partial<Record<SpellCommandType, number>>;
  chapter?: number;
}

export interface MissionDef {
  id: string;
  chapter: number;
  kind: 'main' | 'side';
  title: string;
  location: RegionId;
  /** Narrative introduction shown when the mission starts. */
  intro: string;
  objectives: ObjectiveDef[];
  requiredSpells: SpellCommandType[];
  encounters: string[];
  interactables: string[];
  rewards: MissionRewards;
  /** Narrative outcome shown when it is completed. */
  outcome: string;
  requires: { missions?: string[]; flags?: string[]; chapter?: number };
  /** Granted when the mission starts (so the player can use what it teaches). */
  onStart?: { unlockSpells?: SpellCommandType[]; flags?: string[]; unlockRegions?: RegionId[] };
  /** Main missions start by themselves when unlocked. */
  autoStart?: boolean;
}

export type MissionStatus = 'locked' | 'available' | 'active' | 'completed';

export interface ObjectiveState {
  progress: number;
  done: boolean;
  /** Distinct targets already counted. */
  seen: string[];
  /** When a timed objective's clock started. */
  startedAt?: number;
  failures?: number;
}

export interface MissionState {
  status: MissionStatus;
  stage: number;
  objectives: Record<string, ObjectiveState>;
  startedAt?: number;
  completedAt?: number;
}

export interface TrainingRecord {
  best: number;
  rank: number;
  attempts: number;
}

/** Everything about campaign progress that is saved. */
export interface CampaignData {
  missions: Record<string, MissionState>;
  flags: string[];
  chapter: number;
  /** The mission whose objectives the HUD tracks. */
  tracked: string | null;
  unlockedSpells: SpellCommandType[];
  unlockedRegions: RegionId[];
  /** Where the sling ring / Gate of Many Worlds currently leads. */
  attuned: RegionId | null;
  /** Sorcerer experience (all sources). */
  xp: number;
  collected: string[];
  training: Record<string, TrainingRecord>;
  /** Locations already visited (for the map). */
  visited: string[];
}

export type CampaignEffect =
  | { kind: 'mission-start'; mission: string }
  | { kind: 'objective-complete'; mission: string; objective: string; optional: boolean }
  | { kind: 'objective-progress'; mission: string; objective: string; progress: number; count: number }
  | { kind: 'objective-failed'; mission: string; objective: string }
  | { kind: 'stage'; mission: string; stage: number }
  | { kind: 'mission-complete'; mission: string }
  | { kind: 'unlock-spell'; spell: SpellCommandType }
  | { kind: 'unlock-region'; region: RegionId }
  | { kind: 'chapter'; chapter: number }
  | { kind: 'xp'; amount: number; total: number; rankUp: number | null }
  | { kind: 'flag'; flag: string };
