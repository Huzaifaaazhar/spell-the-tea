import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { CHALLENGES, challengeById, feedbackFor, rankFor, RANK_LABELS, useTraining, type ChallengeDef, type ChallengeId } from './challenges';
import { Interactables } from '../interaction/interactables';
import { campaign, useCampaign } from '../campaign/campaignStore';
import { getGame, useGame } from '../state/gameStore';
import { playerState } from '../player/playerState';
import { Projectiles } from '../combat/projectiles';
import { worldObjects } from '../world/objects/registry';
import { SANCTUM_OBJECTS } from '../../data/sanctumObjects';
import { EnemyManager } from '../enemies/EnemyManager';
import { SpellSystem } from '../spells/SpellSystem';
import { SPELL_COMMANDS, SPELL_INFO, type SpellCommandType } from '../spells/commands';
import { PortalStore } from '../regions/portals';
import { GestureEngine } from '../gestures/GestureEngine';
import { HandTrackingService } from '../tracking/HandTrackingService';
import { useProgress } from '../state/progressStore';
import { useSettings } from '../state/settingsStore';
import { useRegion } from '../regions/regions';
import { useCombat } from '../combat/combatStore';
import { AudioManager } from '../audio/AudioManager';
import { getMaterial } from '../world/materials';
import { mandalaTexture } from '../world/textures';
import { sparkBurst } from '../vfx/emitters';

const HALL = new THREE.Vector3(21, 0, 9);
const TURRETS = [new THREE.Vector3(28.6, 1.7, 5), new THREE.Vector3(28.6, 2.1, 9), new THREE.Vector3(28.6, 1.7, 13)];
const PADS = [new THREE.Vector3(23, 0.03, 15.5), new THREE.Vector3(25.2, 0.03, 15.5), new THREE.Vector3(27.4, 0.03, 15.5)];
const DOORS = [new THREE.Vector3(19.5, 0.03, 9.5), new THREE.Vector3(24.5, 0.03, 12.5)];
const MEDAL = ['#5a4a6a', '#c07a3a', '#cfd6e0', '#ffcf4a'];

interface Live {
  def: ChallengeDef;
  t0: number;
  score: number;
  done: number;
  needed: number;
  casts: number;
  misses: number;
  step: string;
  cleanup: (() => void)[];
  // per-challenge state
  bolts: number;
  nextBolt: number;
  targets: { pos: THREE.Vector3; phase: number; alive: boolean; respawn: number }[];
  pads: boolean[];
  door: number;
  enemies: string[];
  bound: Set<string>;
  prompts: SpellCommandType[];
  promptAt: number;
  combos: Set<string>;
}

function Sigil({ def, onStart }: { def: ChallengeDef; onStart: (id: ChallengeId) => void }) {
  const disc = useRef<THREE.Mesh>(null);
  const pos = useMemo(() => new THREE.Vector3(def.at[0], 0, def.at[1]), [def]);
  const discMat = useMemo(() => new THREE.MeshBasicMaterial({ map: mandalaTexture(def.id.length % 2), color: new THREE.Color(def.color).multiplyScalar(1.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }), [def]);
  const medalMat = useMemo(() => new THREE.MeshStandardMaterial({ color: MEDAL[0], metalness: 0.8, roughness: 0.3, emissive: new THREE.Color('#000000') }), []);
  useEffect(() => () => (discMat.dispose(), medalMat.dispose()), [discMat, medalMat]);
  useEffect(
    () =>
      Interactables.add({
        id: `trial-${def.id}`,
        region: 'sanctum',
        position: pos.clone().setY(1.3),
        verb: 'Begin trial',
        label: `${def.title} — ${def.brief}`,
        physicalOnly: true,
        enabled: () => !useTraining.getState().run,
        onInteract: () => onStart(def.id),
      }),
    [def, pos, onStart],
  );
  useFrame((s, dt) => {
    if (disc.current) disc.current.rotation.z += dt * 0.6;
    const rank = useCampaign.getState().data.training[def.id]?.rank ?? 0;
    medalMat.color.set(MEDAL[rank]);
    medalMat.emissive.set(rank === 3 ? '#5a4000' : '#000000');
    discMat.opacity = useTraining.getState().run?.id === def.id ? 0.95 : 0.55 + Math.sin(s.clock.elapsedTime * 2 + def.at[0]) * 0.1;
  });
  return (
    <group position={pos}>
      <mesh material={getMaterial('surface:darkStone')} position={[0, 0.5, 0]} castShadow>
        <cylinderGeometry args={[0.22, 0.3, 1.0, 8]} />
      </mesh>
      <mesh ref={disc} material={discMat} position={[0, 1.35, 0]} rotation={[0, 0, 0]}>
        <planeGeometry args={[0.7, 0.7]} />
      </mesh>
      <mesh material={medalMat} position={[0, 1.02, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.26, 0.03, 6, 24]} />
      </mesh>
    </group>
  );
}

/**
 * Maya's training hall: seven trial sigils, each a scored challenge that
 * exercises a spell (or real gesture accuracy), with ranks and feedback.
 */
export function TrainingSystem() {
  const live = useRef<Live | null>(null);
  const targetMeshes = useRef<THREE.Mesh[]>([]);
  const turretGroup = useRef<THREE.Group>(null);
  const padMeshes = useRef<THREE.Mesh[]>([]);
  const doorMeshes = useRef<THREE.Mesh[]>([]);
  const uiTimer = useRef(0);
  const region = useRegion((s) => s.current);
  const room = useGame((s) => s.currentRoom);
  const glow = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb040').multiplyScalar(2), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }), []);
  const padMat = useMemo(() => new THREE.MeshBasicMaterial({ map: mandalaTexture(0), color: new THREE.Color('#ffd08a').multiplyScalar(1.5), transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), []);
  useEffect(() => () => (glow.dispose(), padMat.dispose()), [glow, padMat]);

  const finish = (completed: boolean) => {
    const l = live.current;
    if (!l) return;
    live.current = null;
    l.cleanup.forEach((f) => f());
    const elapsed = (performance.now() - l.t0) / 1000;
    const timeLeft = Math.max(0, Math.round(l.def.duration - elapsed));
    const score = l.def.unit === 'seconds left' ? (completed ? timeLeft : 0) : l.score;
    const rank = rankFor(l.def, score, completed || l.def.unit !== 'seconds left');
    const feedback = feedbackFor(l.def, score, rank, { accuracy: l.casts ? l.score / l.casts : undefined, misses: l.misses });
    useCampaign.getState().setTraining(l.def.id, score, rank);
    campaign.emit({ type: 'training', id: l.def.id, value: rank });
    for (const [spell, xp] of Object.entries(l.def.mastery)) useProgress.getState().award(spell as SpellCommandType, (xp as number) * (1 + rank));
    if (rank) useCampaign.getState().xp(5 * rank);
    AudioManager.stinger(rank ? (rank === 3 ? 'rank' : 'objective') : 'fail');
    useTraining.getState().set({ run: null, result: { id: l.def.id, rank, score, feedback } });
    window.setTimeout(() => {
      if (useTraining.getState().result?.id === l.def.id) useTraining.getState().set({ result: null });
    }, 7000);
  };

  const start = (id: ChallengeId) => {
    const def = challengeById(id)!;
    const missing = def.spells.find((s) => !campaign.isSpellUnlocked(s));
    if (missing) {
      getGame().toast(`This trial needs ${SPELL_INFO[missing].name}, which you have not learned yet.`);
      return;
    }
    if (def.camera && !HandTrackingService.isRunning) {
      getGame().toast('Forms of the Hand needs the camera. Turn on gesture casting in Settings or at the Mirror of Hands.');
      return;
    }
    const l: Live = { def, t0: performance.now(), score: 0, done: 0, needed: 1, casts: 0, misses: 0, step: def.brief, cleanup: [], bolts: 0, nextBolt: 1.2, targets: [], pads: [false, false, false], door: 0, enemies: [], bound: new Set(), prompts: [], promptAt: 0, combos: new Set() };
    live.current = l;
    useTraining.getState().set({ result: null });
    AudioManager.gong();

    switch (id) {
      case 'shield-hold':
        l.needed = 12;
        break;
      case 'blast-targets': {
        l.targets = [0, 1, 2].map((i) => ({ pos: new THREE.Vector3(), phase: i * 2.1, alive: true, respawn: 0 }));
        l.targets.forEach((tg, i) => {
          const off = worldObjects.register({
            id: `trial-target-${i}`,
            label: 'Training mark',
            region: 'sanctum',
            kinds: new Set(['mechanism']),
            radius: 0.45,
            mass: 0,
            body: null,
            highlight: 0,
            held: false,
            reversing: false,
            getPosition: (o) => o.copy(tg.alive ? tg.pos : new THREE.Vector3(0, -50, 0)),
            onHit: (hit) => {
              if (!tg.alive || !live.current || hit.source !== 'energy-blast') return;
              tg.alive = false;
              tg.respawn = (performance.now() - l.t0) / 1000 + 0.7;
              l.score++;
              sparkBurst(tg.pos, '#ff9a2e', 26, 4);
              AudioManager.mechanism('rune', tg.pos);
            },
          });
          l.cleanup.push(off);
        });
        l.cleanup.push(
          SpellSystem.subscribe((e) => {
            if (e.kind === 'activate' && e.spell.type === 'CAST_ENERGY_BLAST') l.casts++;
          }),
        );
        break;
      }
      case 'tk-place':
        l.needed = 3;
        // Put the stones back where they started, so every run is fair.
        for (const sid of ['train-stone-1', 'train-stone-2', 'train-stone-3']) {
          const home = SANCTUM_OBJECTS.find((o) => o.id === sid);
          const o = worldObjects.get(sid);
          if (home && o) o.teleport?.(new THREE.Vector3(home.position[0], home.position[1] + 0.3, home.position[2]), new THREE.Vector3());
        }
        break;
      case 'portal-doors': {
        l.needed = 2;
        PortalStore.all()
          .filter((p) => p.kind === 'sling')
          .forEach((p) => PortalStore.remove(p.id));
        const seen = new Set(PortalStore.all().map((p) => p.id));
        l.cleanup.push(
          PortalStore.onChange(() => {
            for (const p of PortalStore.all()) {
              if (seen.has(p.id) || p.kind !== 'sling' || p.region !== 'sanctum') continue;
              seen.add(p.id);
              const target = DOORS[l.door];
              if (target && Math.hypot(p.center.x - target.x, p.center.z - target.z) < 2.2) {
                l.door++;
                l.done = l.door;
                AudioManager.mechanism('seal', p.center);
                window.setTimeout(() => PortalStore.remove(p.id), 900);
              } else {
                getGame().toast('Open it inside the marked circle.');
                window.setTimeout(() => PortalStore.remove(p.id), 600);
              }
            }
          }),
        );
        break;
      }
      case 'bands-bind':
      case 'combo-trial': {
        const spots = id === 'bands-bind' ? [new THREE.Vector3(23, 0, 8), new THREE.Vector3(25.5, 0, 11), new THREE.Vector3(22, 0, 13.5)] : [new THREE.Vector3(24, 0, 9), new THREE.Vector3(26, 0, 13)];
        l.enemies = spots.map((p) => EnemyManager.spawn('construct', 'sanctum', p).id);
        l.needed = id === 'bands-bind' ? 3 : 3;
        l.cleanup.push(
          EnemyManager.on((ev) => {
            if (!l.enemies.includes(ev.enemy.id)) return;
            if (id === 'bands-bind' && ev.type === 'restrained' && !l.bound.has(ev.enemy.id)) {
              l.bound.add(ev.enemy.id);
              l.done = l.bound.size;
              AudioManager.mechanism('rune', ev.enemy.pos);
            }
            if (id === 'combo-trial' && ev.type === 'hit') {
              if (ev.tags?.includes('shatter')) l.combos.add('shatter');
              if (ev.tags?.includes('thrown')) l.combos.add('hurl');
              l.done = l.combos.size;
            }
            // Keep a sentinel around to practise on.
            if (ev.type === 'death' || ev.type === 'remove') {
              window.setTimeout(() => {
                if (live.current !== l) return;
                const p = spots[Math.floor(Math.random() * spots.length)];
                l.enemies.push(EnemyManager.spawn('construct', 'sanctum', p).id);
              }, 900);
            }
          }),
        );
        if (id === 'combo-trial')
          l.cleanup.push(
            SpellSystem.subscribe((e) => {
              if (e.kind === 'activate' && e.spell.type === 'CAST_ENERGY_BLAST' && e.spell.modifiers.has('aegis')) {
                l.combos.add('aegis');
                l.done = l.combos.size;
              }
            }),
          );
        l.cleanup.push(() => l.enemies.forEach((eid) => EnemyManager.remove(eid)));
        break;
      }
      case 'gesture-forms': {
        const two = useSettings.getState().twoHandedSpells;
        const pool = SPELL_COMMANDS.filter((s) => two || !['CAST_MANDALA', 'CAST_ASTRAL_PROJECTION', 'CAST_DIMENSION_RIFT'].includes(s));
        l.prompts = [...pool].sort(() => Math.random() - 0.5).slice(0, 5);
        l.needed = 5;
        l.promptAt = 0;
        GestureEngine.testMode = true;
        l.cleanup.push(() => (GestureEngine.testMode = false));
        l.cleanup.push(
          GestureEngine.onEvent((e) => {
            if (e.type !== 'complete' || live.current !== l) return;
            const want = l.prompts[l.done];
            if (!want) return;
            if (e.command === want) {
              l.score++;
              AudioManager.stinger('objective');
            } else {
              l.misses++;
              getGame().toast(`That read as ${SPELL_INFO[e.command].name}.`);
              return;
            }
            l.done++;
            l.promptAt = (performance.now() - l.t0) / 1000;
          }),
        );
        break;
      }
    }
    getGame().toast(`${def.title}: ${def.brief}`);
  };
  const startRef = useRef(start);
  startRef.current = start;
  const onStart = useMemo(() => (id: ChallengeId) => startRef.current(id), []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const l = live.current;
    const t = l ? (performance.now() - l.t0) / 1000 : 0;
    if (turretGroup.current) turretGroup.current.visible = l?.def.id === 'shield-hold';
    targetMeshes.current.forEach((m, i) => m && (m.visible = l?.def.id === 'blast-targets' && !!l.targets[i]?.alive));
    padMeshes.current.forEach((m, i) => {
      if (!m) return;
      m.visible = l?.def.id === 'tk-place';
      (m.material as THREE.MeshBasicMaterial).opacity = l?.pads[i] ? 1 : 0.45;
    });
    doorMeshes.current.forEach((m, i) => m && (m.visible = l?.def.id === 'portal-doors' && l.door === i));
    if (!l) return;

    // Leaving the hall, dying, or another region ends the trial.
    if (useRegion.getState().current !== 'sanctum' || playerState.position.distanceTo(HALL) > 16 || useCombat.getState().dead) {
      getGame().toast('Trial abandoned.');
      finish(false);
      return;
    }
    const left = l.def.duration - t;

    switch (l.def.id) {
      case 'shield-hold':
        if (l.bolts < 12 && t >= l.nextBolt) {
          l.bolts++;
          l.nextBolt += 1.55;
          const from = TURRETS[Math.floor(Math.random() * 3)].clone();
          const to = playerState.eye.clone().add(new THREE.Vector3(0, -0.3, 0));
          AudioManager.enemy('orb', from);
          Projectiles.spawn({
            owner: 'enemy',
            source: 'training',
            pos: from,
            vel: to.sub(from).normalize().multiplyScalar(9),
            radius: 0.2,
            damage: 0,
            type: 'eldritch',
            color: '#ffb040',
            size: 0.38,
            life: 4,
            onImpact: (_p, _pt, _n, what) => {
              if (what === 'defense' && live.current === l) l.score++;
            },
          });
        }
        l.step = `Bolt ${l.bolts} of 12`;
        if (l.bolts >= 12 && t > l.nextBolt + 1.5) return finish(true);
        break;
      case 'blast-targets':
        l.targets.forEach((tg, i) => {
          tg.phase += dt * (0.6 + i * 0.15);
          tg.pos.set(26.5 + Math.sin(tg.phase * 1.3) * 1.6, 1.5 + Math.sin(tg.phase * 2.1 + i) * 0.9, 9 + (i - 1) * 3.6 + Math.cos(tg.phase) * 1.2);
          if (!tg.alive && t >= tg.respawn) tg.alive = true;
          const m = targetMeshes.current[i];
          if (m) {
            m.position.copy(tg.pos);
            m.lookAt(playerState.eye);
          }
        });
        l.step = `${l.score} hits · ${l.casts ? Math.round((l.score / l.casts) * 100) : 0}% accuracy`;
        break;
      case 'tk-place': {
        const stones = ['train-stone-1', 'train-stone-2', 'train-stone-3'].map((id) => worldObjects.get(id)).filter(Boolean);
        l.pads = PADS.map((pad) =>
          stones.some((o) => {
            const p = o!.getPosition(new THREE.Vector3());
            const v = o!.body?.linvel();
            return !o!.held && Math.hypot(p.x - pad.x, p.z - pad.z) < 0.8 && p.y < 1 && (!v || Math.hypot(v.x, v.y, v.z) < 0.8);
          }),
        );
        l.done = l.pads.filter(Boolean).length;
        l.step = `${l.done} of 3 stones placed`;
        if (l.done === 3) return finish(true);
        break;
      }
      case 'portal-doors':
        l.step = l.door < 2 ? `Open a portal in circle ${l.door + 1}` : 'Done';
        if (l.door >= 2) return finish(true);
        break;
      case 'bands-bind':
        l.step = `${l.bound.size} of 3 sentinels bound`;
        if (l.bound.size >= 3) return finish(true);
        break;
      case 'combo-trial':
        l.step = ['aegis', 'shatter', 'hurl'].map((c) => `${l.combos.has(c) ? '✓' : '·'} ${c === 'aegis' ? 'Aegis Bolt' : c === 'shatter' ? 'Shatter' : 'Hurl'}`).join('   ');
        if (l.combos.size >= 3) return finish(true);
        break;
      case 'gesture-forms': {
        const want = l.prompts[l.done];
        if (!want) return finish(true);
        if (t - l.promptAt > 9) {
          // Out of time for this form: move on.
          l.done++;
          l.promptAt = t;
          l.misses++;
        }
        l.step = `Form ${l.done + 1} of 5: ${SPELL_INFO[want].name} — ${SPELL_INFO[want].gesture}`;
        break;
      }
    }
    if (left <= 0) return finish(l.def.unit !== 'seconds left');

    uiTimer.current -= dt;
    if (uiTimer.current <= 0) {
      uiTimer.current = 0.2;
      useTraining.getState().set({ run: { id: l.def.id, startedAt: l.t0, score: l.score, done: l.done, needed: l.needed, step: l.step, casts: l.casts } });
    }
  });

  useEffect(() => () => finish(false), []); // eslint-disable-line react-hooks/exhaustive-deps

  if (region !== 'sanctum') return null;
  return (
    <group visible={room === 'training' || room === 'hall'}>
      {CHALLENGES.map((c) => (
        <Sigil key={c.id} def={c} onStart={onStart} />
      ))}
      <group ref={turretGroup} visible={false}>
        {TURRETS.map((p, i) => (
          <mesh key={i} position={p} material={glow}>
            <icosahedronGeometry args={[0.22, 1]} />
          </mesh>
        ))}
      </group>
      {[0, 1, 2].map((i) => (
        <mesh key={i} ref={(m) => void (m && (targetMeshes.current[i] = m))} material={padMat} visible={false}>
          <circleGeometry args={[0.45, 32]} />
        </mesh>
      ))}
      {PADS.map((p, i) => (
        <mesh key={i} ref={(m) => void (m && (padMeshes.current[i] = m))} position={p} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
          <circleGeometry args={[0.8, 32]} />
          <meshBasicMaterial color={new THREE.Color('#ffd08a').multiplyScalar(1.5)} transparent opacity={0.5} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
        </mesh>
      ))}
      {DOORS.map((p, i) => (
        <mesh key={i} ref={(m) => void (m && (doorMeshes.current[i] = m))} position={p} rotation={[-Math.PI / 2, 0, 0]} material={glow} visible={false}>
          <ringGeometry args={[1.6, 1.8, 48]} />
        </mesh>
      ))}
    </group>
  );
}

export { RANK_LABELS };
