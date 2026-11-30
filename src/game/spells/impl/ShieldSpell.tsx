import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { SpellSystem, type SpellInstance } from '../SpellSystem';
import { useSpell } from './common';
import { Defenses } from '../../combat/defenses';
import { playerState } from '../../player/playerState';
import { mandalaTexture, glowTexture } from '../../world/textures';
import { sparkBurst, runeRing, circleSparks } from '../../vfx/emitters';
import { addTrauma } from '../../vfx/screenFx';
import { AudioManager } from '../../audio/AudioManager';
import { useProgress } from '../../state/progressStore';
import { combos } from '../combos';

/** Shared with the Energy Blast for the Aegis Bolt combination. */
export const shieldState = { active: false, endedAt: -1e9, absorbed: 0 };

const shieldVert = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const shieldFrag = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uOpen;
  uniform float uRot;
  uniform vec3 uHits[4];
  varying vec2 vUv;
  vec2 rot(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
  void main() {
    vec2 c = vUv - 0.5;
    float r = length(c) * 2.0;
    if (r > uOpen) discard;
    vec4 rune = texture2D(uMap, rot(c, uRot) + 0.5);
    vec4 rune2 = texture2D(uMap, rot(c * 1.6, -uRot * 1.7) + 0.5);
    // Hex-ish energy lattice
    vec2 g = rot(c, uRot * 0.5) * 18.0;
    vec2 cell = abs(fract(g) - 0.5);
    float lattice = smoothstep(0.46, 0.5, max(cell.x, cell.y)) * 0.25;
    float ripple = 0.0;
    for (int i = 0; i < 4; i++) {
      float age = uHits[i].z;
      if (age < 0.0 || age > 1.0) continue;
      float d = length(c - uHits[i].xy);
      ripple += smoothstep(0.06, 0.0, abs(d - age * 0.7)) * (1.0 - age) * 1.8;
    }
    float rim = smoothstep(uOpen - 0.08, uOpen, r);
    float fill = 0.12 + 0.08 * sin(uTime * 3.0 + r * 12.0);
    float a = clamp(rune.a * 0.85 + rune2.a * 0.35 + lattice + rim * 1.2 + ripple + fill, 0.0, 1.6);
    vec3 col = uColor * (a + ripple * 1.5) + vec3(1.0, 0.9, 0.7) * rim * 0.6;
    gl_FragColor = vec4(col * a, a);
  }
`;

interface ShieldInst {
  spell: SpellInstance;
  open: number;
  closing: boolean;
  hits: THREE.Vector3[];
  hitCursor: number;
  remove: () => void;
  defense: { center: THREE.Vector3; normal: THREE.Vector3 };
}

function ShieldVisual({ inst }: { inst: ShieldInst }) {
  const group = useRef<THREE.Group>(null);
  const rim = useRef<THREE.Mesh>(null);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: shieldVert,
        fragmentShader: shieldFrag,
        uniforms: {
          uMap: { value: mandalaTexture(0) },
          uColor: { value: new THREE.Color('#ffa63a').multiplyScalar(2.4) },
          uTime: { value: 0 },
          uOpen: { value: 0 },
          uRot: { value: 0 },
          uHits: { value: inst.hits },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    [inst.hits],
  );
  const back = useMemo(
    () => new THREE.MeshBasicMaterial({ map: glowTexture(), color: new THREE.Color('#ff7a1a').multiplyScalar(0.9), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    [],
  );
  const rimMat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc061').multiplyScalar(3), transparent: true, toneMapped: false }), []);
  useEffect(() => () => (mat.dispose(), back.dispose(), rimMat.dispose()), [mat, back, rimMat]);
  useFrame((s, dt) => {
    const g = group.current;
    if (!g) return;
    g.position.copy(inst.defense.center);
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), inst.defense.normal.clone().negate());
    const t = s.clock.elapsedTime;
    mat.uniforms.uTime.value = t;
    mat.uniforms.uOpen.value = inst.open;
    mat.uniforms.uRot.value += dt * 0.9;
    for (const h of inst.hits) if (h.z >= 0) h.z += dt * 1.6;
    back.opacity = 0.55 * inst.open;
    rimMat.opacity = inst.open;
    if (rim.current) {
      rim.current.scale.setScalar(Math.max(0.01, inst.open));
      rim.current.rotation.z -= dt * 1.5;
    }
  });
  return (
    <group ref={group}>
      <mesh material={back} position={[0, 0, 0.12]} renderOrder={1001} scale={2.6}>
        <planeGeometry args={[1, 1]} />
      </mesh>
      <mesh material={mat} renderOrder={1002}>
        <planeGeometry args={[2.3, 2.3]} />
      </mesh>
      <mesh material={mat} renderOrder={1002} position={[0, 0, -0.08]} scale={0.7}>
        <planeGeometry args={[2.3, 2.3]} />
      </mesh>
      <mesh ref={rim} material={rimMat} renderOrder={1002}>
        <torusGeometry args={[1.15, 0.03, 6, 72]} />
      </mesh>
    </group>
  );
}

/** Spell 1 — Eldritch Shield: a substantial, rippling barrier that blocks attacks from the front. */
export function ShieldSpell() {
  const [list, setList] = useState<ShieldInst[]>([]);
  const insts = useRef(new Map<number, ShieldInst>());
  const sync = () => setList([...insts.current.values()]);

  const close = (id: number) => {
    const s = insts.current.get(id);
    if (s && !s.closing) {
      s.closing = true;
      AudioManager.shieldDown();
    }
  };

  useSpell('CAST_SHIELD', {
    activate: ({ spell }) => {
      const center = new THREE.Vector3();
      const normal = new THREE.Vector3();
      const hits = Array.from({ length: 4 }, () => new THREE.Vector3(0, 0, -1));
      const inst: ShieldInst = { spell, open: 0, closing: false, hits, hitCursor: 0, remove: () => {}, defense: { center, normal } };
      inst.remove = Defenses.add({
        id: `shield-${spell.id}`,
        owner: 'player',
        center,
        normal,
        radius: 1.15,
        active: true,
        onBlock: (point, damage) => {
          shieldState.absorbed++;
          // Ripple at the impact, in shield-local coordinates.
          const local = point.clone().sub(center);
          const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), normal).normalize();
          const up = new THREE.Vector3().crossVectors(normal, right);
          hits[inst.hitCursor++ % 4].set(-local.dot(right) / 2.3, local.dot(up) / 2.3, 0);
          sparkBurst(point, '#ffc061', 30, 5);
          runeRing(point, normal, '#ffa63a', 0.6, 10);
          AudioManager.impact(point, 'shield');
          addTrauma(0.04 + damage / 200);
          useProgress.getState().award('CAST_SHIELD', 2);
          if (!combos.known('aegis-bolt')) combos.hint('aegis', 'Your shield is charged', 'Cast Energy Blast while shielding to release it.', 3);
        },
      });
      shieldState.active = true;
      shieldState.absorbed = 0;
      insts.current.set(spell.id, inst);
      AudioManager.shieldUp();
      sync();
    },
    release: ({ spell }) => close(spell.id),
    end: ({ spell }) => close(spell.id),
  });

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    let changed = false;
    for (const inst of insts.current.values()) {
      const d = inst.defense;
      d.normal.copy(playerState.forward);
      d.center.copy(playerState.eye).addScaledVector(playerState.forward, 1.25).add(new THREE.Vector3(0, -0.12, 0));
      if (inst.closing) inst.open = Math.max(0, inst.open - dt * 5);
      else inst.open = Math.min(1, inst.open + dt * (inst.open < 0.6 ? 7 : 3));
      if (!inst.closing && Math.random() < 0.5) circleSparks(d.center, d.normal, 1.15 * inst.open, '#ffa63a', 2, 0.4);
      if (inst.closing && inst.open <= 0) {
        inst.remove();
        insts.current.delete(inst.spell.id);
        SpellSystem.end(inst.spell.id);
        shieldState.active = insts.current.size > 0;
        shieldState.endedAt = performance.now();
        changed = true;
      }
    }
    if (changed) sync();
  });

  return (
    <>
      {list.map((i) => (
        <ShieldVisual key={i.spell.id} inst={i} />
      ))}
    </>
  );
}
