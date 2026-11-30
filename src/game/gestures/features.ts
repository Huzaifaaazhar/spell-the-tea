import { LANDMARK as L, type Handedness, type Landmark, type TrackedHand } from '../tracking/types';

/** Per-hand geometric features derived from the 21 landmarks. */
export interface HandFeatures {
  handedness: Handedness;
  live: boolean;
  /** 0 = straight, 1 = fully curled. [thumb, index, middle, ring, pinky]. */
  curl: [number, number, number, number, number];
  /** Bend angles in degrees per finger joint, [finger][joint]. */
  jointAngles: number[][];
  /** Thumb-tip to index-tip distance, divided by palm length (scale invariant). */
  pinch: number;
  /** Mean angle between adjacent extended fingers (degrees). */
  spread: number;
  /** Palm normal in camera space (x right, y down, z away from camera). */
  palmNormal: Landmark;
  /** +1 palm faces the camera, -1 back of hand faces the camera. */
  palmFacing: number;
  /** Wrist→middle-knuckle length in image units (≈ closeness to camera). */
  palmSize: number;
  /** Palm centre in mirrored image space [0,1]. */
  palmCenter: { x: number; y: number };
  /** Index fingertip in mirrored image space, x scaled to 4:3 aspect. */
  indexTip: { x: number; y: number };
  /** Wrist position in mirrored image space, x scaled to 4:3 aspect. */
  wrist: { x: number; y: number };
  /** Roll of the hand in the image plane (radians, 0 = fingers up). */
  roll: number;
}

const DEFAULT_ASPECT = 4 / 3;

function sub(a: Landmark, b: Landmark): Landmark {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}
function len(v: Landmark) {
  return Math.hypot(v.x, v.y, v.z);
}
function dot(a: Landmark, b: Landmark) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}
function cross(a: Landmark, b: Landmark): Landmark {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}
export function angleBetween(a: Landmark, b: Landmark): number {
  const d = dot(a, b) / (len(a) * len(b) || 1);
  return (Math.acos(Math.min(1, Math.max(-1, d))) * 180) / Math.PI;
}
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

const FINGER_CHAINS: number[][] = [
  [L.THUMB_CMC, L.THUMB_MCP, L.THUMB_IP, L.THUMB_TIP],
  [L.INDEX_MCP, L.INDEX_PIP, L.INDEX_DIP, L.INDEX_TIP],
  [L.MIDDLE_MCP, L.MIDDLE_PIP, L.MIDDLE_DIP, L.MIDDLE_TIP],
  [L.RING_MCP, L.RING_PIP, L.RING_DIP, L.RING_TIP],
  [L.PINKY_MCP, L.PINKY_PIP, L.PINKY_DIP, L.PINKY_TIP],
];

/**
 * Joint bend angles for one finger. For long fingers the first bone is the
 * wrist→knuckle (metacarpal) so the MCP bend is included.
 */
function fingerJointAngles(w: Landmark[], finger: number): number[] {
  const chain = FINGER_CHAINS[finger];
  const pts = finger === 0 ? chain.map((i) => w[i]) : [w[L.WRIST], ...chain.map((i) => w[i])];
  const angles: number[] = [];
  for (let i = 1; i < pts.length - 1; i++) {
    angles.push(angleBetween(sub(pts[i], pts[i - 1]), sub(pts[i + 1], pts[i])));
  }
  return angles;
}

/** `aspect` = image width / height, so x and y distances share one unit (image height). */
export function computeFeatures(hand: TrackedHand, aspect = DEFAULT_ASPECT): HandFeatures {
  const ASPECT = aspect;
  const w = hand.worldLandmarks;
  const im = hand.landmarks;

  const jointAngles = [0, 1, 2, 3, 4].map((f) => fingerJointAngles(w, f));
  const curl = jointAngles.map((angles, f) => {
    const sum = angles.reduce((a, b) => a + b, 0);
    // Thumb has two joints with less travel; long fingers have three.
    return f === 0 ? clamp01((sum - 12) / 85) : clamp01((sum - 18) / 190);
  }) as HandFeatures['curl'];

  const palmLen = len(sub(w[L.MIDDLE_MCP], w[L.WRIST])) || 0.08;
  const pinch = len(sub(w[L.THUMB_TIP], w[L.INDEX_TIP])) / palmLen;

  // Spread: angle between adjacent finger proximal bones.
  const dirs = [L.INDEX_MCP, L.MIDDLE_MCP, L.RING_MCP, L.PINKY_MCP].map((m) => sub(w[m + 1], w[m]));
  let spread = 0;
  for (let i = 0; i < 3; i++) spread += angleBetween(dirs[i], dirs[i + 1]);
  spread /= 3;

  // Palm normal. World landmarks are in the unmirrored camera frame.
  const vIndex = sub(w[L.INDEX_MCP], w[L.WRIST]);
  const vPinky = sub(w[L.PINKY_MCP], w[L.WRIST]);
  let n = hand.handedness === 'Right' ? cross(vIndex, vPinky) : cross(vPinky, vIndex);
  const nl = len(n) || 1;
  n = { x: n.x / nl, y: n.y / nl, z: n.z / nl };
  const palmFacing = -n.z;

  const palmSize = Math.hypot((im[L.MIDDLE_MCP].x - im[L.WRIST].x) * ASPECT, im[L.MIDDLE_MCP].y - im[L.WRIST].y);
  const pc = [L.WRIST, L.INDEX_MCP, L.MIDDLE_MCP, L.RING_MCP, L.PINKY_MCP].reduce(
    (acc, i) => ({ x: acc.x + im[i].x / 5, y: acc.y + im[i].y / 5 }),
    { x: 0, y: 0 },
  );
  const up = { x: im[L.MIDDLE_MCP].x - im[L.WRIST].x, y: im[L.MIDDLE_MCP].y - im[L.WRIST].y };
  const roll = Math.atan2(up.x * ASPECT, -up.y);

  return {
    handedness: hand.handedness,
    live: hand.live,
    curl,
    jointAngles,
    pinch,
    spread,
    palmNormal: n,
    palmFacing,
    palmSize,
    palmCenter: pc,
    indexTip: { x: im[L.INDEX_TIP].x * ASPECT, y: im[L.INDEX_TIP].y },
    wrist: { x: im[L.WRIST].x * ASPECT, y: im[L.WRIST].y },
    roll,
  };
}
