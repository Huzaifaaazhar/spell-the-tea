import type { HandFrame, Handedness } from '../tracking/types';
import { DEFAULT_PROFILE, type CalibrationProfile } from './calibration';
import { computeFeatures, type HandFeatures } from './features';
import { GESTURE_DEFINITIONS } from './definitions';
import { GestureStateMachine } from './GestureStateMachine';
import { PoseTracker, scorePoses, type Pose, type PoseScores } from './poseClassifier';
import type { GestureContext, GestureDefinition, GestureEvent, GestureId, HandState } from './types';

/** After any cast completes, other gestures are locked out for this long. */
export const GLOBAL_LOCKOUT_MS = 650;

export interface RecognizerHandSnapshot {
  handedness: Handedness;
  live: boolean;
  pose: Pose;
  confidence: number;
  scores: PoseScores;
  features: HandFeatures;
}

export interface RecognizerSnapshot {
  hands: Partial<Record<Handedness, RecognizerHandSnapshot>>;
  /** The gesture currently closest to completion, if any. */
  leading: { gesture: GestureId; label: string; confidence: number; progress: number; phase: string } | null;
}

/**
 * Pure gesture-recognition core: landmarks in, gesture events out.
 * No DOM, no React, no webcam – fully unit-testable with synthetic frames.
 */
export class GestureRecognizer {
  profile: CalibrationProfile;
  readonly machines: GestureStateMachine<unknown>[];
  private trackers: Record<Handedness, PoseTracker> = { Left: new PoseTracker(), Right: new PoseTracker() };
  private lockoutUntil = 0;
  snapshot: RecognizerSnapshot = { hands: {}, leading: null };

  constructor(profile: CalibrationProfile = DEFAULT_PROFILE, defs: GestureDefinition<unknown>[] = GESTURE_DEFINITIONS) {
    this.profile = profile;
    this.machines = defs.map((d) => new GestureStateMachine(d));
  }

  reset() {
    for (const m of this.machines) m.reset();
    this.trackers.Left.reset(0);
    this.trackers.Right.reset(0);
    this.snapshot = { hands: {}, leading: null };
  }

  process(frame: HandFrame): GestureEvent[] {
    const now = frame.timestamp;
    const hands: GestureContext['hands'] = {};
    const snapHands: RecognizerSnapshot['hands'] = {};
    const present = new Set<Handedness>();

    for (const hand of frame.hands) {
      present.add(hand.handedness);
      const features = computeFeatures(hand);
      const tracker = this.trackers[hand.handedness];
      const scores = scorePoses(features, this.profile);
      tracker.update(scores, now, hand.live);
      const state: HandState = {
        features,
        pose: tracker.pose,
        poseConfidence: tracker.confidence,
        poseHeldMs: now - tracker.since,
      };
      hands[hand.handedness] = state;
      snapHands[hand.handedness] = {
        handedness: hand.handedness,
        live: hand.live,
        pose: tracker.pose,
        confidence: tracker.confidence,
        scores: { ...tracker.scores() },
        features,
      };
    }
    for (const side of ['Left', 'Right'] as Handedness[]) if (!present.has(side)) this.trackers[side].reset(now);

    const ctx: GestureContext = { now, hands, profile: this.profile, frameInterval: frame.frameInterval ?? 33 };
    const events: GestureEvent[] = [];
    const allowed = now >= this.lockoutUntil;
    for (const m of this.machines) {
      const evs = m.update(ctx, allowed);
      for (const e of evs) {
        events.push(e);
        if (e.type === 'complete') {
          this.lockoutUntil = now + GLOBAL_LOCKOUT_MS;
          for (const other of this.machines) if (other !== m) other.lockout(now, GLOBAL_LOCKOUT_MS);
        }
      }
    }

    let leading: RecognizerSnapshot['leading'] = null;
    for (const m of this.machines) {
      if (m.phase !== 'tracking' && m.phase !== 'sustaining') continue;
      const progress = m.phase === 'sustaining' ? 1 : m.lastProgress;
      const score = progress + m.lastConfidence * 0.5;
      if (!leading || score > leading.progress + leading.confidence * 0.5) {
        leading = { gesture: m.def.id, label: m.def.label, confidence: m.lastConfidence, progress, phase: m.phase };
      }
    }
    this.snapshot = { hands: snapHands, leading };
    return events;
  }
}
