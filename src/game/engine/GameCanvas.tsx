import { Suspense, useEffect } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { Physics } from '@react-three/rapier';
import { EffectComposer, Bloom, Vignette, ToneMapping, SMAA } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { REGIONS, DEFAULT_REGION } from '../../data/regions';
import { WorldColliders } from '../physics/WorldColliders';
import { PlayerController } from '../player/PlayerController';
import { FirstPersonCamera } from '../camera/FirstPersonCamera';
import { CinematicCamera } from '../camera/CinematicCamera';
import { FirstPersonHands } from '../hands/FirstPersonHands';
import { SpellEffects } from '../effects/SpellEffects';
import { InteractionSystem } from '../interaction/InteractionSystem';
import { GameAudio } from '../audio/GameAudio';
import { GlobalLighting } from '../world/Lighting';
import { DebugProbe } from './DebugProbe';
import { useGame } from '../state/gameStore';
import { useSettings } from '../state/settingsStore';
import { disposeTextures } from '../world/textures';
import { disposeMaterials } from '../world/materials';

/** Soft image-based reflections for metals, generated locally (no HDR download). */
function SceneEnvironment() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = 0.12;
    scene.background = new THREE.Color('#0c0a1c');
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  return null;
}

/** Keeps renderer tone mapping consistent with whether post-processing is on. */
function RendererConfig({ post }: { post: boolean }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    gl.toneMapping = post ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = 1.15;
  }, [gl, post]);
  return null;
}

function PostFX({ quality }: { quality: 'medium' | 'high' }) {
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      <Bloom intensity={quality === 'high' ? 1.05 : 0.8} luminanceThreshold={0.95} luminanceSmoothing={0.2} mipmapBlur radius={0.72} />
      <Vignette offset={0.32} darkness={0.62} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      {quality === 'high' ? <SMAA /> : <></>}
    </EffectComposer>
  );
}

function World() {
  const screen = useGame((s) => s.screen);
  const sessionId = useGame((s) => s.sessionId);
  const inGame = screen === 'playing' || screen === 'paused';
  const Region = REGIONS[DEFAULT_REGION].component;
  return (
    <>
      <Region />
      <WorldColliders />
      {inGame ? (
        <group key={sessionId}>
          <PlayerController />
          <FirstPersonCamera />
          <FirstPersonHands />
          <SpellEffects />
          <InteractionSystem />
          <GameAudio />
        </group>
      ) : (
        <CinematicCamera />
      )}
    </>
  );
}

export function GameCanvas({ onCreated }: { onCreated?: (canvas: HTMLCanvasElement) => void }) {
  const quality = useSettings((s) => s.quality);
  const reduce = useSettings((s) => s.reduceEffects);
  const debug = useSettings((s) => s.debugOverlay);
  const post = quality !== 'low';
  const shadows = quality === 'high' && !reduce;
  const dpr: [number, number] = quality === 'high' ? [1, 1.75] : quality === 'medium' ? [1, 1.25] : [0.75, 1];

  useEffect(
    () => () => {
      disposeTextures();
      disposeMaterials();
    },
    [],
  );

  return (
    <Canvas
      className="game-canvas"
      dpr={dpr}
      shadows={shadows}
      camera={{ fov: 70, near: 0.03, far: 160, position: [0, 3, 15] }}
      gl={{ antialias: !post, powerPreference: 'high-performance', stencil: false }}
      onCreated={({ gl, scene, camera }) => {
        onCreated?.(gl.domElement);
        const hooks = (window as unknown as { __mystic?: Record<string, unknown> }).__mystic;
        if (hooks) hooks.three = { gl, scene, camera };
      }}
    >
      <RendererConfig post={post} />
      <SceneEnvironment />
      <GlobalLighting shadows={shadows} />
      <Suspense fallback={null}>
        <Physics gravity={[0, -22, 0]} timeStep={1 / 60}>
          <World />
        </Physics>
      </Suspense>
      {post && <PostFX quality={quality === 'high' && !reduce ? 'high' : 'medium'} />}
      {debug && <DebugProbe />}
    </Canvas>
  );
}
