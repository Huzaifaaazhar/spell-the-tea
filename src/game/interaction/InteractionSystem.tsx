import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { PROPS, PROP_FOOTPRINTS, type PropDef } from '../../data/sanctumLayout';
import { LORE } from '../../data/lore';
import { playerState } from '../player/playerState';
import { InputManager } from '../input/InputManager';
import { getGame, isGameplayActive, useGame } from '../state/gameStore';
import { worldEvents } from '../world/worldEvents';

const RANGE = 2.9;
const CONE = Math.cos((28 * Math.PI) / 180);

interface Interactable {
  prop: PropDef;
  anchor: THREE.Vector3;
}

function anchorFor(p: PropDef): THREE.Vector3 {
  const fp = PROP_FOOTPRINTS[p.type];
  let h = 1.2;
  if (fp.kind === 'box') h = Math.min(1.5, fp.half[1] * 1.3);
  if (fp.kind === 'cylinder') h = Math.min(1.5, fp.halfHeight * 1.4);
  if (p.type === 'portalRing') h = 2.4;
  if (p.type === 'painting') h = 0;
  if (p.type === 'frontDoor') h = 1.7;
  return new THREE.Vector3(p.pos[0], p.pos[1] + h, p.pos[2]);
}

/** Executes a prop's interaction. Shared by keyboard (E) and future gesture input. */
export function interactWith(prop: PropDef) {
  const game = getGame();
  const i = prop.interact;
  if (!i) return;
  worldEvents.emit({ type: 'interact', propId: prop.id });
  switch (i.action) {
    case 'lore':
    case 'orrery':
    case 'portal': {
      const lore = i.loreId ? LORE[i.loreId] : undefined;
      if (lore) {
        game.setInspect({ id: prop.id, title: lore.title, body: lore.body, kicker: lore.kicker });
        game.discoverLore(lore.id);
      }
      break;
    }
    case 'door':
      game.toast('The city can wait. Something inside the Sanctum needs you first.');
      break;
    case 'tablet':
      game.setOverlay('controls');
      break;
    case 'dummy':
      worldEvents.emit({ type: 'hit', propId: prop.id, strength: 0.6 });
      break;
    case 'gong':
      game.toast('The note hangs in the air long after it should have faded.');
      break;
  }
}

/**
 * Finds the interactable the player is looking at (10 Hz, line-of-sight
 * checked) and handles the interact key.
 */
export function InteractionSystem() {
  const { world, rapier } = useRapier();
  const items = useMemo<Interactable[]>(() => PROPS.filter((p) => p.interact).map((p) => ({ prop: p, anchor: anchorFor(p) })), []);
  const focused = useRef<Interactable | null>(null);
  const timer = useRef(0);

  useEffect(
    () =>
      InputManager.onPress((action) => {
        if (action !== 'interact') return;
        const game = getGame();
        if (game.inspect) {
          game.setInspect(null);
          return;
        }
        if (focused.current && isGameplayActive()) interactWith(focused.current.prop);
      }),
    [],
  );

  useFrame((_, dt) => {
    timer.current -= dt;
    if (timer.current > 0) return;
    timer.current = 0.1;
    const game = getGame();
    if (!isGameplayActive()) {
      if (game.prompt) game.setPrompt(null);
      return;
    }
    const eye = playerState.eye;
    const fwd = playerState.forward;
    let best: Interactable | null = null;
    let bestScore = -Infinity;
    const to = new THREE.Vector3();
    for (const it of items) {
      to.copy(it.anchor).sub(eye);
      const dist = to.length();
      if (dist > RANGE + (it.prop.type === 'portalRing' ? 3 : 0)) continue;
      to.divideScalar(dist);
      const dot = to.dot(fwd);
      if (dot < CONE) continue;
      // Line of sight: nothing solid well before the anchor.
      const hit = world.castRay(new rapier.Ray(eye, to), dist, true, rapier.QueryFilterFlags.EXCLUDE_KINEMATIC);
      if (hit && hit.timeOfImpact < dist - 1.0) continue;
      const score = dot * 2 - dist * 0.3;
      if (score > bestScore) {
        bestScore = score;
        best = it;
      }
    }
    focused.current = best;
    game.setPrompt(best?.prop.interact ? { id: best.prop.id, verb: best.prop.interact.verb, label: best.prop.interact.label } : null);
    // Close the inspect panel when walking away.
    if (game.inspect) {
      const src = items.find((i) => i.prop.id === game.inspect!.id);
      if (src && src.anchor.distanceTo(eye) > RANGE + 1.5) game.setInspect(null);
    }
  });

  // Hide any stale prompt when leaving gameplay.
  const screen = useGame((s) => s.screen);
  useEffect(() => {
    if (screen !== 'playing') getGame().setPrompt(null);
  }, [screen]);

  return null;
}
