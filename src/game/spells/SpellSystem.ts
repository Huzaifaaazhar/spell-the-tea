import { commandBus } from './commandBus';
import { SPELL_INFO, type SpellCommand, type SpellCommandType } from './commands';
import { isGameplayActive } from '../state/gameStore';

export interface ActiveSpell {
  id: number;
  type: SpellCommandType;
  hand: SpellCommand['hand'];
  startedAt: number;
  releasedAt: number | null;
  source: SpellCommand['source'];
}

type SpellListener = (event: { kind: 'cast' | 'release' | 'rejected'; spell: ActiveSpell; reason?: string }) => void;

/**
 * Validates spell commands (cooldowns, sustained state) and turns them into
 * spell lifecycle events that visual effects, hand animation and audio
 * subscribe to. Independent of how the command was produced.
 */
class SpellSystemImpl {
  private lastCast = new Map<SpellCommandType, number>();
  private active = new Map<SpellCommandType, ActiveSpell>();
  private listeners = new Set<SpellListener>();
  private nextId = 1;
  private unsub: (() => void) | null = null;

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

  isActive(type: SpellCommandType) {
    return this.active.has(type);
  }

  cooldownRemaining(type: SpellCommandType, now = performance.now()) {
    const last = this.lastCast.get(type);
    if (last === undefined) return 0;
    return Math.max(0, SPELL_INFO[type].cooldownMs - (now - last));
  }

  /** Release every sustained spell (used when pausing). */
  releaseAll() {
    for (const spell of this.active.values()) {
      spell.releasedAt = performance.now();
      this.emit({ kind: 'release', spell });
    }
    this.active.clear();
  }

  private handle = (cmd: SpellCommand) => {
    if (!isGameplayActive()) return;
    const info = SPELL_INFO[cmd.type];
    const now = cmd.timestamp;

    if (cmd.phase === 'release') {
      const spell = this.active.get(cmd.type);
      if (!spell) return;
      spell.releasedAt = now;
      this.active.delete(cmd.type);
      this.emit({ kind: 'release', spell });
      return;
    }

    if (this.active.has(cmd.type)) return; // already sustaining
    const remaining = this.cooldownRemaining(cmd.type, now);
    const spell: ActiveSpell = {
      id: this.nextId++,
      type: cmd.type,
      hand: cmd.hand,
      startedAt: now,
      releasedAt: null,
      source: cmd.source,
    };
    if (remaining > 0) {
      this.emit({ kind: 'rejected', spell, reason: 'cooldown' });
      return;
    }
    this.lastCast.set(cmd.type, now);
    if (info.sustained) {
      this.active.set(cmd.type, spell);
    } else {
      spell.releasedAt = now;
    }
    this.emit({ kind: 'cast', spell });
  };

  private emit(e: Parameters<SpellListener>[0]) {
    for (const fn of this.listeners) fn(e);
  }
}

export const SpellSystem = new SpellSystemImpl();
