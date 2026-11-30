import { ACTION_LABELS, KEY_BINDINGS, keyLabel, type Action } from '../input/keybindings';
import { SPELL_COMMANDS, SPELL_INFO } from '../spells/commands';
import { Folio } from './Folio';
import { Kbd } from './primitives';

const MOVE_ACTIONS: Action[] = ['forward', 'back', 'left', 'right', 'jump', 'sprint', 'interact', 'pause'];

function GestureIcon({ type }: { type: (typeof SPELL_COMMANDS)[number] }) {
  const stroke = SPELL_INFO[type].color;
  const common = { fill: 'none', stroke, strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true">
      <circle cx="28" cy="28" r="26" fill="rgba(255,154,46,0.06)" stroke="rgba(216,180,106,0.35)" />
      {type === 'CAST_SHIELD' && (
        <g {...common}>
          <path d="M20 40 V24 M24 40 V18 M28 40 V16 M32 40 V18 M36 40 V26 M18 30 l4 -2" />
          <circle cx="28" cy="28" r="18" strokeDasharray="3 4" />
        </g>
      )}
      {type === 'CAST_ENERGY_BLAST' && (
        <g {...common}>
          <rect x="15" y="22" width="11" height="12" rx="4" />
          <path d="M30 28 h4 M34 22 l4 -4 M34 34 l4 4 M36 28 h8" />
        </g>
      )}
      {type === 'CAST_TELEKINESIS' && (
        <g {...common}>
          <path d="M18 38 C 20 26, 26 22, 32 22" />
          <path d="M22 40 C 26 34, 30 32, 33 25" />
          <circle cx="33" cy="23" r="3" />
        </g>
      )}
      {type === 'OPEN_PORTAL' && (
        <g {...common}>
          <circle cx="28" cy="28" r="13" strokeDasharray="60 22" />
          <path d="M40 22 l2 6 l-6 -1" />
          <circle cx="28" cy="15" r="2" fill={stroke} />
        </g>
      )}
      {type === 'CAST_CRIMSON_BANDS' && (
        <g {...common}>
          <rect x="21" y="23" width="7" height="10" rx="3" />
          <rect x="29" y="23" width="7" height="10" rx="3" />
          <path d="M18 28 h-6 M38 28 h6 M14 25 l-3 3 l3 3 M42 25 l3 3 l-3 3" />
        </g>
      )}
    </svg>
  );
}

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
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </Folio>
  );
}
