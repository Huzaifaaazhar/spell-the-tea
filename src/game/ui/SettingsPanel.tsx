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

      <h3 className="section-title">Spellcasting</h3>
      <SettingRow label="Cast spells with hand gestures" help="Turns on your webcam. Number keys 1–5 and the mouse always work too.">
        <Switch
          label="Cast spells with hand gestures"
          checked={s.gestureCasting}
          onChange={(v) => (v ? void enableGestureCasting() : disableTracking())}
        />
      </SettingRow>
      <SettingRow label="Two-hand spells" help="Off: one-hand alternatives for Shield and Crimson Bands; Mandala, Astral Projection and Rift use their keys.">
        <Switch label="Two-hand spells" checked={s.twoHandedSpells} onChange={(v) => s.set('twoHandedSpells', v)} />
      </SettingRow>
      <SettingRow label="Gesture preview" help="Show which spell you are forming without casting it (T).">
        <Switch label="Gesture preview" checked={s.gesturePreview} onChange={(v) => s.set('gesturePreview', v)} />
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
      <SettingRow label="Volume" htmlFor="vol">
        <Slider id="vol" value={s.masterVolume} min={0} max={1} step={0.01} onChange={(v) => s.set('masterVolume', v)} format={(v) => `${Math.round(v * 100)}%`} />
      </SettingRow>

      <h3 className="section-title">Developer</h3>
      <SettingRow label="Debug overlay" help="Frame time, draw calls, position and tracking timings.">
        <Switch label="Debug overlay" checked={s.debugOverlay} onChange={(v) => s.set('debugOverlay', v)} />
      </SettingRow>
    </Folio>
  );
}
