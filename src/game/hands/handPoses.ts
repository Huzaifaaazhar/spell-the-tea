/**
 * Reusable hand animation states. All values are for the RIGHT hand; the
 * left hand uses the same poses mirrored.
 *
 * curl: per finger [thumb, index, middle, ring, pinky], each joint 0..1
 *       (MCP, PIP, DIP). A single number applies to all three joints.
 */
export interface HandPose {
  curl: [number[], number[], number[], number[], number[]];
  spread: number; // 0 = together, 1 = splayed
  thumbOpp: number; // 0 = thumb out, 1 = across the palm
  /** Arm root position in camera space (metres). */
  offset: [number, number, number];
  /** Arm root rotation (pitch, yaw, roll) radians. */
  arm: [number, number, number];
  /** Wrist rotation relative to the arm (pitch, yaw, roll). */
  wrist: [number, number, number];
}

export type HandPoseName =
  | 'idle'
  | 'openPalm'
  | 'fist'
  | 'pointing'
  | 'reaching'
  | 'pulling'
  | 'pushing'
  | 'rotatingWrist'
  | 'spellPrep'
  | 'spellRelease'
  | 'recovery'
  | 'pinch'
  | 'shieldHold'
  | 'lowered'
  | 'lash'
  | 'prayer'
  | 'tear';

const c3 = (a: number, b = a, c = b): number[] => [a, b, c];

export const HAND_POSES: Record<HandPoseName, HandPose> = {
  idle: {
    curl: [c3(0.2, 0.25, 0.2), c3(0.18, 0.25, 0.2), c3(0.24, 0.32, 0.25), c3(0.3, 0.38, 0.3), c3(0.36, 0.45, 0.35)],
    spread: 0.25,
    thumbOpp: 0.3,
    offset: [0.19, -0.215, -0.37],
    arm: [0.24, 0.3, -1.0],
    wrist: [0.05, 0, 0],
  },
  lowered: {
    curl: [c3(0.2), c3(0.22), c3(0.28), c3(0.34), c3(0.4)],
    spread: 0.2,
    thumbOpp: 0.25,
    offset: [0.22, -0.42, -0.3],
    arm: [0.5, 0.2, -1.1],
    wrist: [0.1, 0, 0],
  },
  openPalm: {
    curl: [c3(0.0), c3(0.02, 0.02, 0.0), c3(0.02, 0.02, 0.0), c3(0.03, 0.02, 0.0), c3(0.04, 0.03, 0.0)],
    spread: 0.85,
    thumbOpp: 0.0,
    offset: [0.16, -0.17, -0.38],
    arm: [0.25, 0.25, -0.15],
    wrist: [1.25, 0, 0],
  },
  fist: {
    curl: [c3(0.6, 0.7, 0.6), c3(1.0, 1.0, 0.85), c3(1.0, 1.0, 0.9), c3(1.0, 1.0, 0.9), c3(1.0, 1.0, 0.9)],
    spread: 0.0,
    thumbOpp: 0.85,
    offset: [0.19, -0.22, -0.36],
    arm: [0.2, 0.3, -0.9],
    wrist: [0.15, 0, 0],
  },
  pointing: {
    curl: [c3(0.5, 0.6, 0.5), c3(0.0, 0.02, 0.0), c3(1.0, 1.0, 0.85), c3(1.0, 1.0, 0.9), c3(1.0, 1.0, 0.9)],
    spread: 0.1,
    thumbOpp: 0.75,
    offset: [0.15, -0.19, -0.42],
    arm: [0.28, 0.4, -0.7],
    wrist: [0.15, 0.05, 0],
  },
  pinch: {
    curl: [c3(0.35, 0.45, 0.4), c3(0.45, 0.55, 0.45), c3(0.25, 0.3, 0.2), c3(0.2, 0.25, 0.15), c3(0.15, 0.2, 0.1)],
    spread: 0.5,
    thumbOpp: 0.7,
    offset: [0.16, -0.18, -0.4],
    arm: [0.3, 0.35, -0.6],
    wrist: [0.5, 0, 0],
  },
  reaching: {
    curl: [c3(0.1), c3(0.1, 0.15, 0.1), c3(0.12, 0.18, 0.12), c3(0.15, 0.2, 0.15), c3(0.2, 0.25, 0.2)],
    spread: 0.45,
    thumbOpp: 0.15,
    offset: [0.13, -0.17, -0.5],
    arm: [0.25, 0.3, -0.85],
    wrist: [0.15, 0, 0],
  },
  pulling: {
    curl: [c3(0.55), c3(0.85, 0.9, 0.7), c3(0.85, 0.9, 0.75), c3(0.85, 0.9, 0.75), c3(0.85, 0.9, 0.75)],
    spread: 0.1,
    thumbOpp: 0.8,
    offset: [0.2, -0.2, -0.27],
    arm: [0.35, 0.35, -1.0],
    wrist: [0.35, 0, 0],
  },
  pushing: {
    curl: [c3(0.0), c3(0.0), c3(0.0), c3(0.02), c3(0.05)],
    spread: 0.6,
    thumbOpp: 0.0,
    offset: [0.13, -0.15, -0.52],
    arm: [0.2, 0.2, -0.1],
    wrist: [1.35, 0, 0],
  },
  rotatingWrist: {
    curl: [c3(0.15), c3(0.15), c3(0.2), c3(0.25), c3(0.3)],
    spread: 0.6,
    thumbOpp: 0.2,
    offset: [0.17, -0.19, -0.4],
    arm: [0.25, 0.3, -0.5],
    wrist: [0.9, 0, 0],
  },
  spellPrep: {
    // The sorcerer's casting hand: index & pinky long, middle & ring bent.
    curl: [c3(0.15, 0.2, 0.1), c3(0.05, 0.1, 0.05), c3(0.55, 0.8, 0.5), c3(0.6, 0.85, 0.55), c3(0.08, 0.12, 0.05)],
    spread: 0.9,
    thumbOpp: 0.1,
    offset: [0.17, -0.17, -0.38],
    arm: [0.3, 0.35, -0.45],
    wrist: [1.0, 0.0, 0.0],
  },
  spellRelease: {
    curl: [c3(0.0), c3(0.0), c3(0.08, 0.1, 0.0), c3(0.1, 0.12, 0.0), c3(0.0)],
    spread: 1.0,
    thumbOpp: 0.0,
    offset: [0.12, -0.14, -0.56],
    arm: [0.15, 0.18, -0.1],
    wrist: [1.4, 0, 0],
  },
  recovery: {
    curl: [c3(0.2), c3(0.2), c3(0.3), c3(0.35), c3(0.4)],
    spread: 0.4,
    thumbOpp: 0.25,
    offset: [0.2, -0.25, -0.34],
    arm: [0.25, 0.3, -0.85],
    wrist: [0.3, 0, 0],
  },
  lash: {
    curl: [c3(0.6, 0.7, 0.6), c3(1.0, 1.0, 0.85), c3(1.0, 1.0, 0.9), c3(1.0, 1.0, 0.9), c3(1.0, 1.0, 0.9)],
    spread: 0,
    thumbOpp: 0.85,
    offset: [0.02, -0.16, -0.52],
    arm: [0.15, 0.85, -1.25],
    wrist: [0.1, 0.25, 0],
  },
  prayer: {
    curl: [c3(0.05), c3(0.03), c3(0.03), c3(0.04), c3(0.05)],
    spread: 0.1,
    thumbOpp: 0.15,
    offset: [0.045, -0.16, -0.34],
    arm: [0.45, 0.25, -1.5],
    wrist: [0.9, 0, 0],
  },
  tear: {
    curl: [c3(0.0), c3(0.05), c3(0.08), c3(0.1), c3(0.12)],
    spread: 1,
    thumbOpp: 0,
    offset: [0.3, -0.13, -0.42],
    arm: [0.2, -0.25, -0.6],
    wrist: [1.0, 0, 0],
  },
  shieldHold: {
    curl: [c3(0.05), c3(0.05, 0.05, 0.0), c3(0.3, 0.45, 0.2), c3(0.35, 0.5, 0.25), c3(0.05)],
    spread: 0.95,
    thumbOpp: 0.05,
    offset: [0.11, -0.14, -0.44],
    arm: [0.2, 0.15, -0.05],
    wrist: [1.35, 0, 0],
  },
};

/** Flat numeric representation used for blending. */
export const POSE_SIZE = 15 + 1 + 1 + 3 + 3 + 3;

export function poseToArray(p: HandPose, out: Float32Array = new Float32Array(POSE_SIZE)) {
  let i = 0;
  for (let f = 0; f < 5; f++) for (let j = 0; j < 3; j++) out[i++] = p.curl[f][j] ?? p.curl[f][0];
  out[i++] = p.spread;
  out[i++] = p.thumbOpp;
  for (const v of p.offset) out[i++] = v;
  for (const v of p.arm) out[i++] = v;
  for (const v of p.wrist) out[i++] = v;
  return out;
}
