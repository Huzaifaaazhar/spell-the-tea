/** Messages exchanged between HandTrackingService and the tracking worker. */

export interface InitMessage {
  type: 'init';
  wasmBase: string;
  modelUrl: string;
  fallbackModelUrl: string;
  numHands: number;
  preferGpu: boolean;
}

export interface FrameMessage {
  type: 'frame';
  bitmap: ImageBitmap;
  timestamp: number;
  measureBrightness: boolean;
}

export interface CloseMessage {
  type: 'close';
}

export type ToWorker = InitMessage | FrameMessage | CloseMessage;

export interface RawHand {
  handedness: 'Left' | 'Right';
  score: number;
  /** 21 * 3 floats (x, y, z) normalised image coords. */
  landmarks: Float32Array;
  /** 21 * 3 floats in metres. */
  world: Float32Array;
}

export type FromWorker =
  | { type: 'ready'; delegate: 'GPU' | 'CPU' }
  | { type: 'error'; message: string; fatal: boolean }
  | { type: 'slow-gpu'; averageMs: number }
  | { type: 'result'; timestamp: number; hands: RawHand[]; inferenceMs: number; brightness: number | null };
