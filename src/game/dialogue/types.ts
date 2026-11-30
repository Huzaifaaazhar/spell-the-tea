import type { Gesture } from '../npc/types';
import type { CampaignEvent } from '../campaign/types';

export interface DialogueLine {
  /** NPC id, or 'strange' for the player character. */
  speaker: string;
  text: string;
  gesture?: Gesture;
}

export interface DialogueChoice {
  text: string;
  next: string;
}

export interface DialogueNode {
  lines: DialogueLine[];
  /** Branches offered after the lines. */
  choices?: DialogueChoice[];
  /** Otherwise continue here (or end). */
  next?: string;
  /** Fired when the node finishes. */
  events?: CampaignEvent[];
  /** Lore entry unlocked by hearing this node. */
  lore?: string;
}

export interface DialogueScript {
  id: string;
  npc: string;
  start: string;
  nodes: Record<string, DialogueNode>;
  /** Counts as the 'talk' objective for this npc when finished (default true). */
  counts?: boolean;
}
