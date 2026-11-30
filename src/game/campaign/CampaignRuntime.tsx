import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { campaign, useCampaign } from './campaignStore';
import { MISSIONS } from './missions';
import { activeObjectives } from './missionLogic';
import { LOCATIONS } from './locations';
import { SpellSystem } from '../spells/SpellSystem';
import { SPELL_INFO } from '../spells/commands';
import { EnemyManager } from '../enemies/EnemyManager';
import { EncounterDirector } from '../enemies/EncounterDirector';
import { worldEvents } from '../world/worldEvents';
import { useMechanisms } from '../regions/proving/mechanisms';
import { REGION_INFO, useRegion, type RegionId } from '../regions/regions';
import { playerState } from '../player/playerState';
import { playerCombatHooks } from '../combat/playerCombat';
import { useCinematic } from '../cinematics/cinematicStore';
import { bossIntro, regionArrival, vossAppears } from '../cinematics/library';
import { AudioManager } from '../audio/AudioManager';
import { Projectiles } from '../combat/projectiles';
import { npcRuntime } from '../npc/NPCLayer';
import { getGame, isGameplayActive } from '../state/gameStore';
import { isTravelling } from '../regions/travel';
import { useSettings } from '../state/settingsStore';

const W = (r: RegionId, x: number, y: number, z: number) => REGION_INFO[r].origin.clone().add(new THREE.Vector3(x, y, z));

/** Encounters a mission objective starts when you walk into its area. */
interface EncounterTrigger {
  encounter: string;
  region: RegionId;
  center: THREE.Vector3;
  radius: number;
  checkpoint?: { position: [number, number, number]; yaw: number };
  /** A cinematic that plays (once) before the fight starts. */
  intro?: () => ReturnType<typeof vossAppears>;
}

const TRIGGERS: Record<string, EncounterTrigger> = {
  'm1-street:fight': { encounter: 'enc:ny-first', region: 'newyork', center: W('newyork', 55, 0, 15), radius: 24 },
  'm3-streets:laurel': { encounter: 'enc:laurel', region: 'newyork', center: W('newyork', -55, 0, 66), radius: 22 },
  'm3-streets:alley': { encounter: 'enc:alley', region: 'newyork', center: W('newyork', 84, 0, 54.5), radius: 16 },
  'm3-streets:roof': { encounter: 'enc:roof', region: 'newyork', center: W('newyork', 93, 12, 45), radius: 11 },
  'm3-streets:diner': { encounter: 'enc:diner', region: 'newyork', center: W('newyork', -60, 0, 32.75), radius: 22 },
  'm3-behemoth:boss': { encounter: 'enc:behemoth', region: 'newyork', center: W('newyork', 0, 0, 61), radius: 22, checkpoint: { position: W('newyork', 0, 0.05, 36).toArray() as [number, number, number], yaw: Math.PI } },
  'm4-mystic:warden': { encounter: 'warden', region: 'mystic', center: W('mystic', 0, 0, -32), radius: 9, checkpoint: { position: W('mystic', 0, 0.05, -18).toArray() as [number, number, number], yaw: 0 } },
  'm4-dark:anchors': { encounter: 'enc:dark-anchor', region: 'dark', center: W('dark', 12, 18, -36), radius: 14, checkpoint: { position: W('dark', 0, 18.05, -12).toArray() as [number, number, number], yaw: 0 } },
  'm4-dark:escape': { encounter: 'enc:dark-choir', region: 'dark', center: W('dark', 0, 18, -30), radius: 40, checkpoint: { position: W('dark', 0, 18.05, -12).toArray() as [number, number, number], yaw: 0 } },
  'm5-convergence:hold': { encounter: 'enc:frac-waves', region: 'fractured', center: W('fractured', 0, 0, -8), radius: 30, checkpoint: { position: W('fractured', 0, 0.05, 5).toArray() as [number, number, number], yaw: 0 } },
  'm5-seamwright:boss': {
    encounter: 'enc:seamwright',
    region: 'fractured',
    center: W('fractured', 0, 0, -8),
    radius: 30,
    checkpoint: { position: W('fractured', 0, 0.05, 5).toArray() as [number, number, number], yaw: 0 },
    intro: () => vossAppears(W('fractured', 0, 3, -8)),
  },
};

const BOSS_EPITHETS: Record<string, string> = {
  warden: 'Guardian of the Proving Grounds',
  behemoth: 'Born in the space between worlds',
  seamwright: 'The Seamwright',
};

/** Objective-scoped behaviours: run while the objective is active, cleaned up after. */
type Script = () => (() => void) | void;

const SCRIPTS: Record<string, Script> = {
  // Wong fires harmless bolts; each one stopped by the shield counts.
  'm1-wards:drill': () => {
    let blocks = useCampaign.getState().data.missions['m1-wards']?.objectives.drill?.progress ?? 0;
    const id = window.setInterval(() => {
      if (!isGameplayActive()) return;
      const wong = npcRuntime.get('wong');
      if (!wong) return;
      const from = wong.head(new THREE.Vector3());
      from.y -= 0.25;
      const target = playerState.eye.clone();
      target.y -= 0.35;
      if (from.distanceTo(target) > 22 || from.distanceTo(target) < 2.5) return;
      wong.anim.cast = 1;
      window.setTimeout(() => (wong.anim.cast = 0), 600);
      AudioManager.release(330, from, 0.5);
      Projectiles.spawn({
        owner: 'enemy',
        source: 'wong-drill',
        pos: from,
        vel: target.sub(from).normalize().multiplyScalar(7.5),
        radius: 0.2,
        damage: 2,
        type: 'eldritch',
        color: '#ffb040',
        size: 0.4,
        life: 5,
        onImpact: (_p, _pt, _n, what) => {
          if (what === 'defense') {
            blocks++;
            campaign.emit({ type: 'puzzle', id: `drill-block-${Math.min(3, blocks)}` });
          } else if (what === 'player') getGame().toast('Too slow! Raise the shield before the bolt arrives.');
        },
      });
    }, 2700);
    return () => window.clearInterval(id);
  },
  // A paper-and-ward sentinel to knock down.
  'm1-wards:sentinel': () => {
    const off = EncounterDirector.register({ id: 'enc:sentinel', name: 'Training sentinel', region: 'sanctum', waves: [{ spawns: [{ archetype: 'construct', at: [25.5, 0, 9], yaw: -Math.PI / 2 }] }], completeText: 'The sentinel folds back into paper.' });
    window.setTimeout(() => {
      if (!EncounterDirector.current) EncounterDirector.start('enc:sentinel');
    }, 600);
    return () => {
      if (EncounterDirector.current === 'enc:sentinel') EncounterDirector.reset('sanctum');
      off();
    };
  },
  // Protect the diner: enemies head for its door; one that lingers there fails the objective.
  'm3-streets:diner': () => {
    const door = W('newyork', -61.2, 0, 32.75);
    const loiter = new Map<string, number>();
    const id = window.setInterval(() => {
      if (EncounterDirector.current !== 'enc:diner') return;
      for (const e of EnemyManager.alive('newyork')) {
        if (!e.goal) continue;
        const near = e.pos.distanceTo(door) < 2.6;
        const t = near ? (loiter.get(e.id) ?? 0) + 0.25 : 0;
        loiter.set(e.id, t);
        if (t > 2.5) {
          loiter.clear();
          campaign.emit({ type: 'protect-fail', id: 'enc:diner' });
          EncounterDirector.reset('newyork');
          return;
        }
      }
    }, 250);
    return () => window.clearInterval(id);
  },
};

function activeKeys(): Set<string> {
  const d = useCampaign.getState().data;
  const out = new Set<string>();
  for (const m of MISSIONS) {
    const st = d.missions[m.id];
    if (!st || st.status !== 'active') continue;
    for (const o of activeObjectives(m, st)) out.add(`${m.id}:${o.id}`);
  }
  return out;
}

export function musicFor(region: RegionId) {
  return REGION_INFO[region].music;
}

/**
 * Connects the world to the campaign: forwards gameplay events (casts,
 * kills, encounters, interactions, mechanisms, arrivals) as campaign
 * events, enforces spell unlocks, checks location zones, starts scripted
 * encounters, runs objective scripts, and picks music and ambience.
 */
export function CampaignRuntime() {
  const timers = useRef({ reach: 0, tick: 0, prune: 0, scripts: 0 });
  const inside = useRef(new Set<string>());
  const running = useRef(new Map<string, (() => void) | void>());
  const introsSeen = useRef(new Set<string>());
  const bossActive = useRef(false);

  useEffect(() => {
    const offs: (() => void)[] = [];
    offs.push(SpellSystem.addGlobalValidator((cmd) => (campaign.isSpellUnlocked(cmd.type) ? null : `You have not learned ${SPELL_INFO[cmd.type].name} yet`)));
    offs.push(
      SpellSystem.subscribe((e) => {
        if (e.kind === 'activate') campaign.emit({ type: 'cast', id: e.spell.type });
      }),
    );
    offs.push(
      EnemyManager.on((e) => {
        if (e.type === 'death') {
          campaign.emit({ type: 'kill', id: e.enemy.archetype });
          if (!e.enemy.boss) useCampaign.getState().xp(e.enemy.def.xp);
        }
      }),
    );
    offs.push(
      EncounterDirector.on((ev) => {
        const def = EncounterDirector.def(ev.id);
        const isBoss = !!def?.waves.some((w) => w.spawns.some((s) => s.boss));
        if (ev.type === 'complete') {
          campaign.emit({ type: 'defeat', id: ev.id });
          campaign.emit({ type: 'survive', id: ev.id });
          playerCombatHooks.checkpoint = null;
        }
        if (isBoss) {
          bossActive.current = ev.type === 'start';
          AudioManager.setMusic(ev.type === 'start' ? 'boss' : musicFor(useRegion.getState().current));
          if (ev.type === 'start') {
            const boss = EnemyManager.alive().find((x) => x.boss);
            if (boss && boss.archetype !== 'seamwright' && !introsSeen.current.has(ev.id)) {
              introsSeen.current.add(ev.id);
              useCinematic.getState().play(bossIntro(ev.id, boss.def.boss?.name ?? boss.def.name, BOSS_EPITHETS[boss.archetype] ?? 'Guardian', boss.pos, boss.def.height));
            }
          }
        }
      }),
    );
    offs.push(
      worldEvents.on((e) => {
        if (e.type === 'interact') campaign.emit({ type: 'investigate', id: e.propId });
      }),
    );
    offs.push(
      useMechanisms.subscribe((s, prev) => {
        for (const r of ['ember', 'tide', 'prism'] as const) if (s.runes[r] && !prev.runes[r]) campaign.emit({ type: 'puzzle', id: `rune-${r}` });
        if (s.seal && !prev.seal) campaign.emit({ type: 'puzzle', id: 'astral-seal' });
      }),
    );
    offs.push(
      useRegion.subscribe((s, prev) => {
        if (s.current === prev.current) return;
        const r = s.current;
        inside.current.clear();
        campaign.emit({ type: 'enter', id: r });
        if (!bossActive.current) AudioManager.setMusic(musicFor(r));
        AudioManager.setAmbience(REGION_INFO[r].music === 'city' ? 'city' : (REGION_INFO[r].music as 'sanctum'));
        // First arrival: an establishing shot (unless a story cinematic is already playing).
        const cin = useCinematic.getState();
        const arrive = regionArrival(r);
        if (arrive && !cin.current && !cin.queue.length && !(useSettings.getState().skipSeenCinematics && cin.seen.includes(arrive.id))) cin.play(arrive, { once: true });
      }),
    );
    // Starting music for wherever we are.
    const r = useRegion.getState().current;
    AudioManager.setMusic(musicFor(r));
    AudioManager.setAmbience(REGION_INFO[r].music === 'city' ? 'city' : (REGION_INFO[r].music as 'sanctum'));
    return () => {
      offs.forEach((f) => f());
      for (const cleanup of running.current.values()) cleanup?.();
      running.current.clear();
    };
  }, []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const t = timers.current;
    const region = useRegion.getState().current;
    const feet = playerState.mode === 'astral' ? playerState.body.position : playerState.position;

    // Location zones (4 Hz).
    t.reach -= dt;
    if (t.reach <= 0) {
      t.reach = 0.25;
      for (const l of LOCATIONS) {
        if (l.region !== region) continue;
        const inZone = Math.hypot(playerState.position.x - l.center[0], playerState.position.z - l.center[2]) <= l.radius && Math.abs(playerState.position.y - l.center[1]) <= (l.height ?? 2.5);
        if (inZone && !inside.current.has(l.id)) {
          inside.current.add(l.id);
          campaign.emit({ type: 'reach', id: l.id });
        } else if (!inZone) inside.current.delete(l.id);
      }
    }

    // Timed objectives (2 Hz) and unloading regions nothing needs (every 6 s).
    t.tick -= dt;
    if (t.tick <= 0) {
      t.tick = 0.5;
      campaign.tick();
    }
    t.prune -= dt;
    if (t.prune <= 0) {
      t.prune = 6;
      if (!isTravelling()) useRegion.getState().prune();
    }

    // Objective scripts and scripted encounters (4 Hz).
    t.scripts -= dt;
    if (t.scripts > 0) return;
    t.scripts = 0.25;
    const keys = activeKeys();
    for (const [k, cleanup] of running.current) {
      if (!keys.has(k)) {
        cleanup?.();
        running.current.delete(k);
      }
    }
    for (const k of keys) if (SCRIPTS[k] && !running.current.has(k)) running.current.set(k, SCRIPTS[k]());
    if (EncounterDirector.current || getGame().story || useCinematic.getState().current) return;
    for (const k of keys) {
      const tr = TRIGGERS[k];
      if (!tr || tr.region !== region || !EncounterDirector.has(tr.encounter) || EncounterDirector.isComplete(tr.encounter)) continue;
      if (Math.hypot(feet.x - tr.center.x, feet.z - tr.center.z) > tr.radius || Math.abs(feet.y - tr.center.y) > 6) continue;
      if (tr.checkpoint) playerCombatHooks.checkpoint = { region: tr.region, ...tr.checkpoint };
      if (tr.intro && !introsSeen.current.has(tr.encounter)) {
        introsSeen.current.add(tr.encounter);
        const c = tr.intro();
        c.onEnd = () => EncounterDirector.start(tr.encounter);
        useCinematic.getState().play(c);
      } else EncounterDirector.start(tr.encounter);
      break;
    }
  });

  return null;
}
