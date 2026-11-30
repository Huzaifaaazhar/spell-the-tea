import { useEffect, useRef } from 'react';
import { screenFx } from './screenFx';

/**
 * DOM fallback for screen feedback when post-processing is off (Low
 * quality): damage vignette, astral and time tints, flashes.
 */
export function ScreenOverlay({ enabled }: { enabled: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!enabled) return;
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const el = ref.current;
      if (!el) return;
      el.style.setProperty('--dmg', screenFx.damage.toFixed(3));
      el.style.setProperty('--astral', screenFx.astral.toFixed(3));
      el.style.setProperty('--time', screenFx.time.toFixed(3));
      el.style.setProperty('--flash', screenFx.flash.toFixed(3));
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [enabled]);
  if (!enabled) return null;
  return <div ref={ref} className="screen-overlay" aria-hidden="true" />;
}
