import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { PROPS, PROP_FOOTPRINTS, type PropDef } from '../../data/sanctumLayout';
import { LORE } from '../../data/lore';
import { playerState } from '../player/playerState';
import { InputManager } from '../input/InputManager';
import { getGame, isGameplayActive, useGame } from '../state/gameStore';
import { worldEvents } from '../world/worldEvents';
import { Interactables, type Interactable } from './interactables';
import { useRegion } from '../regions/regions';
import { QUERY } from '../physics/groups';
import { campaign, useCampaign } from '../campaign/campaignStore';
import { travelTo } from '../regions/travel';
import { PortalStore } from '../regions/portals';
import { openGatePortal } from '../regions/PortalSystem';
import { REGION_INFO, type RegionId } from '../regions/regions';

const RANGE = 2.9;
const CONE = Math.cos((28 * Math.PI) / 180);

function anchorFor(p: PropDef): THREE.Vector3 {
  const fp = PROP_FOOTPRINTS[p.type];
  let h = 1.2;
  if (fp.kind === 'box') h = Math.min(1.5, fp.half[1] * 1.3);
  if (fp.kind === 'cylinder') h = Math.min(1.5, fp.halfHeight * 1.4);
  if (p.type === 'portalRing') h = 2.4;
  // The armillary sphere sits well above the Orrery's base (its collider is 1.2 m tall).
  if (p.type === 'orrery') h = 2.0;
  if (p.type === 'painting') h = 0;
  if (p.type === 'frontDoor') h = 1.7;
  return new THREE.Vector3(p.pos[0], p.pos[1] + h, p.pos[2]);
}

/** Touching the Gate of Many Worlds: open it, or turn it to the next world you can reach. */
function chooseGateDestination() {
  const d = useCampaign.getState().data;
  const free = useCampaign.getState().freePlay;
  const options = (['newyork', 'mystic', 'dark', 'fractured'] as RegionId[]).filter((r) => free || d.unlockedRegions.includes(r));
  if (!options.length) {
    getGame().toast('The Gate is not attuned to any world yet.');
    return;
  }
  const open = PortalStore.ofKind('gate')[0];
  const current = open ? PortalStore.get(open.linkId)?.region : null;
  // First touch opens to the attuned world; later touches cycle.
  let next: RegionId = d.attuned && d.attuned !== 'sanctum' && options.includes(d.attuned) ? d.attuned : options[0];
  if (current) next = options[(options.indexOf(current as RegionId) + 1) % options.length];
  useCampaign.getState().attune(next);
  openGatePortal(next);
  getGame().toast(`The Gate opens onto ${REGION_INFO[next].name}.${options.length > 1 ? ' Touch it again to choose another world.' : ''}`);
}

/** Executes a Sanctum prop's interaction. */
export function interactWith(prop: PropDef) {
  const game = getGame();
  const i = prop.interact;
  if (!i) return;
  switch (i.action) {
    case 'portal': {
      if (campaign.hasFlag('gate-attuned') || useCampaign.getState().freePlay) {
        chooseGateDestination();
        break;
      }
      const lore = i.loreId ? LORE[i.loreId] : undefined;
      if (lore) {
        game.setInspect({ id: prop.id, title: lore.title, body: lore.body, kicker: lore.kicker });
        game.discoverLore(lore.id);
      }
      break;
    }
    case 'lore':
    case 'orrery': {
      const lore = i.loreId ? LORE[i.loreId] : undefined;
      if (lore) {
        game.setInspect({ id: prop.id, title: lore.title, body: lore.body, kicker: lore.kicker });
        game.discoverLore(lore.id);
      }
      break;
    }
    case 'door':
      if (campaign.hasFlag('door-open') || useCampaign.getState().freePlay) void travelTo('newyork', undefined, 'Bleecker Street');
      else game.toast('Wong has sealed the doors. Something inside the Sanctum needs you first.');
      break;
    case 'tablet':
      game.setOverlay('grimoire');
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
 * checked, region- and astral-aware) and handles the interact key.
 */
export function InteractionSystem() {
  const { world, rapier } = useRapier();
  const focused = useRef<Interactable | null>(null);
  const timer = useRef(0);

  // Sanctum props join the shared registry.
  useEffect(() => {
    const offs = PROPS.filter((p) => p.interact).map((p) =>
      Interactables.add({
        id: p.id,
        region: 'sanctum',
        position: anchorFor(p),
        verb: p.interact!.verb,
        label: p.interact!.label,
        reach: p.type === 'portalRing' ? 3 : 0,
        physicalOnly: true,
        onInteract: () => interactWith(p),
      }),
    );
    return () => offs.forEach((f) => f());
  }, []);

  useEffect(
    () =>
      InputManager.onPress((action) => {
        if (action !== 'interact') return;
        const game = getGame();
        if (game.inspect) {
          game.setInspect(null);
          return;
        }
        if (focused.current && isGameplayActive()) {
          worldEvents.emit({ type: 'interact', propId: focused.current.id });
          focused.current.onInteract();
        }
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
    const region = useRegion.getState().current;
    const astral = playerState.mode === 'astral';
    const eye = playerState.eye;
    const fwd = playerState.forward;
    let best: Interactable | null = null;
    let bestScore = -Infinity;
    const to = new THREE.Vector3();
    for (const it of Interactables.all()) {
      if (it.region !== region) continue;
      if (it.astralOnly && !astral) continue;
      if (it.physicalOnly && astral) continue;
      if (it.enabled && !it.enabled()) continue;
      to.copy(it.position).sub(eye);
      const dist = to.length();
      if (dist > RANGE + (it.reach ?? 0)) continue;
      to.divideScalar(dist);
      const dot = to.dot(fwd);
      if (dot < CONE) continue;
      const hit = world.castRay(new rapier.Ray(eye, to), dist, true, rapier.QueryFilterFlags.EXCLUDE_KINEMATIC | rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, QUERY.worldOnly);
      if (hit && hit.timeOfImpact < dist - 1.0) continue;
      const score = dot * 2 - dist * 0.3;
      if (score > bestScore) {
        bestScore = score;
        best = it;
      }
    }
    focused.current = best;
    game.setPrompt(best ? { id: best.id, verb: best.verb, label: best.label } : null);
    if (game.inspect) {
      const src = Interactables.get(game.inspect.id);
      if (src && src.position.distanceTo(eye) > RANGE + 1.5) game.setInspect(null);
    }
  });

  const screen = useGame((s) => s.screen);
  useEffect(() => {
    if (screen !== 'playing') getGame().setPrompt(null);
  }, [screen]);

  return null;
}
