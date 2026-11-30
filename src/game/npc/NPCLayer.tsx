import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CapsuleCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { NPCS } from './npcDefs';
import type { NPCDef, Placement } from './types';
import { CharacterModel, newAnim } from './CharacterModel';
import { useCampaign } from '../campaign/campaignStore';
import { useRegion } from '../regions/regions';
import { playerState } from '../player/playerState';
import { Interactables } from '../interaction/interactables';
import { useDialogue } from '../dialogue/dialogueStore';
import { dialogueFor } from '../dialogue/dialogues';
import { EnemyManager } from '../enemies/EnemyManager';
import { SpellSystem } from '../spells/SpellSystem';
import { COLLISION } from '../physics/groups';
import { getGame } from '../state/gameStore';

/** Live handles so dialogue framing and scripts can find characters. */
export interface NPCHandle {
  id: string;
  region: string;
  root: THREE.Object3D;
  anim: ReturnType<typeof newAnim>;
  /** World position of the head. */
  head: (out: THREE.Vector3) => THREE.Vector3;
  /** Feet position. */
  pos: THREE.Vector3;
  /** Script-driven walk target (overrides behaviour while set). */
  goTo: THREE.Vector3 | null;
}
export const npcRuntime = new Map<string, NPCHandle>();

function placementFor(def: NPCDef, data: ReturnType<typeof useCampaign.getState>['data']): Placement | null {
  return def.placements.find((p) => p.when(data)) ?? null;
}

function NPC({ def, place }: { def: NPCDef; place: Placement }) {
  const group = useRef<THREE.Group>(null!);
  const body = useRef<RapierRigidBody>(null);
  const anim = useMemo(() => newAnim(), []);
  const pos = useMemo(() => new THREE.Vector3(...place.position), [place]);
  const yaw = useRef(place.yaw);
  const path = useRef({ i: 0, wait: 0 });
  const headPos = useMemo(() => new THREE.Vector3(), []);
  const promptPos = useMemo(() => new THREE.Vector3(), []);
  const fear = useRef(0);

  useEffect(() => {
    const handle: NPCHandle = {
      id: def.id,
      region: place.region,
      root: group.current,
      anim,
      pos,
      goTo: null,
      head: (out) => out.copy(pos).setY(pos.y + 1.58 * def.look.height),
    };
    npcRuntime.set(def.id, handle);
    const off = def.talk
      ? Interactables.add({
          id: `npc-${def.id}`,
          region: place.region,
          position: promptPos,
          verb: 'Talk to',
          label: def.name,
          reach: 0.6,
          physicalOnly: true,
          enabled: () => !!dialogueFor(def.id, useCampaign.getState().data) && fear.current < 0.5,
          onInteract: () => {
            if (EnemyManager.alive(place.region).some((e) => e.pos.distanceTo(pos) < 14)) {
              getGame().toast('Not now. There are enemies nearby.');
              return;
            }
            useDialogue.getState().start(def.id);
          },
        })
      : () => {};
    const offSpell = SpellSystem.subscribe((e) => {
      if (e.kind !== 'activate') return;
      const d = playerState.position.distanceTo(pos);
      if (d < 9 && e.spell.type !== 'CAST_SHIELD') anim.startle = Math.max(anim.startle, def.civilian ? 1 : 0.4);
    });
    return () => {
      off();
      offSpell();
      if (npcRuntime.get(def.id) === handle) npcRuntime.delete(def.id);
    };
  }, [def, place, anim, pos, promptPos]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const g = group.current;
    if (!g) return;
    const handle = npcRuntime.get(def.id);
    const dlg = useDialogue.getState();
    const talking = dlg.script?.npc === def.id;
    const line = talking ? dlg.script!.nodes[dlg.nodeId]?.lines[dlg.line] : null;
    anim.speaking = !!line && line.speaker === def.id && dlg.shown < line.text.length + 6;
    const near = playerState.position.distanceTo(pos);

    // Civilians fear nearby enemies.
    if (def.civilian) {
      const threat = EnemyManager.alive(place.region).some((e) => e.pos.distanceTo(pos) < 13);
      fear.current += ((threat ? 1 : 0) - fear.current) * Math.min(1, dt * 3);
    }

    // ---------------------------------------------- movement
    let speed = 0;
    const target = handle?.goTo;
    const b = place.behaviour;
    if (!talking && fear.current < 0.5) {
      let dest: THREE.Vector3 | null = null;
      if (target) dest = target;
      else if (b?.kind === 'patrol') {
        const p = path.current;
        if (p.wait > 0) p.wait -= dt;
        else {
          const wp = b.path[p.i % b.path.length];
          dest = new THREE.Vector3(wp[0], wp[1], wp[2]);
          if (dest.distanceTo(pos) < 0.3) {
            p.i++;
            p.wait = b.pause ?? 1;
            dest = null;
          }
        }
      }
      // Patrollers step aside for the player rather than walking into them.
      if (dest && near < 1.3 && !target) dest = null;
      if (dest) {
        const to = dest.clone().sub(pos).setY(0);
        const d = to.length();
        if (d > 0.05) {
          const sp = target ? 2.2 : (b?.kind === 'patrol' ? b.speed ?? 1.2 : 1.2);
          const step = Math.min(d, sp * dt);
          pos.addScaledVector(to.divideScalar(d), step);
          speed = sp;
          const want = Math.atan2(to.x, to.z);
          let dy = want - yaw.current;
          while (dy > Math.PI) dy -= Math.PI * 2;
          while (dy < -Math.PI) dy += Math.PI * 2;
          yaw.current += dy * Math.min(1, dt * 6);
        } else if (target && handle) handle.goTo = null;
      }
    }
    anim.moveSpeed = speed;

    // ---------------------------------------------- facing & look-at
    const lookPlayer = talking || (near < 6 && fear.current < 0.5);
    anim.lookAt = lookPlayer ? playerState.eye : null;
    if (talking) {
      const to = playerState.position.clone().sub(pos);
      const want = Math.atan2(to.x, to.z);
      let dy = want - yaw.current;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      yaw.current += dy * Math.min(1, dt * 3);
    }
    anim.gesture = fear.current > 0.5 ? 'cower' : talking && line?.speaker === def.id && line.gesture ? line.gesture : place.pose ?? 'none';
    g.position.copy(pos);
    g.rotation.y = yaw.current;
    body.current?.setNextKinematicTranslation({ x: pos.x, y: pos.y + 0.9 * def.look.height, z: pos.z });
    promptPos.copy(pos).setY(pos.y + 1.45 * def.look.height);
    headPos.copy(pos);
    // Far-away characters skip rendering (cheap LOD).
    g.visible = near < (place.region === 'sanctum' ? 32 : 70);
  });

  return (
    <>
      <group ref={group} position={pos} rotation={[0, place.yaw, 0]}>
        <CharacterModel look={def.look} anim={anim} />
      </group>
      {!def.look.spectral && (
        <RigidBody ref={body} type="kinematicPosition" colliders={false} position={[pos.x, pos.y + 0.9 * def.look.height, pos.z]}>
          <CapsuleCollider args={[0.55 * def.look.height, 0.3]} collisionGroups={COLLISION.body} />
        </RigidBody>
      )}
    </>
  );
}

/** Mounts the characters whose placement puts them in a loaded region. */
export function NPCLayer() {
  const data = useCampaign((s) => s.data);
  const loaded = useRegion((s) => s.loaded);
  const present = useMemo(
    () =>
      NPCS.map((def) => ({ def, place: placementFor(def, data) }))
        .filter((x): x is { def: NPCDef; place: Placement } => !!x.place && loaded.includes(x.place.region)),
    [data, loaded],
  );
  return (
    <>
      {present.map(({ def, place }) => (
        // Key by placement so a character that moves (story beat) re-mounts at its new spot.
        <NPC key={`${def.id}:${def.placements.indexOf(place)}`} def={def} place={place} />
      ))}
    </>
  );
}
