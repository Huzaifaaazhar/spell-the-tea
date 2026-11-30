export interface Landmark {
  x: number;
  y: number;
  z: number;
}

export type Handedness = 'Left' | 'Right';

/** One tracked hand, already smoothed and in mirrored (selfie) space. */
export interface TrackedHand {
  /** The player's real hand. */
  handedness: Handedness;
  /** Handedness classifier confidence. */
  score: number;
  /** 21 normalised image landmarks; x is mirrored so it matches a selfie view. */
  landmarks: Landmark[];
  /** 21 metric landmarks (metres) centred on the hand. Not mirrored. */
  worldLandmarks: Landmark[];
  /** False while we are coasting on the last seen pose after a brief loss. */
  live: boolean;
  /** Milliseconds since the hand was last actually detected. */
  lostForMs: number;
  /** Time this hand first appeared (for enter animations / debouncing). */
  firstSeen: number;
}

export interface HandFrame {
  timestamp: number;
  hands: TrackedHand[];
  /** Model inference duration for the most recent frame (ms). */
  inferenceMs: number;
  /** Smoothed time between processed frames (ms); gestures stretch their timing windows when tracking is slow. */
  frameInterval?: number;
  /** Camera image width / height (4:3 webcams ≈ 1.33; a phone held upright ≈ 0.75). */
  aspect?: number;
}

export const LANDMARK = {
  WRIST: 0,
  THUMB_CMC: 1,
  THUMB_MCP: 2,
  THUMB_IP: 3,
  THUMB_TIP: 4,
  INDEX_MCP: 5,
  INDEX_PIP: 6,
  INDEX_DIP: 7,
  INDEX_TIP: 8,
  MIDDLE_MCP: 9,
  MIDDLE_PIP: 10,
  MIDDLE_DIP: 11,
  MIDDLE_TIP: 12,
  RING_MCP: 13,
  RING_PIP: 14,
  RING_DIP: 15,
  RING_TIP: 16,
  PINKY_MCP: 17,
  PINKY_PIP: 18,
  PINKY_DIP: 19,
  PINKY_TIP: 20,
} as const;

export const HAND_CONNECTIONS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];
