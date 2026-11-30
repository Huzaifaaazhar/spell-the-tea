import { ACTION_LABELS, KEY_BINDINGS, keyLabel, type Action } from '../input/keybindings';
import { SPELL_COMMANDS, SPELL_INFO } from '../spells/commands';
import { Folio } from './Folio';
import { Kbd } from './primitives';
import { GestureIcon } from './GestureIcon';

const MOVE_ACTIONS: Action[] = ['forward', 'back', 'left', 'right', 'jump', 'descend', 'sprint', 'interact', 'grimoire', 'gestureTest', 'pause'];

export function ControlsPanel({ onClose }: { onClose: () => void }) {
  return (
    <Folio title="Controls" intro="Keyboard and mouse move you around. Spells can be cast with gestures or keys — both work the same way." onClose={onClose} testId="controls-panel" wide>
      <h3 className="section-title">Movement</h3>
      <div className="keys-grid">
        {MOVE_ACTIONS.map((a) => (
          <div className="key-row" key={a}>
            <span>{ACTION_LABELS[a]}</span>
            <span style={{ display: 'flex', gap: 6 }}>
              {KEY_BINDINGS[a].slice(0, 2).map((k) => (
                <Kbd key={k}>{keyLabel(k)}</Kbd>
              ))}
            </span>
          </div>
        ))}
        <div className="key-row">
          <span>Look around</span>
          <Kbd>Mouse</Kbd>
        </div>
        <div className="key-row">
          <span>Release the mouse</span>
          <Kbd>Esc</Kbd>
        </div>
      </div>

      <h3 className="section-title">Spells</h3>
      <div className="gesture-list">
        {SPELL_COMMANDS.map((type) => {
          const info = SPELL_INFO[type];
          return (
            <div className="gesture-card" key={type}>
              <GestureIcon type={type} />
              <div>
                <h4>{info.name}</h4>
                <p>{info.gesture}.</p>
                <p style={{ marginTop: 6, display: 'flex', gap: 6, alignItems: 'center' }}>
                  <Kbd>{info.key}</Kbd>
                  {type === 'CAST_ENERGY_BLAST' && <Kbd>Left click</Kbd>}
                  {type === 'CAST_SHIELD' && <Kbd>Right click (hold)</Kbd>}
                  {info.sustained && <span style={{ fontSize: 12 }}>hold</span>}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </Folio>
  );
}
