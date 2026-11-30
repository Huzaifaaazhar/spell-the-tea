import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { masteryBonus } from '../../progression/mastery';
import { SpellSystem, type SpellInstance } from '../SpellSystem';
import { useSpell, palm } from './common';
import { Ribbon } from '../../vfx/Ribbon';
import { worldObjects, type WorldObject } from '../../world/objects/registry';
import { playerState } from '../../player/playerState';
import { QUERY } from '../../physics/groups';
import { motes, runeRing } from '../../vfx/emitters';
import { AudioManager } from '../../audio/AudioManager';
import { useProgress } from '../../state/progressStore';
import { useRegion } from '../../regions/regions';
import { combos } from '../combos';
import { EnemyManager } from '../../enemies/EnemyManager';
import { PortalStore } from '../../regions/portals';
import { GestureEngine } from '../../gestures/GestureEngine';
import { HandTrackingService } from '../../tracking/HandTrackingService';

const RANGE = 14;
const CONE = Math.cos((20 * Math.PI) / 180);
/** Enemies this close to the crosshair are what a throw is aimed at. */
const THROW_LOCK = Math.cos((7 * Math.PI) / 180);

/** Spell 5 — Telekinesis: lift a highlighted object, steer it with hand or mouse, throw it. */
export function TelekinesisSpell() {
  const { world, rapier } = useRapier();
  const candidate = useRef<WorldObject | null>(null);
  const held = useRef<{ spell: SpellInstance; obj: WorldObject; dist: number; loop: { stop: () => void }; stuck: number; region: string } | null>(null);
  const ribbon = useMemo(() => new Ribbon(24, '#ffd08a', '#fff6e0'), []);
  useEffect(() => () => ribbon.dispose(), [ribbon]);

  // Mouse wheel pushes / pulls a held object.
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      if (held.current) held.current.dist = THREE.MathUtils.clamp(held.current.dist - Math.sign(e.deltaY) * 0.5, 1.8, 7);
    };
    window.addEventListener('wheel', onWheel, { passive: true });
    return () => window.removeEventListener('wheel', onWheel);
  }, []);

  const findCandidate = () => {
    const region = useRegion.getState().current;
    const c = worldObjects.bestInCone('telekinetic', playerState.eye, playerState.forward, RANGE + masteryBonus('CAST_TELEKINESIS').rangeAdd, CONE, region);
    if (!c) return null;
    const p = c.getPosition(new THREE.Vector3());
    const d = p.clone().sub(playerState.eye);
    const len = d.length();
    const hit = world.castRay(new rapier.Ray(playerState.eye, d.divideScalar(len)), len, true, rapier.QueryFilterFlags.EXCLUDE_KINEMATIC, QUERY.spell);
    if (hit && hit.timeOfImpact < len - c.radius - 0.4 && worldObjects.fromCollider(hit.collider) !== c) return null;
    return c;
  };

  useEffect(
    () =>
      SpellSystem.addValidator('CAST_TELEKINESIS', () => {
        candidate.current = findCandidate();
        return candidate.current ? null : 'Nothing here answers to telekinesis';
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [world, rapier],
  );

  const throwHeld = (thrust: number) => {
    const h = held.current;
    if (!h) return;
    held.current = null;
    h.loop.stop();
    const b = h.obj.body;
    h.obj.held = false;
    if (b && b.isDynamic() && h.obj.region === h.region) {
      // The object is held off to the side of the view, so throwing it along the
      // camera ray would miss what the crosshair is on. Converge on the aimed point
      // instead (with a light lock onto an enemy right under the crosshair), and
      // lift the throw just enough to cancel the drop over that distance.
      const from = h.obj.getPosition(new THREE.Vector3());
      const eye = playerState.eye;
      const fwd = playerState.forward;
      const speed = 11 + thrust * 12;
      const foe = EnemyManager.nearestInCone(eye, fwd, 25, THROW_LOCK, h.region);
      let target: THREE.Vector3;
      if (foe) target = foe.pos.clone().setY(foe.pos.y + foe.def.height * 0.5);
      else {
        const hit = world.castRay(new rapier.Ray(eye, fwd), 40, true, rapier.QueryFilterFlags.EXCLUDE_SENSORS, QUERY.spell, undefined, b);
        target = eye.clone().addScaledVector(fwd, hit ? Math.max(3, hit.timeOfImpact) : 40);
      }
      const to = target.sub(from);
      const dist = to.length();
      const v = to.divideScalar(Math.max(dist, 1e-3)).multiplyScalar(speed);
      v.y += Math.min(3, (9.81 * dist) / (2 * speed));
      b.setLinvel(v, true);
      h.obj.thrownAt = performance.now();
      h.obj.thrownSpeed = v.length();
      AudioManager.release(175, h.obj.getPosition(new THREE.Vector3()), 0.6);
    }
    SpellSystem.end(h.spell.id);
  };

  useSpell('CAST_TELEKINESIS', {
    activate: ({ spell }) => {
      const obj = candidate.current ?? findCandidate();
      if (!obj || !obj.body) {
        SpellSystem.end(spell.id);
        return;
      }
      obj.held = true;
      obj.body.wakeUp();
      const p = obj.getPosition(new THREE.Vector3());
      held.current = { spell, obj, dist: THREE.MathUtils.clamp(p.distanceTo(playerState.eye), 2.4, 5), loop: AudioManager.loop('levitate', p), stuck: 0, region: obj.region };
      runeRing(p, new THREE.Vector3(0, 1, 0), '#ffd08a', obj.radius * 2, 14);
      useProgress.getState().award('CAST_TELEKINESIS', 2);
      if (EnemyManager.alive(useRegion.getState().current).length && !combos.known('hurl')) combos.hint('hurl', 'Release to hurl it', 'Thrown objects strike enemies with their full weight.', 2);
      if (PortalStore.all().length && !combos.known('looking-ring')) combos.hint('looking-ring', 'Throw it through the portal', undefined, 2);
    },
    release: ({ spell }) => {
      if (held.current?.spell.id === spell.id) throwHeld(spell.payload.thrust ?? 0.5);
    },
    end: ({ spell }) => {
      if (held.current?.spell.id === spell.id) throwHeld(0.2);
    },
  });

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const h = held.current;
    // Highlight eligible objects: the one you would grab glows.
    if (!h) {
      const charging = SpellSystem.all().some((s) => s.type === 'CAST_TELEKINESIS');
      const c = findCandidate();
      if (c) c.highlight = Math.max(c.highlight, charging ? 1 : 0.45);
      if (charging) {
        const region = useRegion.getState().current;
        for (const o of worldObjects.withKind('telekinetic', region)) {
          if (o.getPosition(new THREE.Vector3()).distanceTo(playerState.eye) < 10) o.highlight = Math.max(o.highlight, 0.3);
        }
      }
      ribbon.mesh.visible = false;
      return;
    }
    const b = h.obj.body;
    if (!b || h.obj.destroyed || h.obj.reversing || h.obj.region !== h.region) {
      // Carried through a portal (or destroyed): let go.
      throwHeld(0);
      return;
    }
    h.obj.highlight = 1;
    // Target in front of the camera, offset by where your tracked hand is.
    const target = playerState.eye.clone().addScaledVector(playerState.forward, h.dist);
    const hand = GestureEngine.recognizer.snapshot.hands[h.spell.hand === 'left' ? 'Left' : 'Right'];
    if (hand && HandTrackingService.isRunning) {
      const right = new THREE.Vector3(-playerState.forward.z, 0, playerState.forward.x).normalize();
      target.addScaledVector(right, (hand.features.palmCenter.x - 0.5) * 2.2);
      target.y += (0.55 - hand.features.palmCenter.y) * 1.8;
    }
    const pos = h.obj.getPosition(new THREE.Vector3());
    const delta = target.clone().sub(pos);
    const vel = delta.multiplyScalar(9);
    if (vel.length() > 13) vel.setLength(13);
    b.setLinvel(vel, true);
    const av = b.angvel();
    b.setAngvel({ x: av.x * 0.9 + 0.02, y: av.y * 0.9 + 0.04, z: av.z * 0.9 }, true);
    h.stuck = pos.distanceTo(target) > 4 ? h.stuck + dt : 0;
    if (h.stuck > 1.2) {
      throwHeld(0);
      return;
    }
    if (Math.random() < 0.5) motes(pos, '#ffd08a', h.obj.radius + 0.1, 1);
    const from = palm(h.spell.hand);
    const mid = from.clone().lerp(pos, 0.5).add(new THREE.Vector3(0, 0.35, 0));
    const pts = Array.from({ length: 12 }, (_, i) => {
      const t = i / 11;
      return from.clone().multiplyScalar((1 - t) * (1 - t)).addScaledVector(mid, 2 * (1 - t) * t).addScaledVector(pos, t * t);
    });
    ribbon.update(pts, playerState.eye, (t) => 0.05 * (1 - t * 0.5));
    ribbon.material.uniforms.uTime.value = state.clock.elapsedTime;
    ribbon.material.uniforms.uOpacity.value = 0.7;
    ribbon.mesh.visible = true;
  });

  return <primitive object={ribbon.mesh} renderOrder={1002} />;
}
