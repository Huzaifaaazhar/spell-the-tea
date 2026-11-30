import { describe, expect, it } from 'vitest';
import { computeFeatures } from '../../src/game/gestures/features';
import { scorePoses } from '../../src/game/gestures/poseClassifier';
import { DEFAULT_PROFILE, deriveProfile } from '../../src/game/gestures/calibration';
import { GestureRecognizer } from '../../src/game/gestures/GestureRecognizer';
import { analyseCircle } from '../../src/game/gestures/definitions';
import type { GestureEvent } from '../../src/game/gestures/types';
import type { TrackedHand } from '../../src/game/tracking/types';
import { FIST, OPEN, POINT, makeHand } from './syntheticHand';

const FRAME_MS = 33;

function run(rec: GestureRecognizer, start: number, durationMs: number, hands: (t: number) => TrackedHand[]) {
  const events: GestureEvent[] = [];
  for (let t = start; t < start + durationMs; t += FRAME_MS) {
    events.push(...rec.process({ timestamp: t, hands: hands(t), inferenceMs: 5 }));
  }
  return { events, end: start + durationMs };
}
const completes = (evs: GestureEvent[]) => evs.filter((e) => e.type === 'complete').map((e) => e.command);

describe('hand features', () => {
  it('measures finger curl monotonically', () => {
    const open = computeFeatures(makeHand({ curl: OPEN }));
    const half = computeFeatures(makeHand({ curl: [0.5, 0.5, 0.5, 0.5, 0.5] }));
    const fist = computeFeatures(makeHand({ curl: FIST }));
    for (let f = 1; f < 5; f++) {
      expect(open.curl[f]).toBeLessThan(half.curl[f]);
      expect(half.curl[f]).toBeLessThan(fist.curl[f]);
    }
    expect(open.curl[1]).toBeLessThan(0.2);
    expect(fist.curl[1]).toBeGreaterThan(0.7);
  });

  it('detects palm orientation for both hands', () => {
    for (const handedness of ['Left', 'Right'] as const) {
      expect(computeFeatures(makeHand({ handedness, palmToCamera: true })).palmFacing).toBeGreaterThan(0.6);
      expect(computeFeatures(makeHand({ handedness, palmToCamera: false })).palmFacing).toBeLessThan(-0.6);
    }
  });

  it('measures pinch distance relative to palm size', () => {
    expect(computeFeatures(makeHand({ pinch: true, curl: [0.3, 0.3, 0, 0, 0] })).pinch).toBeLessThan(0.3);
    expect(computeFeatures(makeHand({ curl: OPEN })).pinch).toBeGreaterThan(0.6);
  });
});

describe('pose scoring', () => {
  const top = (h: TrackedHand) => {
    const s = scorePoses(computeFeatures(h), DEFAULT_PROFILE);
    return (Object.entries(s) as [string, number][]).sort((a, b) => b[1] - a[1])[0][0];
  };
  it('classifies the four base poses', () => {
    expect(top(makeHand({ curl: OPEN }))).toBe('OPEN');
    expect(top(makeHand({ curl: FIST }))).toBe('FIST');
    expect(top(makeHand({ curl: POINT }))).toBe('POINT');
    expect(top(makeHand({ curl: [0.3, 0.35, 0.1, 0.1, 0.1], pinch: true }))).toBe('PINCH');
  });
});

describe('gesture recognizer', () => {
  it('casts a shield once for a held open palm, then releases', () => {
    const rec = new GestureRecognizer();
    const hold = run(rec, 0, 3000, () => [makeHand({ curl: OPEN })]);
    expect(completes(hold.events)).toEqual(['CAST_SHIELD']);
    const drop = run(rec, hold.end, 400, () => []);
    expect(drop.events.some((e) => e.type === 'release' && e.command === 'CAST_SHIELD')).toBe(true);
  });

  it('does not cast a shield with the back of the hand toward the camera', () => {
    const rec = new GestureRecognizer();
    const { events } = run(rec, 0, 1500, () => [makeHand({ curl: OPEN, palmToCamera: false })]);
    expect(completes(events)).toEqual([]);
  });

  it('casts an eldritch bolt for fist → open burst without a follow-up shield', () => {
    const rec = new GestureRecognizer();
    const fist = run(rec, 0, 400, () => [makeHand({ curl: FIST })]);
    const open = run(rec, fist.end, 900, () => [makeHand({ curl: OPEN })]);
    expect(completes([...fist.events, ...open.events])).toEqual(['CAST_ENERGY_BLAST']);
  });

  it('casts telekinesis for a held pinch', () => {
    const rec = new GestureRecognizer();
    const { events } = run(rec, 0, 800, () => [makeHand({ curl: [0.3, 0.35, 0.1, 0.1, 0.1], pinch: true })]);
    expect(completes(events)).toEqual(['CAST_TELEKINESIS']);
  });

  it('opens a portal when a pointing finger draws a circle', () => {
    const rec = new GestureRecognizer();
    const start = run(rec, 0, 200, () => [makeHand({ curl: POINT })]);
    const { events } = run(rec, start.end, 1400, (t) => {
      const a = ((t - start.end) / 1100) * Math.PI * 2;
      return [makeHand({ curl: POINT, at: { x: 0.6 + Math.cos(a) * 0.09, y: 0.6 + Math.sin(a) * 0.09 } })];
    });
    expect(completes(events)).toContain('OPEN_PORTAL');
  });

  it('does not open a portal for a straight swipe', () => {
    const rec = new GestureRecognizer();
    const { events } = run(rec, 0, 1200, (t) => [makeHand({ curl: POINT, at: { x: 0.3 + t / 3000, y: 0.6 } })]);
    expect(completes(events)).not.toContain('OPEN_PORTAL');
  });

  it('casts crimson bands when two fists are pulled apart', () => {
    const rec = new GestureRecognizer();
    const together = run(rec, 0, 400, () => [
      makeHand({ handedness: 'Left', curl: FIST, at: { x: 0.47, y: 0.6 } }),
      makeHand({ handedness: 'Right', curl: FIST, at: { x: 0.53, y: 0.6 } }),
    ]);
    const apart = run(rec, together.end, 500, (t) => {
      const d = Math.min(0.25, ((t - together.end) / 400) * 0.25);
      return [
        makeHand({ handedness: 'Left', curl: FIST, at: { x: 0.47 - d, y: 0.6 } }),
        makeHand({ handedness: 'Right', curl: FIST, at: { x: 0.53 + d, y: 0.6 } }),
      ];
    });
    expect(completes([...together.events, ...apart.events])).toContain('CAST_CRIMSON_BANDS');
  });

  it('survives brief tracking loss without re-casting', () => {
    const rec = new GestureRecognizer();
    const a = run(rec, 0, 800, () => [makeHand({ curl: OPEN })]);
    const coast = run(rec, a.end, 150, () => [makeHand({ curl: OPEN, live: false })]);
    const b = run(rec, coast.end, 800, () => [makeHand({ curl: OPEN })]);
    expect(completes([...a.events, ...coast.events, ...b.events])).toEqual(['CAST_SHIELD']);
  });
});

describe('calibration', () => {
  it('derives ordered thresholds from samples', () => {
    const p = deriveProfile({ open: [0.1, 0.12, 0.15], fist: [0.7, 0.8, 0.75], pinch: [0.2, 0.22], openFacing: [0.8] });
    expect(p.openCurlMax).toBeGreaterThan(0.12);
    expect(p.fistCurlMin).toBeGreaterThan(p.openCurlMax);
    expect(p.fistCurlMin).toBeLessThan(0.75);
    expect(p.calibratedAt).not.toBeNull();
  });
});

describe('circle analysis', () => {
  it('distinguishes circles from lines', () => {
    const circle = Array.from({ length: 40 }, (_, i) => ({ x: Math.cos((i / 40) * Math.PI * 2), y: Math.sin((i / 40) * Math.PI * 2) }));
    const line = Array.from({ length: 40 }, (_, i) => ({ x: i / 40, y: 0 }));
    expect(analyseCircle(circle).swept).toBeGreaterThan(Math.PI * 1.8);
    expect(analyseCircle(circle).roundness).toBeGreaterThan(0.9);
    expect(analyseCircle(line).swept).toBeLessThan(Math.PI * 1.2);
  });
});
