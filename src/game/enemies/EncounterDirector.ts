import * as THREE from 'three';
import { EnemyManager } from './EnemyManager';
import type { Archetype } from './archetypes';
import { useCombat } from '../combat/combatStore';
import { AudioManager } from '../audio/AudioManager';

export interface WaveDef {
  spawns: { archetype: Archetype; at: [number, number, number]; boss?: boolean }[];
}

export interface EncounterDef {
  id: string;
  name: string;
  region: string;
  waves: WaveDef[];
  completeText: string;
  onComplete?: () => void;
}

const registry = new Map<string, EncounterDef>();

/**
 * Runs wave-based encounters (and boss fights). Spawns waves, advances when
 * a wave is cleared, reports status to the HUD and resets on death.
 */
class EncounterDirectorImpl {
  private active: { def: EncounterDef; wave: number; ids: Set<string> } | null = null;
  private completed = new Set<string>();
  private unsub: (() => void) | null = null;
  private timer = 0;

  register(def: EncounterDef) {
    registry.set(def.id, def);
  }

  get current() {
    return this.active?.def.id ?? null;
  }

  isComplete(id: string) {
    return this.completed.has(id);
  }

  start(id: string) {
    const def = registry.get(id);
    if (!def || this.active) return false;
    this.active = { def, wave: -1, ids: new Set() };
    this.unsub = EnemyManager.on((e) => {
      if (!this.active || !this.active.ids.has(e.enemy.id)) return;
      if (e.type === 'death' || e.type === 'remove') {
        this.active.ids.delete(e.enemy.id);
        this.report();
        if (this.active.ids.size === 0) {
          window.clearTimeout(this.timer);
          this.timer = window.setTimeout(() => this.nextWave(), 2200);
        }
      }
    });
    this.nextWave();
    return true;
  }

  private nextWave() {
    const a = this.active;
    if (!a) return;
    a.wave++;
    if (a.wave >= a.def.waves.length) {
      this.completed.add(a.def.id);
      useCombat.getState().setEncounter(null, 0);
      useCombat.getState().notify({ kind: 'info', title: a.def.completeText }, 4500);
      a.def.onComplete?.();
      this.stop();
      return;
    }
    for (const s of a.def.waves[a.wave].spawns) {
      const e = EnemyManager.spawn(s.archetype, a.def.region, new THREE.Vector3(...s.at), { boss: s.boss });
      a.ids.add(e.id);
      if (s.boss) AudioManager.enemy('roar', e.pos);
    }
    this.report();
  }

  private report() {
    const a = this.active;
    if (!a) return;
    const total = a.def.waves.length;
    useCombat.getState().setEncounter(total > 1 ? `${a.def.name}: wave ${a.wave + 1} of ${total}` : a.def.name, a.ids.size);
  }

  stop() {
    this.unsub?.();
    this.unsub = null;
    window.clearTimeout(this.timer);
    this.active = null;
  }

  /** Clears an encounter (player death, leaving the region). */
  reset(region?: string) {
    if (this.active && (!region || this.active.def.region === region)) {
      for (const id of this.active.ids) EnemyManager.remove(id);
      this.stop();
      useCombat.getState().setEncounter(null, 0);
      useCombat.getState().setBoss(null);
    }
    EnemyManager.clear(region);
  }
}

export const EncounterDirector = new EncounterDirectorImpl();
