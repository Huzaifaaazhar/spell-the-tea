import { commandBus } from './commandBus';
import { SPELL_INFO, type SpellCommand, type SpellCommandPayload, type SpellCommandType } from './commands';
import { isGameplayActive } from '../state/gameStore';
import { masteryLevel, useProgress } from '../state/progressStore';
import { masteryBonus } from '../progression/mastery';

export type SpellPhase = 'charging' | 'active' | 'ended';

export interface SpellInstance {
  id: number;
  type: SpellCommandType;
  hand: SpellCommand['hand'];
  source: SpellCommand['source'];
  confidence: number;
  payload: SpellCommandPayload;
  phase: SpellPhase;
  createdAt: number;
  activeAt: number;
  endedAt: number | null;
  /** True while the sustaining input (gesture / key) is still held. */
  held: boolean;
  releasedAt: number | null;
  /** Combination tags applied when the spell activated (e.g. 'aegis'). */
  modifiers: Set<string>;
  /** Free-form per-implementation state. */
  data: Record<string, unknown>;
}

/** Back-compat alias used by older modules. */
export type ActiveSpell = SpellInstance;

export type SpellEventKind = 'charge' | 'activate' | 'release' | 'end' | 'rejected';
export interface SpellEvent {
  kind: SpellEventKind;
  spell: SpellInstance;
  reason?: string;
}
type SpellListener = (e: SpellEvent) => void;

/** Returns null if the cast may proceed, or a player-facing reason it cannot. */
export type CastValidator = (cmd: SpellCommand) => string | null;
type ModifierHook = (spell: SpellInstance) => void;

/** Spells where casting again while active ends them. */
const TOGGLE_SPELLS = new Set<SpellCommandType>(['CAST_ASTRAL_PROJECTION']);

/**
 * Spell lifecycle owner. Validates commands (cooldowns, busy, placement
 * validators), runs the charge → active → release → end lifecycle and
 * broadcasts events that hands, effects, gameplay, audio and HUD consume.
 * Independent of how the command was produced.
 */
class SpellSystemImpl {
  private listeners = new Set<SpellListener>();
  private validators = new Map<SpellCommandType, CastValidator[]>();
  private globalValidators: CastValidator[] = [];
  private modifierHooks: ModifierHook[] = [];
  private instances = new Map<number, SpellInstance>();
  private cooldownUntil = new Map<SpellCommandType, number>();
  private cooldownLength = new Map<SpellCommandType, number>();
  private nextId = 1;
  private unsub: (() => void) | null = null;
  /** Clock source; tests can override. */
  now = () => performance.now();

  start() {
    if (this.unsub) return;
    this.unsub = commandBus.subscribe(this.handle);
  }

  stop() {
    this.unsub?.();
    this.unsub = null;
  }

  subscribe(fn: SpellListener) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  /** Spell-specific validator (e.g. portal placement). */
  addValidator(type: SpellCommandType, fn: CastValidator) {
    const list = this.validators.get(type) ?? [];
    list.push(fn);
    this.validators.set(type, list);
    return () => {
      const l = this.validators.get(type) ?? [];
      this.validators.set(type, l.filter((f) => f !== fn));
    };
  }

  /** Validator applied to every spell (e.g. astral form restrictions). */
  addGlobalValidator(fn: CastValidator) {
    this.globalValidators.push(fn);
    return () => {
      this.globalValidators = this.globalValidators.filter((f) => f !== fn);
    };
  }

  /** Hook run when a spell activates, used by the combo system to tag spells. */
  addModifierHook(fn: ModifierHook) {
    this.modifierHooks.push(fn);
    return () => {
      this.modifierHooks = this.modifierHooks.filter((f) => f !== fn);
    };
  }

  active(type: SpellCommandType): SpellInstance | undefined {
    for (const s of this.instances.values()) if (s.type === type && s.phase !== 'ended') return s;
    return undefined;
  }

  isActive(type: SpellCommandType) {
    return !!this.active(type);
  }

  all() {
    return [...this.instances.values()];
  }

  cooldownRemaining(type: SpellCommandType, now = this.now()) {
    return Math.max(0, (this.cooldownUntil.get(type) ?? 0) - now);
  }

  /** 0 = ready, 1 = just started cooling down. */
  cooldownFraction(type: SpellCommandType, now = this.now()) {
    const rem = this.cooldownRemaining(type, now);
    const len = this.cooldownLength.get(type) ?? SPELL_INFO[type].cooldownMs;
    return len > 0 ? rem / len : 0;
  }

  cooldownMultiplier(type: SpellCommandType) {
    const lvl = masteryLevel(useProgress.getState().xp[type] ?? 0);
    return 1 - 0.05 * (lvl - 1);
  }

  /** Clears cooldowns (tests, debugging). */
  resetCooldowns() {
    this.cooldownUntil.clear();
  }

  /** Ends a spell (called by spell implementations when their effect is over). */
  end(id: number, reason = 'complete') {
    const s = this.instances.get(id);
    if (!s || s.phase === 'ended') return;
    const now = this.now();
    s.phase = 'ended';
    s.endedAt = now;
    if (SPELL_INFO[s.type].sustained) this.startCooldown(s.type, now);
    this.instances.delete(id);
    this.emit({ kind: 'end', spell: s, reason });
  }

  /** Releases every sustained spell and ends everything (pause, death). */
  releaseAll() {
    for (const s of [...this.instances.values()]) {
      if (s.held) {
        s.held = false;
        s.releasedAt = this.now();
        this.emit({ kind: 'release', spell: s });
      }
      this.end(s.id, 'interrupted');
    }
  }

  /** Advance charge timers and durations. Called once per frame. */
  update(now = this.now()) {
    for (const s of [...this.instances.values()]) {
      const info = SPELL_INFO[s.type];
      if (s.phase === 'charging' && now - s.createdAt >= info.chargeMs) {
        s.phase = 'active';
        s.activeAt = now;
        for (const hook of this.modifierHooks) hook(s);
        if (!info.sustained) this.startCooldown(s.type, now);
        this.emit({ kind: 'activate', spell: s });
        // A sustained spell released during its charge still shows briefly.
        if (info.sustained && !s.held) this.emit({ kind: 'release', spell: s });
      }
      const dur = info.durationMs * masteryBonus(s.type).durationScale;
      if (s.phase === 'active' && now - s.activeAt >= dur) {
        if (s.held) {
          s.held = false;
          s.releasedAt = now;
          this.emit({ kind: 'release', spell: s });
        }
        // Implementations may end earlier; this is the safety net.
        if (now - s.activeAt >= dur + 1500) this.end(s.id, 'expired');
        else if (info.sustained) this.end(s.id, 'expired');
      }
    }
  }

  private startCooldown(type: SpellCommandType, now: number) {
    const len = SPELL_INFO[type].cooldownMs * this.cooldownMultiplier(type);
    this.cooldownLength.set(type, len);
    this.cooldownUntil.set(type, now + len);
  }

  private handle = (cmd: SpellCommand) => {
    if (!isGameplayActive()) return;
    const info = SPELL_INFO[cmd.type];
    const existing = this.active(cmd.type);

    if (cmd.phase === 'release') {
      if (!existing || !existing.held) return;
      existing.held = false;
      existing.releasedAt = this.now();
      if (cmd.payload) existing.payload = { ...existing.payload, ...cmd.payload };
      if (existing.phase === 'active') this.emit({ kind: 'release', spell: existing });
      return;
    }

    const probe: SpellInstance = {
      id: 0,
      type: cmd.type,
      hand: cmd.hand,
      source: cmd.source,
      confidence: cmd.confidence,
      payload: cmd.payload ?? {},
      phase: 'charging',
      createdAt: this.now(),
      activeAt: 0,
      endedAt: null,
      held: info.sustained,
      releasedAt: null,
      modifiers: new Set(),
      data: {},
    };

    if (existing && TOGGLE_SPELLS.has(cmd.type)) {
      // Toggle-style spells (astral projection) treat a repeat cast as "end it".
      this.emit({ kind: 'release', spell: existing });
      return;
    }
    if (existing) {
      this.emit({ kind: 'rejected', spell: probe, reason: this.cooldownRemaining(cmd.type) > 0 ? 'cooldown' : 'busy' });
      return;
    }
    if (this.cooldownRemaining(cmd.type) > 0) {
      this.emit({ kind: 'rejected', spell: probe, reason: 'cooldown' });
      return;
    }
    for (const v of [...this.globalValidators, ...(this.validators.get(cmd.type) ?? [])]) {
      const reason = v(cmd);
      if (reason) {
        this.emit({ kind: 'rejected', spell: probe, reason });
        return;
      }
    }
    probe.id = this.nextId++;
    this.instances.set(probe.id, probe);
    this.emit({ kind: 'charge', spell: probe });
    if (info.chargeMs <= 0) this.update(this.now());
  };

  private emit(e: SpellEvent) {
    for (const fn of [...this.listeners]) fn(e);
  }
}

export const SpellSystem = new SpellSystemImpl();
