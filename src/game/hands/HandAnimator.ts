import * as THREE from 'three';
import { HAND_POSES, POSE_SIZE, poseToArray, type HandPoseName } from './handPoses';
import type { HandRig } from './handModel';
import type { HandFeatures } from '../gestures/features';

export interface ActionStep {
  pose: HandPoseName;
  duration: number; // ms
  /** Blend speed toward this step's pose (higher = snappier). */
  rate?: number;
}

const POSE_ARRAYS = Object.fromEntries(
  (Object.keys(HAND_POSES) as HandPoseName[]).map((k) => [k, poseToArray(HAND_POSES[k])]),
) as Record<HandPoseName, Float32Array>;

// Joint ranges (radians) for MCP, PIP, DIP.
const FINGER_RANGE = [1.45, 1.75, 1.15];
const THUMB_RANGE = [0.55, 0.95, 1.1];
const SPREAD_YAW = [0, 0.14, 0.03, -0.07, -0.19];
const BASE_YAW = [0, 0.06, 0.0, -0.05, -0.12];

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/**
 * Drives one articulated hand: blends between named poses, plays timed
 * action sequences (spells, interaction), and can follow live webcam
 * tracking. Pure Three.js — no React.
 */
export class HandAnimator {
  readonly current = poseToArray(HAND_POSES.idle);
  private target = new Float32Array(POSE_SIZE);
  private tracked = new Float32Array(POSE_SIZE);
  private trackedWeight = 0;
  private hasTracked = false;
  base: HandPoseName = 'idle';
  private steps: ActionStep[] = [];
  private stepIndex = 0;
  private stepStart = 0;
  private holdLast = false;
  /** Identifies the playing action (drives procedural motion such as circle drawing). */
  tag: string | null = null;
  private releaseRequested = false;
  private time = 0;

  constructor(public side: 'left' | 'right') {}

  get busy() {
    return this.steps.length > 0;
  }

  get currentPose(): HandPoseName | null {
    return this.steps[this.stepIndex]?.pose ?? null;
  }

  /** Play a sequence. If `hold`, the last step is held until release(). */
  play(steps: ActionStep[], hold = false, tag: string | null = null) {
    this.tag = tag;
    this.steps = steps;
    this.stepIndex = 0;
    this.stepStart = this.time;
    this.holdLast = hold;
    this.releaseRequested = false;
  }

  release(recovery: ActionStep[] = [{ pose: 'recovery', duration: 260, rate: 12 }]) {
    if (!this.steps.length) return;
    if (this.holdLast) {
      this.play(recovery, false);
    } else {
      this.releaseRequested = true;
    }
  }

  setTracked(features: HandFeatures | null) {
    if (!features) {
      this.hasTracked = false;
      return;
    }
    this.hasTracked = true;
    trackedPose(features, this.side, this.tracked);
  }

  update(dt: number) {
    this.time += dt * 1000;
    // Advance action timeline
    let rate = 10;
    if (this.steps.length) {
      let step = this.steps[this.stepIndex];
      const isLast = this.stepIndex === this.steps.length - 1;
      if (this.time - this.stepStart >= step.duration && !(isLast && this.holdLast && !this.releaseRequested)) {
        if (isLast) {
          this.steps = [];
          this.tag = null;
        } else {
          this.stepIndex++;
          this.stepStart = this.time;
          step = this.steps[this.stepIndex];
        }
      }
      if (this.steps.length) rate = step.rate ?? 14;
    }

    const tw = this.hasTracked && !this.steps.length ? 1 : 0;
    this.trackedWeight += (tw - this.trackedWeight) * (1 - Math.exp(-dt * 6));

    const src = this.steps.length ? POSE_ARRAYS[this.steps[this.stepIndex].pose] : POSE_ARRAYS[this.base];
    for (let i = 0; i < POSE_SIZE; i++) {
      this.target[i] = src[i] + (this.tracked[i] - src[i]) * (this.steps.length ? 0 : this.trackedWeight);
    }
    const k = 1 - Math.exp(-dt * rate);
    for (let i = 0; i < POSE_SIZE; i++) this.current[i] += (this.target[i] - this.current[i]) * k;
  }

  /** Writes the blended pose into the rig, plus procedural sway/bob offsets. */
  apply(rig: HandRig, extra: { offset: THREE.Vector3; rot: THREE.Euler; wristRoll: number }) {
    const p = this.current;
    let i = 0;
    for (let f = 0; f < 5; f++) {
      const finger = rig.fingers[f];
      const range = f === 0 ? THUMB_RANGE : FINGER_RANGE;
      for (let j = 0; j < 3; j++) finger.joints[j].rotation.x = -p[i++] * range[j];
    }
    const spread = p[15];
    const opp = p[16];
    for (let f = 1; f < 5; f++) rig.fingers[f].base.rotation.y = BASE_YAW[f] + SPREAD_YAW[f] * (spread - 0.3) * 1.6;
    // Thumb base: swings across the palm with opposition.
    rig.thumbBase.rotation.set(-0.3 - opp * 0.45, 0.78 - opp * 0.62, 1.05 + opp * 0.35);

    rig.root.position.set(p[17] + extra.offset.x, p[18] + extra.offset.y, p[19] + extra.offset.z);
    rig.root.rotation.set(p[20] + extra.rot.x, p[21] + extra.rot.y, p[22] + extra.rot.z);
    rig.wrist.rotation.set(p[23], p[24], p[25] + extra.wristRoll);
  }
}

/** Converts tracked hand features into a pose array (mirroring the player's hand). */
export function trackedPose(f: HandFeatures, side: 'left' | 'right', out: Float32Array) {
  const idle = POSE_ARRAYS.idle;
  const open = POSE_ARRAYS.openPalm;
  let i = 0;
  // Thumb (two measured joints, third follows the second).
  const [t0, t1] = f.jointAngles[0];
  out[i++] = clamp01((t0 - 8) / 45);
  out[i++] = clamp01((t1 - 5) / 65);
  out[i++] = clamp01((t1 - 5) / 65);
  for (let fi = 1; fi < 5; fi++) {
    const [a, b, c] = f.jointAngles[fi];
    out[i++] = clamp01((a - 14) / 80);
    out[i++] = clamp01((b - 6) / 100);
    out[i++] = clamp01((c - 4) / 70);
  }
  out[i++] = clamp01((f.spread - 6) / 22);
  out[i++] = clamp01((0.95 - f.pinch) / 0.7);

  // Position follows the palm across the camera frame.
  const pc = f.palmCenter;
  const dx = side === 'right' ? pc.x - 0.68 : 0.32 - pc.x;
  out[i++] = idle[17] + THREE.MathUtils.clamp(dx * 0.32, -0.12, 0.1);
  out[i++] = idle[18] + THREE.MathUtils.clamp((0.6 - pc.y) * 0.3, -0.1, 0.12);
  out[i++] = idle[19];

  // Orientation: blend idle → open-palm-forward by how much the palm faces the camera.
  const facing = clamp01(f.palmFacing * 0.5 + 0.5);
  const w = facing < 0.5 ? 0 : (facing - 0.5) * 2;
  const back = facing < 0.5 ? (0.5 - facing) * 2 : 0;
  for (let k = 0; k < 6; k++) {
    const idx = 20 + k;
    out[idx] = idle[idx] + (open[idx] - idle[idx]) * w;
  }
  out[22] -= back * 1.4; // roll palm upward/toward the player
  out[25] += (side === 'right' ? -1 : 1) * THREE.MathUtils.clamp(f.roll, -1.2, 1.2) * 0.6;
  return out;
}
