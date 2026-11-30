import { useEffect, useState } from 'react';
import { useSettings, type QualityLevel } from '../state/settingsStore';
import { useTracking } from '../state/trackingStore';
import { WebcamManager } from '../tracking/WebcamManager';
import { disableTracking, enableGestureCasting } from '../tracking/trackingControl';
import { Folio } from './Folio';
import { SettingRow, Slider, Switch } from './primitives';

export function SettingsPanel({ onClose }: { onClose: () => void }) {
  const s = useSettings();
  const status = useTracking((t) => t.status);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);

  useEffect(() => {
    // Device labels are only available after permission; list whatever we can.
    void WebcamManager.listDevices().then(setDevices).catch(() => setDevices([]));
  }, [status]);

  return (
    <Folio
      title="Settings"
      intro="Changes apply immediately and are saved on this device."
      onClose={onClose}
      testId="settings-panel"
      footer={
        <>
          <button className="btn quiet" onClick={() => s.reset()}>
            Restore defaults
          </button>
          <button className="btn primary" onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      <h3 className="section-title">Looking and moving</h3>
      <SettingRow label="Mouse sensitivity" htmlFor="sens">
        <Slider id="sens" value={s.mouseSensitivity} min={0.2} max={3} step={0.05} onChange={(v) => s.set('mouseSensitivity', v)} format={(v) => `${v.toFixed(2)}×`} />
      </SettingRow>
      <SettingRow label="Invert vertical look">
        <Switch label="Invert vertical look" checked={s.invertY} onChange={(v) => s.set('invertY', v)} />
      </SettingRow>
      <SettingRow label="Field of view" htmlFor="fov">
        <Slider id="fov" value={s.fov} min={60} max={100} step={1} onChange={(v) => s.set('fov', v)} format={(v) => `${v}°`} />
      </SettingRow>
      <SettingRow label="Head bob" help="A very small bounce while walking.">
        <Switch label="Head bob" checked={s.headBob} onChange={(v) => s.set('headBob', v)} />
      </SettingRow>
      <SettingRow label="Movement speed" htmlFor="move" help="Slower movement can help with motion sensitivity.">
        <Slider id="move" value={s.moveSpeed} min={0.6} max={1.3} step={0.05} onChange={(v) => s.set('moveSpeed', v)} format={(v) => `${Math.round(v * 100)}%`} />
      </SettingRow>

      <h3 className="section-title">Spellcasting</h3>
      <p className="camera-note" data-testid="camera-note">
        <strong>About the camera.</strong> Gesture casting uses your webcam to find your hands. Frames are analysed on this device and are never recorded, stored or sent anywhere; only your calibration
        settings are saved. Turn it off at any time below. Everything can be played with the keyboard and mouse.
      </p>
      <SettingRow label="Cast spells with hand gestures" help="Turns on your webcam. Number keys 1–5 and the mouse always work too.">
        <Switch
          label="Cast spells with hand gestures"
          checked={s.gestureCasting}
          onChange={(v) => (v ? void enableGestureCasting() : disableTracking())}
        />
      </SettingRow>
      <SettingRow label="Two-hand spells" help="Off: every spell uses a one-hand gesture, handy when you are holding a phone. See the grimoire for each one.">
        <Switch label="Two-hand spells" checked={s.twoHandedSpells} onChange={(v) => s.set('twoHandedSpells', v)} />
      </SettingRow>
      <SettingRow label="Gesture preview" help="Show which spell you are forming without casting it (T).">
        <Switch label="Gesture preview" checked={s.gesturePreview} onChange={(v) => s.set('gesturePreview', v)} />
      </SettingRow>
      <SettingRow label="Gesture sensitivity" htmlFor="gsens" help="Higher accepts looser gestures; lower avoids accidental casts. Per-gesture strictness is in calibration.">
        <Slider id="gsens" value={s.gestureSensitivity} min={0.7} max={1.4} step={0.05} onChange={(v) => s.set('gestureSensitivity', v)} format={(v) => (v > 1.02 ? `Forgiving ${v.toFixed(2)}` : v < 0.98 ? `Strict ${v.toFixed(2)}` : 'Balanced')} />
      </SettingRow>
      <SettingRow label="Keyboard spell controls" help="Number keys and mouse buttons cast spells. Turn off to cast with gestures only.">
        <Switch label="Keyboard spell controls" checked={s.keyboardSpells} onChange={(v) => s.set('keyboardSpells', v)} />
      </SettingRow>
      <SettingRow label="Mirror my fingers" help="In-game hands copy your tracked finger positions.">
        <Switch label="Mirror my fingers" checked={s.mirrorHands} onChange={(v) => s.set('mirrorHands', v)} />
      </SettingRow>
      <SettingRow label="Show camera preview" help="Small tracking view in the corner while playing.">
        <Switch label="Show camera preview" checked={s.showTrackingPreview} onChange={(v) => s.set('showTrackingPreview', v)} />
      </SettingRow>
      <SettingRow label="Swap left and right hands" help="Use this if your camera reports hands the wrong way round.">
        <Switch label="Swap left and right hands" checked={s.swapHandedness} onChange={(v) => s.set('swapHandedness', v)} />
      </SettingRow>
      <SettingRow label="Camera" htmlFor="camera-select">
        <select
          id="camera-select"
          className="select"
          value={s.cameraDeviceId ?? ''}
          onChange={(e) => s.set('cameraDeviceId', e.target.value || null)}
        >
          <option value="">Default camera</option>
          {devices.map((d, i) => (
            <option key={d.deviceId || i} value={d.deviceId}>
              {d.label || `Camera ${i + 1}`}
            </option>
          ))}
        </select>
      </SettingRow>

      <h3 className="section-title">Graphics</h3>
      <SettingRow label="Quality" help="Low turns off bloom, shadows and atmosphere.">
        <div className="segmented" role="group" aria-label="Graphics quality">
          {(['low', 'medium', 'high'] as QualityLevel[]).map((q) => (
            <button key={q} aria-pressed={s.quality === q} onClick={() => s.set('quality', q)}>
              {q[0].toUpperCase() + q.slice(1)}
            </button>
          ))}
        </div>
      </SettingRow>
      <SettingRow label="Camera feedback" help="Small camera kicks on big spells and impacts.">
        <Switch label="Camera feedback" checked={s.cameraShake} onChange={(v) => s.set('cameraShake', v)} />
      </SettingRow>
      <SettingRow label="Reduce visual effects" help="Fewer particles, no light shafts. Helps slower computers and motion sensitivity.">
        <Switch label="Reduce visual effects" checked={s.reduceEffects} onChange={(v) => s.set('reduceEffects', v)} />
      </SettingRow>

      <h3 className="section-title">Sound</h3>
      <SettingRow label="Master volume" htmlFor="vol">
        <Slider id="vol" value={s.masterVolume} min={0} max={1} step={0.01} onChange={(v) => s.set('masterVolume', v)} format={(v) => `${Math.round(v * 100)}%`} />
      </SettingRow>
      {(
        [
          ['musicVolume', 'Music'],
          ['sfxVolume', 'Spells and effects'],
          ['ambienceVolume', 'Ambience'],
          ['voiceVolume', 'Voices'],
        ] as const
      ).map(([k, label]) => (
        <SettingRow key={k} label={label} htmlFor={k}>
          <Slider id={k} value={s[k]} min={0} max={1} step={0.01} onChange={(v) => s.set(k, v)} format={(v) => `${Math.round(v * 100)}%`} />
        </SettingRow>
      ))}

      <h3 className="section-title">Story and text</h3>
      <SettingRow label="Story cinematics" help="Short scenes for chapters, arrivals, bosses and discoveries. Off skips them (the ending always plays).">
        <Switch label="Story cinematics" checked={s.cinematics} onChange={(v) => s.set('cinematics', v)} />
      </SettingRow>
      <SettingRow label="Skip cinematics I have seen" help="Story scenes always play the first time; this skips repeats. Any scene can be skipped by holding E.">
        <Switch label="Skip cinematics I have seen" checked={s.skipSeenCinematics} onChange={(v) => s.set('skipSeenCinematics', v)} />
      </SettingRow>
      <SettingRow label="Text size" htmlFor="tscale" help="Subtitles, objectives and dialogue.">
        <Slider id="tscale" value={s.textScale} min={0.85} max={1.4} step={0.05} onChange={(v) => s.set('textScale', v)} format={(v) => `${Math.round(v * 100)}%`} />
      </SettingRow>

      <h3 className="section-title">Developer</h3>
      <SettingRow label="Debug overlay" help="Frame time, draw calls, position and tracking timings.">
        <Switch label="Debug overlay" checked={s.debugOverlay} onChange={(v) => s.set('debugOverlay', v)} />
      </SettingRow>
    </Folio>
  );
}
