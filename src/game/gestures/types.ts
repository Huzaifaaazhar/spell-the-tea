import type { SpellCommandType, HandSide } from '../spells/commands';
import type { CalibrationProfile } from './calibration';
import type { HandFeatures } from './features';
import type { Pose } from './poseClassifier';
import type { Handedness } from '../tracking/types';

export type GestureId = 'shield' | 'blast' | 'telekinesis' | 'portal' | 'bands';

export interface HandState {
  features: HandFeatures;
  pose: Pose;
  poseConfidence: number;
  /** ms the current pose has been held. */
  poseHeldMs: number;
}

export interface GestureContext {
  now: number;
  hands: Partial<Record<Handedness, HandState>>;
  profile: CalibrationProfile;
  /** Smoothed ms between tracking frames. */
  frameInterval: number;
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
  createMemory: () => M;
  evaluate: (ctx: GestureContext, mem: M, activeForMs: number) => GestureEvaluation;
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
}
