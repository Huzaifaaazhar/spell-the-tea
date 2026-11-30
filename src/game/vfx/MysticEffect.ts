import { Effect } from 'postprocessing';
import * as THREE from 'three';

const frag = /* glsl */ `
  uniform vec2 uRift;
  uniform float uRiftStrength;
  uniform float uTime;
  uniform float uTimeFx;
  uniform float uAstral;
  uniform float uDamage;
  uniform float uFlash;

  void mainUv(inout vec2 uv) {
    if (uRiftStrength > 0.001) {
      vec2 d = uv - uRift;
      d.x *= aspect;
      float r = length(d);
      float pull = uRiftStrength * 0.06 * exp(-r * 4.5) * (0.8 + 0.2 * sin(uTime * 9.0 - r * 30.0));
      vec2 dir = r > 1e-4 ? d / r : vec2(0.0);
      dir.x /= aspect;
      uv -= dir * pull;
    }
  }

  void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    vec3 c = inputColor.rgb;
    // Time manipulation: teal, desaturated, with a soft radial echo.
    if (uTimeFx > 0.001) {
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      vec3 teal = vec3(l * 0.6, l * 1.05, l * 1.0);
      c = mix(c, teal, uTimeFx * 0.55);
    }
    // Astral form: cool grade, glowing edges.
    if (uAstral > 0.001) {
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      vec3 spirit = vec3(l * 0.55, l * 0.85, l * 1.25) + vec3(0.02, 0.04, 0.08);
      float vig = smoothstep(0.35, 0.85, length(uv - 0.5));
      c = mix(c, spirit, uAstral * 0.7) + vec3(0.3, 0.6, 1.0) * vig * uAstral * 0.35;
    }
    // Damage: red edges.
    if (uDamage > 0.001) {
      float vig = smoothstep(0.3, 0.8, length(uv - 0.5));
      c = mix(c, vec3(0.9, 0.08, 0.06), vig * uDamage * 0.6);
    }
    // Rift: chromatic tint around the tear.
    if (uRiftStrength > 0.001) {
      vec2 d = uv - uRift; d.x *= aspect;
      float r = length(d);
      c += vec3(0.5, 0.15, 0.7) * exp(-r * 6.0) * uRiftStrength * 0.6;
    }
    c += vec3(1.0, 0.85, 0.6) * uFlash * 0.5;
    outputColor = vec4(c, inputColor.a);
  }
`;

/** One combined screen effect for rift distortion, time, astral, damage and flashes. */
export class MysticEffect extends Effect {
  constructor() {
    super('MysticEffect', frag, {
      uniforms: new Map<string, THREE.Uniform>([
        ['uRift', new THREE.Uniform(new THREE.Vector2(0.5, 0.5))],
        ['uRiftStrength', new THREE.Uniform(0)],
        ['uTime', new THREE.Uniform(0)],
        ['uTimeFx', new THREE.Uniform(0)],
        ['uAstral', new THREE.Uniform(0)],
        ['uDamage', new THREE.Uniform(0)],
        ['uFlash', new THREE.Uniform(0)],
      ]),
    });
  }
}
