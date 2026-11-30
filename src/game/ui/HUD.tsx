import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useGame } from '../state/gameStore';
import { useSettings } from '../state/settingsStore';
import { useTracking } from '../state/trackingStore';
import { useGestureStatus } from '../state/gestureStore';
import { SpellSystem } from '../spells/SpellSystem';
import { SPELL_COMMANDS, SPELL_INFO, type SpellCommandType } from '../spells/commands';
import { ROOMS } from '../../data/sanctumLayout';
import { playerState } from '../player/playerState';
import { debugStats } from '../engine/debugStats';
import { LandmarkCanvas } from './LandmarkCanvas';
import { Kbd } from './primitives';

function Crosshair() {
  const prompt = useGame((s) => s.prompt);
  return <div className={`crosshair${prompt ? ' focus' : ''}`} aria-hidden="true" />;
}

function Prompt() {
  const prompt = useGame((s) => s.prompt);
  const inspect = useGame((s) => s.inspect);
  return (
    <AnimatePresence>
      {prompt && !inspect && (
        <motion.div className="prompt" data-testid="interact-prompt" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
          <Kbd>E</Kbd>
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
  const def = ROOMS.find((r) => r.id === shown);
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
  telekinesis: 'CAST_TELEKINESIS',
  portal: 'OPEN_PORTAL',
  bands: 'CAST_CRIMSON_BANDS',
};

/** Shows the gesture being formed (with progress) and the last spell cast. */
function SpellIndicator() {
  const leading = useGestureStatus((s) => s.leading);
  const gestureCasting = useSettings((s) => s.gestureCasting);
  const [last, setLast] = useState<{ type: SpellCommandType; source: string; confidence: number; at: number } | null>(null);
  const [, tick] = useState(0);
  useEffect(
    () =>
      SpellSystem.subscribe(({ kind, spell }) => {
        if (kind === 'cast') setLast({ type: spell.type, source: spell.source, confidence: 1, at: performance.now() });
      }),
    [],
  );
  const lastRecognized = useGestureStatus((s) => s.lastRecognized);
  useEffect(() => {
    if (!last) return;
    const t = window.setTimeout(() => tick((n) => n + 1), 1600);
    return () => window.clearTimeout(t);
  }, [last]);

  const recent = last && performance.now() - last.at < 1500 ? last : null;
  let name = 'Spells ready';
  let meta = gestureCasting ? 'Make a spell gesture' : 'Keys 1–5, or turn on gestures';
  let progress = 0;
  let color = '#d8b46a';
  let state: 'idle' | 'forming' | 'cast' = 'idle';
  if (recent) {
    const info = SPELL_INFO[recent.type];
    name = info.name;
    const conf = recent.source === 'gesture' && lastRecognized ? Math.round(lastRecognized.confidence * 100) : null;
    meta = recent.source === 'gesture' ? `Cast by gesture${conf !== null ? `, ${conf}% sure` : ''}` : recent.source === 'mouse' ? 'Cast with the mouse' : 'Cast with the keyboard';
    progress = 1;
    color = info.color;
    state = 'cast';
  } else if (leading && gestureCasting) {
    const info = SPELL_INFO[SPELL_BY_GESTURE[leading.gesture]];
    name = leading.label;
    meta = `${Math.round(leading.confidence * 100)}% confidence`;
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
        <circle
          cx="32"
          cy="32"
          r={R}
          fill="none"
          stroke={color}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={C}
          strokeDashoffset={C * (1 - progress)}
          transform="rotate(-90 32 32)"
          style={{ transition: 'stroke-dashoffset 120ms linear, stroke 200ms' }}
        />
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

/** Spell slots with cooldown sweeps; updated by rAF through CSS variables. */
function Cooldowns() {
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const now = performance.now();
      SPELL_COMMANDS.forEach((type, i) => {
        const el = refs.current[i];
        if (!el) return;
        const rem = SpellSystem.cooldownRemaining(type, now) / SPELL_INFO[type].cooldownMs;
        el.style.setProperty('--cd', rem.toFixed(3));
        el.classList.toggle('active', SpellSystem.isActive(type));
      });
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="cooldowns" aria-label="Spell slots">
      {SPELL_COMMANDS.map((type, i) => (
        <div key={type} className="cooldown" ref={(el) => void (refs.current[i] = el)} title={`${SPELL_INFO[type].name} (${SPELL_INFO[type].key})`}>
          <span>{SPELL_INFO[type].key}</span>
        </div>
      ))}
    </div>
  );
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
          <div className="close-hint">
            <Kbd>E</Kbd> close
          </div>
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

export function HUD() {
  return (
    <div className="hud" data-testid="hud">
      <Crosshair />
      <Prompt />
      <RoomBanner />
      <SpellIndicator />
      <Cooldowns />
      <TrackingPreview />
      <InspectPanel />
      <Toasts />
      <DebugOverlay />
    </div>
  );
}

export { Toasts };
