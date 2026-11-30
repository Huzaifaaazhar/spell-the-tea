import { create } from 'zustand';

export type TrackingStatus =
  | 'off'
  | 'requesting-camera'
  | 'loading-model'
  | 'running'
  | 'denied'
  | 'unavailable'
  | 'in-use'
  | 'unsupported'
  | 'error';

export interface TrackingState {
  status: TrackingStatus;
  message: string | null;
  delegate: 'GPU' | 'CPU' | null;
  runtime: 'worker' | 'main-thread' | null;
  /** Low-frequency stats for UI (updated ~4x/second, never per frame). */
  fps: number;
  inferenceMs: number;
  handCount: number;
  leftVisible: boolean;
  rightVisible: boolean;
  tooDark: boolean;
  nearEdge: boolean;
  set: (patch: Partial<TrackingState>) => void;
}

export const useTracking = create<TrackingState>((set) => ({
  status: 'off',
  message: null,
  delegate: null,
  runtime: null,
  fps: 0,
  inferenceMs: 0,
  handCount: 0,
  leftVisible: false,
  rightVisible: false,
  tooDark: false,
  nearEdge: false,
  set: (patch) => set(patch),
}));
