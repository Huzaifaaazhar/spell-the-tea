import { SPELL_INFO, type SpellCommandType } from '../spells/commands';

/** Small line illustrations of each spell gesture. */
export function GestureIcon({ type, size = 56 }: { type: SpellCommandType; size?: number }) {
  const stroke = SPELL_INFO[type].color;
  const p = { fill: 'none', stroke, strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  const palm = (x: number, y = 0, flip = false) => (
    <g transform={`translate(${x} ${y}) scale(${flip ? -1 : 1} 1)`}>
      <path d="M-5 12 V0 M-2 12 V-5 M1 12 V-6 M4 12 V-4 M7 12 V0 M-8 6 l3 -2" />
    </g>
  );
  const fist = (x: number, y = 0) => <rect x={x - 5} y={y - 4} width="10" height="11" rx="4" />;
  return (
    <svg width={size} height={size} viewBox="0 0 56 56" aria-hidden="true">
      <circle cx="28" cy="28" r="26" fill="rgba(255,154,46,0.06)" stroke="rgba(216,180,106,0.35)" />
      <g {...p}>
        {type === 'CAST_SHIELD' && (
          <>
            {palm(19, 26)}
            {palm(37, 26, true)}
            <circle cx="28" cy="28" r="20" strokeDasharray="3 4" />
          </>
        )}
        {type === 'CAST_ENERGY_BLAST' && (
          <>
            {palm(20, 26)}
            <path d="M28 28 h14 M37 23 l5 5 l-5 5" />
            <path d="M12 28 h-3" strokeDasharray="2 3" />
          </>
        )}
        {type === 'CAST_WHIP' && (
          <>
            {fist(18, 28)}
            <path d="M24 30 C 32 22, 38 38, 46 26" />
            <path d="M14 38 h10" strokeDasharray="2 3" />
          </>
        )}
        {type === 'CAST_CRIMSON_BANDS' && (
          <>
            {fist(20, 28)}
            {fist(36, 28)}
            <path d="M12 22 l4 4 M44 22 l-4 4" />
          </>
        )}
        {type === 'CAST_TELEKINESIS' && (
          <>
            <path d="M16 38 C 16 28, 22 22, 28 22 M22 40 C 24 32, 28 30, 32 28" />
            <circle cx="38" cy="18" r="5" />
            <path d="M33 21 l-3 3" strokeDasharray="1 3" />
          </>
        )}
        {type === 'OPEN_PORTAL' && (
          <>
            <circle cx="28" cy="28" r="13" strokeDasharray="60 22" />
            <path d="M40 22 l2 6 l-6 -1" />
            <circle cx="28" cy="15" r="2" fill={stroke} />
          </>
        )}
        {type === 'CAST_MANDALA' && (
          <>
            {palm(18, 26)}
            {palm(38, 26, true)}
            <path d="M12 16 a10 10 0 0 1 10 -4 M44 16 a10 10 0 0 0 -10 -4" />
            <path d="M22 12 l-1 -3 M34 12 l1 -3" />
          </>
        )}
        {type === 'CAST_ASTRAL_PROJECTION' && (
          <>
            {palm(25, 28)}
            {palm(31, 28, true)}
            <path d="M14 28 h-4 M42 28 h4" strokeDasharray="2 2" />
            <circle cx="28" cy="13" r="3" />
          </>
        )}
        {type === 'CAST_DIMENSION_RIFT' && (
          <>
            {palm(16, 26)}
            {palm(40, 26, true)}
            <path d="M28 14 l-2 6 l3 4 l-3 6 l2 6" />
          </>
        )}
        {type === 'CAST_TIME_REVERSAL' && (
          <>
            {palm(28, 26)}
            <path d="M40 16 a14 14 0 1 0 2 14" />
            <path d="M38 12 l2 4 l-4 1" />
          </>
        )}
      </g>
    </svg>
  );
}
