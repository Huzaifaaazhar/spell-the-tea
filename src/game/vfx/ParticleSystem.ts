import * as THREE from 'three';

/**
 * GPU-animated instanced particles. The CPU only writes a particle once
 * when it is emitted (into a ring buffer); motion, drag, gravity, fading and
 * velocity-stretched billboarding all happen in the vertex shader.
 * One draw call per system.
 */
export const SHAPE = { GLOW: 0, SPARK: 1, RING: 2, RUNE: 3 } as const;

export interface ParticleSpawn {
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  life: number;
  size: number;
  endSize?: number;
  r: number;
  g: number;
  b: number;
  /** HDR multiplier (bloom). */
  intensity?: number;
  alpha?: number;
  gravity?: number;
  drag?: number;
  /** >0 stretches the quad along its velocity (sparks, streaks). */
  stretch?: number;
  shape?: number;
  /** Delay before appearing (s). */
  delay?: number;
}

const vert = /* glsl */ `
  attribute vec3 aP0;
  attribute vec3 aV;
  attribute vec2 aT;
  attribute vec2 aS;
  attribute vec4 aC;
  attribute vec4 aX;
  uniform float uTime;
  varying vec2 vUv;
  varying vec4 vColor;
  varying float vShape;
  varying float vLife;
  void main() {
    float age = uTime - aT.x;
    float life = aT.y;
    if (age < 0.0 || age > life) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    float k = age / life;
    float g = aX.x;
    float drag = aX.y;
    float f = drag > 0.001 ? (1.0 - exp(-drag * age)) / drag : age;
    vec3 pos = aP0 + aV * f + vec3(0.0, -0.5 * g * age * age, 0.0);
    vec3 vel = aV * exp(-drag * age) + vec3(0.0, -g * age, 0.0);
    float size = mix(aS.x, aS.y, k);
    vec4 mv = viewMatrix * vec4(pos, 1.0);
    vec2 corner = position.xy;
    vec2 offset = corner * size;
    if (aX.z > 0.0) {
      vec3 vv = (viewMatrix * vec4(vel, 0.0)).xyz;
      float sp = length(vv.xy);
      vec2 dir = sp > 1e-4 ? vv.xy / sp : vec2(0.0, 1.0);
      vec2 sideDir = vec2(-dir.y, dir.x);
      offset = sideDir * corner.x * size + dir * corner.y * size * (1.0 + aX.z * sp);
    }
    mv.xy += offset;
    gl_Position = projectionMatrix * mv;
    vUv = uv;
    vColor = aC;
    vShape = aX.w;
    vLife = k;
  }
`;

const frag = /* glsl */ `
  uniform sampler2D uAtlas;
  varying vec2 vUv;
  varying vec4 vColor;
  varying float vShape;
  varying float vLife;
  void main() {
    vec2 cell = vec2(mod(vShape, 2.0), floor(vShape / 2.0 + 0.01));
    vec4 tex = texture2D(uAtlas, (vUv + cell) * 0.5);
    float fade = smoothstep(0.0, 0.08, vLife) * (1.0 - smoothstep(0.55, 1.0, vLife));
    float a = tex.a * vColor.a * fade;
    if (a < 0.003) discard;
    gl_FragColor = vec4(vColor.rgb * tex.rgb * a, a);
  }
`;

let atlas: THREE.Texture | null = null;
function particleAtlas() {
  if (atlas) return atlas;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  const cell = 128;
  // 0: soft glow
  let g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.2, 'rgba(255,255,255,0.7)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, cell, cell);
  // 1: spark (bright elongated core)
  ctx.save();
  ctx.translate(cell + 64, 64);
  ctx.scale(0.28, 1);
  g = ctx.createRadialGradient(0, 0, 0, 0, 0, 62);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.6)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // 2: ring
  ctx.strokeStyle = 'rgba(255,255,255,1)';
  ctx.lineWidth = 7;
  ctx.shadowColor = 'white';
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.arc(64, cell + 64, 46, 0, Math.PI * 2);
  ctx.stroke();
  // 3: rune glyph
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cell + 64, cell + 64, 34, 0, Math.PI * 2);
  ctx.moveTo(cell + 64, cell + 22);
  ctx.lineTo(cell + 64, cell + 106);
  ctx.moveTo(cell + 30, cell + 84);
  ctx.lineTo(cell + 98, cell + 44);
  ctx.stroke();
  atlas = new THREE.CanvasTexture(c);
  return atlas;
}

export class ParticleSystem {
  readonly mesh: THREE.Mesh;
  private attrs: Record<string, THREE.InstancedBufferAttribute>;
  private cursor = 0;
  private dirtyMin = Infinity;
  private dirtyMax = -1;
  private wrapped = false;
  private material: THREE.ShaderMaterial;
  time = 0;

  constructor(
    public capacity = 4096,
    renderOrder = 6,
  ) {
    const geo = new THREE.InstancedBufferGeometry();
    const plane = new THREE.PlaneGeometry(1, 1);
    geo.index = plane.index;
    geo.setAttribute('position', plane.getAttribute('position'));
    geo.setAttribute('uv', plane.getAttribute('uv'));
    const mk = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size).setUsage(THREE.DynamicDrawUsage);
    this.attrs = { aP0: mk(3), aV: mk(3), aT: mk(2), aS: mk(2), aC: mk(4), aX: mk(4) };
    // Start dead.
    for (let i = 0; i < capacity; i++) this.attrs.aT.setXY(i, -1e6, 0);
    for (const [k, a] of Object.entries(this.attrs)) geo.setAttribute(k, a);
    geo.instanceCount = capacity;
    this.material = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: { uTime: { value: 0 }, uAtlas: { value: particleAtlas() } },
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
  }

  emit(p: ParticleSpawn) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity;
    if (this.cursor === 0) this.wrapped = true;
    const intensity = p.intensity ?? 1;
    this.attrs.aP0.setXYZ(i, p.x, p.y, p.z);
    this.attrs.aV.setXYZ(i, p.vx ?? 0, p.vy ?? 0, p.vz ?? 0);
    this.attrs.aT.setXY(i, this.time + (p.delay ?? 0), p.life);
    this.attrs.aS.setXY(i, p.size, p.endSize ?? p.size);
    this.attrs.aC.setXYZW(i, p.r * intensity, p.g * intensity, p.b * intensity, p.alpha ?? 1);
    this.attrs.aX.setXYZW(i, p.gravity ?? 0, p.drag ?? 0, p.stretch ?? 0, p.shape ?? SHAPE.GLOW);
    this.dirtyMin = Math.min(this.dirtyMin, i);
    this.dirtyMax = Math.max(this.dirtyMax, i);
  }

  /** Upload changed slots and advance the clock. */
  update(time: number) {
    this.time = time;
    this.material.uniforms.uTime.value = time;
    if (this.dirtyMax < 0) return;
    for (const [name, a] of Object.entries(this.attrs)) {
      a.clearUpdateRanges();
      if (this.wrapped) {
        a.addUpdateRange(0, this.capacity * a.itemSize);
      } else {
        a.addUpdateRange(this.dirtyMin * a.itemSize, (this.dirtyMax - this.dirtyMin + 1) * a.itemSize);
      }
      a.needsUpdate = true;
      void name;
    }
    this.dirtyMin = Infinity;
    this.dirtyMax = -1;
    this.wrapped = false;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}

/** Global particle layers: `world` is depth-tested in the scene; `view` draws over the first-person hands. */
export const particles: { world: ParticleSystem | null; view: ParticleSystem | null } = { world: null, view: null };
