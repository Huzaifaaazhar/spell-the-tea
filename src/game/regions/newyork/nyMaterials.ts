import * as THREE from 'three';
import { canvasTexture } from '../regionKit';
import { rng, type Style } from './nyLayout';

/** Façade texture tile: 8 bays (4 m) × 8 floors (3.5 m) = 32 × 28 m. */
export const FACADE_TILE: [number, number] = [32, 28];

const PALETTES: Record<Style, { wall: string; trim: string; glass: string; lit: string[]; litChance: number }> = {
  brick: { wall: '#6e3428', trim: '#c9b79a', glass: '#141824', lit: ['#ffcf7a', '#ffb85a', '#ffe2a8'], litChance: 0.38 },
  brown: { wall: '#4f392d', trim: '#2b1f19', glass: '#12151e', lit: ['#ffd08a', '#ffbe70'], litChance: 0.34 },
  lime: { wall: '#a99c86', trim: '#d8cdb6', glass: '#161b26', lit: ['#fff0c8', '#ffd890', '#cfe6ff'], litChance: 0.3 },
  glass: { wall: '#26303e', trim: '#3c4a5c', glass: '#1a2535', lit: ['#bfe0ff', '#e8f2ff', '#ffe6b0'], litChance: 0.45 },
};

function facade(style: Style, emissive: boolean) {
  const p = PALETTES[style];
  const rand = rng(style.length * 977 + 13);
  return canvasTexture(512, 512, (g) => {
    const bay = 64;
    const floor = 64;
    g.fillStyle = emissive ? '#000000' : p.wall;
    g.fillRect(0, 0, 512, 512);
    if (!emissive && style === 'brick') {
      // Mortar courses.
      g.strokeStyle = 'rgba(0,0,0,0.18)';
      g.lineWidth = 1;
      for (let y = 0; y < 512; y += 6) {
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(512, y);
        g.stroke();
      }
    }
    for (let f = 0; f < 8; f++) {
      // Canvas y is top-down: floor 0 (street level) is the bottom row.
      const y0 = 512 - (f + 1) * floor;
      if (f === 0 && style !== 'glass') {
        // Storefront: a wide lit window with a sign band above.
        if (!emissive) {
          g.fillStyle = p.trim;
          g.fillRect(0, y0, 512, 12);
        }
        for (let b = 0; b < 8; b += 2) {
          const lit = rand() < 0.7;
          g.fillStyle = emissive ? (lit ? '#ffd9a0' : '#000') : lit ? '#ffe2b0' : p.glass;
          g.fillRect(b * bay + 8, y0 + 18, bay * 2 - 16, floor - 22);
        }
        continue;
      }
      if (!emissive) {
        g.fillStyle = p.trim;
        g.fillRect(0, y0 + floor - 4, 512, 3);
      }
      for (let b = 0; b < 8; b++) {
        const lit = rand() < p.litChance;
        const col = p.lit[Math.floor(rand() * p.lit.length)];
        const w = style === 'glass' ? bay - 6 : 26;
        const h = style === 'glass' ? floor - 10 : 38;
        const x = b * bay + (bay - w) / 2;
        const y = y0 + (floor - h) / 2 - 2;
        if (emissive) {
          if (lit) {
            g.fillStyle = col;
            g.fillRect(x, y, w, h);
          }
        } else {
          g.fillStyle = lit ? col : p.glass;
          g.fillRect(x, y, w, h);
          if (style !== 'glass') {
            g.fillStyle = p.trim;
            g.fillRect(x - 3, y + h, w + 6, 4); // sill
            g.fillRect(x - 3, y - 4, w + 6, 4); // lintel
            g.fillStyle = 'rgba(0,0,0,0.35)';
            g.fillRect(x + w / 2 - 1, y, 2, h); // mullion
          }
        }
      }
    }
  });
}

function noiseTex(base: string, spots: string[], size = 256, lines?: (g: CanvasRenderingContext2D) => void) {
  return canvasTexture(size, size, (g) => {
    g.fillStyle = base;
    g.fillRect(0, 0, size, size);
    const rand = rng(base.length * 31 + size);
    for (let i = 0; i < size * 6; i++) {
      g.fillStyle = spots[i % spots.length];
      g.globalAlpha = 0.08 + rand() * 0.12;
      g.fillRect(rand() * size, rand() * size, 1 + rand() * 3, 1 + rand() * 3);
    }
    g.globalAlpha = 1;
    lines?.(g);
  });
}

export function makeNYMaterials(): Record<string, THREE.Material> {
  const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.85, ...p });
  const m: Record<string, THREE.Material> = {};
  for (const s of ['brick', 'brown', 'lime', 'glass'] as Style[]) {
    m[`facade:${s}`] = std({ map: facade(s, false), emissiveMap: facade(s, true), emissive: new THREE.Color('#ffffff'), emissiveIntensity: 1.15, roughness: s === 'glass' ? 0.35 : 0.85, metalness: s === 'glass' ? 0.4 : 0 });
  }
  m.roof = std({ map: noiseTex('#2a2a2e', ['#111', '#555']), roughness: 0.95 });
  m.asphalt = std({ map: noiseTex('#26262b', ['#111', '#444', '#3a3a40'], 256), roughness: 0.9 });
  m.sidewalk = std({
    map: noiseTex('#77756f', ['#555', '#999'], 256, (g) => {
      g.strokeStyle = 'rgba(0,0,0,0.25)';
      for (let i = 0; i <= 256; i += 64) {
        g.beginPath();
        g.moveTo(i, 0);
        g.lineTo(i, 256);
        g.moveTo(0, i);
        g.lineTo(256, i);
        g.stroke();
      }
    }),
  });
  m.curb = std({ color: '#8a877e' });
  m.grass = std({ map: noiseTex('#2f4a26', ['#1f3218', '#4a6a34', '#3a5a2a']), roughness: 1 });
  m.path = std({ map: noiseTex('#8c7f6a', ['#6a5f4e', '#a89a80']) });
  m.stone = std({ color: '#9a9186', roughness: 0.75 });
  m.darkStone = std({ color: '#4a4640', roughness: 0.8 });
  m.iron = std({ color: '#22252b', roughness: 0.5, metalness: 0.6 });
  m.lampGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd79a').multiplyScalar(3), toneMapped: false });
  m.pool = new THREE.MeshBasicMaterial({
    map: canvasTexture(
      128,
      128,
      (g) => {
        const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        grd.addColorStop(0, 'rgba(255,200,130,0.55)');
        grd.addColorStop(1, 'rgba(255,200,130,0)');
        g.fillStyle = grd;
        g.fillRect(0, 0, 128, 128);
      },
      { repeat: false },
    ),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  });
  m.marking = new THREE.MeshBasicMaterial({ color: '#c9b46a', polygonOffset: true, polygonOffsetFactor: -2 });
  m.crossing = new THREE.MeshBasicMaterial({ color: '#cfcfc6', polygonOffset: true, polygonOffsetFactor: -2 });
  m.wood = std({ color: '#5a3d26' });
  m.trunk = std({ color: '#3b2a1e' });
  m.leaf = std({ color: '#2c4a26', roughness: 0.95, flatShading: true });
  m.leafAutumn = std({ color: '#7a4a1e', roughness: 0.95, flatShading: true });
  m.water = new THREE.MeshStandardMaterial({ color: '#2a4a6a', roughness: 0.05, metalness: 0.6, emissive: new THREE.Color('#14304a'), emissiveIntensity: 0.6 });
  m.policeBlue = std({ color: '#1d2a5a', metalness: 0.4, roughness: 0.4 });
  m.white = std({ color: '#e8e6e0', roughness: 0.5 });
  m.tape = new THREE.MeshBasicMaterial({ color: '#f2c832', side: THREE.DoubleSide });
  m.barricade = std({ color: '#d9d2c0' });
  m.awning = std({ color: '#7a1a24', roughness: 0.9 });
  m.awningGreen = std({ color: '#1f4a34', roughness: 0.9 });
  m.dumpster = std({ color: '#2f4a3a', metalness: 0.3 });
  m.glassDark = std({ color: '#0e1118', metalness: 0.6, roughness: 0.15 });
  m.neon = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff4a7a').multiplyScalar(2.4), toneMapped: false });
  m.sanctumStone = std({ color: '#6a5a4c', roughness: 0.8 });
  m.sanctumTrim = std({ color: '#c8a35a', metalness: 0.6, roughness: 0.35 });
  m.sanctumWindow = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffcc77').multiplyScalar(1.4), toneMapped: false });
  m.warmWindow = std({ color: '#2a1a10', emissive: new THREE.Color('#ffb060'), emissiveIntensity: 0.55, roughness: 0.2, metalness: 0.3 });
  const carColors = ['#d9a92a', '#7a1f24', '#1f3a5a', '#2a2a2e', '#c8c8c4'];
  carColors.forEach((c, i) => (m[`car:${i}`] = std({ color: c, metalness: 0.5, roughness: 0.35 })));
  m.tyre = std({ color: '#111', roughness: 0.9 });
  m.headlight = new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff4d8').multiplyScalar(2), toneMapped: false });
  m.taillight = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff2a2a').multiplyScalar(1.6), toneMapped: false });
  m.diner = std({ color: '#c8c0b0', roughness: 0.6 });
  m.dinerRed = std({ color: '#a01e2a', roughness: 0.5 });
  m.chrome = std({ color: '#c8ccd2', metalness: 0.9, roughness: 0.2 });
  m.floorTile = std({
    map: canvasTexture(128, 128, (g) => {
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        g.fillStyle = (x + y) % 2 ? '#1c1c1c' : '#e8e4da';
        g.fillRect(x * 16, y * 16, 16, 16);
      }
    }),
    roughness: 0.4,
  });
  return m;
}

/** A sign board texture with text (shop names are original). */
export function signTexture(text: string, bg = '#1a1220', fg = '#ffd890') {
  return canvasTexture(
    512,
    96,
    (g) => {
      g.fillStyle = bg;
      g.fillRect(0, 0, 512, 96);
      g.strokeStyle = fg;
      g.lineWidth = 3;
      g.strokeRect(6, 6, 500, 84);
      g.fillStyle = fg;
      g.font = '600 46px Georgia, serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text.toUpperCase(), 256, 50);
    },
    { repeat: false },
  );
}
