import type { HandSide } from '../spells/commands';
import { SPELL_INFO } from '../spells/commands';
import type { Handedness } from '../tracking/types';
import type { GestureContext, GestureDefinition, GestureEvaluation, HandState } from './types';

const NONE: GestureEvaluation = { active: false, confidence: 0, progress: 0, complete: false, hand: 'right' };
const side = (h: Handedness): HandSide => (h === 'Left' ? 'left' : 'right');
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

function eachHand(ctx: GestureContext): [Handedness, HandState][] {
  return (Object.entries(ctx.hands) as [Handedness, HandState | undefined][]).filter(
    (e): e is [Handedness, HandState] => !!e[1],
  );
}

// ---------------------------------------------------------------- shield
const SHIELD_HOLD_MS = 380;

export const shieldGesture: GestureDefinition<null> = {
  id: 'shield',
  command: 'CAST_SHIELD',
  label: 'Shield',
  instruction: SPELL_INFO.CAST_SHIELD.gesture,
  hands: 1,
  sustained: true,
  cooldownMs: 600,
  createMemory: () => null,
  evaluate(ctx, _m, activeFor) {
    let best: GestureEvaluation = NONE;
    let count = 0;
    for (const [h, s] of eachHand(ctx)) {
      if (s.pose !== 'OPEN') continue;
      const facing = clamp01((s.features.palmFacing - ctx.profile.palmFacingMin) / 0.3 + 0.5);
      if (s.features.palmFacing < ctx.profile.palmFacingMin) continue;
      count++;
      const conf = s.poseConfidence * (0.5 + 0.5 * facing);
      if (conf > best.confidence) best = { active: true, confidence: conf, progress: 0, complete: false, hand: side(h) };
    }
    if (!best.active) return NONE;
    const progress = clamp01(activeFor / SHIELD_HOLD_MS);
    return { ...best, hand: count === 2 ? 'both' : best.hand, progress, complete: activeFor >= SHIELD_HOLD_MS && best.confidence > 0.55 };
  },
};

// ---------------------------------------------------------------- blast
interface BlastMem {
  fistArmedAt: Partial<Record<Handedness, number>>;
  fistReleasedAt: Partial<Record<Handedness, number>>;
}
const FIST_ARM_MS = 180;
const BURST_WINDOW_MS = 450;

export const blastGesture: GestureDefinition<BlastMem> = {
  id: 'blast',
  command: 'CAST_ENERGY_BLAST',
  label: 'Eldritch bolt',
  instruction: SPELL_INFO.CAST_ENERGY_BLAST.gesture,
  hands: 1,
  sustained: false,
  cooldownMs: 500,
  createMemory: () => ({ fistArmedAt: {}, fistReleasedAt: {} }),
  evaluate(ctx, mem) {
    let best: GestureEvaluation = NONE;
    for (const [h, s] of eachHand(ctx)) {
      if (s.pose === 'FIST' && s.poseHeldMs >= Math.min(FIST_ARM_MS, ctx.frameInterval * 2)) {
        mem.fistArmedAt[h] = ctx.now;
        mem.fistReleasedAt[h] = undefined;
        const ev = { active: true, confidence: s.poseConfidence * 0.6, progress: 0.5, complete: false, hand: side(h) };
        if (ev.confidence > best.confidence || !best.active) best = ev;
        continue;
      }
      const armed = mem.fistArmedAt[h];
      if (armed === undefined) continue;
      if (s.pose !== 'FIST' && mem.fistReleasedAt[h] === undefined) mem.fistReleasedAt[h] = ctx.now;
      const released = mem.fistReleasedAt[h] ?? ctx.now;
      if (ctx.now - released > Math.max(BURST_WINDOW_MS, ctx.frameInterval * 4)) {
        mem.fistArmedAt[h] = undefined;
        continue;
      }
      if (s.pose === 'OPEN') {
        const conf = Math.min(1, s.poseConfidence * 0.9 + 0.1);
        mem.fistArmedAt[h] = undefined;
        return { active: true, confidence: conf, progress: 1, complete: true, hand: side(h) };
      }
      const ev = { active: true, confidence: 0.4, progress: 0.6, complete: false, hand: side(h) };
      if (!best.active) best = ev;
    }
    return best;
  },
};

// ---------------------------------------------------------------- telekinesis
const PINCH_HOLD_MS = 300;

export const telekinesisGesture: GestureDefinition<null> = {
  id: 'telekinesis',
  command: 'CAST_TELEKINESIS',
  label: 'Telekinesis',
  instruction: SPELL_INFO.CAST_TELEKINESIS.gesture,
  hands: 1,
  sustained: true,
  cooldownMs: 500,
  createMemory: () => null,
  evaluate(ctx, _m, activeFor) {
    let best: GestureEvaluation = NONE;
    for (const [h, s] of eachHand(ctx)) {
      if (s.pose !== 'PINCH') continue;
      if (s.poseConfidence > best.confidence)
        best = { active: true, confidence: s.poseConfidence, progress: 0, complete: false, hand: side(h) };
    }
    if (!best.active) return NONE;
    return { ...best, progress: clamp01(activeFor / PINCH_HOLD_MS), complete: activeFor >= PINCH_HOLD_MS && best.confidence > 0.55 };
  },
};

// ---------------------------------------------------------------- portal (circle drawing)
interface PortalMem {
  hand: Handedness | null;
  points: { x: number; y: number; t: number }[];
}
const TRAIL_MS = 2200;

/** Analyses a fingertip trail; returns swept angle (radians) and roundness. */
export function analyseCircle(points: { x: number; y: number }[]) {
  if (points.length < 10) return { swept: 0, radius: 0, roundness: 0 };
  let cx = 0;
  let cy = 0;
  for (const p of points) {
    cx += p.x;
    cy += p.y;
  }
  cx /= points.length;
  cy /= points.length;
  const radii = points.map((p) => Math.hypot(p.x - cx, p.y - cy));
  const radius = radii.reduce((a, b) => a + b, 0) / radii.length;
  const variance = radii.reduce((a, r) => a + (r - radius) ** 2, 0) / radii.length;
  const roundness = radius > 0 ? clamp01(1 - Math.sqrt(variance) / radius) : 0;
  let swept = 0;
  let prev = Math.atan2(points[0].y - cy, points[0].x - cx);
  for (let i = 1; i < points.length; i++) {
    const a = Math.atan2(points[i].y - cy, points[i].x - cx);
    let d = a - prev;
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    swept += d;
    prev = a;
  }
  return { swept: Math.abs(swept), radius, roundness };
}

export const portalGesture: GestureDefinition<PortalMem> = {
  id: 'portal',
  command: 'OPEN_PORTAL',
  label: 'Sling portal',
  instruction: SPELL_INFO.OPEN_PORTAL.gesture,
  hands: 1,
  sustained: false,
  cooldownMs: 2000,
  createMemory: () => ({ hand: null, points: [] }),
  evaluate(ctx, mem) {
    // Stick with the hand that started pointing.
    let hand: Handedness | null = mem.hand;
    let state = hand ? ctx.hands[hand] : undefined;
    if (!state || state.pose !== 'POINT') {
      hand = null;
      for (const [h, s] of eachHand(ctx)) if (s.pose === 'POINT') hand = h;
      state = hand ? ctx.hands[hand] : undefined;
      if (!hand || !state) {
        mem.hand = null;
        mem.points.length = 0;
        return NONE;
      }
      if (hand !== mem.hand) mem.points.length = 0;
      mem.hand = hand;
    }
    const activeHand = hand as Handedness;
    const tip = state.features.indexTip;
    mem.points.push({ x: tip.x, y: tip.y, t: ctx.now });
    while (mem.points.length && ctx.now - mem.points[0].t > TRAIL_MS) mem.points.shift();

    const { swept, radius, roundness } = analyseCircle(mem.points);
    const bigEnough = radius >= ctx.profile.circleMinRadius;
    const progress = bigEnough ? clamp01(swept / (Math.PI * 2)) : clamp01(swept / (Math.PI * 2)) * 0.4;
    const complete = bigEnough && swept >= Math.PI * 1.7 && roundness > 0.5;
    const confidence = state.poseConfidence * (0.4 + 0.6 * roundness) * (bigEnough ? 1 : 0.6);
    return { active: true, confidence, progress, complete, hand: side(activeHand) };
  },
};

// ---------------------------------------------------------------- crimson bands (two hands)
interface BandsMem {
  startDistance: number | null;
  armedAt: number;
}
const BANDS_WINDOW_MS = 900;

export const bandsGesture: GestureDefinition<BandsMem> = {
  id: 'bands',
  command: 'CAST_CRIMSON_BANDS',
  label: 'Crimson bands',
  instruction: SPELL_INFO.CAST_CRIMSON_BANDS.gesture,
  hands: 2,
  sustained: false,
  cooldownMs: 1500,
  createMemory: () => ({ startDistance: null, armedAt: 0 }),
  evaluate(ctx, mem) {
    const l = ctx.hands.Left;
    const r = ctx.hands.Right;
    if (!l || !r || l.pose !== 'FIST' || r.pose !== 'FIST') {
      mem.startDistance = null;
      return NONE;
    }
    const d = Math.hypot(l.features.wrist.x - r.features.wrist.x, l.features.wrist.y - r.features.wrist.y);
    const conf = Math.min(l.poseConfidence, r.poseConfidence);
    if (mem.startDistance === null || ctx.now - mem.armedAt > BANDS_WINDOW_MS || d < mem.startDistance) {
      // (Re)arm at the closest point; the pull must happen within the window.
      mem.startDistance = d;
      mem.armedAt = ctx.now;
    }
    const pulled = d - mem.startDistance;
    const progress = clamp01(pulled / ctx.profile.bandsPull);
    return { active: true, confidence: conf, progress, complete: progress >= 1 && conf > 0.5, hand: 'both' };
  },
};

export const GESTURE_DEFINITIONS = [shieldGesture, blastGesture, telekinesisGesture, portalGesture, bandsGesture] as GestureDefinition<unknown>[];
