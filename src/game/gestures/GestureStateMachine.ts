import type { Handedness } from '../tracking/types';
import type { GestureContext, GestureDefinition, GestureEvaluation, GestureEvent, GesturePhase } from './types';

/** Short dropouts tolerated while a gesture is forming (tracking jitter). */
const TRACKING_GRACE_MS = 140;

/**
 * Generic per-gesture state machine:
 *
 *   idle ──active──▶ tracking ──complete──▶ (sustaining ──inactive──▶) cooldown
 *     ▲                 │ inactive                                        │
 *     └──── cancel ─────┘◀──────────── cooldown elapsed AND inactive ─────┘
 *
 * Requiring the pose to be released before re-arming prevents one long pose
 * from casting repeatedly. Evaluation and commit are split so the recognizer
 * can arbitrate between gestures that complete on the same frame.
 */
export class GestureStateMachine<M = unknown> {
  phase: GesturePhase = 'idle';
  activeSince = 0;
  cooldownUntil = 0;
  lastConfidence = 0;
  lastProgress = 0;
  lastEval: GestureEvaluation | null = null;
  /** Hands owned while sustaining. */
  owned: Handedness[] = [];
  private mem: M;
  private completedConfidence = 0;
  private lastHand: GestureEvent['hand'] = 'right';
  private inactiveSince: number | null = null;
  /** 'self' = after its own cast (must release the pose); 'lockout' = another gesture fired. */
  private cooldownReason: 'self' | 'lockout' = 'self';

  constructor(public def: GestureDefinition<M>) {
    this.mem = def.createMemory();
  }

  /** Force a re-arm (global lockout after another gesture completes or releases). */
  lockout(now: number, ms: number) {
    if (this.phase === 'sustaining') return;
    if (this.phase !== 'cooldown' || this.cooldownReason === 'lockout') this.cooldownReason = 'lockout';
    this.phase = 'cooldown';
    this.cooldownUntil = Math.max(this.cooldownUntil, now + ms);
    this.mem = this.def.createMemory();
    this.lastProgress = 0;
  }

  reset() {
    this.phase = 'idle';
    this.mem = this.def.createMemory();
    this.lastConfidence = 0;
    this.lastProgress = 0;
    this.owned = [];
    this.inactiveSince = null;
  }

  evaluate(ctx: GestureContext): GestureEvaluation {
    const activeFor = this.phase === 'tracking' ? ctx.now - this.activeSince : 0;
    const ev = this.def.evaluate(ctx, this.mem, activeFor, this.phase === 'sustaining');
    this.lastEval = ev;
    this.lastConfidence = ev.confidence;
    this.lastProgress = ev.progress;
    if (ev.active) this.lastHand = ev.hand;
    return ev;
  }

  /** Wants to complete this frame (before arbitration). */
  wantsComplete(threshold: number) {
    const ev = this.lastEval;
    return !!ev && ev.complete && ev.confidence >= threshold && (this.phase === 'idle' || this.phase === 'tracking');
  }

  commit(ctx: GestureContext, completionAllowed: boolean): GestureEvent[] {
    const { now } = ctx;
    const ev = this.lastEval!;
    const events: GestureEvent[] = [];
    const emit = (type: GestureEvent['type'], confidence = ev.confidence, progress = ev.progress) =>
      events.push({
        type,
        gesture: this.def.id,
        command: this.def.command,
        confidence,
        progress,
        hand: ev.active ? ev.hand : this.lastHand,
        timestamp: now,
        payload: ev.payload,
      });

    if (ev.active) this.inactiveSince = null;
    else if (this.inactiveSince === null) this.inactiveSince = now;
    const inactiveFor = this.inactiveSince === null ? 0 : now - this.inactiveSince;

    switch (this.phase) {
      case 'idle':
        if (ev.active) {
          this.phase = 'tracking';
          this.activeSince = now;
          emit('start');
          if (ev.complete && completionAllowed) this.complete(now, ev, emit);
        }
        break;
      case 'tracking':
        if (!ev.active) {
          if (inactiveFor > Math.max(TRACKING_GRACE_MS, ctx.frameInterval * 1.5)) {
            this.phase = 'idle';
            emit('cancel');
          }
        } else if (ev.complete && completionAllowed) {
          this.complete(now, ev, emit);
        } else {
          emit('hold');
        }
        break;
      case 'sustaining':
        if (ev.active) {
          if (ev.uses) this.owned = ev.uses;
        } else if (inactiveFor > Math.max(this.def.releaseGraceMs ?? 220, ctx.frameInterval * 2)) {
          emit('release', this.completedConfidence, 1);
          this.phase = 'cooldown';
          this.cooldownReason = 'self';
          this.owned = [];
          this.cooldownUntil = now + this.def.cooldownMs;
          this.mem = this.def.createMemory();
        }
        break;
      case 'cooldown':
        if (now >= this.cooldownUntil && (!ev.active || (this.cooldownReason === 'lockout' && !ev.complete))) {
          this.phase = 'idle';
          this.mem = this.def.createMemory();
        }
        break;
    }
    return events;
  }

  private complete(now: number, ev: GestureEvaluation, emit: (t: GestureEvent['type'], c?: number, p?: number) => void) {
    this.completedConfidence = ev.confidence;
    emit('complete', ev.confidence, 1);
    if (this.def.sustained) {
      this.phase = 'sustaining';
      this.owned = ev.uses ?? [];
    } else {
      this.phase = 'cooldown';
      this.cooldownReason = 'self';
      this.cooldownUntil = now + this.def.cooldownMs;
      this.mem = this.def.createMemory();
    }
  }
}
