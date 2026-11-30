import { masteryLevel, useProgress } from '../state/progressStore';
import type { SpellCommandType } from '../spells/commands';

/**
 * Spell mastery upgrades. Each mastery level above 1 adds a modest bonus;
 * at the maximum (level 5) a spell is noticeably better but never so strong
 * that gestures or combinations stop mattering (cooldowns still apply, and
 * guardians still need combos).
 */
export interface MasteryBonus {
  level: number;
  /** Sustained/active duration multiplier (Shield, Mandala, Astral…). */
  durationScale: number;
  /** Damage multiplier. */
  damageScale: number;
  /** Extra reach in metres (Telekinesis, Whip). */
  rangeAdd: number;
  /** Extra portal lifetime (Sling Ring). */
  portalMs: number;
  /** Extra binding time (Crimson Bands). */
  bandsMs: number;
  /** Extra slow time and reach (Time Manipulation). */
  timeMs: number;
  timeRadius: number;
}

const PER_LEVEL: Partial<Record<SpellCommandType, Partial<Record<keyof MasteryBonus, number>>>> = {
  CAST_SHIELD: { durationScale: 0.1 },
  CAST_ENERGY_BLAST: { damageScale: 0.06 },
  CAST_WHIP: { rangeAdd: 0.6, damageScale: 0.05 },
  CAST_CRIMSON_BANDS: { bandsMs: 350 },
  CAST_TELEKINESIS: { rangeAdd: 1.2 },
  OPEN_PORTAL: { portalMs: 4000 },
  CAST_MANDALA: { durationScale: 0.08, damageScale: 0.06 },
  CAST_ASTRAL_PROJECTION: { durationScale: 0.08 },
  CAST_DIMENSION_RIFT: { damageScale: 0.06 },
  CAST_TIME_REVERSAL: { timeMs: 500, timeRadius: 0.8 },
};

export function masteryBonus(type: SpellCommandType): MasteryBonus {
  const level = masteryLevel(useProgress.getState().xp[type] ?? 0);
  const n = level - 1;
  const p = PER_LEVEL[type] ?? {};
  return {
    level,
    durationScale: 1 + (p.durationScale ?? 0) * n,
    damageScale: 1 + (p.damageScale ?? 0) * n,
    rangeAdd: (p.rangeAdd ?? 0) * n,
    portalMs: (p.portalMs ?? 0) * n,
    bandsMs: (p.bandsMs ?? 0) * n,
    timeMs: (p.timeMs ?? 0) * n,
    timeRadius: (p.timeRadius ?? 0) * n,
  };
}

/** Player-facing description of what the next mastery level improves. */
export const MASTERY_PERKS: Record<SpellCommandType, string> = {
  CAST_SHIELD: '+10% shield duration per level',
  CAST_ENERGY_BLAST: '+6% bolt damage per level',
  CAST_WHIP: '+0.6 m reach and +5% damage per level',
  CAST_CRIMSON_BANDS: '+0.35 s binding per level',
  CAST_TELEKINESIS: '+1.2 m telekinetic reach per level',
  OPEN_PORTAL: '+4 s portal stability per level',
  CAST_MANDALA: '+8% barrier duration and +6% force per level',
  CAST_ASTRAL_PROJECTION: '+8% time out of body per level',
  CAST_DIMENSION_RIFT: '+6% rift damage per level',
  CAST_TIME_REVERSAL: '+0.5 s slow and +0.8 m reach per level',
};
