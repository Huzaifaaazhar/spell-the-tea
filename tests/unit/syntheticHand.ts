import type { Handedness, Landmark, TrackedHand } from '../../src/game/tracking/types';

export interface HandSpec {
  handedness?: Handedness;
  /** [thumb, index, middle, ring, pinky] 0..1 */
  curl?: number[];
  /** Pull thumb tip onto index tip. */
  pinch?: boolean;
  /** Palm toward camera (true) or away (false). */
  palmToCamera?: boolean;
  /** Mirrored image position of the wrist. */
  at?: { x: number; y: number };
  /** Override index fingertip image position (mirrored), for trajectories. */
  scale?: number;
  live?: boolean;
  /** In-image roll (radians); positive tilts the fingers to the right in the mirror view. */
  roll?: number;
}

const deg = (d: number) => (d * Math.PI) / 180;

/**
 * Builds a plausible right/left hand in MediaPipe conventions:
 * world landmarks in metres (x right, y down, z away from camera, unmirrored)
 * and image landmarks mirrored into selfie space.
 */
export function makeHand(spec: HandSpec = {}): TrackedHand {
  const handedness = spec.handedness ?? 'Right';
  const curl = spec.curl ?? [0, 0, 0, 0, 0];
  const w: Landmark[] = new Array(21);
  w[0] = { x: 0, y: 0, z: 0 };

  // Palm facing camera, real right hand, unmirrored frame: thumb toward +x.
  const bases = [0.024, 0.006, -0.012, -0.028];
  const lengths = [
    [0.04, 0.025, 0.02],
    [0.045, 0.028, 0.021],
    [0.042, 0.026, 0.02],
    [0.034, 0.02, 0.018],
  ];
  for (let f = 0; f < 4; f++) {
    const mcp = { x: bases[f], y: -0.085 + Math.abs(f - 1.3) * 0.006, z: 0 };
    const idx = 5 + f * 4;
    w[idx] = mcp;
    const total = 8 + curl[f + 1] * 200;
    const split = [0.38, 0.4, 0.22];
    let ang = 0; // angle from straight-up, bending toward camera (-z)
    let p = mcp;
    for (let j = 0; j < 3; j++) {
      ang += deg(total * split[j]);
      const L = lengths[f][j];
      p = { x: p.x, y: p.y - Math.cos(ang) * L, z: p.z - Math.sin(ang) * L };
      w[idx + 1 + j] = p;
    }
  }
  // Thumb
  w[1] = { x: 0.022, y: -0.02, z: -0.008 };
  const tc = curl[0];
  const thumbDir = { x: 0.7 - tc * 1.2, y: -0.7 + tc * 0.2, z: -0.25 - tc * 0.3 };
  const tl = Math.hypot(thumbDir.x, thumbDir.y, thumbDir.z);
  const td = { x: thumbDir.x / tl, y: thumbDir.y / tl, z: thumbDir.z / tl };
  w[2] = { x: w[1].x + td.x * 0.035, y: w[1].y + td.y * 0.035, z: w[1].z + td.z * 0.035 };
  const bend = deg(10 + tc * 70);
  const td2 = { x: td.x * Math.cos(bend) - 0.6 * Math.sin(bend), y: td.y, z: td.z - 0.4 * Math.sin(bend) };
  w[3] = { x: w[2].x + td2.x * 0.03, y: w[2].y + td2.y * 0.03, z: w[2].z + td2.z * 0.03 };
  const td3 = { x: td2.x - 0.5 * Math.sin(bend), y: td2.y, z: td2.z - 0.3 * Math.sin(bend) };
  w[4] = { x: w[3].x + td3.x * 0.025, y: w[3].y + td3.y * 0.025, z: w[3].z + td3.z * 0.025 };
  if (spec.pinch) {
    w[4] = { x: w[8].x + 0.006, y: w[8].y + 0.004, z: w[8].z - 0.004 };
    w[3] = { x: (w[2].x + w[4].x) / 2 + 0.01, y: (w[2].y + w[4].y) / 2, z: (w[2].z + w[4].z) / 2 - 0.01 };
  }

  let world = w.map((p) => ({ ...p }));
  if (spec.palmToCamera === false) world = world.map((p) => ({ x: -p.x, y: p.y, z: -p.z }));
  if (handedness === 'Left') world = world.map((p) => ({ x: -p.x, y: p.y, z: p.z }));
  if (spec.roll) {
    const phi = -spec.roll;
    const c = Math.cos(phi);
    const sn = Math.sin(phi);
    world = world.map((p) => ({ x: p.x * c - p.y * sn, y: p.x * sn + p.y * c, z: p.z }));
  }

  const at = spec.at ?? { x: handedness === 'Right' ? 0.65 : 0.35, y: 0.7 };
  const s = spec.scale ?? 2.2;
  // Image (selfie/mirrored) landmarks: mirrored x means raw x is flipped.
  const landmarks = world.map((p) => ({ x: at.x - p.x * s * 0.75, y: at.y + p.y * s, z: p.z }));
  return {
    handedness,
    score: 0.95,
    landmarks,
    worldLandmarks: world,
    live: spec.live ?? true,
    lostForMs: 0,
    firstSeen: 0,
  };
}

export const OPEN = [0, 0, 0, 0, 0];
export const FIST = [0.9, 1, 1, 1, 1];
export const POINT = [0.8, 0, 1, 1, 1];
export const CLAW = [0.05, 0.55, 0.55, 0.55, 0.55];
