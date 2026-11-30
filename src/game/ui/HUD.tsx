import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useCampaign } from '../campaign/campaignStore';
import { missionById } from '../campaign/missions';
import { activeObjectives } from '../campaign/missionLogic';
import { useTraining, challengeById, RANK_LABELS } from '../training/challenges';
import { useRegion } from '../regions/regions';
import { getSettings } from '../state/settingsStore';
import { AnimatePresence, motion } from 'framer-motion';
import { useGame } from '../state/gameStore';
import { useSettings } from '../state/settingsStore';
import { useTracking } from '../state/trackingStore';
import { useGestureStatus } from '../state/gestureStore';
import { SpellSystem } from '../spells/SpellSystem';
import { SPELL_COMMANDS, SPELL_INFO, type SpellCommandType } from '../spells/commands';
import { ROOMS } from '../../data/sanctumLayout';
import { useCombat } from '../combat/combatStore';
import { useProgress, masteryLevel } from '../state/progressStore';
import { astralState } from '../spells/impl/AstralSpell';
import { REGION_INFO } from '../regions/regions';
import { playerState } from '../player/playerState';
import { debugStats } from '../engine/debugStats';
import { LandmarkCanvas } from './LandmarkCanvas';
import { Kbd } from './primitives';
import { touchText, useTouch } from '../input/touch';
import { InputManager } from '../input/InputManager';
import type { Action } from '../input/keybindings';

const touchMode = () => useTouch.getState().active;

function Crosshair() {
  const prompt = useGame((s) => s.prompt);
  return <div className={`crosshair${prompt ? ' focus' : ''}`} aria-hidden="true" />;
}

function Prompt() {
  const prompt = useGame((s) => s.prompt);
  const inspect = useGame((s) => s.inspect);
  const touch = useTouch((s) => s.active);
  return (
    <AnimatePresence>
      {prompt && !inspect && (
        <motion.div className="prompt" data-testid="interact-prompt" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
          {touch ? <span className="tap-hint">Tap</span> : <Kbd>E</Kbd>}
          <span>
            {prompt.verb} <strong>{prompt.label}</strong>
          </span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function RoomBanner() {
  const room = useGame((s) => s.currentRoom);
  const [shown, setShown] = useState<string | null>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      setShown(room);
    } else setShown(room);
    const t = window.setTimeout(() => setShown(null), 3200);
    return () => window.clearTimeout(t);
  }, [room]);
  const roomDef = ROOMS.find((r) => r.id === shown);
  const region = shown && shown in REGION_INFO ? REGION_INFO[shown as keyof typeof REGION_INFO] : null;
  const def = roomDef ?? (region ? { id: region.id, name: region.name, ambience: region.tagline } : undefined);
  return (
    <AnimatePresence mode="wait">
      {def && (
        <motion.div key={def.id} className="room-banner" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.6 }}>
          <h3>{def.name}</h3>
          <p>{def.ambience}</p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const SPELL_BY_GESTURE: Record<string, SpellCommandType> = {
  shield: 'CAST_SHIELD',
  blast: 'CAST_ENERGY_BLAST',
  whip: 'CAST_WHIP',
  bands: 'CAST_CRIMSON_BANDS',
  telekinesis: 'CAST_TELEKINESIS',
  portal: 'OPEN_PORTAL',
  mandala: 'CAST_MANDALA',
  astral: 'CAST_ASTRAL_PROJECTION',
  rift: 'CAST_DIMENSION_RIFT',
  time: 'CAST_TIME_REVERSAL',
};

/** Shows the gesture being formed (with progress) and the last spell cast. */
function SpellIndicator() {
  const leading = useGestureStatus((s) => s.leading);
  const lastRecognized = useGestureStatus((s) => s.lastRecognized);
  const gestureCasting = useSettings((s) => s.gestureCasting);
  const preview = useSettings((s) => s.gesturePreview);
  const [last, setLast] = useState<{ type: SpellCommandType; source: string; at: number; combo?: boolean } | null>(null);
  const [, tick] = useState(0);
  useEffect(
    () =>
      SpellSystem.subscribe(({ kind, spell }) => {
        if (kind === 'activate') setLast({ type: spell.type, source: spell.source, at: performance.now(), combo: spell.modifiers.size > 0 });
      }),
    [],
  );
  useEffect(() => {
    if (!last && !lastRecognized) return;
    const t = window.setTimeout(() => tick((n) => n + 1), 1700);
    return () => window.clearTimeout(t);
  }, [last, lastRecognized]);

  const now = performance.now();
  const recent = last && now - last.at < 1600 ? last : null;
  const previewHit = preview && lastRecognized && now - lastRecognized.at < 1600 ? lastRecognized : null;
  let name = 'Spells ready';
  const touch = useTouch((s) => s.active);
  let meta = gestureCasting ? 'Make a spell gesture' : touch ? 'Tap a spell below, or turn on gestures' : 'Keys 1–0, or turn on gestures';
  let progress = 0;
  let color = '#d8b46a';
  let state: 'idle' | 'forming' | 'cast' = 'idle';
  if (previewHit) {
    const info = SPELL_INFO[SPELL_BY_GESTURE[previewHit.gesture]];
    name = info.name;
    meta = `Recognised, ${Math.round(previewHit.confidence * 100)}% sure (preview: not cast)`;
    progress = 1;
    color = info.color;
    state = 'cast';
  } else if (recent) {
    const info = SPELL_INFO[recent.type];
    name = recent.combo && recent.type === 'CAST_ENERGY_BLAST' ? 'Aegis Bolt' : info.name;
    const conf = recent.source === 'gesture' && lastRecognized ? Math.round(lastRecognized.confidence * 100) : null;
    meta = recent.source === 'gesture' ? `Cast by gesture${conf !== null ? `, ${conf}% sure` : ''}` : touch ? 'Cast by touch' : recent.source === 'mouse' ? 'Cast with the mouse' : 'Cast with the keyboard';
    progress = 1;
    color = info.color;
    state = 'cast';
  } else if (leading && (gestureCasting || preview)) {
    const info = SPELL_INFO[SPELL_BY_GESTURE[leading.gesture]];
    name = info.name;
    meta = leading.phase === 'sustaining' ? 'Holding' : `${Math.round(leading.confidence * 100)}% confidence`;
    progress = leading.progress;
    color = info.color;
    state = 'forming';
  }
  const R = 26;
  const C = 2 * Math.PI * R;
  return (
    <div className={`spell-indicator${state === 'idle' ? ' idle' : ''}`} data-testid="spell-indicator" data-state={state}>
      <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r={R} fill="none" stroke="rgba(243,231,207,0.14)" strokeWidth="4" />
        <circle cx="32" cy="32" r={R} fill="none" stroke={color} strokeWidth="4" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - progress)} transform="rotate(-90 32 32)" style={{ transition: 'stroke-dashoffset 120ms linear, stroke 200ms' }} />
        <circle cx="32" cy="32" r="9" fill="none" stroke={color} strokeWidth="1.5" opacity={state === 'idle' ? 0.4 : 1} />
        <circle cx="32" cy="32" r="3" fill={color} opacity={state === 'idle' ? 0.4 : 1} />
      </svg>
      <div>
        <div className="name">{name}</div>
        <div className="meta">{meta}</div>
      </div>
    </div>
  );
}

/** Ten spell slots with cooldown sweeps and mastery pips; fades out while exploring. */
function SpellBar() {
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const bar = useRef<HTMLDivElement>(null);
  const xp = useProgress((s) => s.xp);
  const unlocked = useCampaign((s) => s.data.unlockedSpells);
  const free = useCampaign((s) => s.freePlay);
  const lastActivity = useRef(performance.now());
  useEffect(() => {
    const off = SpellSystem.subscribe(() => (lastActivity.current = performance.now()));
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const now = performance.now();
      const fighting = useCombat.getState().enemiesAlive > 0;
      const anyCooling = SPELL_COMMANDS.some((t) => SpellSystem.cooldownRemaining(t, now) > 0 || SpellSystem.isActive(t));
      if (fighting || anyCooling) lastActivity.current = now;
      if (bar.current) bar.current.style.opacity = now - lastActivity.current < 5000 ? '1' : '0.18';
      SPELL_COMMANDS.forEach((type, i) => {
        const el = refs.current[i];
        if (!el) return;
        el.style.setProperty('--cd', SpellSystem.cooldownFraction(type, now).toFixed(3));
        el.classList.toggle('active', SpellSystem.isActive(type));
      });
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      off();
    };
  }, []);
  return (
    <div className="cooldowns" ref={bar} aria-label="Spell slots" data-testid="spell-bar">
      {SPELL_COMMANDS.map((type, i) => {
        const lvl = masteryLevel(xp[type] ?? 0);
        return (
          <div
            key={type}
            className={`cooldown${free || unlocked.includes(type) ? '' : ' locked'}`}
            ref={(el) => void (refs.current[i] = el)}
            title={`${SPELL_INFO[type].name} (${SPELL_INFO[type].key}) — mastery ${lvl}`}
            data-testid={`spell-slot-${i + 1}`}
            // Touch: tap casts, holding sustains (shield, telekinesis, mandala).
            onPointerDown={(e) => {
              if (e.pointerType !== 'touch') return;
              e.preventDefault();
              lastActivity.current = performance.now();
              InputManager.pressVirtual(`spell${i + 1}` as Action);
            }}
            onPointerUp={(e) => e.pointerType === 'touch' && InputManager.releaseVirtual(`spell${i + 1}` as Action)}
            onPointerCancel={() => InputManager.releaseVirtual(`spell${i + 1}` as Action)}
            onPointerLeave={(e) => e.pointerType === 'touch' && InputManager.releaseVirtual(`spell${i + 1}` as Action)}
          >
            <span>{SPELL_INFO[type].key}</span>
            <i className="pips" style={{ ['--lvl' as string]: lvl }} />
          </div>
        );
      })}
    </div>
  );
}

function HealthRing() {
  const hp = useCombat((s) => s.hp);
  const max = useCombat((s) => s.maxHp);
  const dead = useCombat((s) => s.dead);
  const k = hp / max;
  if (k >= 0.999 && !dead) return null;
  const R = 20;
  const C = 2 * Math.PI * R;
  return (
    <div className="health" data-testid="health" aria-label={`Health ${Math.round(hp)} of ${max}`}>
      <svg width="52" height="52" viewBox="0 0 52 52" aria-hidden="true">
        <circle cx="26" cy="26" r={R} fill="rgba(15,11,36,0.6)" stroke="rgba(243,231,207,0.15)" strokeWidth="4" />
        <circle cx="26" cy="26" r={R} fill="none" stroke={k < 0.3 ? '#ff5a6e' : '#ffb36b'} strokeWidth="4" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - k)} transform="rotate(-90 26 26)" />
      </svg>
      <span>{Math.ceil(hp)}</span>
    </div>
  );
}

function BossBar() {
  const boss = useCombat((s) => s.boss);
  if (!boss) return null;
  return (
    <div className="boss-bar" data-testid="boss-bar">
      <div className="boss-name">
        {boss.name}
        <small>{boss.shielded ? 'Shield raised' : 'Shield down: strike!'}</small>
      </div>
      <div className="boss-track">
        <i style={{ width: `${(boss.hp / boss.maxHp) * 100}%` }} />
      </div>
    </div>
  );
}

function EncounterLine() {
  const enc = useCombat((s) => s.encounter);
  const alive = useCombat((s) => s.enemiesAlive);
  if (!enc) return null;
  return (
    <div className="encounter" data-testid="encounter">
      {enc}
      {alive > 0 && <small>{alive} remaining</small>}
    </div>
  );
}

function Notices() {
  const notices = useCombat((s) => s.notices);
  return (
    <div className="notices" aria-live="polite">
      <AnimatePresence>
        {notices.map((n) => (
          <motion.div key={n.id} className={`notice ${n.kind}`} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} data-testid={`notice-${n.kind}`}>
            <strong>{n.title}</strong>
            {n.body && <span>{n.body}</span>}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

function AstralIndicator() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const el = ref.current;
      if (!el) return;
      const astral = playerState.mode === 'astral';
      el.style.display = astral ? 'block' : 'none';
      if (!astral) return;
      const left = Math.max(0, (astralState.until - performance.now()) / 1000);
      const d = Math.hypot(playerState.position.x - playerState.body.position.x, playerState.position.z - playerState.body.position.z);
      el.textContent = `Astral form: ${Math.ceil(left)}s left, tether ${Math.round((d / playerState.tether) * 100)}%`;
      el.classList.toggle('taut', d > playerState.tether * 0.85);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <div className="astral-indicator" ref={ref} data-testid="astral-indicator" style={{ display: 'none' }} />;
}

function PreviewChip() {
  const preview = useSettings((s) => s.gesturePreview);
  if (!preview) return null;
  return <div className="preview-chip">Gesture preview: spells are recognised but not cast (press T to stop)</div>;
}

function TrackingPreview() {
  const show = useSettings((s) => s.showTrackingPreview);
  const status = useTracking((s) => s.status);
  const hands = useTracking((s) => s.handCount);
  const setOverlay = useGame((s) => s.setOverlay);
  if (!show || status !== 'running') return null;
  return (
    <button className="tracking-preview" onClick={() => setOverlay('calibration')} aria-label="Open gesture calibration" data-testid="tracking-preview">
      <LandmarkCanvas width={368} height={276} showLabels={false} dimVideo={0.35} />
      <div className="tp-meta">
        <span>
          <span className={`tp-dot${hands ? '' : ' off'}`} />
          {hands ? `${hands} hand${hands > 1 ? 's' : ''}` : 'No hands'}
        </span>
        <span>Expand</span>
      </div>
    </button>
  );
}

function Toasts() {
  const toasts = useGame((s) => s.toasts);
  return (
    <div className="toasts" aria-live="polite">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div key={t.id} className="toast" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            {t.text}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

function InspectPanel() {
  const inspect = useGame((s) => s.inspect);
  return (
    <AnimatePresence>
      {inspect && (
        <motion.aside className="inspect" data-testid="inspect-panel" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }} transition={{ duration: 0.3 }}>
          {inspect.kicker && <p className="kicker">{inspect.kicker}</p>}
          <h3>{inspect.title}</h3>
          <p>{inspect.body}</p>
          <div className="close-hint">{touchMode() ? 'Tap to close' : <><Kbd>E</Kbd> close</>}</div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}

function DebugOverlay() {
  const on = useSettings((s) => s.debugOverlay);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!on) return;
    const id = window.setInterval(() => {
      const tr = useTracking.getState();
      const p = playerState.position;
      if (ref.current)
        ref.current.textContent = [
          `frame ${debugStats.frameTime.toFixed(1)} ms (${Math.round(1000 / debugStats.frameTime)} fps)`,
          `draw calls ${debugStats.calls}, triangles ${(debugStats.triangles / 1000).toFixed(0)}k`,
          `pos ${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}  grounded ${playerState.grounded}`,
          `room ${useGame.getState().currentRoom}`,
          `tracking ${tr.status} ${tr.fps} fps, ${tr.inferenceMs} ms, ${tr.runtime ?? '-'} ${tr.delegate ?? ''}`,
        ].join('\n');
    }, 250);
    return () => window.clearInterval(id);
  }, [on]);
  if (!on) return null;
  return <div className="debug-overlay" ref={ref} data-testid="debug-overlay" />;
}

/** The tracked mission's current objectives (top left). Dims when nothing changes. */
function ObjectiveTracker() {
  const data = useCampaign((s) => s.data);
  const def = data.tracked ? missionById(data.tracked) : null;
  const st = def ? data.missions[def.id] : null;
  const objs = def && st ? activeObjectives(def, st).slice(0, 3) : [];
  const sig = objs.map((o) => `${o.id}:${st?.objectives[o.id]?.progress}`).join('|') + (def?.id ?? '');
  const [fresh, setFresh] = useState(true);
  useEffect(() => {
    setFresh(true);
    const t = window.setTimeout(() => setFresh(false), 9000);
    return () => window.clearTimeout(t);
  }, [sig]);
  const touch = useTouch((s) => s.active);
  if (!def || !st || !objs.length) return null;
  return (
    <div
      className={`objectives${fresh ? ' fresh' : ''}`}
      data-testid="objectives"
      // Touch: tapping the objectives opens the journal (no separate button).
      onPointerDown={(e) => {
        if (e.pointerType !== 'touch') return;
        e.preventDefault();
        useGame.getState().openCodex('journal');
      }}
    >
      <p className="objectives-title">{def.title}</p>
      <ul>
        {objs.map((o) => {
          const os = st.objectives[o.id];
          return (
            <li key={o.id} className={o.optional ? 'optional' : ''} data-testid={`objective-${o.id}`}>
              {o.text}
              {o.count && o.count > 1 ? <span className="count"> {os?.progress ?? 0}/{o.count}</span> : null}
            </li>
          );
        })}
      </ul>
      {fresh && objs[0].hint && <p className="objectives-hint">{touch ? touchText(objs[0].hint) : objs[0].hint}</p>}
      {touch ? (
        <p className="objectives-keys">Tap here for the journal and map</p>
      ) : (
        <p className="objectives-keys">
          <Kbd>J</Kbd> journal <Kbd>M</Kbd> map
        </p>
      )}
    </div>
  );
}

const tmpDir = new THREE.Vector3();
/** A small waypoint for the nearest marked objective in this region (screen-space, clamped to the edges). */
function ObjectiveMarker() {
  const el = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let raf = 0;
    const cam = new THREE.PerspectiveCamera();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const node = el.current;
      if (!node) return;
      const data = useCampaign.getState().data;
      const def = data.tracked ? missionById(data.tracked) : null;
      const st = def ? data.missions[def.id] : null;
      const region = useRegion.getState().current;
      const target = def && st ? activeObjectives(def, st).find((o) => o.marker && o.marker.region === region && !o.optional) : null;
      if (!target?.marker) {
        node.style.opacity = '0';
        return;
      }
      const p = tmpDir.set(...target.marker.position);
      const dist = p.distanceTo(playerState.eye);
      if (dist < 2.5) {
        node.style.opacity = '0';
        return;
      }
      cam.fov = getSettings().fov;
      cam.aspect = window.innerWidth / window.innerHeight;
      cam.position.copy(playerState.eye);
      cam.rotation.set(playerState.pitch, playerState.yaw, 0, 'YXZ');
      cam.updateMatrixWorld();
      cam.updateProjectionMatrix();
      const v = p.clone().project(cam);
      const behind = v.z > 1;
      let x = behind ? -v.x : v.x;
      let y = behind ? -v.y : v.y;
      const edge = 0.88;
      const off = Math.abs(x) > edge || Math.abs(y) > edge || behind;
      if (off) {
        const k = edge / Math.max(Math.abs(x), Math.abs(y), 1e-3);
        x *= k;
        y *= k;
      }
      node.style.opacity = '1';
      node.style.transform = `translate(${((x + 1) / 2) * window.innerWidth}px, ${((1 - y) / 2) * window.innerHeight}px)`;
      node.classList.toggle('edge', off);
      if (label.current) label.current.textContent = `${Math.round(dist)} m`;
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="waypoint" ref={el} aria-hidden="true">
      <i />
      <span ref={label} />
    </div>
  );
}

/** Training trial progress and results. */
function TrainingPanel() {
  const run = useTraining((s) => s.run);
  const result = useTraining((s) => s.result);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!run) return;
    const id = window.setInterval(() => tick((n) => n + 1), 250);
    return () => window.clearInterval(id);
  }, [run]);
  const def = run ? challengeById(run.id) : result ? challengeById(result.id) : null;
  if (!def) return null;
  if (run) {
    const left = Math.max(0, def.duration - (performance.now() - run.startedAt) / 1000);
    return (
      <div className="training-panel" data-testid="training-panel">
        <p className="training-title">{def.title}</p>
        <p className="training-step">{run.step}</p>
        <div className="training-time">
          <i style={{ width: `${(left / def.duration) * 100}%` }} />
        </div>
        <p className="training-score">
          {def.unit === 'seconds left' ? `${run.done}/${run.needed}` : `${run.score} ${def.unit}`} · {Math.ceil(left)} s
        </p>
      </div>
    );
  }
  return (
    <div className={`training-result r${result!.rank}`} data-testid="training-result">
      <p className="training-title">{def.title}</p>
      <h3>{RANK_LABELS[result!.rank]}</h3>
      <p>
        {def.unit === 'seconds left' ? (result!.rank ? `Finished with ${result!.score} s to spare` : 'Not finished in time') : `${result!.score} ${def.unit}`}
      </p>
      <p className="training-feedback">{result!.feedback}</p>
    </div>
  );
}

export function HUD() {
  return (
    <div className="hud" data-testid="hud">
      <Crosshair />
      <ObjectiveTracker />
      <ObjectiveMarker />
      <TrainingPanel />
      <Prompt />
      <RoomBanner />
      <SpellIndicator />
      <SpellBar />
      <HealthRing />
      <BossBar />
      <EncounterLine />
      <Notices />
      <AstralIndicator />
      <PreviewChip />
      <TrackingPreview />
      <InspectPanel />
      <Toasts />
      <DebugOverlay />
    </div>
  );
}

export { Toasts };
