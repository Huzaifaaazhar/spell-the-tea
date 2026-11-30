import type { CalibrationProfile } from './calibration';
import type { HandFeatures } from './features';

export const POSES = ['OPEN', 'FIST', 'POINT', 'PINCH', 'CLAW'] as const;
export type Pose = (typeof POSES)[number] | 'NONE';

export type PoseScores = Record<(typeof POSES)[number], number>;

const ramp = (v: number, width = 0.16) => Math.min(1, Math.max(0, 0.5 + v / width));

/** Instantaneous soft scores (0–1) for each static hand pose. */
export function scorePoses(f: HandFeatures, p: CalibrationProfile): PoseScores {
  const [thumb, index, middle, ring, pinky] = f.curl;
  const ext = (c: number) => ramp(p.openCurlMax - c);
  const cur = (c: number) => ramp(c - p.fistCurlMin);

  const fourOpen = (ext(index) + ext(middle) + ext(ring) + ext(pinky)) / 4;
  const minOpen = Math.min(ext(index), ext(middle), ext(ring), ext(pinky));
  const thumbOut = ramp(0.65 - thumb, 0.3);
  const open = Math.min(1, fourOpen * 0.75 + minOpen * 0.25) * (0.7 + 0.3 * thumbOut);

  const threeCurled = (cur(middle) + cur(ring) + cur(pinky)) / 3;
  const fist = Math.min(1, (cur(index) + threeCurled * 3) / 4);

  const point = ext(index) * threeCurled * ramp(f.pinch - p.pinchMax, 0.2);

  const pinchClose = ramp(p.pinchMax - f.pinch, 0.15);
  // A real pinch keeps the index at least partly extended (not a fist).
  const pinch = pinchClose * (1 - 0.85 * cur(index)) * ramp(0.75 - index, 0.3);

  // Claw: fingers half-curled (a grabbing hand) — between open and fist.
  const mid = (c: number) => ramp(c - (p.openCurlMax - 0.06), 0.14) * ramp(p.fistCurlMin + 0.04 - c, 0.14);
  const claw = Math.min(1, (mid(index) + mid(middle) + mid(ring) + mid(pinky)) / 4) * (1 - pinchClose * 0.6) * 0.95;

  return { OPEN: open, FIST: fist, POINT: point, PINCH: pinch, CLAW: claw };
}

/**
 * Smooths pose scores over frames and applies hysteresis so the reported
 * pose does not flicker between classes.
 */
export class PoseTracker {
  pose: Pose = 'NONE';
  confidence = 0;
  private smoothed: PoseScores = { OPEN: 0, FIST: 0, POINT: 0, PINCH: 0, CLAW: 0 };
  private candidate: Pose = 'NONE';
  private candidateFrames = 0;
  /** Timestamp the current pose was entered. */
  since = 0;

  update(scores: PoseScores, now: number, live: boolean) {
    const a = live ? 0.55 : 0.15;
    for (const k of POSES) this.smoothed[k] = this.smoothed[k] * (1 - a) + scores[k] * a;

    let best: Pose = 'NONE';
    let bestScore = 0;
    for (const k of POSES) {
      if (this.smoothed[k] > bestScore) {
        bestScore = this.smoothed[k];
        best = k;
      }
    }
    const currentScore = this.pose === 'NONE' ? 0 : this.smoothed[this.pose];

    if (this.pose !== 'NONE' && currentScore < 0.4) {
      this.setPose('NONE', now);
    }
    if (best !== this.pose && bestScore > 0.6 && bestScore > currentScore + 0.08) {
      if (this.candidate === best) this.candidateFrames++;
      else {
        this.candidate = best;
        this.candidateFrames = 1;
      }
      if (this.candidateFrames >= 2) this.setPose(best, now);
    } else {
      this.candidate = 'NONE';
      this.candidateFrames = 0;
    }
    this.confidence = this.pose === 'NONE' ? 0 : this.smoothed[this.pose];
  }

  scores() {
    return this.smoothed;
  }

  reset(now: number) {
    for (const k of POSES) this.smoothed[k] = 0;
    this.setPose('NONE', now);
  }

  private setPose(p: Pose, now: number) {
    if (p === this.pose) return;
    this.pose = p;
    this.since = now;
    this.candidate = 'NONE';
    this.candidateFrames = 0;
  }
}

export const POSE_LABELS: Record<Pose, string> = {
  OPEN: 'Open palm',
  FIST: 'Fist',
  POINT: 'Pointing',
  PINCH: 'Pinch',
  CLAW: 'Grab',
  NONE: 'No pose',
};
