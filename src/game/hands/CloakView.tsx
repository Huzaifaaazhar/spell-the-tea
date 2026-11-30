import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { playerState } from '../player/playerState';
import { campaign } from '../campaign/campaignStore';
import { cameraDirector } from '../camera/cameraDirector';

/**
 * The Cloak of Levitation seen from inside: its edges sweep into the lower
 * corners of your view only when it is doing something (sprinting, falling,
 * gliding, landing), then settle out of sight so it never blocks the view.
 */
export function CloakView() {
  const camera = useThree((s) => s.camera);
  const root = useRef<THREE.Group>(null);
  const flaps = useRef<THREE.Mesh[]>([]);
  const amount = useRef(0);
  const geo = useMemo(() => {
    // A curved, tapering strip of cloth.
    const g = new THREE.PlaneGeometry(0.34, 0.5, 6, 10);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const k = (y + 0.25) / 0.5;
      pos.setX(i, x * (0.55 + k * 0.6));
      pos.setZ(i, Math.sin((x / 0.34) * Math.PI) * 0.03 - k * 0.04);
    }
    g.computeVertexNormals();
    return g;
  }, []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#9a1426', roughness: 0.8, side: THREE.DoubleSide, depthTest: false, transparent: true, emissive: new THREE.Color('#2a0408'), emissiveIntensity: 0.6 }), []);
  useEffect(() => () => (geo.dispose(), mat.dispose()), [geo, mat]);

  useFrame((state, rawDt) => {
    const g = root.current;
    if (!g) return;
    const dt = Math.min(rawDt, 0.05);
    const worn = campaign.hasFlag('cloak') && playerState.mode === 'physical' && cameraDirector.weight < 0.02;
    const falling = !playerState.grounded && playerState.velocity.y < -3;
    const want = !worn ? 0 : playerState.gliding ? 1 : falling ? 0.7 : playerState.lifting ? 0.8 : playerState.sprinting ? 0.32 : playerState.landedImpulse > 0 ? 0.5 : 0;
    amount.current += (want - amount.current) * (1 - Math.exp(-dt * (want > amount.current ? 6 : 3)));
    g.visible = amount.current > 0.02;
    if (!g.visible) return;
    g.position.copy(camera.position);
    g.quaternion.copy(camera.quaternion);
    const t = state.clock.elapsedTime;
    const a = amount.current;
    mat.opacity = Math.min(1, a * 1.6);
    flaps.current.forEach((f, i) => {
      if (!f) return;
      const s = i === 0 ? -1 : 1;
      // Rises from below the frame; flutters faster when gliding.
      const flutter = Math.sin(t * (playerState.gliding ? 11 : 6) + i * 1.7) * 0.05 * a;
      f.position.set(s * (0.34 - a * 0.04), -0.62 + a * 0.3 + flutter, -0.42);
      f.rotation.set(-0.5 + flutter * 2, s * -0.35, s * (0.35 + Math.sin(t * 4 + i) * 0.1 * a));
    });
  }, -3);

  return (
    <group ref={root} visible={false}>
      {[0, 1].map((i) => (
        <mesh key={i} ref={(m) => void (m && (flaps.current[i] = m))} geometry={geo} material={mat} renderOrder={998} frustumCulled={false} />
      ))}
    </group>
  );
}
