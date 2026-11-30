import { describe, expect, it } from 'vitest';
import { computeFeatures } from '../../src/game/gestures/features';
import { scorePoses } from '../../src/game/gestures/poseClassifier';
import { DEFAULT_PROFILE, deriveProfile } from '../../src/game/gestures/calibration';
import { GestureRecognizer } from '../../src/game/gestures/GestureRecognizer';
import { analyseCircle } from '../../src/game/gestures/definitions';
import type { GestureEvent } from '../../src/game/gestures/types';
import type { TrackedHand } from '../../src/game/tracking/types';
import { CLAW, FIST, OPEN, POINT, makeHand } from './syntheticHand';

const FRAME_MS = 33;

function run(rec: GestureRecognizer, start: number, durationMs: number, hands: (t: number, k: number) => TrackedHand[], aspect?: number) {
  const events: GestureEvent[] = [];
  for (let t = start; t < start + durationMs; t += FRAME_MS) {
    const k = Math.min(1, (t - start) / Math.max(1, durationMs - FRAME_MS));
    events.push(...rec.process({ timestamp: t, hands: hands(t, k), inferenceMs: 5, aspect }));
  }
  return { events, end: start + durationMs };
}
const completes = (evs: GestureEvent[]) => evs.filter((e) => e.type === 'complete').map((e) => e.command);
const releases = (evs: GestureEvent[]) => evs.filter((e) => e.type === 'release').map((e) => e.command);
const L = (spec: Parameters<typeof makeHand>[0] = {}) => makeHand({ handedness: 'Left', at: { x: 0.36, y: 0.65 }, ...spec });
const R = (spec: Parameters<typeof makeHand>[0] = {}) => makeHand({ handedness: 'Right', at: { x: 0.64, y: 0.65 }, ...spec });
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

describe('hand features', () => {
  it('measures finger curl monotonically', () => {
    const open = computeFeatures(makeHand({ curl: OPEN }));
    const half = computeFeatures(makeHand({ curl: [0.5, 0.5, 0.5, 0.5, 0.5] }));
    const fist = computeFeatures(makeHand({ curl: FIST }));
    for (let f = 1; f < 5; f++) {
      expect(open.curl[f]).toBeLessThan(half.curl[f]);
      expect(half.curl[f]).toBeLessThan(fist.curl[f]);
    }
  });

  it('detects palm orientation for both hands', () => {
    for (const handedness of ['Left', 'Right'] as const) {
      expect(computeFeatures(makeHand({ handedness, palmToCamera: true })).palmFacing).toBeGreaterThan(0.6);
      expect(computeFeatures(makeHand({ handedness, palmToCamera: false })).palmFacing).toBeLessThan(-0.6);
    }
  });

  it('measures in-image hand roll', () => {
    const base = computeFeatures(makeHand({ roll: 0 })).roll;
    expect(computeFeatures(makeHand({ roll: 0.8 })).roll - base).toBeCloseTo(0.8, 1);
    expect(computeFeatures(makeHand({ roll: -1.2 })).roll - base).toBeCloseTo(-1.2, 1);
  });
});

describe('pose scoring', () => {
  const top = (h: TrackedHand) => {
    const s = scorePoses(computeFeatures(h), DEFAULT_PROFILE);
    return (Object.entries(s) as [string, number][]).sort((a, b) => b[1] - a[1])[0][0];
  };
  it('classifies the five base poses', () => {
    expect(top(makeHand({ curl: OPEN }))).toBe('OPEN');
    expect(top(makeHand({ curl: FIST }))).toBe('FIST');
    expect(top(makeHand({ curl: POINT }))).toBe('POINT');
    expect(top(makeHand({ curl: CLAW }))).toBe('CLAW');
    expect(top(makeHand({ curl: [0.3, 0.35, 0.1, 0.1, 0.1], pinch: true }))).toBe('PINCH');
  });
});

describe('spell gestures', () => {
  it('Eldritch Shield: two still palms cast, dropping them releases', () => {
    const rec = new GestureRecognizer();
    const hold = run(rec, 0, 1500, () => [L(), R()]);
    expect(completes(hold.events)).toEqual(['CAST_SHIELD']);
    const drop = run(rec, hold.end, 600, () => []);
    expect(releases(drop.events)).toEqual(['CAST_SHIELD']);
  });

  it('Eldritch Shield needs both palms in two-hand mode, one palm in one-hand mode', () => {
    const two = new GestureRecognizer();
    expect(completes(run(two, 0, 1500, () => [R()]).events)).toEqual([]);
    const one = new GestureRecognizer();
    one.options.twoHanded = false;
    expect(completes(run(one, 0, 1500, () => [R()]).events)).toEqual(['CAST_SHIELD']);
  });

  it('Eldritch Shield ignores the back of the hands', () => {
    const rec = new GestureRecognizer();
    expect(completes(run(rec, 0, 1500, () => [L({ palmToCamera: false }), R({ palmToCamera: false })]).events)).toEqual([]);
  });

  it('Energy Blast: pulling back then thrusting an open hand toward the camera', () => {
    const rec = new GestureRecognizer();
    const back = run(rec, 0, 250, (_t, k) => [R({ scale: lerp(2.2, 1.8, k) })]);
    const thrust = run(rec, back.end, 300, (_t, k) => [R({ scale: lerp(1.8, 2.6, k) })]);
    expect(completes([...back.events, ...thrust.events])).toEqual(['CAST_ENERGY_BLAST']);
  });

  it('Energy Blast: a fist burst open also casts, without a follow-up shield', () => {
    const rec = new GestureRecognizer();
    const fist = run(rec, 0, 400, () => [R({ curl: FIST })]);
    const open = run(rec, fist.end, 1200, () => [R({ curl: OPEN })]);
    expect(completes([...fist.events, ...open.events])).toEqual(['CAST_ENERGY_BLAST']);
  });

  it('Eldritch Whip: a fist swept sideways (and nothing else)', () => {
    const rec = new GestureRecognizer();
    const hold = run(rec, 0, 250, () => [R({ curl: FIST, at: { x: 0.5, y: 0.6 } })]);
    const sweep = run(rec, hold.end, 260, (_t, k) => [R({ curl: FIST, at: { x: lerp(0.5, 0.72, k), y: 0.6 } })]);
    expect(completes([...hold.events, ...sweep.events])).toEqual(['CAST_WHIP']);
  });

  it('Crimson Bands: reach with both open hands, then close both into fists', () => {
    const rec = new GestureRecognizer();
    const reach = run(rec, 0, 200, () => [L({ palmToCamera: false }), R({ palmToCamera: false })]);
    const grab = run(rec, reach.end, 500, () => [L({ curl: FIST }), R({ curl: FIST })]);
    expect(completes([...reach.events, ...grab.events])).toEqual(['CAST_CRIMSON_BANDS']);
  });

  it('Crimson Bands one-hand alternative: yank a fist back', () => {
    const rec = new GestureRecognizer();
    rec.options.twoHanded = false;
    const hold = run(rec, 0, 200, () => [R({ curl: FIST, scale: 2.4 })]);
    const yank = run(rec, hold.end, 300, (_t, k) => [R({ curl: FIST, scale: lerp(2.4, 1.7, k) })]);
    expect(completes([...hold.events, ...yank.events])).toEqual(['CAST_CRIMSON_BANDS']);
  });

  it('Telekinesis: open palm then claw grabs; holding sustains; opening releases with no stray blast', () => {
    const rec = new GestureRecognizer();
    const open = run(rec, 0, 350, () => [R({ palmToCamera: false })]);
    const grab = run(rec, open.end, 1200, () => [R({ curl: CLAW })]);
    expect(completes([...open.events, ...grab.events])).toEqual(['CAST_TELEKINESIS']);
    expect(releases(grab.events)).toEqual([]);
    const throwIt = run(rec, grab.end, 1200, (_t, k) => [R({ curl: OPEN, palmToCamera: false, scale: lerp(2.0, 2.8, Math.min(1, k * 3)) })]);
    expect(releases(throwIt.events)).toEqual(['CAST_TELEKINESIS']);
    expect(completes(throwIt.events)).toEqual([]);
  });

  it('Telekinesis survives a brief tracking dropout without dropping the object', () => {
    const rec = new GestureRecognizer();
    run(rec, 0, 350, () => [R({ palmToCamera: false })]);
    const g = run(rec, 350, 600, () => [R({ curl: CLAW })]);
    const lost = run(rec, g.end, 250, () => []);
    const back = run(rec, lost.end, 400, () => [R({ curl: CLAW })]);
    expect(releases([...lost.events, ...back.events])).toEqual([]);
  });

  it('Sling Ring Portal: a pointing finger drawing a circle', () => {
    const rec = new GestureRecognizer();
    const start = run(rec, 0, 200, () => [R({ curl: POINT })]);
    const { events } = run(rec, start.end, 1400, (t) => {
      const a = ((t - start.end) / 1100) * Math.PI * 2;
      return [R({ curl: POINT, at: { x: 0.6 + Math.cos(a) * 0.09, y: 0.6 + Math.sin(a) * 0.09 } })];
    });
    expect(completes(events)).toEqual(['OPEN_PORTAL']);
  });

  it('Mystic Mandala: both hands rotate in opposite directions (not Time Manipulation)', () => {
    const rec = new GestureRecognizer();
    const steady = run(rec, 0, 150, () => [L({ palmToCamera: false }), R({ palmToCamera: false })]);
    const turn = run(rec, steady.end, 600, (_t, k) => [L({ palmToCamera: false, roll: lerp(0, 0.95, k) }), R({ palmToCamera: false, roll: lerp(0, -0.95, k) })]);
    expect(completes([...steady.events, ...turn.events])).toEqual(['CAST_MANDALA']);
  });

  it('Time Manipulation: one hand rotates backwards while the other is absent', () => {
    const rec = new GestureRecognizer();
    const { events } = run(rec, 0, 700, (_t, k) => [R({ palmToCamera: false, roll: lerp(0.2, -1.1, k) })]);
    expect(completes(events)).toEqual(['CAST_TIME_REVERSAL']);
  });

  it('Time Manipulation ignores forward rotation', () => {
    const rec = new GestureRecognizer();
    const { events } = run(rec, 0, 700, (_t, k) => [R({ palmToCamera: false, roll: lerp(-0.2, 1.1, k) })]);
    expect(completes(events)).toEqual([]);
  });

  it('Astral Projection: palms pressed together and held, then parted (not a rift)', () => {
    const rec = new GestureRecognizer();
    const together = run(rec, 0, 1000, () => [L({ palmToCamera: false, at: { x: 0.475, y: 0.65 } }), R({ palmToCamera: false, at: { x: 0.525, y: 0.65 } })]);
    const part = run(rec, together.end, 500, (_t, k) => [L({ palmToCamera: false, at: { x: lerp(0.475, 0.33, k), y: 0.65 } }), R({ palmToCamera: false, at: { x: lerp(0.525, 0.67, k), y: 0.65 } })]);
    expect(completes([...together.events, ...part.events])).toEqual(['CAST_ASTRAL_PROJECTION']);
  });

  it('Dimension Rift: hands a little apart, torn apart quickly (not astral)', () => {
    const rec = new GestureRecognizer();
    const ready = run(rec, 0, 200, () => [L({ palmToCamera: false, at: { x: 0.42, y: 0.65 } }), R({ palmToCamera: false, at: { x: 0.58, y: 0.65 } })]);
    const tear = run(rec, ready.end, 300, (_t, k) => [L({ palmToCamera: false, at: { x: lerp(0.42, 0.24, k), y: 0.65 } }), R({ palmToCamera: false, at: { x: lerp(0.58, 0.76, k), y: 0.65 } })]);
    expect(completes([...ready.events, ...tear.events])).toEqual(['CAST_DIMENSION_RIFT']);
  });

  it('one-hand mode ignores the two-hand rift motion', () => {
    const rec = new GestureRecognizer();
    rec.options.twoHanded = false;
    const ready = run(rec, 0, 200, () => [L({ palmToCamera: false, at: { x: 0.42, y: 0.65 } }), R({ palmToCamera: false, at: { x: 0.58, y: 0.65 } })]);
    const tear = run(rec, ready.end, 300, (_t, k) => [L({ palmToCamera: false, at: { x: lerp(0.42, 0.24, k), y: 0.65 } }), R({ palmToCamera: false, at: { x: lerp(0.58, 0.76, k), y: 0.65 } })]);
    expect(completes([...ready.events, ...tear.events])).not.toContain('CAST_DIMENSION_RIFT');
  });

  it('per-gesture thresholds make a gesture stricter', () => {
    const rec = new GestureRecognizer({ ...DEFAULT_PROFILE, thresholds: { blast: 0.995 } });
    const fist = run(rec, 0, 400, () => [R({ curl: FIST })]);
    const open = run(rec, fist.end, 600, () => [R({ curl: OPEN })]);
    expect(completes([...fist.events, ...open.events])).toEqual([]);
  });

  it('never casts twice from one long held pose', () => {
    const rec = new GestureRecognizer();
    const { events } = run(rec, 0, 4000, () => [L(), R()]);
    expect(completes(events)).toEqual(['CAST_SHIELD']);
  });

  it('a held shield on one hand still lets the other hand blast (shield → blast combination)', () => {
    const rec = new GestureRecognizer();
    const up = run(rec, 0, 700, () => [L(), R()]);
    const back = run(rec, up.end, 250, (_t, k) => [L(), R({ palmToCamera: false, scale: lerp(2.2, 1.8, k) })]);
    const push = run(rec, back.end, 300, (_t, k) => [L(), R({ scale: lerp(1.8, 2.7, k) })]);
    const all = [...up.events, ...back.events, ...push.events];
    expect(completes(all)).toEqual(['CAST_SHIELD', 'CAST_ENERGY_BLAST']);
    expect(releases(all)).toEqual([]);
  });
});

describe('calibration', () => {
  it('derives ordered thresholds from samples', () => {
    const p = deriveProfile({ open: [0.1, 0.12, 0.15], fist: [0.7, 0.8, 0.75], pinch: [0.2, 0.22], openFacing: [0.8] });
    expect(p.fistCurlMin).toBeGreaterThan(p.openCurlMax);
    expect(p.calibratedAt).not.toBeNull();
  });
});

describe('circle analysis', () => {
  it('distinguishes circles from lines', () => {
    const circle = Array.from({ length: 40 }, (_, i) => ({ x: Math.cos((i / 40) * Math.PI * 2), y: Math.sin((i / 40) * Math.PI * 2) }));
    const line = Array.from({ length: 40 }, (_, i) => ({ x: i / 40, y: 0 }));
    expect(analyseCircle(circle).swept).toBeGreaterThan(Math.PI * 1.8);
    expect(analyseCircle(line).swept).toBeLessThan(Math.PI * 1.2);
  });
});

describe('one-hand spell gestures (phone play)', () => {
  const oneHand = () => {
    const rec = new GestureRecognizer();
    rec.options.twoHanded = false;
    return rec;
  };

  it('Mystic Mandala: roll one open hand forwards, hold, then push to launch (no blast)', () => {
    const rec = oneHand();
    const turn = run(rec, 0, 700, (_t, k) => [R({ palmToCamera: false, roll: lerp(-0.2, 1.1, k) })]);
    const hold = run(rec, turn.end, 600, () => [R({ palmToCamera: false, roll: 1.1 })]);
    const push = run(rec, hold.end, 300, (_t, k) => [R({ palmToCamera: false, roll: 1.1, scale: lerp(2.2, 3.2, k) })]);
    const stay = run(rec, push.end, 400, () => [R({ palmToCamera: false, roll: 1.1, scale: 3.2 })]);
    const all = [...turn.events, ...hold.events, ...push.events, ...stay.events];
    expect(completes(all)).toEqual(['CAST_MANDALA']);
    expect(releases(all)).toEqual(['CAST_MANDALA']);
    const rel = all.find((e) => e.type === 'release');
    expect((rel?.payload as { thrust?: number } | undefined)?.thrust).toBe(1);
  });

  it('Time Manipulation still works in one-hand mode (backwards roll is not a mandala)', () => {
    const rec = oneHand();
    const { events } = run(rec, 0, 700, (_t, k) => [R({ palmToCamera: false, roll: lerp(0.2, -1.1, k) })]);
    expect(completes(events)).toEqual(['CAST_TIME_REVERSAL']);
  });

  it('Mandala works with the left hand rolling the other way', () => {
    const rec = oneHand();
    const { events } = run(rec, 0, 700, (_t, k) => [L({ palmToCamera: false, roll: lerp(0.2, -1.1, k) })]);
    expect(completes(events)).toEqual(['CAST_MANDALA']);
  });

  it('Astral Projection: point a finger up, hold still, then open the hand', () => {
    const rec = oneHand();
    const point = run(rec, 0, 1200, () => [R({ curl: POINT })]);
    const open = run(rec, point.end, 300, () => [R({ curl: OPEN, palmToCamera: false })]);
    const after = run(rec, open.end, 1200, () => [R({ curl: OPEN, palmToCamera: false })]);
    expect(completes([...point.events, ...open.events, ...after.events])).toEqual(['CAST_ASTRAL_PROJECTION']);
  });

  it('a short point does not arm Astral Projection', () => {
    const rec = oneHand();
    const point = run(rec, 0, 400, () => [R({ curl: POINT })]);
    const open = run(rec, point.end, 400, () => [R({ curl: OPEN, palmToCamera: false })]);
    expect(completes([...point.events, ...open.events])).not.toContain('CAST_ASTRAL_PROJECTION');
  });

  it('drawing a portal circle after pausing is still a portal, not astral', () => {
    const rec = oneHand();
    const still = run(rec, 0, 1100, () => [R({ curl: POINT, at: { x: 0.6, y: 0.6 } })]);
    const circle = run(rec, still.end, 1500, (_t, k) => {
      const a = k * Math.PI * 2.1;
      return [R({ curl: POINT, at: { x: 0.6 + Math.cos(a) * 0.12 - 0.12, y: 0.6 + Math.sin(a) * 0.12 } })];
    });
    const open = run(rec, circle.end, 400, () => [R({ curl: OPEN, palmToCamera: false })]);
    const c = completes([...still.events, ...circle.events, ...open.events]);
    expect(c).toContain('OPEN_PORTAL');
    expect(c).not.toContain('CAST_ASTRAL_PROJECTION');
  });

  it('Dimension Rift: a quick downward chop with one open hand', () => {
    const rec = oneHand();
    const ready = run(rec, 0, 200, () => [R({ palmToCamera: false, at: { x: 0.62, y: 0.3 } })]);
    const chop = run(rec, ready.end, 260, (_t, k) => [R({ palmToCamera: false, at: { x: 0.63, y: lerp(0.3, 0.62, k) } })]);
    expect(completes([...ready.events, ...chop.events])).toEqual(['CAST_DIMENSION_RIFT']);
  });

  it('slowly lowering a hand is not a rift', () => {
    const rec = oneHand();
    const { events } = run(rec, 0, 1800, (_t, k) => [R({ palmToCamera: false, at: { x: 0.62, y: lerp(0.3, 0.7, k) } })]);
    expect(completes(events)).not.toContain('CAST_DIMENSION_RIFT');
  });

  it('a sideways sweep is not a rift', () => {
    const rec = oneHand();
    const { events } = run(rec, 0, 300, (_t, k) => [R({ palmToCamera: false, at: { x: lerp(0.3, 0.7, k), y: 0.45 } })]);
    expect(completes(events)).not.toContain('CAST_DIMENSION_RIFT');
  });

  it('a portrait phone camera (3:4) still recognises a rift chop and a portal circle', () => {
    const rec = oneHand();
    const ready = run(rec, 0, 200, () => [R({ palmToCamera: false, at: { x: 0.62, y: 0.3 } })], 0.75);
    const chop = run(rec, ready.end, 260, (_t, k) => [R({ palmToCamera: false, at: { x: 0.63, y: lerp(0.3, 0.62, k) } })], 0.75);
    expect(completes([...ready.events, ...chop.events])).toEqual(['CAST_DIMENSION_RIFT']);
    const rec2 = oneHand();
    // A circle in a portrait image is narrower in x (normalised units) for the same physical size.
    const circle = run(rec2, 0, 1500, (_t, k) => {
      const a = k * Math.PI * 2.1;
      return [R({ curl: POINT, at: { x: 0.5 + (Math.cos(a) * 0.12) / 0.75, y: 0.55 + Math.sin(a) * 0.12 } })];
    }, 0.75);
    expect(completes(circle.events)).toEqual(['OPEN_PORTAL']);
  });

  it('hand features measure x in the same units as y for any camera shape', () => {
    const wide = computeFeatures(makeHand({ at: { x: 0.5, y: 0.6 } }), 4 / 3);
    const tall = computeFeatures(makeHand({ at: { x: 0.5, y: 0.6 } }), 0.75);
    expect(tall.wrist.x).toBeCloseTo(0.5 * 0.75, 5);
    expect(wide.wrist.x).toBeCloseTo(0.5 * (4 / 3), 5);
  });
});
