import type { HandFrame, Handedness } from '../tracking/types';
import { DEFAULT_PROFILE, thresholdFor, type CalibrationProfile } from './calibration';
import { computeFeatures, type HandFeatures } from './features';
import { GESTURE_DEFINITIONS } from './definitions';
import { GestureStateMachine } from './GestureStateMachine';
import { PoseTracker, scorePoses, type Pose, type PoseScores } from './poseClassifier';
import type { GestureContext, GestureDefinition, GestureEvent, GestureId, HandSample, HandState } from './types';

/** After a gesture completes, other gestures are locked out for this long. */
export const GLOBAL_LOCKOUT_MS = 650;
/** After a sustained gesture releases, others are locked out (prevents release → new cast). */
export const RELEASE_LOCKOUT_MS = 500;
const HISTORY_MS = 1600;

export interface RecognizerHandSnapshot {
  handedness: Handedness;
  live: boolean;
  pose: Pose;
  confidence: number;
  scores: PoseScores;
  features: HandFeatures;
}

export interface GestureProgress {
  phase: string;
  progress: number;
  confidence: number;
}

export interface RecognizerSnapshot {
  hands: Partial<Record<Handedness, RecognizerHandSnapshot>>;
  /** The gesture currently closest to completion, if any. */
  leading: { gesture: GestureId; label: string; confidence: number; progress: number; phase: string } | null;
  gestures: Partial<Record<GestureId, GestureProgress>>;
}

export interface RecognizerOptions {
  twoHanded: boolean;
}

/**
 * Pure gesture-recognition core: landmarks in, gesture events out.
 * Adds per-hand motion history, per-gesture thresholds, hand ownership by
 * sustained gestures and same-frame arbitration (priority, then confidence)
 * so one movement never casts two spells.
 */
export class GestureRecognizer {
  profile: CalibrationProfile;
  options: RecognizerOptions = { twoHanded: true };
  readonly machines: GestureStateMachine<unknown>[];
  private trackers: Record<Handedness, PoseTracker> = { Left: new PoseTracker(), Right: new PoseTracker() };
  private history: Record<Handedness, HandSample[]> = { Left: [], Right: [] };
  private lastSeen: Record<Handedness, number> = { Left: -1e9, Right: -1e9 };
  private lockoutUntil = 0;
  snapshot: RecognizerSnapshot = { hands: {}, leading: null, gestures: {} };

  constructor(profile: CalibrationProfile = DEFAULT_PROFILE, defs: GestureDefinition<unknown>[] = GESTURE_DEFINITIONS) {
    this.profile = profile;
    this.machines = defs.map((d) => new GestureStateMachine(d));
  }

  reset() {
    for (const m of this.machines) m.reset();
    this.trackers.Left.reset(0);
    this.trackers.Right.reset(0);
    this.history = { Left: [], Right: [] };
    this.snapshot = { hands: {}, leading: null, gestures: {} };
  }

  process(frame: HandFrame): GestureEvent[] {
    const now = frame.timestamp;
    const hands: GestureContext['hands'] = {};
    const snapHands: RecognizerSnapshot['hands'] = {};
    const present = new Set<Handedness>();

    for (const hand of frame.hands) {
      present.add(hand.handedness);
      const features = computeFeatures(hand, frame.aspect ?? 4 / 3);
      const tracker = this.trackers[hand.handedness];
      const scores = scorePoses(features, this.profile);
      tracker.update(scores, now, hand.live);
      const hist = this.history[hand.handedness];
      // A long gap means a new appearance: start a fresh history.
      if (now - this.lastSeen[hand.handedness] > 400) hist.length = 0;
      this.lastSeen[hand.handedness] = now;
      hist.push({
        t: now,
        pose: tracker.pose,
        size: features.palmSize,
        wx: features.wrist.x,
        wy: features.wrist.y,
        cx: features.palmCenter.x,
        cy: features.palmCenter.y,
        roll: features.roll,
        facing: features.palmFacing,
      });
      while (hist.length && now - hist[0].t > HISTORY_MS) hist.shift();
      const state: HandState = {
        features,
        pose: tracker.pose,
        poseConfidence: tracker.confidence,
        poseHeldMs: now - tracker.since,
        live: hand.live,
        history: hist,
      };
      hands[hand.handedness] = state;
      snapHands[hand.handedness] = { handedness: hand.handedness, live: hand.live, pose: tracker.pose, confidence: tracker.confidence, scores: { ...tracker.scores() }, features };
    }
    for (const side of ['Left', 'Right'] as Handedness[]) if (!present.has(side)) this.trackers[side].reset(now);

    const ctx: GestureContext = { now, hands, profile: this.profile, frameInterval: frame.frameInterval ?? 33, twoHanded: this.options.twoHanded, aspect: frame.aspect ?? 4 / 3 };

    // 1) Evaluate every gesture.
    for (const m of this.machines) m.evaluate(ctx);

    // 2) Arbitrate completions.
    const owned = new Set<Handedness>();
    for (const m of this.machines) if (m.phase === 'sustaining') for (const h of m.owned) owned.add(h);
    // A two-hand gesture that is clearly forming suppresses one-hand completions.
    const twoHandForming = (self: GestureStateMachine<unknown>) =>
      this.machines.some((o) => o !== self && o.lastEval?.hand === 'both' && o.phase === 'tracking' && o.lastProgress >= 0.35);
    let winner: GestureStateMachine<unknown> | null = null;
    if (now >= this.lockoutUntil) {
      for (const m of this.machines) {
        if (!m.wantsComplete(thresholdFor(this.profile, m.def.id))) continue;
        const uses = m.lastEval?.uses ?? [];
        if (uses.some((h) => owned.has(h))) continue;
        const effectiveHands = m.lastEval?.hand === 'both' ? 2 : 1;
        if (effectiveHands === 1 && twoHandForming(m)) continue;
        if (!winner || m.def.priority > winner.def.priority || (m.def.priority === winner.def.priority && m.lastConfidence > winner.lastConfidence)) winner = m;
      }
    }

    // 3) Commit state transitions.
    const events: GestureEvent[] = [];
    for (const m of this.machines) {
      for (const e of m.commit(ctx, m === winner)) {
        events.push(e);
        if (e.type === 'complete') {
          this.lockoutUntil = now + GLOBAL_LOCKOUT_MS;
          for (const o of this.machines) if (o !== m) o.lockout(now, GLOBAL_LOCKOUT_MS);
        } else if (e.type === 'release') {
          this.lockoutUntil = Math.max(this.lockoutUntil, now + RELEASE_LOCKOUT_MS);
          for (const o of this.machines) if (o !== m) o.lockout(now, RELEASE_LOCKOUT_MS);
        }
      }
    }

    let leading: RecognizerSnapshot['leading'] = null;
    const gestures: RecognizerSnapshot['gestures'] = {};
    for (const m of this.machines) {
      gestures[m.def.id] = { phase: m.phase, progress: m.phase === 'sustaining' ? 1 : m.phase === 'tracking' ? m.lastProgress : 0, confidence: m.lastConfidence };
      if (m.phase !== 'tracking' && m.phase !== 'sustaining') continue;
      const progress = m.phase === 'sustaining' ? 1 : m.lastProgress;
      const score = progress + m.lastConfidence * 0.5;
      if (!leading || score > leading.progress + leading.confidence * 0.5) {
        leading = { gesture: m.def.id, label: m.def.label, confidence: m.lastConfidence, progress, phase: m.phase };
      }
    }
    this.snapshot = { hands: snapHands, leading, gestures };
    return events;
  }
}
