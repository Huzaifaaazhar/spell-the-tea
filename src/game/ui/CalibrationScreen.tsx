import { SPELL_INFO } from '../spells/commands';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTracking } from '../state/trackingStore';
import { useGestureStatus } from '../state/gestureStore';
import { useSettings } from '../state/settingsStore';
import { getGame } from '../state/gameStore';
import { GestureEngine } from '../gestures/GestureEngine';
import { DEFAULT_PROFILE, deriveProfile, thresholdFor, type PoseSampleSet } from '../gestures/calibration';
import { GESTURE_DEFINITIONS } from '../gestures/definitions';
import { POSE_LABELS } from '../gestures/poseClassifier';
import type { GestureId } from '../gestures/types';
import { disableTracking, enableGestureCasting } from '../tracking/trackingControl';
import { LandmarkCanvas } from './LandmarkCanvas';
import { Folio } from './Folio';
import { Switch } from './primitives';

type CaptureTarget = 'open' | 'fist' | 'pinch';
const CAPTURE_INFO: Record<CaptureTarget, { label: string; instruction: string }> = {
  open: { label: 'Open hand', instruction: 'Hold one hand up, fingers spread, palm toward the camera.' },
  fist: { label: 'Fist', instruction: 'Close that hand into a firm fist.' },
  pinch: { label: 'Pinch', instruction: 'Touch the tips of your thumb and index finger together.' },
};
const COUNTDOWN_MS = 2400;
const RECORD_MS = 1500;

function CameraState() {
  const status = useTracking((s) => s.status);
  const message = useTracking((s) => s.message);
  if (status === 'running') return null;
  const common = 'calib-empty';
  if (status === 'off')
    return (
      <div className={common}>
        <div>
          <h3>Your camera is off</h3>
          <p>Turn it on to cast spells with your hands and practise here. Video stays on this device and is never uploaded.</p>
          <button className="btn primary" data-testid="calib-enable-camera" onClick={() => void enableGestureCasting()}>
            Turn on camera
          </button>
        </div>
      </div>
    );
  if (status === 'requesting-camera' || status === 'loading-model')
    return (
      <div className={common}>
        <div>
          <h3>{status === 'requesting-camera' ? 'Waiting for camera permission' : 'Loading hand tracking'}</h3>
          <p>{status === 'requesting-camera' ? 'Allow camera access in the browser prompt.' : 'This takes a few seconds the first time.'}</p>
        </div>
      </div>
    );
  return (
    <div className={`${common} error`} data-testid="calib-camera-error">
      <div>
        <h3>{status === 'denied' ? 'Camera access is blocked' : status === 'unavailable' ? 'No camera found' : status === 'in-use' ? 'Camera is busy' : 'Camera could not start'}</h3>
        <p>{message}</p>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => void enableGestureCasting()}>
            Try again
          </button>
        </div>
        <p style={{ marginTop: 12 }}>You can keep playing: number keys 1–5 cast every spell.</p>
      </div>
    </div>
  );
}

function StageChips() {
  const s = useTracking();
  if (s.status !== 'running') return null;
  return (
    <div className="calib-hud">
      <span className="calib-chip">
        {s.fps} fps, {s.inferenceMs} ms per frame ({s.runtime === 'worker' ? 'background thread' : 'main thread'}, {s.delegate})
      </span>
      {s.tooDark && <span className="calib-chip warn">Your room looks dark. Add light in front of you.</span>}
      {s.nearEdge && <span className="calib-chip warn">Move your hand toward the centre of the frame.</span>}
      {s.handCount === 0 && <span className="calib-chip warn">No hands in view</span>}
    </div>
  );
}

function HandReadout() {
  const g = useGestureStatus();
  const hands = [
    { name: 'Left hand', pose: g.leftPose, conf: g.leftConfidence, visible: useTracking((s) => s.leftVisible) },
    { name: 'Right hand', pose: g.rightPose, conf: g.rightConfidence, visible: useTracking((s) => s.rightVisible) },
  ];
  return (
    <div className="hand-readout">
      {hands.map((h) => (
        <div className="hand-card" key={h.name} data-testid={`readout-${h.name.split(' ')[0].toLowerCase()}`}>
          <div className="hand-name">{h.name}{h.visible ? '' : ' (not in view)'}</div>
          <div className="hand-pose">{h.visible ? POSE_LABELS[h.pose] : '—'}</div>
          <div className="bar teal">
            <i style={{ width: `${Math.round((h.visible ? h.conf : 0) * 100)}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function CalibrationScreen({ onClose }: { onClose: () => void }) {
  const status = useTracking((s) => s.status);
  const progressMap = useGestureStatus((s) => s.gestures);
  const twoHanded = useSettings((s) => s.twoHandedSpells);
  const [, bump] = useState(0);
  const setThreshold = (id: string, v: number) => {
    const p = { ...GestureEngine.profile, thresholds: { ...GestureEngine.profile.thresholds, [id]: v } };
    void GestureEngine.setProfile(p);
    bump((n) => n + 1);
  };
  const gestureCasting = useSettings((s) => s.gestureCasting);
  const [samples, setSamples] = useState<PoseSampleSet>({ open: [], fist: [], pinch: [], openFacing: [] });
  const [capture, setCapture] = useState<{ target: CaptureTarget; phase: 'countdown' | 'recording'; until: number } | null>(null);
  const [captureNote, setCaptureNote] = useState<string | null>(null);
  const [results, setResults] = useState<Partial<Record<GestureId, { count: number; best: number }>>>({});
  const [flash, setFlash] = useState<GestureId | null>(null);
  const [log, setLog] = useState<{ id: number; label: string; confidence: number }[]>([]);
  const [calibratedAt, setCalibratedAt] = useState<number | null>(GestureEngine.profile.calibratedAt);
  const recording = useRef<{ target: CaptureTarget; buf: PoseSampleSet } | null>(null);
  const [, force] = useState(0);

  // Recognise but never cast while calibrating.
  useEffect(() => {
    GestureEngine.testMode = true;
    return () => {
      GestureEngine.testMode = false;
    };
  }, []);

  // Count completed gestures for the test step.
  useEffect(
    () =>
      GestureEngine.onEvent((e) => {
        if (e.type !== 'complete') return;
        setResults((r) => {
          const cur = r[e.gesture] ?? { count: 0, best: 0 };
          return { ...r, [e.gesture]: { count: cur.count + 1, best: Math.max(cur.best, e.confidence) } };
        });
        setFlash(e.gesture);
        const label = GESTURE_DEFINITIONS.find((d) => d.id === e.gesture)?.label ?? e.gesture;
        setLog((l) => [{ id: performance.now(), label, confidence: e.confidence }, ...l].slice(0, 5));
        window.setTimeout(() => setFlash((f) => (f === e.gesture ? null : f)), 700);
      }),
    [],
  );

  // Collect samples while recording.
  useEffect(
    () =>
      GestureEngine.onSnapshot((snap) => {
        const rec = recording.current;
        if (!rec) return;
        for (const h of Object.values(snap.hands)) {
          if (!h || !h.live) continue;
          const f = h.features;
          const meanCurl = (f.curl[1] + f.curl[2] + f.curl[3] + f.curl[4]) / 4;
          if (rec.target === 'open') {
            rec.buf.open.push(meanCurl);
            rec.buf.openFacing.push(f.palmFacing);
          } else if (rec.target === 'fist') rec.buf.fist.push(meanCurl);
          else rec.buf.pinch.push(f.pinch);
        }
      }),
    [],
  );

  // Countdown → record → finish timeline.
  useEffect(() => {
    if (!capture) return;
    const tick = window.setInterval(() => force((n) => n + 1), 100);
    const delay = Math.max(0, capture.until - performance.now());
    const t = window.setTimeout(() => {
      if (capture.phase === 'countdown') {
        recording.current = { target: capture.target, buf: { open: [], fist: [], pinch: [], openFacing: [] } };
        setCapture({ target: capture.target, phase: 'recording', until: performance.now() + RECORD_MS });
      } else {
        const rec = recording.current;
        recording.current = null;
        setCapture(null);
        if (!rec) return;
        const got = rec.target === 'pinch' ? rec.buf.pinch.length : rec.target === 'open' ? rec.buf.open.length : rec.buf.fist.length;
        if (got < 8) {
          setCaptureNote(`No hand was seen clearly. Keep your hand inside the frame and record “${CAPTURE_INFO[rec.target].label}” again.`);
          return;
        }
        setCaptureNote(null);
        setSamples((s) => ({
          ...s,
          ...(rec.target === 'open' ? { open: rec.buf.open, openFacing: rec.buf.openFacing } : {}),
          ...(rec.target === 'fist' ? { fist: rec.buf.fist } : {}),
          ...(rec.target === 'pinch' ? { pinch: rec.buf.pinch } : {}),
        }));
      }
    }, delay);
    return () => {
      window.clearTimeout(t);
      window.clearInterval(tick);
    };
  }, [capture]);

  const startCapture = useCallback((target: CaptureTarget) => {
    setCaptureNote(null);
    setCapture({ target, phase: 'countdown', until: performance.now() + COUNTDOWN_MS });
  }, []);

  const saveCalibration = async () => {
    const p = deriveProfile(samples, GestureEngine.profile);
    await GestureEngine.setProfile(p);
    setCalibratedAt(p.calibratedAt);
    getGame().toast('Calibration saved. Gestures now use your hand shapes.');
  };
  const resetCalibration = async () => {
    await GestureEngine.setProfile({ ...DEFAULT_PROFILE });
    setSamples({ open: [], fist: [], pinch: [], openFacing: [] });
    setCalibratedAt(null);
    getGame().toast('Calibration reset to defaults.');
  };

  const running = status === 'running';
  const haveAll = samples.open.length > 0 && samples.fist.length > 0;
  const remaining = capture ? Math.max(0, Math.ceil((capture.until - performance.now()) / 1000)) : 0;

  return (
    <Folio
      wide
      title="Gesture calibration"
      intro="See your hands tracked, teach the game your hand shapes, then practise each spell gesture. Nothing is cast while this screen is open."
      onClose={onClose}
      testId="calibration-screen"
      footer={
        <>
          {running && (
            <button className="btn danger" data-testid="calib-disable-camera" onClick={() => disableTracking()}>
              Turn off camera
            </button>
          )}
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, marginRight: 'auto', flexWrap: 'wrap' }}>
            <Switch label="Use gestures to cast spells" checked={gestureCasting} onChange={(v) => (v ? void enableGestureCasting() : disableTracking())} />
            Use gestures to cast spells
            <Switch label="Two-hand spells" checked={twoHanded} onChange={(v) => useSettings.getState().set('twoHandedSpells', v)} />
            Two-hand spells
          </span>
          <button className="btn primary" onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      <div className="calib">
        <div>
          <div className="calib-stage">
            <LandmarkCanvas width={960} height={720} />
            <CameraState />
            <StageChips />
          </div>
          <HandReadout />
        </div>

        <div className="steps">
          <section className="step">
            <h3>Turn on your camera</h3>
            <p>
              {running
                ? 'Tracking is running. Keep both hands visible, about an arm’s length from the camera, with light in front of you.'
                : 'The camera starts only when you ask. You can turn it off at any time.'}
            </p>
            {!running && status !== 'requesting-camera' && status !== 'loading-model' && (
              <button className="btn" onClick={() => void enableGestureCasting()}>
                Turn on camera
              </button>
            )}
          </section>

          <section className="step">
            <h3>Teach it your hand shapes</h3>
            <p>
              Record each shape for a moment. {calibratedAt ? `Last saved ${new Date(calibratedAt).toLocaleDateString()}.` : 'Using default thresholds.'}
            </p>
            <div className="capture-grid">
              {(Object.keys(CAPTURE_INFO) as CaptureTarget[]).map((t) => {
                const n = t === 'open' ? samples.open.length : t === 'fist' ? samples.fist.length : samples.pinch.length;
                const isActive = capture?.target === t;
                return (
                  <button
                    key={t}
                    className={`capture${n ? ' done' : ''}${isActive ? ' recording' : ''}`}
                    disabled={!running || !!capture}
                    onClick={() => startCapture(t)}
                    data-testid={`capture-${t}`}
                  >
                    <strong>{CAPTURE_INFO[t].label}</strong>
                    <small>
                      {isActive
                        ? capture.phase === 'countdown'
                          ? `Get ready… ${remaining}`
                          : 'Hold still…'
                        : n
                          ? `${n} samples`
                          : 'Record'}
                    </small>
                  </button>
                );
              })}
            </div>
            <p style={{ marginTop: 8 }}>{capture ? CAPTURE_INFO[capture.target].instruction : captureNote ?? ''}</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn small primary" disabled={!haveAll} onClick={() => void saveCalibration()} data-testid="calib-save">
                Save calibration
              </button>
              <button className="btn small quiet" onClick={() => void resetCalibration()}>
                Reset to defaults
              </button>
            </div>
          </section>

          <section className="step">
            <h3>Practise each spell</h3>
            <p>Perform a gesture and watch it light up. If one is unreliable, record your hand shapes again or try it slower.</p>
            <div className="test-list">
              {GESTURE_DEFINITIONS.map((d) => {
                const r = results[d.id];
                const g = progressMap[d.id];
                const isLeading = !!g && (g.phase === 'tracking' || g.phase === 'sustaining') && g.progress > 0.05;
                const th = thresholdFor(GestureEngine.profile, d.id);
                const oneHand = d.hands === 2 && !twoHanded ? SPELL_INFO[d.command].oneHandGesture : undefined;
                return (
                  <div key={d.id} className={`test-item${isLeading ? ' leading' : ''}${flash === d.id ? ' flash' : ''}`} data-testid={`test-${d.id}`}>
                    <h4>
                      {d.label}
                      {d.hands === 2 && twoHanded ? ' (both hands)' : ''}
                    </h4>
                    <span className="score">{r ? `${r.count}× recognised, best ${Math.round(r.best * 100)}%` : 'Not yet'}</span>
                    <p>{oneHand ?? d.instruction}.</p>
                    <div className="bar">
                      <i style={{ width: `${Math.round((isLeading ? g!.progress : 0) * 100)}%` }} />
                    </div>
                    <label className="sensitivity">
                      <span>Strictness</span>
                      <input
                        type="range"
                        min={0.3}
                        max={0.9}
                        step={0.05}
                        value={th}
                        style={{ ['--fill' as string]: `${((th - 0.3) / 0.6) * 100}%` }}
                        onChange={(e) => setThreshold(d.id, Number(e.target.value))}
                        aria-label={`${d.label} strictness`}
                      />
                      <span className="setting-value">{Math.round(th * 100)}%</span>
                    </label>
                    {r && (
                      <button
                        className="btn small quiet"
                        style={{ gridColumn: '1 / -1', justifySelf: 'start' }}
                        onClick={() => setResults((x) => ({ ...x, [d.id]: undefined }))}
                      >
                        Try again
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            {log.length > 0 && (
              <p style={{ marginTop: 10 }} data-testid="calib-log">
                Recent: {log.map((l) => `${l.label} ${Math.round(l.confidence * 100)}%`).join(', ')}
              </p>
            )}
          </section>
        </div>
      </div>
    </Folio>
  );
}
