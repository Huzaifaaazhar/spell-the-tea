import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { ParticleSystem, particles } from './ParticleSystem';
import { decayScreenFx } from './screenFx';

/** Mounts the world and first-person particle systems and drives their clocks. */
export function ParticleLayer() {
  const { world, view } = useMemo(() => ({ world: new ParticleSystem(6000, 6), view: new ParticleSystem(1200, 1003) }), []);
  useEffect(() => {
    particles.world = world;
    particles.view = view;
    return () => {
      particles.world = null;
      particles.view = null;
      world.dispose();
      view.dispose();
    };
  }, [world, view]);
  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    world.update(t);
    view.update(t);
    decayScreenFx(Math.min(dt, 0.05));
  });
  return (
    <>
      <primitive object={world.mesh} />
      <primitive object={view.mesh} />
    </>
  );
}
