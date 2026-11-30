import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { PortalStore, throughPortal, type Portal } from './portals';
import { REGION_INFO, REGION_IDS, useRegion, regionAt, isRegionReady, type RegionId } from './regions';
import { campaign, useCampaign } from '../campaign/campaignStore';
import { getGame } from '../state/gameStore';
import { masteryBonus } from '../progression/mastery';
import { portalFx } from './portalFx';
import { SpellSystem } from '../spells/SpellSystem';
import { playerState } from '../player/playerState';
import { worldObjects } from '../world/objects/registry';
import { QUERY } from '../physics/groups';
import { circleSparks } from '../vfx/emitters';
import { flash } from '../vfx/screenFx';
import { AudioManager } from '../audio/AudioManager';
import { useSettings } from '../state/settingsStore';
import { combos } from '../spells/combos';
import { useProgress } from '../state/progressStore';
import { renderHooks } from '../engine/renderHooks';

/** Where the next cast portal would open (computed by the validator). */
export const portalPlacement = { center: new THREE.Vector3(), normal: new THREE.Vector3(), valid: false, reason: '' };

/** Where a Sling Ring cast from `from` leads: home to the Sanctum, or out to the attuned world. */
export function slingDestination(from: RegionId): RegionId | null {
  if (from !== 'sanctum') return 'sanctum';
  const d = useCampaign.getState().data;
  const to = d.attuned;
  if (!to || to === 'sanctum' || !campaign.isRegionUnlocked(to)) return null;
  return to;
}

/** The Gate of Many Worlds in the Sanctum's portal chamber. */
export const GATE = { center: new THREE.Vector3(0, 3.3, -31.6), normal: new THREE.Vector3(0, 0, 1), radius: 2.45, floor: 0.3 };

/** Opens (or re-targets) the stable portal held by the Gate. */
export function openGatePortal(to: RegionId) {
  for (const p of PortalStore.ofKind('gate')) PortalStore.remove(p.id);
  const anchor = REGION_INFO[to].portalAnchor;
  PortalStore.openPair({ region: 'sanctum', ...GATE }, { region: to, center: anchor.position, normal: anchor.normal, radius: 1.35 }, Number.POSITIVE_INFINITY, 'gate');
  AudioManager.portalOpen(GATE.center);
  campaign.emit({ type: 'portal', id: to });
}

export function closeGatePortal() {
  for (const p of PortalStore.ofKind('gate')) PortalStore.close(p.id);
}

const rimVert = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const surfaceFrag = /* glsl */ `
  uniform sampler2D uView;
  uniform vec2 uResolution;
  uniform float uLive;
  uniform float uTime;
  uniform float uOpen;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main() {
    vec2 c = vUv - 0.5;
    float r = length(c) * 2.0;
    if (r > uOpen) discard;
    vec2 suv = gl_FragCoord.xy / uResolution;
    // Rippling edge distortion.
    float ang = atan(c.y, c.x);
    suv += c * 0.02 * sin(ang * 6.0 + uTime * 4.0) * smoothstep(0.6, 1.0, r / max(uOpen, 0.001));
    vec3 view = texture2D(uView, suv).rgb;
    float swirl = 0.5 + 0.5 * sin(ang * 3.0 + r * 10.0 - uTime * 3.0);
    vec3 fallback = mix(vec3(0.05, 0.02, 0.1), vec3(0.9, 0.35, 0.08), swirl * (1.0 - r) * 0.6);
    vec3 col = mix(fallback, view, uLive);
    float rim = smoothstep(uOpen - 0.12, uOpen, r);
    col = mix(col, vec3(2.8, 1.1, 0.25), rim);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
const ringFrag = /* glsl */ `
  uniform float uTime; uniform float uOpen;
  varying vec2 vUv;
  void main() {
    vec2 c = vUv - 0.5;
    float r = length(c) * 2.0;
    float ang = atan(c.y, c.x);
    float band = smoothstep(0.86, 0.94, r) * (1.0 - smoothstep(0.98, 1.0, r));
    float sparks = step(0.82, fract(sin(floor(ang * 40.0 + uTime * 6.0) * 91.3) * 437.5)) * smoothstep(0.92, 1.0, r) * (1.0 - smoothstep(1.0, 1.08, r));
    float a = (band * (0.7 + 0.3 * sin(ang * 24.0 - uTime * 12.0)) + sparks) * uOpen;
    gl_FragColor = vec4(vec3(3.0, 1.2, 0.3) * a, a);
  }
`;

function PortalVisual({ portal, live }: { portal: Portal; live: THREE.WebGLRenderTarget | null }) {
  const group = useRef<THREE.Group>(null);
  const size = useThree((s) => s.size);
  const gl = useThree((s) => s.gl);
  const surface = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: rimVert,
        fragmentShader: surfaceFrag,
        uniforms: { uView: { value: null }, uResolution: { value: new THREE.Vector2(1, 1) }, uLive: { value: 0 }, uTime: { value: 0 }, uOpen: { value: 0 } },
        side: THREE.DoubleSide,
      }),
    [],
  );
  const ring = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: rimVert,
        fragmentShader: ringFrag,
        uniforms: { uTime: { value: 0 }, uOpen: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    [],
  );
  useEffect(() => () => (surface.dispose(), ring.dispose()), [surface, ring]);
  const quat = useMemo(() => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), portal.normal), [portal.normal]);
  useFrame((s) => {
    const t = s.clock.elapsedTime;
    surface.uniforms.uTime.value = ring.uniforms.uTime.value = t;
    surface.uniforms.uOpen.value = ring.uniforms.uOpen.value = portal.open;
    surface.uniforms.uLive.value = live ? 1 : 0;
    surface.uniforms.uView.value = live?.texture ?? null;
    const pr = gl.getPixelRatio();
    surface.uniforms.uResolution.value.set(size.width * pr, size.height * pr);
    if (portal.open > 0.05 && Math.random() < 0.7) circleSparks(portal.center, portal.normal, portal.radius * portal.open, '#ff9a2e', 3);
  });
  return (
    <group ref={group} position={portal.center} quaternion={quat} name={`portal-visual-${portal.id}`}>
      <mesh material={surface} renderOrder={4}>
        <circleGeometry args={[portal.radius, 64]} />
      </mesh>
      <mesh material={ring} renderOrder={5} scale={1.12}>
        <planeGeometry args={[portal.radius * 2, portal.radius * 2]} />
      </mesh>
    </group>
  );
}

/**
 * Validates portal placement, opens linked portal pairs for the Sling Ring
 * spell, renders them (with a live view of the far side where quality
 * allows), and moves the player and portal-compatible objects through.
 */
export function PortalSystem() {
  const { world, rapier } = useRapier();
  const { gl, scene, camera, size } = useThree();
  const [list, setList] = useState<Portal[]>([]);
  const prevSide = useRef(new Map<string, number>());
  const objSide = useRef(new Map<string, number>());
  const quality = useSettings((s) => s.quality);
  const rt = useMemo(() => new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType }), []);
  const vcam = useMemo(() => new THREE.PerspectiveCamera(), []);
  const [liveId, setLiveId] = useState<string | null>(null);
  const cooldown = useRef(0);

  useEffect(() => PortalStore.onChange(() => setList(PortalStore.all())), []);
  useEffect(() => () => rt.dispose(), [rt]);

  // Placement validation for the Sling Ring.
  useEffect(
    () =>
      SpellSystem.addValidator('OPEN_PORTAL', () => {
        portalPlacement.valid = false;
        if (playerState.mode === 'astral') return 'Your astral form cannot hold the sling ring';
        if (PortalStore.ofKind('sling').length >= 2) return 'A portal is already open';
        const dest = slingDestination(useRegion.getState().current);
        if (!dest) return 'The sling ring is not attuned to any world yet';
        const eye = playerState.eye.clone();
        const fwd = playerState.forward.clone().setY(0);
        if (fwd.lengthSq() < 1e-4) return 'Look ahead to open a portal';
        fwd.normalize();
        const flags = rapier.QueryFilterFlags.EXCLUDE_SENSORS | rapier.QueryFilterFlags.EXCLUDE_KINEMATIC;
        const hit = world.castRay(new rapier.Ray(eye, fwd), 3.4, true, flags, QUERY.worldOnly);
        const dist = hit ? hit.timeOfImpact - 0.7 : 2.6;
        if (dist < 1.4) return 'Not enough room here for a portal';
        const probe = eye.clone().addScaledVector(fwd, Math.min(2.6, dist));
        const down = world.castRay(new rapier.Ray(probe, new THREE.Vector3(0, -1, 0)), 3.5, true, flags, QUERY.worldOnly);
        if (!down) return 'There is no ground to anchor a portal';
        const floorY = probe.y - down.timeOfImpact;
        const center = new THREE.Vector3(probe.x, floorY + 1.4, probe.z);
        const up = world.castRay(new rapier.Ray(new THREE.Vector3(center.x, floorY + 0.1, center.z), new THREE.Vector3(0, 1, 0)), 2.8, true, flags, QUERY.worldOnly);
        if (up) return 'The ceiling is too low for a portal';
        const rot = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), fwd.clone().negate());
        const overlap = world.intersectionWithShape(center, rot, new rapier.Cuboid(1.05, 1.15, 0.2), flags, QUERY.worldOnly);
        if (overlap) return 'Something is in the way of the portal';
        portalPlacement.center.copy(center);
        portalPlacement.normal.copy(fwd).negate();
        portalPlacement.valid = true;
        return null;
      }),
    [world, rapier],
  );

  // Open portals when the spell activates; close when it ends.
  useEffect(
    () =>
      SpellSystem.subscribe(({ kind, spell }) => {
        if (spell.type !== 'OPEN_PORTAL') return;
        if (kind === 'charge') {
          // Start loading the destination while the ring is being traced.
          const to = slingDestination(useRegion.getState().current);
          if (to) useRegion.getState().request(to);
        }
        if (kind === 'activate') {
          const from = useRegion.getState().current;
          const to = slingDestination(from);
          if (!to) return;
          const anchor = REGION_INFO[to].portalAnchor;
          // Mastery lengthens how long a sling-ring portal stays stable.
          const life = 22000 + masteryBonus('OPEN_PORTAL').portalMs;
          const [a] = PortalStore.openPair({ region: from, center: portalPlacement.center, normal: portalPlacement.normal }, { region: to, center: anchor.position, normal: anchor.normal }, life, 'sling');
          spell.data.portalId = a;
          AudioManager.portalOpen(portalPlacement.center);
          useProgress.getState().award('OPEN_PORTAL', 2);
          campaign.emit({ type: 'portal', id: to });
        }
        if (kind === 'end' && typeof spell.data.portalId === 'string') PortalStore.close(spell.data.portalId);
      }),
    [],
  );

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const now = performance.now();
    cooldown.current -= dt;
    for (const p of PortalStore.all()) {
      if (now > p.closesAt && !p.closing) PortalStore.close(p.id);
      p.open = p.closing ? Math.max(0, p.open - dt * 2.5) : Math.min(1, p.open + dt * 1.8);
      // Sling portals collapse if you wander far from both ends.
      if (p.kind === 'sling' && !p.closing && p.region === useRegion.getState().current) {
        const link = PortalStore.get(p.linkId);
        if (p.center.distanceTo(playerState.position) > 60 && (!link || link.region !== p.region)) PortalStore.close(p.id);
      }
      if (p.closing && p.open <= 0) {
        AudioManager.portalClose(p.center);
        const spell = SpellSystem.all().find((s) => s.type === 'OPEN_PORTAL' && (s.data.portalId === p.id || s.data.portalId === p.linkId));
        if (spell) SpellSystem.end(spell.id);
        PortalStore.remove(p.id);
      }
    }

    // Player crossing.
    const center = playerState.position.clone().setY(playerState.position.y + 1.0);
    for (const p of PortalStore.all()) {
      if (p.open < 0.6 || playerState.mode === 'astral') continue;
      const side = center.clone().sub(p.center).dot(p.normal);
      const prev = prevSide.current.get(p.id);
      prevSide.current.set(p.id, side);
      if (prev === undefined || cooldown.current > 0) continue;
      const lateral = center.clone().sub(p.center).addScaledVector(p.normal, -side).length();
      if (prev > 0 && side <= 0 && lateral < p.radius) {
        const dest = PortalStore.get(p.linkId);
        if (!dest) continue;
        if (!isRegionReady(dest.region)) {
          // Destination still loading: hold the traveller on this side.
          getGame().toast('The far side is still forming…');
          prevSide.current.set(p.id, 1);
          continue;
        }
        const map = throughPortal(p, dest);
        const exit = dest.center.clone().addScaledVector(dest.normal, 1.2);
        const feet = exit.clone().setY(dest.floor + 0.05);
        playerState.teleport = { position: [feet.x, feet.y, feet.z], yaw: playerState.yaw + map.yawDelta, pitch: playerState.pitch };
        useRegion.getState().setCurrent(regionAt(feet.x, feet.z));
        prevSide.current.clear();
        cooldown.current = 0.8;
        flash(0.7);
        portalFx.pulse();
        AudioManager.portalTravel(exit);
        useProgress.getState().award('OPEN_PORTAL', 5);
        campaign.emit({ type: 'portal', id: dest.region });
        break;
      }
    }

    // Objects crossing (portal-compatible kinds).
    for (const o of worldObjects.withKind('portal')) {
      const b = o.body;
      if (!b || !b.isDynamic() || o.reversing) continue;
      const pos = o.getPosition(new THREE.Vector3());
      for (const p of PortalStore.all()) {
        if (p.open < 0.6 || p.region !== o.region) continue;
        const key = `${o.id}:${p.id}`;
        const side = pos.clone().sub(p.center).dot(p.normal);
        const prev = objSide.current.get(key);
        objSide.current.set(key, side);
        if (prev === undefined) continue;
        const lateral = pos.clone().sub(p.center).addScaledVector(p.normal, -side).length();
        if (prev > 0 && side <= 0 && lateral < p.radius) {
          const dest = PortalStore.get(p.linkId);
          if (!dest) continue;
          const map = throughPortal(p, dest);
          const v = b.linvel();
          const vel = map.dir(new THREE.Vector3(v.x, v.y, v.z));
          const out = dest.center.clone().addScaledVector(dest.normal, 0.8).setY(Math.max(dest.center.y - 0.6, map.point(pos).y));
          o.teleport?.(out, vel);
          o.region = dest.region;
          o.held = false;
          objSide.current.delete(key);
          circleSparks(dest.center, dest.normal, dest.radius, '#ff9a2e', 30, 3);
          combos.discover('looking-ring');
        }
      }
    }

    // Live view: render the far side for the nearest visible portal in this region.
    const region = useRegion.getState().current;
    let best: Portal | null = null;
    let bestD = 30;
    for (const p of PortalStore.all()) {
      if (p.region !== region || p.open < 0.1) continue;
      const d = p.center.distanceTo(camera.position);
      const toP = p.center.clone().sub(camera.position).normalize();
      if (d < bestD && toP.dot(playerState.forward) > 0.2 && camera.position.clone().sub(p.center).dot(p.normal) > 0) {
        bestD = d;
        best = p;
      }
    }
    // Live views need the far side mounted; until then the surface shows its swirl.
    const allowLive = quality !== 'low' && !!best && isRegionReady(PortalStore.get(best.linkId)?.region ?? 'sanctum');
    const want = allowLive && best ? best.id : null;
    if (want !== liveId) setLiveId(want);
    if (best && allowLive) {
      const dest = PortalStore.get(best.linkId);
      if (dest) {
        const pr = gl.getPixelRatio();
        const w = Math.min(1024, Math.floor(size.width * pr * 0.6));
        const h = Math.floor(w * (size.height / size.width));
        if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
        const map = throughPortal(best, dest);
        const cam = camera as THREE.PerspectiveCamera;
        vcam.copy(cam);
        vcam.position.copy(map.point(cam.position));
        vcam.quaternion.copy(map.rot.clone().multiply(cam.quaternion));
        vcam.near = Math.max(0.05, vcam.position.distanceTo(dest.center) * 0.6);
        // The preview only needs the near part of the far side.
        vcam.far = Math.min(cam.far, REGION_INFO[dest.region].palette.far * 0.6);
        vcam.updateProjectionMatrix();
        vcam.updateMatrixWorld();
        // Show only the destination region; hide hands & portal surfaces for this pass.
        const restore: [THREE.Object3D, boolean][] = [];
        const setVis = (o: THREE.Object3D | undefined, v: boolean) => {
          if (!o) return;
          restore.push([o, o.visible]);
          o.visible = v;
        };
        for (const id of REGION_IDS) setVis(scene.getObjectByName(`region-${id}`), dest.region === id);
        for (const o of renderHooks.hideInPortalView) setVis(o, false);
        for (const p of PortalStore.all()) setVis(scene.getObjectByName(`portal-visual-${p.id}`), false);
        const prevTarget = gl.getRenderTarget();
        gl.setRenderTarget(rt);
        gl.clear();
        gl.render(scene, vcam);
        gl.setRenderTarget(prevTarget);
        for (const [o, v] of restore.reverse()) o.visible = v;
      }
    }
  }, -2);

  const region = useRegion((s) => s.current);
  return (
    <>
      {list
        .filter((p) => p.region === region)
        .map((p) => (
          <PortalVisual key={p.id} portal={p} live={liveId === p.id ? rt : null} />
        ))}
    </>
  );
}
