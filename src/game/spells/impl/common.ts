import { useEffect, useRef } from 'react';
import type { World } from '@dimforge/rapier3d-compat';
import type { useRapier } from '@react-three/rapier';

type Rapier = ReturnType<typeof useRapier>['rapier'];
import * as THREE from 'three';
import { SpellSystem, type SpellEvent } from '../SpellSystem';
import type { HandSide, SpellCommandType } from '../commands';
import { handAnchors } from '../../hands/handAnchors';
import { playerState } from '../../player/playerState';
import { QUERY } from '../../physics/groups';

type Handlers = Partial<Record<SpellEvent['kind'], (e: SpellEvent) => void>>;

/** Subscribes to lifecycle events for one spell type (handlers may change each render). */
export function useSpell(type: SpellCommandType, handlers: Handlers) {
  const ref = useRef(handlers);
  ref.current = handlers;
  useEffect(
    () =>
      SpellSystem.subscribe((e) => {
        if (e.spell.type !== type) return;
        ref.current[e.kind]?.(e);
      }),
    [type],
  );
}

export function palm(hand: HandSide, out = new THREE.Vector3()) {
  if (!handAnchors.ready) return out.copy(playerState.eye).addScaledVector(playerState.forward, 0.5);
  if (hand === 'left') return out.copy(handAnchors.leftPalm);
  if (hand === 'both') return out.copy(handAnchors.leftPalm).add(handAnchors.rightPalm).multiplyScalar(0.5);
  return out.copy(handAnchors.rightPalm);
}

export interface AimHit {
  point: THREE.Vector3;
  distance: number;
  normal: THREE.Vector3;
  colliderHandle: number | null;
}

/** Ray from the eye along the crosshair against solid world + props. */
export function aimRay(world: World, rapier: Rapier, maxDist: number): AimHit {
  const eye = playerState.eye;
  const dir = playerState.forward;
  const hit = world.castRayAndGetNormal(new rapier.Ray(eye, dir), maxDist, true, rapier.QueryFilterFlags.EXCLUDE_SENSORS | rapier.QueryFilterFlags.EXCLUDE_KINEMATIC, QUERY.spell);
  if (!hit) return { point: eye.clone().addScaledVector(dir, maxDist), distance: maxDist, normal: dir.clone().negate(), colliderHandle: null };
  return {
    point: eye.clone().addScaledVector(dir, hit.timeOfImpact),
    distance: hit.timeOfImpact,
    normal: new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z),
    colliderHandle: hit.collider.handle,
  };
}

/** Pitch of the charge/release sound per spell (keeps each spell's identity). */
export const SPELL_PITCH: Record<SpellCommandType, number> = {
  CAST_SHIELD: 220,
  CAST_ENERGY_BLAST: 330,
  CAST_WHIP: 392,
  CAST_CRIMSON_BANDS: 262,
  CAST_TELEKINESIS: 175,
  OPEN_PORTAL: 147,
  CAST_MANDALA: 196,
  CAST_ASTRAL_PROJECTION: 294,
  CAST_DIMENSION_RIFT: 110,
  CAST_TIME_REVERSAL: 440,
};
