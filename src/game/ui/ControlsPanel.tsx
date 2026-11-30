import { ACTION_LABELS, KEY_BINDINGS, keyLabel, type Action } from '../input/keybindings';
import { SPELL_COMMANDS, SPELL_INFO } from '../spells/commands';
import { Folio } from './Folio';
import { Kbd } from './primitives';
import { GestureIcon } from './GestureIcon';
import { useTouch } from '../input/touch';

const TOUCH_ROWS: [string, string][] = [
  ['Move (push further to sprint)', 'Drag, left side'],
  ['Look around', 'Drag, right side'],
  ['Jump', 'Tap, left side'],
  ['Glide with the cloak / rise in astral form', 'Tap, then hold, left side'],
  ['Descend in astral form', 'Long-press, left side'],
  ['Interact (when something is highlighted)', 'Tap, right side'],
  ['Energy Blast', 'Tap, right side'],
  ['Eldritch Shield', 'Press and hold, right side'],
  ['Any spell', 'Tap or hold its slot in the spell row'],
  ['Journal and map', 'Tap the objectives (top left)'],
  ['Pause', 'Two-finger tap'],
  ['Conversations', 'Tap to continue, hold to skip'],
  ['Skip a cinematic', 'Hold the screen'],
];

const MOVE_ACTIONS: Action[] = ['forward', 'back', 'left', 'right', 'jump', 'descend', 'sprint', 'interact', 'grimoire', 'gestureTest', 'pause'];

export function ControlsPanel({ onClose }: { onClose: () => void }) {
  const touch = useTouch((s) => s.active);
  const touchSection = (
    <>
      <h3 className="section-title">Touch screen</h3>
      <p className="setting-help" style={{ margin: '0 0 0.6rem' }}>
        Nothing is drawn on screen: the screen itself is the controller. Turn the phone sideways for the best view.
      </p>
      <div className="keys-grid" data-testid="touch-controls-list">
        {TOUCH_ROWS.map(([what, how]) => (
          <div className="key-row" key={what}>
            <span>{what}</span>
            <span className="touch-how">{how}</span>
          </div>
        ))}
      </div>
    </>
  );
  return (
    <Folio
      title="Controls"
      intro={touch ? 'Touch the screen to move, look and cast. Spells can also be cast with hand gestures to the front camera (one hand is enough).' : 'Keyboard and mouse move you around. Spells can be cast with gestures or keys — both work the same way.'}
      onClose={onClose}
      testId="controls-panel"
      wide
    >
      {touch && touchSection}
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

      {!touch && touchSection}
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
