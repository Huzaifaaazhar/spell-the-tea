import * as THREE from 'three';

/**
 * Procedurally painted canvas textures. Generated once, cached and shared;
 * disposeTextures() frees them when the world unloads.
 */
const cache = new Map<string, THREE.Texture>();

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return { c, ctx };
}

// Deterministic PRNG so textures look identical every load.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function finish(key: string, c: HTMLCanvasElement, repeat: [number, number], color = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 8;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true;
  cache.set(key, t);
  return t;
}

function memo(key: string, make: () => THREE.Texture) {
  return cache.get(key) ?? make();
}

/** Polished marble tiles with gold inlay seams. 1 texture = 2 m. */
export function marbleTexture() {
  return memo('marble', () => {
    const { c, ctx } = canvas(512, 512);
    const r = rng(7);
    const tiles = 2;
    const s = 512 / tiles;
    for (let i = 0; i < tiles; i++) {
      for (let j = 0; j < tiles; j++) {
        const dark = (i + j) % 2 === 0;
        ctx.fillStyle = dark ? '#2b2440' : '#d9cdb5';
        ctx.fillRect(i * s, j * s, s, s);
        // veins
        ctx.save();
        ctx.beginPath();
        ctx.rect(i * s, j * s, s, s);
        ctx.clip();
        for (let v = 0; v < 7; v++) {
          ctx.strokeStyle = dark ? `rgba(160,140,200,${0.08 + r() * 0.12})` : `rgba(120,100,80,${0.06 + r() * 0.1})`;
          ctx.lineWidth = 0.6 + r() * 1.6;
          ctx.beginPath();
          let x = i * s + r() * s;
          let y = j * s;
          ctx.moveTo(x, y);
          for (let k = 0; k < 8; k++) {
            x += (r() - 0.5) * 40;
            y += s / 8;
            ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    ctx.strokeStyle = '#c9a35b';
    ctx.lineWidth = 4;
    for (let i = 0; i <= tiles; i++) {
      ctx.beginPath();
      ctx.moveTo(i * s, 0);
      ctx.lineTo(i * s, 512);
      ctx.moveTo(0, i * s);
      ctx.lineTo(512, i * s);
      ctx.stroke();
    }
    return finish('marble', c, [0.5, 0.5]);
  });
}

/** Warm herringbone-ish parquet. 1 texture = 2 m. */
export function parquetTexture() {
  return memo('parquet', () => {
    const { c, ctx } = canvas(512, 512);
    const r = rng(11);
    const w = 32;
    const h = 128;
    for (let y = -h; y < 512 + h; y += h / 2) {
      for (let x = 0; x < 512; x += w) {
        const off = ((x / w) % 2) * (h / 2);
        const tone = 0.75 + r() * 0.3;
        ctx.fillStyle = `rgb(${Math.round(110 * tone)},${Math.round(62 * tone)},${Math.round(36 * tone)})`;
        ctx.fillRect(x + 1, y + off + 1, w - 2, h / 2 - 2);
        ctx.strokeStyle = 'rgba(30,14,6,0.25)';
        for (let g = 0; g < 4; g++) {
          ctx.beginPath();
          const gx = x + 4 + r() * (w - 8);
          ctx.moveTo(gx, y + off + 2);
          ctx.lineTo(gx + (r() - 0.5) * 4, y + off + h / 2 - 2);
          ctx.stroke();
        }
      }
    }
    return finish('parquet', c, [0.5, 0.5]);
  });
}

/** Long training-hall floorboards. 1 texture = 3 m. */
export function plankTexture() {
  return memo('planks', () => {
    const { c, ctx } = canvas(512, 512);
    const r = rng(19);
    const rows = 12;
    const rh = 512 / rows;
    for (let i = 0; i < rows; i++) {
      let x = -r() * 200;
      while (x < 512) {
        const len = 160 + r() * 200;
        const tone = 0.8 + r() * 0.25;
        ctx.fillStyle = `rgb(${Math.round(150 * tone)},${Math.round(100 * tone)},${Math.round(60 * tone)})`;
        ctx.fillRect(x + 1, i * rh + 1, len - 2, rh - 2);
        ctx.strokeStyle = 'rgba(60,30,10,0.18)';
        for (let g = 0; g < 3; g++) {
          ctx.beginPath();
          const gy = i * rh + 3 + r() * (rh - 6);
          ctx.moveTo(x, gy);
          ctx.bezierCurveTo(x + len / 3, gy + 2, x + (2 * len) / 3, gy - 2, x + len, gy);
          ctx.stroke();
        }
        x += len;
      }
    }
    return finish('planks', c, [1 / 3, 1 / 3]);
  });
}

/** Deep wine damask wallpaper. 1 texture = 1.5 m. */
export function damaskTexture() {
  return memo('damask', () => {
    const { c, ctx } = canvas(256, 256);
    ctx.fillStyle = '#5a1a2b';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(216,180,106,0.28)';
    ctx.fillStyle = 'rgba(216,180,106,0.12)';
    ctx.lineWidth = 2;
    const motif = (cx: number, cy: number, s: number) => {
      ctx.beginPath();
      ctx.moveTo(cx, cy - s);
      ctx.bezierCurveTo(cx + s * 0.8, cy - s * 0.4, cx + s * 0.6, cy + s * 0.5, cx, cy + s);
      ctx.bezierCurveTo(cx - s * 0.6, cy + s * 0.5, cx - s * 0.8, cy - s * 0.4, cx, cy - s);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.25, 0, Math.PI * 2);
      ctx.stroke();
    };
    motif(64, 64, 46);
    motif(192, 192, 46);
    motif(192, 64, 18);
    motif(64, 192, 18);
    return finish('damask', c, [1 / 1.5, 1 / 1.5]);
  });
}

/** Dark wood wall panelling for the library. 1 texture = 2 m. */
export function panelTexture() {
  return memo('panel', () => {
    const { c, ctx } = canvas(256, 256);
    ctx.fillStyle = '#3a2216';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#24140c';
    ctx.lineWidth = 6;
    ctx.strokeRect(12, 12, 232, 232);
    ctx.strokeStyle = 'rgba(216,180,106,0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(22, 22, 212, 212);
    return finish('panel', c, [0.5, 0.5]);
  });
}

/** Warm limewash plaster with soft trowel marks. 1 texture = 2 m. */
export function plasterTexture() {
  return memo('plaster', () => {
    const { c, ctx } = canvas(256, 256);
    const r = rng(23);
    ctx.fillStyle = '#d2bf9f';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 260; i++) {
      const light = r() > 0.5;
      ctx.fillStyle = light ? `rgba(255,246,228,${0.025 + r() * 0.03})` : `rgba(120,90,60,${0.02 + r() * 0.025})`;
      ctx.beginPath();
      ctx.ellipse(r() * 256, r() * 256, 6 + r() * 26, 3 + r() * 10, r() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 1400; i++) {
      ctx.fillStyle = `rgba(90,70,50,${r() * 0.05})`;
      ctx.fillRect(r() * 256, r() * 256, 1, 1);
    }
    return finish('plaster', c, [0.5, 0.5]);
  });
}

/** Dark ashlar stone blocks. 1 texture = 2 m. */
export function stoneTexture(dark = false) {
  const key = dark ? 'stone-dark' : 'stone';
  return memo(key, () => {
    const { c, ctx } = canvas(512, 512);
    const r = rng(dark ? 31 : 29);
    ctx.fillStyle = dark ? '#1c1828' : '#4b4458';
    ctx.fillRect(0, 0, 512, 512);
    const rowH = 128;
    for (let y = 0; y < 512; y += rowH) {
      let x = (y / rowH) % 2 ? -96 : 0;
      while (x < 512) {
        const w = 160 + r() * 96;
        const t = (dark ? 30 : 70) + r() * (dark ? 18 : 25);
        ctx.fillStyle = `rgb(${t},${t - 6},${t + 14})`;
        ctx.fillRect(x + 3, y + 3, w - 6, rowH - 6);
        for (let k = 0; k < 40; k++) {
          ctx.fillStyle = `rgba(255,255,255,${r() * 0.04})`;
          ctx.fillRect(x + r() * w, y + r() * rowH, 2 + r() * 6, 2 + r() * 6);
        }
        x += w;
      }
    }
    return finish(key, c, [0.5, 0.5]);
  });
}

/** Coffered wood ceiling. 1 texture = 2 m. */
export function woodCeilingTexture() {
  return memo('woodCeiling', () => {
    const { c, ctx } = canvas(256, 256);
    ctx.fillStyle = '#2a1810';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#3b2417';
    ctx.fillRect(20, 20, 216, 216);
    ctx.strokeStyle = 'rgba(216,180,106,0.3)';
    ctx.lineWidth = 3;
    ctx.strokeRect(32, 32, 192, 192);
    return finish('woodCeiling', c, [0.5, 0.5]);
  });
}

/**
 * Transparent mandala/rune ring, drawn in white so materials can tint it.
 * Used for floor seals, shields and portals.
 */
export function mandalaTexture(variant = 0) {
  const key = `mandala-${variant}`;
  return memo(key, () => {
    const size = 1024;
    const { c, ctx } = canvas(size, size);
    const cx = size / 2;
    ctx.translate(cx, cx);
    ctx.strokeStyle = '#fff';
    ctx.fillStyle = '#fff';
    ctx.lineCap = 'round';
    const ring = (r: number, w: number) => {
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    };
    const R = size * 0.47;
    ring(R, 10);
    ring(R * 0.93, 4);
    ring(R * 0.62, 6);
    ring(R * 0.3, 5);
    // Rune band between the outer rings.
    const glyphs = 36;
    ctx.lineWidth = 4;
    for (let i = 0; i < glyphs; i++) {
      ctx.save();
      ctx.rotate((i / glyphs) * Math.PI * 2);
      ctx.translate(0, -R * 0.965 + 6);
      const g = (i * 7 + variant * 3) % 5;
      ctx.beginPath();
      if (g === 0) {
        ctx.moveTo(-8, -10);
        ctx.lineTo(0, 10);
        ctx.lineTo(8, -10);
      } else if (g === 1) {
        ctx.moveTo(-8, 0);
        ctx.lineTo(8, 0);
        ctx.moveTo(0, -10);
        ctx.lineTo(0, 10);
      } else if (g === 2) {
        ctx.arc(0, 0, 8, 0, Math.PI * 1.5);
      } else if (g === 3) {
        ctx.moveTo(-8, 10);
        ctx.lineTo(0, -10);
        ctx.lineTo(8, 10);
        ctx.moveTo(-5, 3);
        ctx.lineTo(5, 3);
      } else {
        ctx.moveTo(-8, -8);
        ctx.lineTo(8, 8);
        ctx.moveTo(8, -8);
        ctx.lineTo(-8, 8);
      }
      ctx.stroke();
      ctx.restore();
    }
    // Interlocking squares (an original sigil, not a franchise symbol).
    ctx.lineWidth = 6;
    for (let k = 0; k < 2; k++) {
      ctx.save();
      ctx.rotate((k * Math.PI) / 4 + variant * 0.2);
      const s = R * 0.62 * Math.SQRT1_2;
      ctx.strokeRect(-s, -s, s * 2, s * 2);
      ctx.restore();
    }
    // Petals
    const petals = variant === 1 ? 12 : 8;
    ctx.lineWidth = 4;
    for (let i = 0; i < petals; i++) {
      ctx.save();
      ctx.rotate((i / petals) * Math.PI * 2);
      ctx.beginPath();
      ctx.moveTo(0, -R * 0.3);
      ctx.quadraticCurveTo(R * 0.12, -R * 0.46, 0, -R * 0.6);
      ctx.quadraticCurveTo(-R * 0.12, -R * 0.46, 0, -R * 0.3);
      ctx.stroke();
      ctx.restore();
    }
    // Spokes
    ctx.lineWidth = 3;
    for (let i = 0; i < 24; i++) {
      ctx.save();
      ctx.rotate((i / 24) * Math.PI * 2);
      ctx.beginPath();
      ctx.moveTo(0, -R * 0.62);
      ctx.lineTo(0, -R * 0.9);
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.08, 0, Math.PI * 2);
    ctx.fill();
    const t = finish(key, c, [1, 1]);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
}

/** Soft radial glow sprite. */
export function glowTexture() {
  return memo('glow', () => {
    const { c, ctx } = canvas(128, 128);
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const t = finish('glow', c, [1, 1]);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
}

/** Woven rug with border, in sanctum colours. */
export function rugTexture(variant = 0) {
  const key = `rug-${variant}`;
  return memo(key, () => {
    const { c, ctx } = canvas(256, 512);
    const palettes = [
      ['#6e1f2e', '#d8b46a', '#2a1f4a'],
      ['#233a5e', '#d8b46a', '#6e1f2e'],
      ['#3a1a2a', '#c98a3a', '#1e1838'],
    ];
    const [base, gold, accent] = palettes[variant % palettes.length];
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 256, 512);
    ctx.strokeStyle = gold;
    ctx.lineWidth = 8;
    ctx.strokeRect(14, 14, 228, 484);
    ctx.lineWidth = 3;
    ctx.strokeRect(28, 28, 200, 456);
    ctx.fillStyle = accent;
    ctx.fillRect(36, 36, 184, 440);
    ctx.strokeStyle = gold;
    ctx.lineWidth = 2;
    for (let y = 70; y < 470; y += 60) {
      ctx.beginPath();
      ctx.moveTo(128, y - 22);
      ctx.lineTo(160, y);
      ctx.lineTo(128, y + 22);
      ctx.lineTo(96, y);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(128, y, 6, 0, Math.PI * 2);
      ctx.stroke();
    }
    const t = finish(key, c, [1, 1]);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
}

/** Stained glass panel (emissive). */
export function stainedGlassTexture(variant = 0) {
  const key = `glass-${variant}`;
  return memo(key, () => {
    const { c, ctx } = canvas(256, 512);
    const r = rng(41 + variant);
    const palettes = [
      ['#ff9a2e', '#7a2fd0', '#2d7bd6', '#d8b46a'],
      ['#ff6a3d', '#3fb6a8', '#d8b46a', '#5b2fa8'],
      ['#ffb347', '#c8324a', '#3a4fd0', '#f3e7cf'],
      ['#ff7a1a', '#ff3b4e', '#ffd08a', '#5a1a2b'],
    ];
    const pal = palettes[variant % palettes.length];
    ctx.fillStyle = '#120c1e';
    ctx.fillRect(0, 0, 256, 512);
    // Leaded cells
    for (let i = 0; i < 70; i++) {
      ctx.fillStyle = pal[Math.floor(r() * pal.length)];
      ctx.globalAlpha = 0.65 + r() * 0.35;
      ctx.beginPath();
      const x = r() * 256;
      const y = r() * 512;
      ctx.moveTo(x, y);
      for (let k = 0; k < 4; k++) ctx.lineTo(x + (r() - 0.5) * 90, y + (r() - 0.5) * 90);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#120c1e';
    ctx.lineWidth = 5;
    for (let i = 0; i < 26; i++) {
      ctx.beginPath();
      ctx.moveTo(r() * 256, r() * 512);
      ctx.lineTo(r() * 256, r() * 512);
      ctx.stroke();
    }
    // Central medallion
    ctx.strokeStyle = '#d8b46a';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(128, 200, 70, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(128, 200, 40, 0, Math.PI * 2);
    ctx.stroke();
    // Arched top mask
    ctx.globalCompositeOperation = 'destination-in';
    ctx.beginPath();
    ctx.moveTo(0, 512);
    ctx.lineTo(0, 128);
    ctx.arc(128, 128, 128, Math.PI, 0);
    ctx.lineTo(256, 512);
    ctx.closePath();
    ctx.fill();
    return finish(key, c, [1, 1]);
  });
}

/** Night-sky dimension seen through the great window. */
export function skyTexture() {
  return memo('sky', () => {
    const { c, ctx } = canvas(512, 512);
    const r = rng(53);
    const g = ctx.createRadialGradient(256, 300, 20, 256, 256, 360);
    g.addColorStop(0, '#5b4bb0');
    g.addColorStop(0.45, '#2a1f63');
    g.addColorStop(1, '#0d0a26');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 300; i++) {
      ctx.fillStyle = `rgba(255,${200 + r() * 55},${180 + r() * 75},${0.3 + r() * 0.7})`;
      const s = r() * 1.8;
      ctx.fillRect(r() * 512, r() * 512, s, s);
    }
    // Skyline silhouette
    ctx.fillStyle = '#0a0818';
    let x = 0;
    while (x < 512) {
      const w = 20 + r() * 50;
      const h = 60 + r() * 150;
      ctx.fillRect(x, 512 - h, w, h);
      x += w + 2;
    }
    return finish('sky', c, [1, 1]);
  });
}

/** Painting canvases for frames. */
export function paintingTexture(variant = 0) {
  const key = `painting-${variant}`;
  return memo(key, () => {
    const { c, ctx } = canvas(256, 320);
    const r = rng(61 + variant);
    const g = ctx.createLinearGradient(0, 0, 0, 320);
    const tops = ['#3a2a5a', '#5a3a2a', '#1f3a4a'];
    g.addColorStop(0, tops[variant % 3]);
    g.addColorStop(1, '#120c1e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 320);
    if (variant === 1) {
      // Hooded figure portrait
      ctx.fillStyle = '#1a1020';
      ctx.beginPath();
      ctx.ellipse(128, 330, 110, 150, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#c9a07a';
      ctx.beginPath();
      ctx.ellipse(128, 150, 42, 54, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2a1a30';
      ctx.beginPath();
      ctx.ellipse(128, 130, 62, 80, 0, Math.PI, Math.PI * 2);
      ctx.fill();
    } else {
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = `rgba(${200 + r() * 55},${120 + r() * 80},${40 + r() * 60},0.35)`;
        ctx.beginPath();
        ctx.arc(r() * 256, 80 + r() * 160, 20 + r() * 60, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255,170,80,0.7)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(128, 150, 60, 0, Math.PI * 2);
      ctx.stroke();
    }
    return finish(key, c, [1, 1]);
  });
}

export function disposeTextures() {
  for (const t of cache.values()) t.dispose();
  cache.clear();
}
