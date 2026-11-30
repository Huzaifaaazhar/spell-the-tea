import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { SPELL_INFO } from '../commands';
import { type SpellInstance } from '../SpellSystem';
import { useSpell } from './common';
import { portalPlacement } from '../../regions/PortalSystem';
import { particles, SHAPE } from '../../vfx/ParticleSystem';

/**
 * Spell 6 — Sling Ring Portal (charge stage). The validator in the portal
 * system has already chosen a safe spot; while charging, an orange circle is
 * traced there spark by spark, then the portal system opens it.
 */
export function PortalSpell() {
  const charging = useRef<SpellInstance | null>(null);
  useSpell('OPEN_PORTAL', {
    charge: ({ spell }) => void (charging.current = spell),
    activate: () => void (charging.current = null),
    end: () => void (charging.current = null),
  });
  useFrame(() => {
    const s = charging.current;
    const sys = particles.world;
    if (!s || !sys || !portalPlacement.valid) return;
    const k = Math.min(1, (performance.now() - s.createdAt) / SPELL_INFO.OPEN_PORTAL.chargeMs);
    const n = portalPlacement.normal;
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), n).normalize();
    const up = new THREE.Vector3().crossVectors(n, right);
    // The tracing point sweeps around; the radius grows as the circle completes.
    const a = k * Math.PI * 2 * 1.05;
    const r = 0.4 + k * 0.85;
    for (let i = 0; i < 6; i++) {
      const aa = a - i * 0.04;
      const p = portalPlacement.center.clone().addScaledVector(right, Math.cos(aa) * r).addScaledVector(up, Math.sin(aa) * r);
      sys.emit({ x: p.x, y: p.y, z: p.z, vx: (Math.random() - 0.5) * 1.5, vy: Math.random() * 1.2, vz: (Math.random() - 0.5) * 1.5, life: 0.8, size: 0.06, endSize: 0.01, r: 1, g: 0.6, b: 0.18, intensity: 3.4, gravity: 3, drag: 1.5, stretch: 0.05, shape: SHAPE.SPARK });
    }
  });
  return null;
}
