import type { SpellCommandPayload, SpellCommandType, HandSide } from '../spells/commands';
import type { CalibrationProfile } from './calibration';
import type { HandFeatures } from './features';
import type { Pose } from './poseClassifier';
import type { Handedness } from '../tracking/types';

export type GestureId = 'shield' | 'blast' | 'whip' | 'bands' | 'telekinesis' | 'portal' | 'mandala' | 'astral' | 'rift' | 'time';

/** One timestamped sample of a hand, kept for motion gestures. */
export interface HandSample {
  t: number;
  pose: Pose;
  size: number;
  wx: number;
  wy: number;
  cx: number;
  cy: number;
  roll: number;
  facing: number;
}

export interface HandState {
  features: HandFeatures;
  pose: Pose;
  poseConfidence: number;
  /** ms the current pose has been held. */
  poseHeldMs: number;
  live: boolean;
  /** Recent samples, oldest first (≈1.6 s). */
  history: HandSample[];
}

export interface GestureContext {
  now: number;
  hands: Partial<Record<Handedness, HandState>>;
  profile: CalibrationProfile;
  /** Smoothed ms between tracking frames. */
  frameInterval: number;
  /** False in one-hand mode: two-hand spells use one-hand alternatives or are disabled. */
  twoHanded: boolean;
  /** Camera image width / height. Image x coordinates are multiplied by this to match y units. */
  aspect: number;
}

export interface GestureEvaluation {
  /** The gesture's required pose/motion is currently present. */
  active: boolean;
  /** 0–1 recognition confidence. */
  confidence: number;
  /** 0–1 progress toward completion (hold time, circle drawn…). */
  progress: number;
  /** Completion criteria met this frame. */
  complete: boolean;
  hand: HandSide;
  /** Hands this gesture is using (for ownership / conflict resolution). */
  uses?: Handedness[];
  payload?: SpellCommandPayload;
}

export interface GestureDefinition<M = unknown> {
  id: GestureId;
  command: SpellCommandType;
  label: string;
  instruction: string;
  hands: 1 | 2;
  /** Sustained gestures emit a release when the pose ends. */
  sustained: boolean;
  cooldownMs: number;
  /** Higher wins when several gestures complete on the same frame. */
  priority: number;
  /** Inactivity tolerated while sustaining before releasing (tracking dropouts). */
  releaseGraceMs?: number;
  createMemory: () => M;
  evaluate: (ctx: GestureContext, mem: M, activeForMs: number, sustaining: boolean) => GestureEvaluation;
}

export type GesturePhase = 'idle' | 'tracking' | 'sustaining' | 'cooldown';

export type GestureEventType = 'start' | 'hold' | 'complete' | 'release' | 'cancel';

export interface GestureEvent {
  type: GestureEventType;
  gesture: GestureId;
  command: SpellCommandType;
  confidence: number;
  progress: number;
  hand: HandSide;
  timestamp: number;
  payload?: SpellCommandPayload;
}
