import * as THREE from 'three';

const vert = /* glsl */ `
  attribute float aSide;
  attribute float aAlong;
  uniform float uWidth;
  varying vec2 vUv;
  void main() {
    // Camera-facing strip: offset each vertex sideways in view space.
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vUv = vec2(aAlong, aSide * 0.5 + 0.5);
    gl_Position = projectionMatrix * mv;
  }
`;
const frag = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uCore;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uReveal;
  varying vec2 vUv;
  float hash(float n) { return fract(sin(n) * 43758.5453); }
  void main() {
    if (vUv.x > uReveal) discard;
    float across = abs(vUv.y - 0.5) * 2.0;
    float core = smoothstep(0.35, 0.0, across);
    float glow = smoothstep(1.0, 0.2, across);
    float flow = 0.65 + 0.35 * sin(vUv.x * 40.0 - uTime * 18.0);
    float flicker = 0.85 + 0.15 * hash(floor(vUv.x * 30.0) + floor(uTime * 20.0));
    float tip = smoothstep(uReveal, uReveal - 0.04, vUv.x);
    vec3 col = uColor * glow * flow * flicker + uCore * core;
    float a = (glow * 0.8 + core) * uOpacity * tip;
    gl_FragColor = vec4(col * a, a);
  }
`;

/**
 * Energy ribbon through a polyline (whips, bindings, beams). The strip is
 * rebuilt each frame facing the camera; a scrolling shader makes it flow.
 */
export class Ribbon {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;
  private geo = new THREE.BufferGeometry();
  private positions: Float32Array;

  constructor(
    public segments = 32,
    color: THREE.ColorRepresentation = '#ff9a2e',
    core: THREE.ColorRepresentation = '#fff3d0',
  ) {
    const verts = (segments + 1) * 2;
    this.positions = new Float32Array(verts * 3);
    const side = new Float32Array(verts);
    const along = new Float32Array(verts);
    const index: number[] = [];
    for (let i = 0; i <= segments; i++) {
      side[i * 2] = -1;
      side[i * 2 + 1] = 1;
      along[i * 2] = along[i * 2 + 1] = i / segments;
      if (i < segments) {
        const a = i * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
    this.geo.setAttribute('aAlong', new THREE.BufferAttribute(along, 1));
    this.geo.setIndex(index);
    this.material = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: {
        uColor: { value: new THREE.Color(color).multiplyScalar(2.6) },
        uCore: { value: new THREE.Color(core).multiplyScalar(2.2) },
        uTime: { value: 0 },
        uOpacity: { value: 1 },
        uReveal: { value: 1 },
        uWidth: { value: 0.1 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(this.geo, this.material);
    this.mesh.frustumCulled = false;
  }

  /** Rebuild the strip along `points` (world space) facing `eye`. */
  update(points: THREE.Vector3[], eye: THREE.Vector3, width: number | ((t: number) => number)) {
    const n = this.segments;
    const tmp = new THREE.Vector3();
    const tangent = new THREE.Vector3();
    const toEye = new THREE.Vector3();
    const sideV = new THREE.Vector3();
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const f = t * (points.length - 1);
      const i0 = Math.min(points.length - 2, Math.floor(f));
      const k = f - i0;
      tmp.copy(points[i0]).lerp(points[i0 + 1], k);
      tangent.copy(points[i0 + 1]).sub(points[i0]).normalize();
      toEye.copy(eye).sub(tmp).normalize();
      sideV.copy(tangent).cross(toEye).normalize();
      const w = (typeof width === 'number' ? width : width(t)) * 0.5;
      this.positions.set([tmp.x - sideV.x * w, tmp.y - sideV.y * w, tmp.z - sideV.z * w, tmp.x + sideV.x * w, tmp.y + sideV.y * w, tmp.z + sideV.z * w], i * 6);
    }
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    this.geo.computeBoundingSphere();
  }

  dispose() {
    this.geo.dispose();
    this.material.dispose();
  }
}
