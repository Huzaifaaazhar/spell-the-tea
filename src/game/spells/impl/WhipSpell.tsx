import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { masteryBonus } from '../../progression/mastery';
import { SpellSystem, type SpellInstance } from '../SpellSystem';
import { useSpell, palm, aimRay } from './common';
import { Ribbon } from '../../vfx/Ribbon';
import { EnemyManager } from '../../enemies/EnemyManager';
import { worldObjects } from '../../world/objects/registry';
import { playerState } from '../../player/playerState';
import { sparkBurst, trailPuff } from '../../vfx/emitters';
import { addTrauma } from '../../vfx/screenFx';
import { AudioManager } from '../../audio/AudioManager';
import { useProgress } from '../../state/progressStore';
import { useCombat } from '../../combat/combatStore';
import { useRegion } from '../../regions/regions';

const NODES = 22;
const LENGTH = 9;
const DURATION = 0.8;

interface WhipInst {
  spell: SpellInstance;
  t: number;
  nodes: THREE.Vector3[];
  prev: THREE.Vector3[];
  hit: Set<string>;
  hooked: Set<string>;
  cracked: boolean;
  ribbon: Ribbon;
}

function WhipVisual({ inst }: { inst: WhipInst }) {
  useEffect(() => () => inst.ribbon.dispose(), [inst]);
  return <primitive object={inst.ribbon.mesh} renderOrder={1002} />;
}

/** Spell 3 — Eldritch Whip: a lash that follows your aim, cuts through enemies and snags hookable objects. */
export function WhipSpell() {
  const { world, rapier } = useRapier();
  const [list, setList] = useState<WhipInst[]>([]);
  const insts = useRef(new Map<number, WhipInst>());
  const tmp = useMemo(() => ({ target: new THREE.Vector3(), dir: new THREE.Vector3() }), []);

  useSpell('CAST_WHIP', {
    activate: ({ spell }) => {
      const root = palm('right');
      const nodes = Array.from({ length: NODES }, () => root.clone());
      const inst: WhipInst = { spell, t: 0, nodes, prev: nodes.map((n) => n.clone()), hit: new Set(), hooked: new Set(), cracked: false, ribbon: new Ribbon(48, '#ff9a2e', '#fff0c8') };
      insts.current.set(spell.id, inst);
      setList([...insts.current.values()]);
    },
  });

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.04);
    const region = useRegion.getState().current;
    let changed = false;
    for (const inst of insts.current.values()) {
      inst.t += dt;
      const extend = Math.min(1, inst.t / 0.16);
      const retract = inst.t > 0.5 ? Math.max(0, 1 - (inst.t - 0.5) / 0.3) : 1;
      const len = LENGTH + masteryBonus('CAST_WHIP').rangeAdd;
      const reach = len * extend * retract;
      const root = palm('right');
      // The tip chases the crosshair, so moving the mouse/hand sweeps the lash.
      const aim = aimRay(world, rapier, len);
      tmp.target.copy(root).add(aim.point.clone().sub(root).normalize().multiplyScalar(Math.min(reach, aim.distance + 0.3)));
      const seg = Math.max(0.02, reach / (NODES - 1));
      // Verlet with a driven tip.
      for (let i = 1; i < NODES; i++) {
        const n = inst.nodes[i];
        const v = n.clone().sub(inst.prev[i]).multiplyScalar(0.86);
        inst.prev[i].copy(n);
        n.add(v).add(new THREE.Vector3(0, -3 * dt * dt, 0));
      }
      inst.nodes[0].copy(root);
      inst.nodes[NODES - 1].lerp(tmp.target, 0.6);
      for (let k = 0; k < 6; k++) {
        for (let i = 0; i < NODES - 1; i++) {
          const a = inst.nodes[i];
          const b = inst.nodes[i + 1];
          const d = b.clone().sub(a);
          const len = d.length() || 1e-4;
          const diff = (len - seg) / len;
          if (i === 0) b.addScaledVector(d, -diff);
          else {
            a.addScaledVector(d, diff * 0.5);
            b.addScaledVector(d, -diff * 0.5);
          }
        }
        inst.nodes[0].copy(root);
      }
      if (extend >= 1 && !inst.cracked) {
        inst.cracked = true;
        AudioManager.whipCrack(inst.nodes[NODES - 1]);
        sparkBurst(inst.nodes[NODES - 1], '#ffd08a', 30, 6);
        addTrauma(0.05);
      }
      inst.ribbon.material.uniforms.uTime.value = state.clock.elapsedTime;
      inst.ribbon.material.uniforms.uOpacity.value = retract;
      inst.ribbon.update(inst.nodes, playerState.eye, (t) => (t < 0.15 ? 0.015 + t * 0.4 : 0.075 * (1 - (t - 0.15) * 0.75)));
      if (Math.random() < 0.6) trailPuff(inst.nodes[NODES - 1], new THREE.Vector3(), '#ff9a2e', 0.08);

      // Hits along the lash.
      if (inst.t > 0.08 && inst.t < 0.6) {
        for (let i = 0; i < NODES - 1; i += 2) {
          const h = EnemyManager.hitTest(inst.nodes[i], inst.nodes[i + 1], 0.25, region);
          if (h && !inst.hit.has(h.enemy.id)) {
            inst.hit.add(h.enemy.id);
            const dir = h.enemy.pos.clone().sub(playerState.position).setY(0).normalize();
            EnemyManager.damage(h.enemy.id, { amount: 16 * masteryBonus('CAST_WHIP').damageScale, type: 'force', source: 'whip', direction: dir, knockback: 3, stagger: 1, tags: ['whip'] });
            if (EnemyManager.disruptShield(h.enemy.id, 3000)) useCombat.getState().notify({ kind: 'hint', title: 'Shield pulled aside — strike now' }, 2500);
            sparkBurst(inst.nodes[i], '#ffb347', 25, 5);
            AudioManager.impact(inst.nodes[i], 'magic');
            useProgress.getState().award('CAST_WHIP', 2);
          }
        }
        const tip = inst.nodes[NODES - 1];
        for (const o of worldObjects.all()) {
          if (o.region !== region || inst.hooked.has(o.id) || o.destroyed) continue;
          const pos = o.getPosition(new THREE.Vector3());
          if (pos.distanceTo(tip) > o.radius + 0.7) continue;
          if (o.kinds.has('hookable') && o.body?.isDynamic()) {
            inst.hooked.add(o.id);
            const toward = playerState.eye.clone().sub(pos).normalize();
            o.body.applyImpulse({ x: toward.x * o.mass * 8, y: o.mass * 4, z: toward.z * o.mass * 8 }, true);
            sparkBurst(pos, '#ffd08a', 20, 4);
            useProgress.getState().award('CAST_WHIP', 2);
          } else if (o.kinds.has('mechanism') || o.kinds.has('destructible')) {
            inst.hooked.add(o.id);
            o.onHit?.({ source: 'whip', damage: 16, type: 'force', point: tip.clone(), direction: playerState.forward.clone(), impulse: 4 });
          }
        }
      }
      if (inst.t >= DURATION) {
        insts.current.delete(inst.spell.id);
        SpellSystem.end(inst.spell.id);
        changed = true;
      }
    }
    if (changed) setList([...insts.current.values()]);
  });

  return (
    <>
      {list.map((i) => (
        <WhipVisual key={i.spell.id} inst={i} />
      ))}
    </>
  );
}
