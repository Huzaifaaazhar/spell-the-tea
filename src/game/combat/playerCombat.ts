import * as THREE from 'three';
import type { DamageEvent } from './damage';
import { useCombat } from './combatStore';
import { Defenses } from './defenses';
import { playerState } from '../player/playerState';
import { screenFx, addTrauma } from '../vfx/screenFx';
import { AudioManager } from '../audio/AudioManager';
import { getGame } from '../state/gameStore';
import { SpellSystem } from '../spells/SpellSystem';
import { REGION_INFO, useRegion } from '../regions/regions';
import { EncounterDirector } from '../enemies/EncounterDirector';

/** Hooks other modules install (astral projection snaps back when the body is hit). */
export const playerCombatHooks = {
  onBodyHit: null as null | (() => void),
  /** Story checkpoint: where you come back after falling in battle (same region only). */
  checkpoint: null as null | { region: string; position: [number, number, number]; yaw: number },
  onDeath: null as null | ((region: string) => void),
};

export function playerCenter(out = new THREE.Vector3()) {
  if (playerState.mode === 'astral') return out.copy(playerState.body.position).setY(playerState.body.position.y + 0.9);
  return out.copy(playerState.position).setY(playerState.position.y + 0.9);
}

/** Where enemies should aim/walk: the physical body while astral, else the player. */
export function enemyTarget(out = new THREE.Vector3()) {
  return playerState.mode === 'astral' ? out.copy(playerState.body.position) : out.copy(playerState.position);
}

export function damagePlayer(ev: DamageEvent) {
  const g = getGame();
  const c = useCombat.getState();
  // Nobody gets hurt while the camera is away (cinematics, conversations).
  if (g.screen !== 'playing' || c.dead || g.story) return;
  let amount = ev.amount;
  if (playerState.mode === 'astral') {
    // The abandoned body is vulnerable; being hurt pulls the spirit home.
    amount *= 0.6;
    playerCombatHooks.onBodyHit?.();
  }
  const hp = Math.max(0, c.hp - amount);
  c.set({ hp, lastHitAt: performance.now() });
  screenFx.damage = Math.min(1, screenFx.damage + 0.35 + amount / 60);
  addTrauma(0.18 + amount / 80);
  AudioManager.playerHurt();
  if (ev.direction && ev.knockback && playerState.mode === 'physical') {
    playerState.velocity.addScaledVector(ev.direction.clone().setY(0).normalize(), ev.knockback);
    playerState.velocity.y = Math.max(playerState.velocity.y, ev.knockback * 0.3);
  }
  if (hp <= 0) die();
}

/** Melee attack resolution: a shield or mandala in front parries it. Returns true if blocked. */
export function meleePlayer(from: THREE.Vector3, ev: DamageEvent) {
  const target = playerCenter();
  const block = playerState.mode === 'physical' ? Defenses.blocksMelee(from, target) : null;
  if (block) {
    block.defense.onBlock?.(block.point, ev.amount, 'melee');
    return true;
  }
  damagePlayer({ ...ev, direction: target.clone().sub(from).normalize() });
  return false;
}

function die() {
  const c = useCombat.getState();
  c.set({ dead: true });
  SpellSystem.releaseAll();
  const region0 = useRegion.getState().current;
  c.notify({ kind: 'info', title: 'You are pulled back from the brink', body: `${REGION_INFO[region0].name} settles around you. The fight can be taken up again.` }, 4000);
  playerCombatHooks.onDeath?.(region0);
  window.setTimeout(() => {
    const region = useRegion.getState().current;
    const info = REGION_INFO[region];
    const cp = playerCombatHooks.checkpoint;
    const spawn = cp && cp.region === region ? cp : info.spawn;
    playerState.mode = 'physical';
    playerState.teleport = { position: spawn.position, yaw: spawn.yaw, pitch: 0 };
    EncounterDirector.reset(region);
    useCombat.getState().set({ hp: useCombat.getState().maxHp, dead: false, lastHitAt: -1e9 });
    screenFx.damage = 0;
  }, 1400);
}

/** Slow health regeneration out of combat. */
export function regenerate(dt: number) {
  const c = useCombat.getState();
  if (c.dead || c.hp >= c.maxHp) return;
  if (performance.now() - c.lastHitAt < 6000) return;
  c.setHp(Math.min(c.maxHp, c.hp + dt * 8));
}
