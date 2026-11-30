import { create } from 'zustand';
import type { SpellCommandType } from '../spells/commands';

export type ChallengeId = 'shield-hold' | 'blast-targets' | 'tk-place' | 'portal-doors' | 'bands-bind' | 'gesture-forms' | 'combo-trial';

export interface ChallengeDef {
  id: ChallengeId;
  title: string;
  /** One line shown on the sigil and when it starts. */
  brief: string;
  spells: SpellCommandType[];
  /** Seconds. */
  duration: number;
  /** How the score reads in the HUD. */
  unit: 'hits' | 'blocked' | 'seconds left' | 'correct';
  /** Score needed for bronze, silver and gold. */
  ranks: [number, number, number];
  /** Sigil position in the training hall [x, z]. */
  at: [number, number];
  color: string;
  /** Needs live hand tracking. */
  camera?: boolean;
  /** Mastery XP per rank. */
  mastery: Partial<Record<SpellCommandType, number>>;
}

export const CHALLENGES: ChallengeDef[] = [
  { id: 'shield-hold', title: 'Aegis Discipline', brief: 'Hold your shield against twelve bolts.', spells: ['CAST_SHIELD'], duration: 22, unit: 'blocked', ranks: [6, 9, 11], at: [14.4, 3], color: '#ffb040', mastery: { CAST_SHIELD: 8 } },
  { id: 'blast-targets', title: 'Moving Marks', brief: 'Strike drifting targets with Energy Blasts.', spells: ['CAST_ENERGY_BLAST'], duration: 30, unit: 'hits', ranks: [5, 9, 13], at: [16.2, 3], color: '#ff9a2e', mastery: { CAST_ENERGY_BLAST: 8 } },
  { id: 'tk-place', title: 'Weight of Will', brief: 'Set the three stones onto the glowing pads.', spells: ['CAST_TELEKINESIS'], duration: 90, unit: 'seconds left', ranks: [1, 30, 55], at: [18, 3], color: '#ffd08a', mastery: { CAST_TELEKINESIS: 10 } },
  { id: 'portal-doors', title: 'Doorways', brief: 'Open a portal from each marked circle.', spells: ['OPEN_PORTAL'], duration: 60, unit: 'seconds left', ranks: [1, 25, 40], at: [19.8, 3], color: '#ff7a2e', mastery: { OPEN_PORTAL: 10 } },
  { id: 'bands-bind', title: 'The Binding Dance', brief: 'Bind all three drifting sentinels.', spells: ['CAST_CRIMSON_BANDS'], duration: 45, unit: 'seconds left', ranks: [1, 15, 27], at: [21.6, 3], color: '#ff3b4e', mastery: { CAST_CRIMSON_BANDS: 10 } },
  { id: 'gesture-forms', title: 'Forms of the Hand', brief: 'Perform each form as it is named (camera needed).', spells: [], duration: 50, unit: 'correct', ranks: [3, 4, 5], at: [23.4, 3], color: '#57c7b4', camera: true, mastery: {} },
  { id: 'combo-trial', title: 'Converging Arts', brief: 'Land an Aegis Bolt, a Shatter and a Hurl.', spells: ['CAST_SHIELD', 'CAST_ENERGY_BLAST', 'CAST_CRIMSON_BANDS', 'CAST_TELEKINESIS'], duration: 75, unit: 'seconds left', ranks: [1, 25, 45], at: [25.2, 3], color: '#c86bff', mastery: { CAST_CRIMSON_BANDS: 6, CAST_TELEKINESIS: 6, CAST_ENERGY_BLAST: 6 } },
];

export const challengeById = (id: string) => CHALLENGES.find((c) => c.id === id);
export const RANK_LABELS = ['No mark', 'Bronze', 'Silver', 'Gold'];

/** 0 = failed, 1 bronze, 2 silver, 3 gold. Completion-based trials score their remaining time. */
export function rankFor(def: ChallengeDef, score: number, completed = true): number {
  if (!completed) return 0;
  let r = 0;
  def.ranks.forEach((need, i) => {
    if (score >= need) r = i + 1;
  });
  return r;
}

/** A short, specific tip after a run, to help the player improve. */
export function feedbackFor(def: ChallengeDef, score: number, rank: number, extra: { accuracy?: number; misses?: number } = {}): string {
  if (rank === 3) return 'Flawless. The Sanctum itself seems to approve.';
  switch (def.id) {
    case 'shield-hold':
      return 'Raise the shield a moment before each bolt arrives, and keep facing it. Bolts from the side slip past the edge.';
    case 'blast-targets':
      return extra.accuracy !== undefined && extra.accuracy < 0.5 ? `Accuracy ${Math.round(extra.accuracy * 100)}%. Lead moving targets slightly; fewer, steadier casts land more often.` : 'Good accuracy. Faster recovery between casts will lift your score.';
    case 'tk-place':
      return 'Lift a stone, look at the pad, then release gently: a soft release sets it down instead of throwing it.';
    case 'portal-doors':
      return 'Stand inside the circle and look straight ahead before tracing the ring. Portals need clear space in front of you.';
    case 'bands-bind':
      return 'Bands seek whatever is nearest your aim. Face a sentinel squarely before you reach and pull.';
    case 'gesture-forms':
      return extra.misses ? 'Some forms were read as others. Practise them at the Mirror of Hands and adjust their strictness.' : 'Slow, deliberate movements are read more reliably than fast ones.';
    case 'combo-trial':
      return 'Shield, then blast for an Aegis Bolt. Bind, then blast for a Shatter. Lift a stone and throw it for a Hurl.';
  }
  return score > 0 ? 'Keep practising.' : 'Try again.';
}

export interface TrainingRun {
  id: ChallengeId;
  startedAt: number;
  /** Current score (hits, blocks, correct forms…). */
  score: number;
  /** Progress toward completion (pads filled, sentinels bound…). */
  done: number;
  needed: number;
  /** Text describing the current step. */
  step: string;
  casts: number;
}

interface TrainingStore {
  run: TrainingRun | null;
  result: { id: ChallengeId; rank: number; score: number; feedback: string } | null;
  set: (p: Partial<TrainingStore>) => void;
}

/** HUD-facing state of the running trial (updated a few times per second at most). */
export const useTraining = create<TrainingStore>((set) => ({
  run: null,
  result: null,
  set: (p) => set(p),
}));
