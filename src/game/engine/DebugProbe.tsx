import { useFrame, useThree } from '@react-three/fiber';
import { debugStats } from './debugStats';

/** Samples renderer stats into a plain object the DOM debug overlay polls. */
export function DebugProbe() {
  const gl = useThree((s) => s.gl);
  useFrame((_, dt) => {
    debugStats.frames++;
    debugStats.frameTime = debugStats.frameTime * 0.9 + dt * 1000 * 0.1;
    debugStats.calls = gl.info.render.calls;
    debugStats.triangles = gl.info.render.triangles;
  });
  return null;
}
