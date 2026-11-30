import type { ReactNode } from 'react';
import { AudioManager } from '../audio/AudioManager';

export function RuneGlyph({ size = 22 }: { size?: number }) {
  return (
    <svg className="glyph" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9.5" fill="none" stroke="var(--amber)" strokeWidth="1.4" />
      <circle cx="12" cy="12" r="5" fill="none" stroke="var(--amber)" strokeWidth="1.1" />
      <path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4" stroke="var(--amber)" strokeWidth="1.1" />
      <circle cx="12" cy="12" r="1.6" fill="var(--amber-soft)" />
    </svg>
  );
}

export function Switch({ checked, onChange, label, id }: { checked: boolean; onChange: (v: boolean) => void; label: string; id?: string }) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className="switch"
      onClick={() => {
        AudioManager.ui('select');
        onChange(!checked);
      }}
    />
  );
}

export function SettingRow({ label, help, children, htmlFor }: { label: string; help?: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="setting-row">
      <div>
        {htmlFor ? <label htmlFor={htmlFor}>{label}</label> : <span className="setting-label">{label}</span>}
        {help && <span className="setting-help">{help}</span>}
      </div>
      <div className="setting-control">{children}</div>
    </div>
  );
}

export function Slider({
  id,
  value,
  min,
  max,
  step,
  onChange,
  format = (v) => v.toFixed(2),
}: {
  id: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
}) {
  const fill = ((value - min) / (max - min)) * 100;
  return (
    <>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ ['--fill' as string]: `${fill}%` }}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="setting-value">{format(value)}</span>
    </>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <span className="kbd">{children}</span>;
}

/** Large ornamental mandala for the title screen (original design). */
export function TitleMandala() {
  const ticks = Array.from({ length: 72 }, (_, i) => i);
  const glyphs = Array.from({ length: 24 }, (_, i) => i);
  return (
    <svg className="title-mandala" viewBox="-100 -100 200 200" aria-hidden="true">
      <defs>
        <radialGradient id="mandalaGlow" r="0.5">
          <stop offset="0" stopColor="#ff9a2e" stopOpacity="0.22" />
          <stop offset="1" stopColor="#ff9a2e" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle r="98" fill="url(#mandalaGlow)" />
      <g fill="none" stroke="#ff9a2e" strokeLinecap="round">
        <g className="spin-slow">
          <circle r="94" strokeWidth="0.9" />
          <circle r="88" strokeWidth="0.4" />
          {ticks.map((i) => (
            <line key={i} x1="0" y1={-88} x2="0" y2={i % 6 === 0 ? -82 : -85} strokeWidth="0.5" transform={`rotate(${i * 5})`} />
          ))}
          {glyphs.map((i) => (
            <g key={i} transform={`rotate(${i * 15}) translate(0 -91)`} strokeWidth="0.55">
              {i % 3 === 0 ? <path d="M-1.6 -1.6 L0 1.6 L1.6 -1.6" /> : i % 3 === 1 ? <circle r="1.4" /> : <path d="M-1.6 0 H1.6 M0 -1.6 V1.6" />}
            </g>
          ))}
        </g>
        <g className="spin-rev">
          <circle r="66" strokeWidth="0.7" />
          <rect x="-46.7" y="-46.7" width="93.4" height="93.4" strokeWidth="0.7" />
          <rect x="-46.7" y="-46.7" width="93.4" height="93.4" strokeWidth="0.7" transform="rotate(45)" />
          {glyphs.map((i) => (
            <line key={i} x1="0" y1="-66" x2="0" y2="-78" strokeWidth="0.35" transform={`rotate(${i * 15 + 7.5})`} />
          ))}
        </g>
        <g className="spin-slow">
          <circle r="34" strokeWidth="0.8" />
          {Array.from({ length: 8 }, (_, i) => (
            <path key={i} d="M0 -34 Q 9 -48 0 -62 Q -9 -48 0 -34" strokeWidth="0.6" transform={`rotate(${i * 45})`} />
          ))}
          <circle r="7" strokeWidth="0.9" />
        </g>
      </g>
      <style>{`
        .spin-slow { animation: spin 140s linear infinite; transform-origin: 0 0; }
        .spin-rev { animation: spin 200s linear infinite reverse; transform-origin: 0 0; }
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>
    </svg>
  );
}
