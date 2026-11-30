import { create } from 'zustand';
import type { GestureId } from '../gestures/types';
import type { Pose } from '../gestures/poseClassifier';

export interface RecognizedGesture {
  gesture: GestureId;
  label: string;
  confidence: number;
  at: number;
}

interface GestureStatusState {
  leftPose: Pose;
  leftConfidence: number;
  rightPose: Pose;
  rightConfidence: number;
  leading: { gesture: GestureId; label: string; confidence: number; progress: number; phase: string } | null;
  lastRecognized: RecognizedGesture | null;
  /** Progress of every gesture (for the practice screen). */
  gestures: Partial<Record<GestureId, { phase: string; progress: number; confidence: number }>>;
  set: (patch: Partial<GestureStatusState>) => void;
}

/** Low-frequency (≈10 Hz) gesture status for the HUD and calibration UI. */
export const useGestureStatus = create<GestureStatusState>((set) => ({
  leftPose: 'NONE',
  leftConfidence: 0,
  rightPose: 'NONE',
  rightConfidence: 0,
  leading: null,
  lastRecognized: null,
  gestures: {},
  set: (patch) => set(patch),
}));
