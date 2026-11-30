import { Suspense, useEffect, useMemo } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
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
import { SpellLayer } from '../spells/impl/SpellLayer';
import { ParticleLayer } from '../vfx/ParticleLayer';
import { Shockwaves } from '../vfx/Shockwaves';
import { MysticEffect } from '../vfx/MysticEffect';
import { screenFx } from '../vfx/screenFx';
import { ProjectileSystem } from '../combat/ProjectileSystem';
import { CombatRuntime } from '../combat/CombatRuntime';
import { EnemyLayer } from '../enemies/EnemyLayer';
import { PortalSystem } from '../regions/PortalSystem';
import { useRegion, REGION_IDS, REGION_INFO } from '../regions/regions';
import { NPCLayer } from '../npc/NPCLayer';
import { CollectiblesLayer } from '../campaign/CollectiblesLayer';
import { CampaignRuntime } from '../campaign/CampaignRuntime';
import { StoryDirector } from '../cinematics/StoryDirector';
import { TrainingSystem } from '../training/TrainingSystem';
import { CloakView } from '../hands/CloakView';
import { PhysicsObject } from '../world/objects/PhysicsObject';
import { SANCTUM_OBJECTS } from '../../data/sanctumObjects';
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
  const mystic = useMemo(() => new MysticEffect(), []);
  useEffect(() => () => mystic.dispose(), [mystic]);
  useFrame((state) => {
    const u = mystic.uniforms;
    u.get('uRift')!.value.set(screenFx.rift.x, screenFx.rift.y);
    u.get('uRiftStrength')!.value = screenFx.rift.strength;
    u.get('uTime')!.value = state.clock.elapsedTime;
    u.get('uTimeFx')!.value = screenFx.time;
    u.get('uAstral')!.value = screenFx.astral;
    u.get('uDamage')!.value = screenFx.damage;
    u.get('uFlash')!.value = screenFx.flash;
  });
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      <Bloom intensity={quality === 'high' ? 1.05 : 0.8} luminanceThreshold={0.95} luminanceSmoothing={0.2} mipmapBlur radius={0.72} />
      <primitive object={mystic} dispose={null} />
      <Vignette offset={0.32} darkness={0.62} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      {quality === 'high' ? <SMAA /> : <></>}
    </EffectComposer>
  );
}

/** Fog, background and view distance follow the region you are in. */
function RegionAtmosphere() {
  const { scene } = useThree();
  const region = useRegion((s) => s.current);
  const screen = useGame((s) => s.screen);
  useEffect(() => {
    const p = REGION_INFO[screen === 'menu' ? 'sanctum' : region].palette;
    scene.background = new THREE.Color(p.background);
    scene.fog = p.fogDensity > 0 ? new THREE.FogExp2(p.fog, p.fogDensity) : null;
  }, [scene, region, screen]);
  return null;
}

function World() {
  const screen = useGame((s) => s.screen);
  const sessionId = useGame((s) => s.sessionId);
  const inGame = screen === 'playing' || screen === 'paused';
  const Region = REGIONS[DEFAULT_REGION].component;
  const loaded = useRegion((s) => s.loaded);
  return (
    <>
      <Region />
      <WorldColliders />
      {SANCTUM_OBJECTS.map((d) => (
        <PhysicsObject key={d.id} def={d} />
      ))}
      {/* Other regions are code-split and mount only when something needs them. */}
      {REGION_IDS.filter((r) => r !== 'sanctum' && loaded.includes(r)).map((r) => {
        const C = REGIONS[r].component;
        return (
          <Suspense key={r} fallback={null}>
            <C />
          </Suspense>
        );
      })}
      <RegionAtmosphere />
      <NPCLayer />
      <CollectiblesLayer />
      <ParticleLayer />
      <Shockwaves />
      {inGame ? (
        <group key={sessionId}>
          <PlayerController />
          <FirstPersonCamera />
          <FirstPersonHands />
          <SpellLayer />
          <ProjectileSystem />
          <CombatRuntime />
          <EnemyLayer />
          <PortalSystem />
          <InteractionSystem />
          <GameAudio />
          <CampaignRuntime />
          <StoryDirector />
          <TrainingSystem />
          <CloakView />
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
