import { useEffect, useState } from 'react';
import { useFade } from '../regions/travel';
import { usePortalFx } from '../regions/portalFx';

/** Door fades (with the destination's name) and the swirl when stepping through a portal. */
export function TransitionOverlay() {
  const opacity = useFade((s) => s.opacity);
  const label = useFade((s) => s.label);
  const n = usePortalFx((s) => s.n);
  const [swirl, setSwirl] = useState(0);
  useEffect(() => {
    if (!n) return;
    setSwirl(n);
    const t = window.setTimeout(() => setSwirl(0), 900);
    return () => window.clearTimeout(t);
  }, [n]);
  return (
    <>
      <div className="fade-overlay" style={{ opacity }} aria-hidden={opacity < 0.5} data-testid="fade-overlay">
        {label && opacity > 0.5 && <p className="fade-label">{label}</p>}
      </div>
      {swirl > 0 && <div key={swirl} className="portal-swirl" aria-hidden="true" />}
    </>
  );
}
