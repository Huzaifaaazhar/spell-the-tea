import { dbGet, dbSet } from '../save/db';

/** Per-player thresholds. Defaults work for most people; calibration tunes them. */
export interface CalibrationProfile {
  version: 1;
  /** Mean finger curl at or below which a finger counts as extended. */
  openCurlMax: number;
  /** Mean finger curl at or above which a finger counts as curled. */
  fistCurlMin: number;
  /** Pinch ratio (thumb–index distance / palm length) counting as a pinch. */
  pinchMax: number;
  /** Minimum palm-facing value for "palm toward camera". */
  palmFacingMin: number;
  /** Minimum radius (image units) of a drawn portal circle. */
  circleMinRadius: number;
  /** Legacy: kept for stored profiles. */
  bandsPull: number;
  /** Relative palm-size growth that counts as a forward thrust (0.25 = 25%). */
  thrustGrowth: number;
  /** Sideways wrist travel (image units) for the whip. */
  whipTravel: number;
  /** Hand roll (radians) for mandala / time rotation. */
  rotation: number;
  /** Per-gesture minimum confidence (0–1). Higher = stricter. */
  thresholds: Record<string, number>;
  calibratedAt: number | null;
}

export const DEFAULT_PROFILE: CalibrationProfile = {
  version: 1,
  openCurlMax: 0.42,
  fistCurlMin: 0.62,
  pinchMax: 0.36,
  palmFacingMin: 0.3,
  circleMinRadius: 0.045,
  bandsPull: 0.16,
  thrustGrowth: 0.24,
  whipTravel: 0.15,
  rotation: 1.0,
  thresholds: {},
  calibratedAt: null,
};

/** Default minimum confidence per gesture. */
export const DEFAULT_THRESHOLDS: Record<string, number> = {
  shield: 0.55,
  blast: 0.5,
  whip: 0.55,
  bands: 0.55,
  telekinesis: 0.55,
  portal: 0.45,
  mandala: 0.5,
  astral: 0.5,
  rift: 0.5,
  time: 0.5,
};

/** Global gesture sensitivity from Settings (>1 more forgiving, <1 stricter). */
export const gestureTuning = { sensitivity: 1 };

export function thresholdFor(p: CalibrationProfile, id: string) {
  const base = p.thresholds?.[id] ?? DEFAULT_THRESHOLDS[id] ?? 0.55;
  return Math.min(0.95, Math.max(0.15, base / gestureTuning.sensitivity));
}

export interface PoseSampleSet {
  open: number[]; // mean 4-finger curl samples
  fist: number[];
  pinch: number[]; // pinch ratio samples
  openFacing: number[];
}

function median(xs: number[]) {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/**
 * Derives thresholds from recorded samples. Thresholds sit part-way between
 * the player's own open and closed hands so both poses are recognised with
 * margin, and never cross each other.
 */
export function deriveProfile(samples: PoseSampleSet, base: CalibrationProfile = DEFAULT_PROFILE): CalibrationProfile {
  const p = { ...base };
  const open = median(samples.open);
  const fist = median(samples.fist);
  if (Number.isFinite(open) && Number.isFinite(fist) && fist - open > 0.15) {
    const gap = fist - open;
    p.openCurlMax = Math.min(0.55, open + gap * 0.35);
    p.fistCurlMin = Math.max(p.openCurlMax + 0.08, fist - gap * 0.33);
  } else if (Number.isFinite(open)) {
    p.openCurlMax = Math.min(0.55, Math.max(0.25, open + 0.15));
  }
  const pinch = median(samples.pinch);
  if (Number.isFinite(pinch)) p.pinchMax = Math.min(0.6, Math.max(0.25, pinch * 1.7));
  const facing = median(samples.openFacing);
  if (Number.isFinite(facing) && facing > 0.3) p.palmFacingMin = Math.max(0.2, Math.min(0.6, facing * 0.55));
  p.calibratedAt = Date.now();
  return p;
}

const KEY = 'calibration';

export async function loadProfile(): Promise<CalibrationProfile> {
  const stored = await dbGet<CalibrationProfile>(KEY);
  if (stored && stored.version === 1) return { ...DEFAULT_PROFILE, ...stored, thresholds: { ...(stored.thresholds ?? {}) } };
  return { ...DEFAULT_PROFILE };
}

export async function saveProfile(p: CalibrationProfile) {
  await dbSet(KEY, p);
}
