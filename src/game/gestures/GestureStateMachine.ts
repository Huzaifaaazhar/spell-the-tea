import type { GestureContext, GestureDefinition, GestureEvent, GesturePhase } from './types';

/**
 * Generic per-gesture state machine:
 *
 *   idle ──active──▶ tracking ──complete──▶ (sustaining ──inactive──▶) cooldown
 *     ▲                 │ inactive                                        │
 *     └──── cancel ─────┘◀──────────── cooldown elapsed AND inactive ─────┘
 *
 * Requiring the pose to be released before re-arming prevents one long
 * pose from casting repeatedly.
 */
export class GestureStateMachine<M = unknown> {
  phase: GesturePhase = 'idle';
  activeSince = 0;
  cooldownUntil = 0;
  lastConfidence = 0;
  lastProgress = 0;
  private mem: M;
  private completedConfidence = 0;
  private lastHand: GestureEvent['hand'] = 'right';

  constructor(public def: GestureDefinition<M>) {
    this.mem = def.createMemory();
  }

  /** Force a re-arm (used by the engine's global lockout after another cast). */
  lockout(now: number, ms: number) {
    if (this.phase === 'sustaining') return;
    this.phase = 'cooldown';
    this.cooldownUntil = Math.max(this.cooldownUntil, now + ms);
    this.mem = this.def.createMemory();
  }

  reset() {
    this.phase = 'idle';
    this.mem = this.def.createMemory();
    this.lastConfidence = 0;
    this.lastProgress = 0;
  }

  update(ctx: GestureContext, completionAllowed: boolean): GestureEvent[] {
    const { now } = ctx;
    const events: GestureEvent[] = [];
    const activeFor = this.phase === 'tracking' ? now - this.activeSince : 0;
    const ev = this.def.evaluate(ctx, this.mem, activeFor);
    this.lastConfidence = ev.confidence;
    this.lastProgress = ev.progress;
    if (ev.active) this.lastHand = ev.hand;

    const emit = (type: GestureEvent['type'], confidence = ev.confidence, progress = ev.progress) =>
      events.push({
        type,
        gesture: this.def.id,
        command: this.def.command,
        confidence,
        progress,
        hand: ev.active ? ev.hand : this.lastHand,
        timestamp: now,
      });

    switch (this.phase) {
      case 'idle':
        if (ev.active) {
          this.phase = 'tracking';
          this.activeSince = now;
          emit('start');
          // Instant gestures (e.g. sequences) may complete on the first frame.
          if (ev.complete && completionAllowed) this.complete(now, ev.confidence, emit);
        }
        break;
      case 'tracking':
        if (!ev.active) {
          this.phase = 'idle';
          emit('cancel');
        } else if (ev.complete && completionAllowed) {
          this.complete(now, ev.confidence, emit);
        } else {
          emit('hold');
        }
        break;
      case 'sustaining':
        if (!ev.active) {
          emit('release', this.completedConfidence, 1);
          this.phase = 'cooldown';
          this.cooldownUntil = now + this.def.cooldownMs;
          this.mem = this.def.createMemory();
        }
        break;
      case 'cooldown':
        if (now >= this.cooldownUntil && !ev.active) {
          this.phase = 'idle';
          this.mem = this.def.createMemory();
        }
        break;
    }
    return events;
  }

  private complete(now: number, confidence: number, emit: (t: GestureEvent['type'], c?: number, p?: number) => void) {
    this.completedConfidence = confidence;
    emit('complete', confidence, 1);
    if (this.def.sustained) {
      this.phase = 'sustaining';
    } else {
      this.phase = 'cooldown';
      this.cooldownUntil = now + this.def.cooldownMs;
      this.mem = this.def.createMemory();
    }
  }
}
