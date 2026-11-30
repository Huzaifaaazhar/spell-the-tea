import type { HandSide } from '../spells/commands';
import { SPELL_INFO } from '../spells/commands';
import type { Handedness } from '../tracking/types';
import type { Pose } from './poseClassifier';
import type { GestureContext, GestureDefinition, GestureEvaluation, HandSample, HandState } from './types';

/*
 * Gesture vocabulary. Visually similar shapes are separated by MOTION rather
 * than forced classification:
 *   - Shield needs a still palm; Energy Blast needs a thrust toward the camera.
 *   - Whip is a fist swept sideways; Telekinesis grabs from an open palm into
 *     a claw (not a fist).
 *   - Astral starts with palms pressed together and held; Rift starts with
 *     hands apart and tears quickly.
 *   - Mandala rotates both hands; Time rotates one hand while the other is still.
 */

const NONE: GestureEvaluation = { active: false, confidence: 0, progress: 0, complete: false, hand: 'right' };
const side = (h: Handedness): HandSide => (h === 'Left' ? 'left' : 'right');
const other = (h: Handedness): Handedness => (h === 'Left' ? 'Right' : 'Left');
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const OPENISH: Pose[] = ['OPEN', 'CLAW'];
const GRAB: Pose[] = ['CLAW', 'PINCH', 'FIST'];

function eachHand(ctx: GestureContext): [Handedness, HandState][] {
  return (Object.entries(ctx.hands) as [Handedness, HandState | undefined][]).filter((e): e is [Handedness, HandState] => !!e[1]);
}

// ---------------------------------------------------------------- history helpers
export function windowOf(hist: HandSample[], now: number, ms: number): HandSample[] {
  const out: HandSample[] = [];
  for (let i = hist.length - 1; i >= 0; i--) {
    if (now - hist[i].t > ms) break;
    out.unshift(hist[i]);
  }
  return out;
}

/** Unwrapped roll change across a time window (radians). */
export function rollDelta(hist: HandSample[], now: number, ms: number): number {
  const w = windowOf(hist, now, ms);
  let total = 0;
  for (let i = 1; i < w.length; i++) {
    let d = w[i].roll - w[i - 1].roll;
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    total += d;
  }
  return total;
}

/** Signed roll change measured from the window's extreme toward now (largest swing). */
function rollSwing(hist: HandSample[], now: number, ms: number): number {
  const w = windowOf(hist, now, ms);
  if (w.length < 2) return 0;
  let acc = 0;
  let minAcc = 0;
  let maxAcc = 0;
  for (let i = 1; i < w.length; i++) {
    let d = w[i].roll - w[i - 1].roll;
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    acc += d;
    minAcc = Math.min(minAcc, acc);
    maxAcc = Math.max(maxAcc, acc);
  }
  const up = acc - minAcc;
  const down = acc - maxAcc;
  return Math.abs(up) > Math.abs(down) ? up : down;
}

function palmDistance(a: HandState, b: HandState) {
  return Math.hypot(a.features.palmCenter.x * (4 / 3) - b.features.palmCenter.x * (4 / 3), a.features.palmCenter.y - b.features.palmCenter.y);
}

function sizeRange(hist: HandSample[], now: number, ms: number) {
  const w = windowOf(hist, now, ms);
  let min = Infinity;
  let max = -Infinity;
  for (const s of w) {
    min = Math.min(min, s.size);
    max = Math.max(max, s.size);
  }
  return { min, max, n: w.length };
}

function isStill(s: HandState, now: number) {
  const r = sizeRange(s.history, now, 260);
  const w = windowOf(s.history, now, 260);
  let travel = 0;
  for (let i = 1; i < w.length; i++) travel = Math.max(travel, Math.hypot(w[i].cx - w[0].cx, w[i].cy - w[0].cy));
  return r.n < 2 || ((r.max - r.min) / Math.max(1e-3, r.min) < 0.14 && travel < 0.06);
}

/** Prefers completions, then confidence, then progress. */
function better(a: GestureEvaluation, b: GestureEvaluation) {
  if (!b.active) return a.active;
  if (a.complete !== b.complete) return a.complete;
  if (a.complete) return a.confidence > b.confidence;
  return a.progress > b.progress;
}

// ---------------------------------------------------------------- 1. Shield
interface ShieldMem {
  engaged: boolean;
}
export const shieldGesture: GestureDefinition<ShieldMem> = {
  id: 'shield',
  command: 'CAST_SHIELD',
  label: 'Eldritch Shield',
  instruction: SPELL_INFO.CAST_SHIELD.gesture,
  hands: 2,
  sustained: true,
  cooldownMs: 600,
  priority: 2,
  releaseGraceMs: 260,
  createMemory: () => ({ engaged: false }),
  evaluate(ctx, _mem, activeFor, sustaining) {
    const p = ctx.profile;
    const qualifying: [Handedness, HandState][] = [];
    for (const [h, s] of eachHand(ctx)) {
      const facingMin = sustaining ? p.palmFacingMin * 0.7 : p.palmFacingMin;
      if ((s.pose === 'OPEN' || (sustaining && s.pose === 'CLAW')) && s.features.palmFacing >= facingMin && (sustaining || isStill(s, ctx.now))) qualifying.push([h, s]);
    }
    const required = ctx.twoHanded ? 2 : 1;
    if (sustaining) {
      if (!qualifying.length) return NONE;
    } else if (qualifying.length < required) return NONE;
    const conf = Math.min(...qualifying.map(([, s]) => s.poseConfidence)) * clamp01(0.5 + Math.min(...qualifying.map(([, s]) => s.features.palmFacing)));
    const hold = ctx.twoHanded ? 300 : 450;
    const hand: HandSide = qualifying.length === 2 ? 'both' : side(qualifying[0][0]);
    // While sustaining, only still hands stay "owned" so a moving hand can cast
    // something else (e.g. blast through your own shield).
    const still = sustaining ? qualifying.filter(([, s]) => isStill(s, ctx.now)) : qualifying;
    return {
      active: true,
      confidence: conf,
      progress: sustaining ? 1 : clamp01(activeFor / hold),
      complete: !sustaining && activeFor >= hold,
      hand,
      uses: (still.length ? still : qualifying).map(([h]) => h),
    };
  },
};

// ---------------------------------------------------------------- 2. Energy Blast
interface BlastMem {
  fistArmedAt: Partial<Record<Handedness, number>>;
  fistReleasedAt: Partial<Record<Handedness, number>>;
}
export const blastGesture: GestureDefinition<BlastMem> = {
  id: 'blast',
  command: 'CAST_ENERGY_BLAST',
  label: 'Energy Blast',
  instruction: SPELL_INFO.CAST_ENERGY_BLAST.gesture,
  hands: 1,
  sustained: false,
  cooldownMs: 450,
  priority: 3,
  createMemory: () => ({ fistArmedAt: {}, fistReleasedAt: {} }),
  evaluate(ctx, mem) {
    let best: GestureEvaluation = NONE;
    const window = Math.max(450, ctx.frameInterval * 5);
    for (const [h, s] of eachHand(ctx)) {
      // (a) Thrust: the palm grows quickly in the image = pushed toward the camera.
      const w = windowOf(s.history, ctx.now, window);
      if (w.length >= 3 && OPENISH.includes(s.pose)) {
        let min = Infinity;
        let minT = ctx.now;
        for (const smp of w) if (smp.size < min) {
          min = smp.size;
          minT = smp.t;
        }
        const growth = s.features.palmSize / Math.max(1e-3, min) - 1;
        if (ctx.now - minT > 40 && growth > ctx.profile.thrustGrowth * 0.35) {
          const progress = clamp01(growth / ctx.profile.thrustGrowth);
          const conf = clamp01(0.45 + growth * 1.2) * (0.6 + 0.4 * s.poseConfidence) * (s.features.palmFacing > -0.2 ? 1 : 0.5);
          const ev = { active: true, confidence: conf, progress, complete: progress >= 1, hand: side(h), uses: [h] };
          // Keep the most confident candidate; a fist burst below may be stronger.
          if (better(ev, best)) best = ev;
        }
      }
      // (b) Fist burst: hold a fist, then throw the fingers open.
      if (s.pose === 'FIST' && s.poseHeldMs >= Math.min(180, ctx.frameInterval * 2)) {
        mem.fistArmedAt[h] = ctx.now;
        mem.fistReleasedAt[h] = undefined;
        if (!best.active) best = { active: true, confidence: s.poseConfidence * 0.6, progress: 0.45, complete: false, hand: side(h), uses: [h] };
        continue;
      }
      const armed = mem.fistArmedAt[h];
      if (armed === undefined) continue;
      if (s.pose !== 'FIST' && mem.fistReleasedAt[h] === undefined) mem.fistReleasedAt[h] = ctx.now;
      const released = mem.fistReleasedAt[h] ?? ctx.now;
      if (ctx.now - released > Math.max(450, ctx.frameInterval * 4)) {
        mem.fistArmedAt[h] = undefined;
        continue;
      }
      if (s.pose === 'OPEN') {
        mem.fistArmedAt[h] = undefined; // one burst per fist
        const ev = { active: true, confidence: Math.min(1, s.poseConfidence * 0.9 + 0.1), progress: 1, complete: true, hand: side(h), uses: [h] };
        if (better(ev, best)) best = ev;
        continue;
      }
      if (!best.active) best = { active: true, confidence: 0.4, progress: 0.6, complete: false, hand: side(h), uses: [h] };
    }
    return best;
  },
};

// ---------------------------------------------------------------- 3. Eldritch Whip
export const whipGesture: GestureDefinition<null> = {
  id: 'whip',
  command: 'CAST_WHIP',
  label: 'Eldritch Whip',
  instruction: SPELL_INFO.CAST_WHIP.gesture,
  hands: 1,
  sustained: false,
  cooldownMs: 600,
  priority: 3,
  createMemory: () => null,
  evaluate(ctx) {
    let best: GestureEvaluation = NONE;
    for (const [h, s] of eachHand(ctx)) {
      if (s.pose !== 'FIST' || s.poseHeldMs < Math.min(100, ctx.frameInterval * 2)) continue;
      if (ctx.hands[other(h)]?.pose === 'FIST') continue; // both fists = bands
      const w = windowOf(s.history, ctx.now, Math.max(380, ctx.frameInterval * 4)).filter((x) => x.pose === 'FIST');
      let dx = 0;
      let dy = 0;
      for (const smp of w) {
        if (Math.abs(s.features.wrist.x - smp.wx) > Math.abs(dx)) dx = s.features.wrist.x - smp.wx;
        dy = Math.max(dy, Math.abs(s.features.wrist.y - smp.wy));
      }
      const travel = Math.abs(dx);
      const progress = clamp01(travel / ctx.profile.whipTravel);
      const sideways = travel > dy * 1.2;
      const conf = s.poseConfidence * (sideways ? 1 : 0.5);
      const ev = { active: true, confidence: conf, progress, complete: progress >= 1 && sideways, hand: side(h), uses: [h] };
      if (ev.complete) return ev;
      if (!best.active || ev.progress > best.progress) best = ev;
    }
    return best;
  },
};

// ---------------------------------------------------------------- 4. Crimson Bands
interface BandsMem {
  openSeen: Partial<Record<Handedness, number>>;
  fistAt: Partial<Record<Handedness, number>>;
}
export const bandsGesture: GestureDefinition<BandsMem> = {
  id: 'bands',
  command: 'CAST_CRIMSON_BANDS',
  label: 'Crimson Bands',
  instruction: SPELL_INFO.CAST_CRIMSON_BANDS.gesture,
  hands: 2,
  sustained: false,
  cooldownMs: 1200,
  priority: 4,
  createMemory: () => ({ openSeen: {}, fistAt: {} }),
  evaluate(ctx, mem) {
    if (!ctx.twoHanded) {
      // One-hand alternative: yank a fist back toward yourself (palm shrinks).
      for (const [h, s] of eachHand(ctx)) {
        if (s.pose !== 'FIST') continue;
        const r = sizeRange(s.history, ctx.now, 450);
        const shrink = r.max > 0 ? 1 - s.features.palmSize / r.max : 0;
        const progress = clamp01(shrink / 0.22);
        if (progress > 0.2) return { active: true, confidence: s.poseConfidence, progress, complete: progress >= 1, hand: side(h), uses: [h] };
      }
      return NONE;
    }
    const l = ctx.hands.Left;
    const r = ctx.hands.Right;
    for (const [h, s] of eachHand(ctx)) {
      if (OPENISH.includes(s.pose)) mem.openSeen[h] = ctx.now;
      if (s.pose === 'FIST') {
        if (mem.fistAt[h] === undefined && ctx.now - (mem.openSeen[h] ?? -1e9) < 900) mem.fistAt[h] = ctx.now;
      } else mem.fistAt[h] = undefined;
    }
    if (!l || !r) return NONE;
    const reaching = ctx.now - (mem.openSeen.Left ?? -1e9) < 900 && ctx.now - (mem.openSeen.Right ?? -1e9) < 900;
    const fl = mem.fistAt.Left;
    const fr = mem.fistAt.Right;
    const n = (fl !== undefined ? 1 : 0) + (fr !== undefined ? 1 : 0);
    if (!reaching && n === 0) return NONE;
    const together = fl !== undefined && fr !== undefined && Math.abs(fl - fr) <= Math.max(500, ctx.frameInterval * 3);
    const conf = Math.min(l.poseConfidence, r.poseConfidence);
    return { active: true, confidence: n === 2 ? conf : 0.4, progress: n / 2, complete: together, hand: 'both', uses: ['Left', 'Right'] };
  },
};

// ---------------------------------------------------------------- 5. Telekinesis
interface TkMem {
  openHeld: Partial<Record<Handedness, number>>;
  hand: Handedness | null;
  lastSeen: number;
}
export const telekinesisGesture: GestureDefinition<TkMem> = {
  id: 'telekinesis',
  command: 'CAST_TELEKINESIS',
  label: 'Telekinesis',
  instruction: SPELL_INFO.CAST_TELEKINESIS.gesture,
  hands: 1,
  sustained: true,
  cooldownMs: 400,
  priority: 2,
  releaseGraceMs: 200,
  createMemory: () => ({ openHeld: {}, hand: null, lastSeen: 0 }),
  evaluate(ctx, mem, _activeFor, sustaining) {
    if (sustaining && mem.hand) {
      const s = ctx.hands[mem.hand];
      if (!s) {
        // Coast through short tracking dropouts instead of dropping the object.
        return ctx.now - mem.lastSeen < 400
          ? { active: true, confidence: 0.6, progress: 1, complete: false, hand: side(mem.hand), uses: [mem.hand] }
          : NONE;
      }
      mem.lastSeen = ctx.now;
      const r = sizeRange(s.history, ctx.now, 320);
      const thrust = clamp01((s.features.palmSize / Math.max(1e-3, r.min) - 1) / 0.3);
      const holding = GRAB.includes(s.pose) || s.pose === 'NONE';
      return { active: holding, confidence: s.poseConfidence, progress: 1, complete: false, hand: side(mem.hand), uses: [mem.hand], payload: { thrust } };
    }
    let best: GestureEvaluation = NONE;
    for (const [h, s] of eachHand(ctx)) {
      if (s.pose === 'OPEN' && s.poseHeldMs >= 200) mem.openHeld[h] = ctx.now;
      const recentOpen = ctx.now - (mem.openHeld[h] ?? -1e9) < Math.max(800, ctx.frameInterval * 4);
      if ((s.pose === 'CLAW' || s.pose === 'PINCH') && recentOpen) {
        const heldEnough = s.poseHeldMs >= Math.min(150, ctx.frameInterval * 1.5);
        const ev = { active: true, confidence: s.poseConfidence, progress: heldEnough ? 1 : 0.75, complete: heldEnough, hand: side(h), uses: [h] as Handedness[] };
        if (ev.complete) {
          mem.hand = h;
          mem.lastSeen = ctx.now;
          return ev;
        }
        best = ev;
      } else if (s.pose === 'OPEN' && !best.active) {
        best = { active: true, confidence: s.poseConfidence * 0.5, progress: clamp01(s.poseHeldMs / 200) * 0.5, complete: false, hand: side(h), uses: [h] };
      }
    }
    return best;
  },
};

// ---------------------------------------------------------------- 6. Sling Ring Portal (circle drawing)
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
  label: 'Sling Ring Portal',
  instruction: SPELL_INFO.OPEN_PORTAL.gesture,
  hands: 1,
  sustained: false,
  cooldownMs: 1500,
  priority: 3,
  createMemory: () => ({ hand: null, points: [] }),
  evaluate(ctx, mem) {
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
    const progress = clamp01(swept / (Math.PI * 2)) * (bigEnough ? 1 : 0.4);
    const complete = bigEnough && swept >= Math.PI * 1.7 && roundness > 0.5;
    const confidence = state.poseConfidence * (0.4 + 0.6 * roundness) * (bigEnough ? 1 : 0.6);
    return { active: true, confidence, progress, complete, hand: side(activeHand), uses: [activeHand] };
  },
};

// ---------------------------------------------------------------- 7. Mystic Mandala
export const mandalaGesture: GestureDefinition<null> = {
  id: 'mandala',
  command: 'CAST_MANDALA',
  label: 'Mystic Mandala',
  instruction: SPELL_INFO.CAST_MANDALA.gesture,
  hands: 2,
  sustained: true,
  cooldownMs: 1200,
  priority: 4,
  releaseGraceMs: 200,
  createMemory: () => null,
  evaluate(ctx, _m, _a, sustaining) {
    if (!ctx.twoHanded) return NONE;
    const l = ctx.hands.Left;
    const r = ctx.hands.Right;
    if (sustaining) {
      if (!l || !r) return NONE;
      // Throwing the hands apart launches the mandala (release with thrust).
      const d = palmDistance(l, r);
      const wl = windowOf(l.history, ctx.now, 350);
      const wr = windowOf(r.history, ctx.now, 350);
      const d0 = wl.length && wr.length ? Math.hypot((wl[0].cx - wr[0].cx) * (4 / 3), wl[0].cy - wr[0].cy) : d;
      const apart = d - d0 > 0.16;
      return { active: !apart, confidence: 1, progress: 1, complete: false, hand: 'both', uses: ['Left', 'Right'], payload: { thrust: apart ? 1 : 0.3 } };
    }
    if (!l || !r || !OPENISH.includes(l.pose) || !OPENISH.includes(r.pose)) return NONE;
    const span = Math.max(800, ctx.frameInterval * 6);
    const dl = rollSwing(l.history, ctx.now, span);
    const dr = rollSwing(r.history, ctx.now, span);
    const need = ctx.profile.rotation * 0.7;
    const opposite = Math.sign(dl) !== Math.sign(dr);
    const progress = opposite ? clamp01(Math.min(Math.abs(dl), Math.abs(dr)) / need) : 0;
    const conf = Math.min(l.poseConfidence, r.poseConfidence);
    return { active: true, confidence: conf, progress, complete: progress >= 1, hand: 'both', uses: ['Left', 'Right'] };
  },
};

// ---------------------------------------------------------------- 8. Astral Projection
interface AstralMem {
  togetherSince: number | null;
  armedAt: number | null;
}
const TOGETHER = 0.17;
export const astralGesture: GestureDefinition<AstralMem> = {
  id: 'astral',
  command: 'CAST_ASTRAL_PROJECTION',
  label: 'Astral Projection',
  instruction: SPELL_INFO.CAST_ASTRAL_PROJECTION.gesture,
  hands: 2,
  sustained: false,
  cooldownMs: 1500,
  priority: 5,
  createMemory: () => ({ togetherSince: null, armedAt: null }),
  evaluate(ctx, mem) {
    if (!ctx.twoHanded) return NONE;
    const l = ctx.hands.Left;
    const r = ctx.hands.Right;
    if (!l || !r) {
      mem.togetherSince = null;
      return NONE;
    }
    const d = palmDistance(l, r);
    const hold = 800;
    if (d < TOGETHER) {
      mem.togetherSince ??= ctx.now;
      if (ctx.now - mem.togetherSince >= hold) mem.armedAt = ctx.now;
    } else if (mem.armedAt === null) mem.togetherSince = null;
    if (mem.armedAt !== null && ctx.now - mem.armedAt > 1600) {
      mem.armedAt = null;
      mem.togetherSince = null;
    }
    const conf = Math.min(l.poseConfidence || 0.6, r.poseConfidence || 0.6);
    if (mem.armedAt !== null) {
      const sep = clamp01((d - TOGETHER) / 0.1);
      return { active: true, confidence: Math.max(0.55, conf), progress: 0.7 + 0.3 * sep, complete: sep >= 1, hand: 'both', uses: ['Left', 'Right'] };
    }
    if (mem.togetherSince === null) return NONE;
    return { active: true, confidence: Math.max(0.5, conf), progress: 0.7 * clamp01((ctx.now - mem.togetherSince) / hold), complete: false, hand: 'both', uses: ['Left', 'Right'] };
  },
};

// ---------------------------------------------------------------- 9. Dimension Rift
export const riftGesture: GestureDefinition<null> = {
  id: 'rift',
  command: 'CAST_DIMENSION_RIFT',
  label: 'Dimension Rift',
  instruction: SPELL_INFO.CAST_DIMENSION_RIFT.gesture,
  hands: 2,
  sustained: false,
  cooldownMs: 1500,
  priority: 4,
  createMemory: () => null,
  evaluate(ctx) {
    if (!ctx.twoHanded) return NONE;
    const l = ctx.hands.Left;
    const r = ctx.hands.Right;
    if (!l || !r || !OPENISH.includes(l.pose) || !OPENISH.includes(r.pose)) return NONE;
    const span = Math.max(450, ctx.frameInterval * 4);
    const wl = windowOf(l.history, ctx.now, span);
    const wr = windowOf(r.history, ctx.now, span);
    const n = Math.min(wl.length, wr.length);
    if (n < 2) return NONE;
    let dMin = Infinity;
    for (let i = 0; i < n; i++) dMin = Math.min(dMin, Math.hypot((wl[wl.length - n + i].cx - wr[wr.length - n + i].cx) * (4 / 3), wl[wl.length - n + i].cy - wr[wr.length - n + i].cy));
    const d = palmDistance(l, r);
    if (dMin < TOGETHER) return NONE; // started pressed together: that is astral projection
    const growth = d - dMin;
    const progress = clamp01(growth / 0.24);
    if (progress < 0.15) return NONE;
    return { active: true, confidence: Math.min(l.poseConfidence, r.poseConfidence), progress, complete: progress >= 1, hand: 'both', uses: ['Left', 'Right'] };
  },
};

// ---------------------------------------------------------------- 10. Time Manipulation
export const timeGesture: GestureDefinition<null> = {
  id: 'time',
  command: 'CAST_TIME_REVERSAL',
  label: 'Time Manipulation',
  instruction: SPELL_INFO.CAST_TIME_REVERSAL.gesture,
  hands: 1,
  sustained: false,
  cooldownMs: 1500,
  priority: 2,
  createMemory: () => null,
  evaluate(ctx) {
    let best: GestureEvaluation = NONE;
    const span = Math.max(900, ctx.frameInterval * 6);
    for (const [h, s] of eachHand(ctx)) {
      if (!OPENISH.includes(s.pose)) continue;
      // "Backwards": right hand anticlockwise, left hand clockwise (as seen in the mirror view).
      const dir = h === 'Right' ? -1 : 1;
      const back = rollSwing(s.history, ctx.now, span) * dir;
      if (back < 0.25) continue;
      const o = ctx.hands[other(h)];
      const otherTurn = o ? Math.abs(rollSwing(o.history, ctx.now, span)) : 0;
      const need = ctx.profile.rotation * 1.15;
      const progress = clamp01(back / need);
      const ev = { active: true, confidence: s.poseConfidence * (otherTurn < 0.35 ? 1 : 0.3), progress, complete: progress >= 1 && otherTurn < 0.35, hand: side(h), uses: [h] };
      if (ev.complete) return ev;
      if (!best.active || ev.progress > best.progress) best = ev;
    }
    return best;
  },
};

export const GESTURE_DEFINITIONS = [
  shieldGesture,
  blastGesture,
  whipGesture,
  bandsGesture,
  telekinesisGesture,
  portalGesture,
  mandalaGesture,
  astralGesture,
  riftGesture,
  timeGesture,
] as GestureDefinition<unknown>[];
