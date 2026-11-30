import { beforeEach, describe, expect, it } from 'vitest';
import { SpellSystem, type SpellEvent } from '../../src/game/spells/SpellSystem';
import { commandBus } from '../../src/game/spells/commandBus';
import { SPELL_INFO, type SpellCommandType } from '../../src/game/spells/commands';
import { useGame } from '../../src/game/state/gameStore';

let clock = 0;
SpellSystem.now = () => clock;
SpellSystem.start();

const events: string[] = [];
SpellSystem.subscribe((e: SpellEvent) => events.push(`${e.kind}:${e.spell.type}${e.reason ? ':' + e.reason : ''}`));

function cmd(type: SpellCommandType, phase: 'begin' | 'release' = 'begin') {
  commandBus.dispatch({ type, source: 'keyboard', phase, hand: 'right', confidence: 1, timestamp: clock });
}
function advance(ms: number, step = 16) {
  for (let t = 0; t < ms; t += step) {
    clock += step;
    SpellSystem.update(clock);
  }
}

beforeEach(() => {
  useGame.setState({ screen: 'playing', overlay: null });
  SpellSystem.releaseAll();
  SpellSystem.resetCooldowns();
  events.length = 0;
  clock += 100000;
});

describe('spell lifecycle', () => {
  it('charges for exactly chargeMs before activating', () => {
    cmd('CAST_ENERGY_BLAST');
    expect(events).toEqual(['charge:CAST_ENERGY_BLAST']);
    advance(SPELL_INFO.CAST_ENERGY_BLAST.chargeMs - 32);
    expect(events).not.toContain('activate:CAST_ENERGY_BLAST');
    advance(48);
    expect(events).toContain('activate:CAST_ENERGY_BLAST');
  });

  it('enforces cooldowns for instant spells from activation', () => {
    cmd('CAST_WHIP');
    advance(SPELL_INFO.CAST_WHIP.chargeMs + 20);
    const inst = SpellSystem.active('CAST_WHIP')!;
    SpellSystem.end(inst.id);
    cmd('CAST_WHIP');
    expect(events.at(-1)).toBe('rejected:CAST_WHIP:cooldown');
    advance(SPELL_INFO.CAST_WHIP.cooldownMs);
    cmd('CAST_WHIP');
    expect(events.at(-1)).toBe('charge:CAST_WHIP');
  });

  it('sustained spells last while held, release on input, then cool down', () => {
    cmd('CAST_SHIELD');
    advance(SPELL_INFO.CAST_SHIELD.chargeMs + 20);
    expect(SpellSystem.isActive('CAST_SHIELD')).toBe(true);
    advance(1000);
    expect(events).not.toContain('release:CAST_SHIELD');
    cmd('CAST_SHIELD', 'release');
    expect(events).toContain('release:CAST_SHIELD');
    SpellSystem.end(SpellSystem.active('CAST_SHIELD')!.id);
    expect(SpellSystem.cooldownRemaining('CAST_SHIELD')).toBeGreaterThan(0);
  });

  it('sustained spells expire at their maximum duration', () => {
    cmd('CAST_SHIELD');
    advance(SPELL_INFO.CAST_SHIELD.chargeMs + SPELL_INFO.CAST_SHIELD.durationMs + 100);
    expect(events).toContain('release:CAST_SHIELD');
    expect(events).toContain('end:CAST_SHIELD:expired');
  });

  it('a quick tap of a sustained spell still activates, then releases', () => {
    cmd('CAST_TELEKINESIS');
    cmd('CAST_TELEKINESIS', 'release');
    advance(SPELL_INFO.CAST_TELEKINESIS.chargeMs + 20);
    expect(events).toEqual(['charge:CAST_TELEKINESIS', 'activate:CAST_TELEKINESIS', 'release:CAST_TELEKINESIS']);
  });

  it('validators can refuse a cast with a reason (no cooldown spent)', () => {
    const off = SpellSystem.addValidator('OPEN_PORTAL', () => 'Not enough room here for a portal');
    cmd('OPEN_PORTAL');
    off();
    expect(events).toEqual(['rejected:OPEN_PORTAL:Not enough room here for a portal']);
    expect(SpellSystem.cooldownRemaining('OPEN_PORTAL')).toBe(0);
  });

  it('a repeat cast of an active instant spell is delivered as a release (astral return)', () => {
    cmd('CAST_ASTRAL_PROJECTION');
    advance(SPELL_INFO.CAST_ASTRAL_PROJECTION.chargeMs + 20);
    cmd('CAST_ASTRAL_PROJECTION');
    expect(events.at(-1)).toBe('release:CAST_ASTRAL_PROJECTION');
  });

  it('modifier hooks tag spells for combinations', () => {
    const off = SpellSystem.addModifierHook((s) => s.modifiers.add('aegis'));
    cmd('CAST_ENERGY_BLAST');
    advance(SPELL_INFO.CAST_ENERGY_BLAST.chargeMs + 20);
    off();
    expect(SpellSystem.active('CAST_ENERGY_BLAST')!.modifiers.has('aegis')).toBe(true);
  });

  it('ignores commands while the game is paused', () => {
    useGame.setState({ screen: 'paused' });
    cmd('CAST_ENERGY_BLAST');
    expect(events).toEqual([]);
  });
});
