import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

const target = new THREE.Vector3();

/** Slow, drifting establishing shot of the great hall behind the title menu. */
export function CinematicCamera() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  useFrame((state) => {
    const t = state.clock.elapsedTime * 0.05;
    const x = Math.sin(t) * 4.5;
    const z = 15.5 + Math.cos(t * 0.7) * 1.5;
    camera.position.set(x, 3.2 + Math.sin(t * 1.3) * 0.4, z);
    target.set(Math.sin(t * 0.8) * 1.5, 3.4, 2);
    camera.lookAt(target);
    if (camera.fov !== 62) {
      camera.fov = 62;
      camera.updateProjectionMatrix();
    }
  }, -5);
  return null;
}
