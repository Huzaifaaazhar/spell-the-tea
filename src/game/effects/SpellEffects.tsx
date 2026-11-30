import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { SpellSystem, type ActiveSpell } from '../spells/SpellSystem';
import { SPELL_INFO } from '../spells/commands';
import { handAnchors } from '../hands/handAnchors';
import { playerState } from '../player/playerState';
import { glowTexture, mandalaTexture } from '../world/textures';
import { hittables, worldEvents } from '../world/worldEvents';
import { getSettings } from '../state/settingsStore';

interface Effect {
  key: number;
  spell: ActiveSpell;
}

const VIEW_ORDER = 1001; // render with the hands, after the depth clear

function additive(map: THREE.Texture, color: THREE.ColorRepresentation, intensity = 2) {
  return new THREE.MeshBasicMaterial({
    map,
    color: new THREE.Color(color).multiplyScalar(intensity),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

/** Shared pooled light so effects never add/remove lights (avoids shader recompiles). */
const spellLight = { color: new THREE.Color('#ff9a2e'), intensity: 0, position: new THREE.Vector3() };

// ------------------------------------------------------------------ Shield
function Shield({ spell, onDone }: { spell: ActiveSpell; onDone: () => void }) {
  const ref = useRef<THREE.Mesh>(null);
  const inner = useRef<THREE.Mesh>(null);
  const mat = useMemo(() => additive(mandalaTexture(0), SPELL_INFO.CAST_SHIELD.color, 2.2), []);
  const mat2 = useMemo(() => additive(mandalaTexture(1), '#ffd08a', 1.4), []);
  useEffect(() => () => (mat.dispose(), mat2.dispose()), [mat, mat2]);
  const life = useRef({ t: 0, fade: 1 });
  useFrame((_, dt) => {
    const l = life.current;
    l.t += dt;
    const released = spell.releasedAt !== null;
    if (released) l.fade -= dt * 4;
    if (l.fade <= 0) return onDone();
    const grow = Math.min(1, l.t / 0.18);
    const s = (0.15 + grow * 0.3) * (0.9 + Math.sin(l.t * 20) * 0.01);
    const anchor = spell.hand === 'right' ? handAnchors.rightPalm : handAnchors.leftPalm;
    const pos = anchor.clone().addScaledVector(playerState.forward, 0.12);
    for (const m of [ref.current, inner.current]) {
      if (!m) continue;
      m.position.copy(pos);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), playerState.forward.clone().negate());
    }
    if (ref.current) {
      ref.current.scale.setScalar(s);
      ref.current.rotateZ(l.t * 0.8);
    }
    if (inner.current) {
      inner.current.scale.setScalar(s * 0.62);
      inner.current.rotateZ(-l.t * 1.6);
    }
    mat.opacity = 0.95 * l.fade * grow;
    mat2.opacity = 0.7 * l.fade * grow;
    spellLight.color.set(SPELL_INFO.CAST_SHIELD.color);
    spellLight.intensity = Math.max(spellLight.intensity, 3 * l.fade * grow);
    spellLight.position.copy(pos);
  });
  return (
    <>
      <mesh ref={ref} material={mat} renderOrder={VIEW_ORDER} frustumCulled={false}>
        <planeGeometry args={[1, 1]} />
      </mesh>
      <mesh ref={inner} material={mat2} renderOrder={VIEW_ORDER} frustumCulled={false}>
        <planeGeometry args={[1, 1]} />
      </mesh>
    </>
  );
}

// ------------------------------------------------------------------ Energy blast
function Blast({ spell, onDone }: { spell: ActiveSpell; onDone: () => void }) {
  const { world, rapier } = useRapier();
  const head = useRef<THREE.Sprite>(null);
  const trail = useRef<THREE.Points>(null);
  const burst = useRef<THREE.Mesh>(null);
  const sprite = useMemo(
    () => new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(SPELL_INFO.CAST_ENERGY_BLAST.color).multiplyScalar(3), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    [],
  );
  const burstMat = useMemo(() => additive(mandalaTexture(1), '#ffb347', 2.5), []);
  const trailGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(24 * 3), 3));
    return g;
  }, []);
  const trailMat = useMemo(
    () => new THREE.PointsMaterial({ map: glowTexture(), size: 0.12, color: new THREE.Color('#ff7a1a').multiplyScalar(2.5), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }),
    [],
  );
  useEffect(() => () => (sprite.dispose(), burstMat.dispose(), trailGeo.dispose(), trailMat.dispose()), [sprite, burstMat, trailGeo, trailMat]);

  const st = useRef({
    pos: new THREE.Vector3(),
    dir: new THREE.Vector3(),
    t: 0,
    impactAt: -1,
    impactPos: new THREE.Vector3(),
    init: false,
    history: [] as THREE.Vector3[],
  });

  useFrame((_, dt) => {
    const s = st.current;
    if (!s.init) {
      s.init = true;
      s.pos.copy(spell.hand === 'left' ? handAnchors.leftPalm : handAnchors.rightPalm);
      // Aim where the crosshair points.
      const aim = playerState.eye.clone().addScaledVector(playerState.forward, 40);
      const hit = world.castRay(new rapier.Ray(playerState.eye, playerState.forward), 40, true, rapier.QueryFilterFlags.EXCLUDE_KINEMATIC);
      if (hit) aim.copy(playerState.eye).addScaledVector(playerState.forward, hit.timeOfImpact);
      s.dir.copy(aim).sub(s.pos).normalize();
    }
    s.t += dt;
    if (s.impactAt < 0) {
      const step = 28 * dt;
      // Dummies and other hittables (cylinders)
      let hitId: string | null = null;
      let hitDist = Infinity;
      for (const [id, h] of hittables) {
        const c = new THREE.Vector3(h.position[0], s.pos.y, h.position[2]);
        for (let k = 0; k <= 4; k++) {
          const p = s.pos.clone().addScaledVector(s.dir, (step * k) / 4);
          if (p.y < h.position[1] || p.y > h.position[1] + h.height) continue;
          c.y = p.y;
          if (p.distanceTo(c) < h.radius && (step * k) / 4 < hitDist) {
            hitDist = (step * k) / 4;
            hitId = id;
            break;
          }
        }
      }
      const ray = world.castRay(new rapier.Ray(s.pos, s.dir), step, true, rapier.QueryFilterFlags.EXCLUDE_KINEMATIC);
      const wallDist = ray ? ray.timeOfImpact : Infinity;
      if (hitId && hitDist <= wallDist) {
        s.impactAt = s.t;
        s.impactPos.copy(s.pos).addScaledVector(s.dir, hitDist);
        worldEvents.emit({ type: 'hit', propId: hitId, strength: 1 });
      } else if (ray) {
        s.impactAt = s.t;
        s.impactPos.copy(s.pos).addScaledVector(s.dir, wallDist - 0.05);
      } else {
        s.pos.addScaledVector(s.dir, step);
      }
      if (s.impactAt >= 0) worldEvents.emit({ type: 'spellImpact', position: s.impactPos.toArray() as [number, number, number], color: '#ff8a1f' });
      if (s.t > 2) return onDone();
      s.history.unshift(s.pos.clone());
      if (s.history.length > 8) s.history.pop();
    }

    const flying = s.impactAt < 0;
    if (head.current) {
      head.current.visible = flying;
      head.current.position.copy(s.pos);
      head.current.scale.setScalar(0.45 + Math.sin(s.t * 40) * 0.05);
    }
    if (trail.current) {
      const pos = trailGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < 24; i++) {
        const a = s.history[Math.min(s.history.length - 1, Math.floor(i / 3))] ?? s.pos;
        pos.setXYZ(i, a.x + (Math.random() - 0.5) * 0.06, a.y + (Math.random() - 0.5) * 0.06, a.z + (Math.random() - 0.5) * 0.06);
      }
      pos.needsUpdate = true;
      trail.current.visible = flying;
    }
    if (flying) {
      spellLight.color.set('#ff8a1f');
      spellLight.intensity = Math.max(spellLight.intensity, 6);
      spellLight.position.copy(s.pos);
    } else {
      const k = (s.t - s.impactAt) / 0.45;
      if (k >= 1) return onDone();
      if (burst.current) {
        burst.current.visible = true;
        burst.current.position.copy(s.impactPos);
        burst.current.lookAt(playerState.eye);
        burst.current.scale.setScalar(0.3 + k * 1.6);
        burstMat.opacity = 1 - k;
      }
      spellLight.color.set('#ff8a1f');
      spellLight.intensity = Math.max(spellLight.intensity, 10 * (1 - k));
      spellLight.position.copy(s.impactPos);
    }
  });

  return (
    <>
      <sprite ref={head} material={sprite} renderOrder={6} />
      <points ref={trail} geometry={trailGeo} material={trailMat} frustumCulled={false} renderOrder={6} />
      <mesh ref={burst} material={burstMat} visible={false} renderOrder={6}>
        <planeGeometry args={[1, 1]} />
      </mesh>
    </>
  );
}

// ------------------------------------------------------------------ Telekinesis aura
function Telekinesis({ spell, onDone }: { spell: ActiveSpell; onDone: () => void }) {
  const ring = useRef<THREE.Mesh>(null);
  const mat = useMemo(() => additive(mandalaTexture(1), SPELL_INFO.CAST_TELEKINESIS.color, 1.8), []);
  useEffect(() => () => mat.dispose(), [mat]);
  const life = useRef({ t: 0, fade: 1 });
  useFrame((_, dt) => {
    const l = life.current;
    l.t += dt;
    if (spell.releasedAt !== null) l.fade -= dt * 4;
    if (l.fade <= 0) return onDone();
    const anchor = spell.hand === 'left' ? handAnchors.leftPalm : handAnchors.rightPalm;
    if (ring.current) {
      ring.current.position.copy(anchor).addScaledVector(playerState.forward, 0.05);
      ring.current.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), playerState.forward.clone().negate());
      ring.current.rotateZ(l.t * 3);
      ring.current.scale.setScalar(0.16 + Math.sin(l.t * 6) * 0.01);
    }
    mat.opacity = l.fade * Math.min(1, l.t * 5);
    spellLight.color.set(SPELL_INFO.CAST_TELEKINESIS.color);
    spellLight.intensity = Math.max(spellLight.intensity, 2 * l.fade);
    spellLight.position.copy(anchor);
  });
  return (
    <mesh ref={ring} material={mat} renderOrder={VIEW_ORDER} frustumCulled={false}>
      <planeGeometry args={[1, 1]} />
    </mesh>
  );
}

// ------------------------------------------------------------------ Portal preview (sparks ring)
function PortalSparks({ onDone }: { onDone: () => void }) {
  const group = useRef<THREE.Group>(null);
  const reduce = getSettings().reduceEffects;
  const count = reduce ? 120 : 360;
  const { geo, mat, seeds } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    const m = new THREE.PointsMaterial({ map: glowTexture(), size: 0.09, color: new THREE.Color('#ff9a2e').multiplyScalar(3), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false });
    return { geo: g, mat: m, seeds: Float32Array.from({ length: count }, () => Math.random()) };
  }, [count]);
  const disc = useMemo(() => additive(mandalaTexture(0), '#ff7a1a', 1.2), []);
  useEffect(() => () => (geo.dispose(), mat.dispose(), disc.dispose()), [geo, mat, disc]);
  const st = useRef({ t: 0, placed: false });
  useFrame((_, dt) => {
    const s = st.current;
    s.t += dt;
    const g = group.current;
    if (!g) return;
    if (!s.placed) {
      s.placed = true;
      const f = playerState.forward.clone().setY(0).normalize();
      g.position.copy(playerState.eye).addScaledVector(f, 2.6).setY(playerState.position.y + 1.45);
      g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), f.negate());
    }
    const life = 3.2;
    if (s.t > life) return onDone();
    const open = Math.min(1, s.t / 0.6) * (s.t > life - 0.5 ? (life - s.t) / 0.5 : 1);
    const R = 1.25 * open;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < count; i++) {
      const a = seeds[i] * Math.PI * 2 + s.t * (2 + seeds[i] * 2);
      const out = ((s.t * 1.5 + seeds[i]) % 1) * 0.25;
      pos.setXYZ(i, Math.cos(a) * (R + out), Math.sin(a) * (R + out) - out * 0.8, (seeds[i] - 0.5) * 0.05);
    }
    pos.needsUpdate = true;
    disc.opacity = 0.35 * open;
    spellLight.color.set('#ff7a1a');
    spellLight.intensity = Math.max(spellLight.intensity, 8 * open);
    spellLight.position.copy(g.position);
  });
  return (
    <group ref={group}>
      <points geometry={geo} material={mat} frustumCulled={false} renderOrder={6} />
      <mesh material={disc} renderOrder={6} scale={2.4}>
        <planeGeometry args={[1, 1]} />
      </mesh>
    </group>
  );
}

// ------------------------------------------------------------------ Crimson bands
function Bands({ onDone }: { onDone: () => void }) {
  const group = useRef<THREE.Group>(null);
  const mat = useMemo(
    () => new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff3b4e').multiplyScalar(2.6), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide }),
    [],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  const st = useRef({ t: 0, origin: new THREE.Vector3(), dir: new THREE.Vector3(), init: false });
  useFrame((_, dt) => {
    const s = st.current;
    if (!s.init) {
      s.init = true;
      s.origin.copy(handAnchors.leftPalm).add(handAnchors.rightPalm).multiplyScalar(0.5);
      s.dir.copy(playerState.forward);
    }
    s.t += dt;
    const life = 1.1;
    if (s.t > life) return onDone();
    const g = group.current;
    if (!g) return;
    const travel = Math.min(1, s.t / 0.5) * 6;
    g.position.copy(s.origin).addScaledVector(s.dir, travel);
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), s.dir.clone().negate());
    g.children.forEach((c, i) => {
      c.rotation.z = s.t * (3 + i) * (i % 2 ? -1 : 1);
      const sc = 0.2 + Math.min(1, s.t / 0.4) * (0.7 + i * 0.15);
      c.scale.setScalar(sc);
    });
    mat.opacity = s.t > life - 0.4 ? (life - s.t) / 0.4 : 1;
    spellLight.color.set('#ff3b4e');
    spellLight.intensity = Math.max(spellLight.intensity, 6 * mat.opacity);
    spellLight.position.copy(g.position);
  });
  return (
    <group ref={group}>
      {[0, 1, 2].map((i) => (
        <mesh key={i} material={mat} renderOrder={6} rotation={[0.3 * i, 0.4 * i, 0]}>
          <torusGeometry args={[1, 0.035, 6, 48, Math.PI * 1.6]} />
        </mesh>
      ))}
    </group>
  );
}

/** Renders visual effects for every spell cast through the SpellSystem. */
export function SpellEffects() {
  const [effects, setEffects] = useState<Effect[]>([]);
  const lightRef = useRef<THREE.PointLight>(null);
  const nextKey = useRef(1);

  useEffect(
    () =>
      SpellSystem.subscribe(({ kind, spell }) => {
        if (kind !== 'cast') return;
        setEffects((list) => [...list.slice(-12), { key: nextKey.current++, spell }]);
      }),
    [],
  );

  useFrame(() => {
    const l = lightRef.current;
    if (l) {
      l.intensity = spellLight.intensity;
      l.color.copy(spellLight.color);
      l.position.copy(spellLight.position);
    }
    spellLight.intensity *= 0.85; // decays unless an effect refreshes it
  }); // NB: never use a positive priority here — that disables R3F's auto-render.

  const remove = (key: number) => setEffects((list) => list.filter((e) => e.key !== key));

  return (
    <>
      <pointLight ref={lightRef} intensity={0} distance={9} decay={2} />
      {effects.map(({ key, spell }) => {
        const done = () => remove(key);
        switch (spell.type) {
          case 'CAST_SHIELD':
            return <Shield key={key} spell={spell} onDone={done} />;
          case 'CAST_ENERGY_BLAST':
            return <Blast key={key} spell={spell} onDone={done} />;
          case 'CAST_TELEKINESIS':
            return <Telekinesis key={key} spell={spell} onDone={done} />;
          case 'OPEN_PORTAL':
            return <PortalSparks key={key} onDone={done} />;
          case 'CAST_CRIMSON_BANDS':
            return <Bands key={key} onDone={done} />;
        }
      })}
    </>
  );
}
