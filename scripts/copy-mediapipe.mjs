// Copies MediaPipe Tasks Vision WASM runtime files out of node_modules into
// /public so the game can serve them locally (no CDN needed at runtime).
import { cpSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const dest = join(root, 'public', 'mediapipe', 'wasm');

if (!existsSync(src)) {
  console.warn('[copy-mediapipe] @mediapipe/tasks-vision not installed; skipping.');
  process.exit(0);
}
mkdirSync(dest, { recursive: true });
for (const file of [
  'vision_wasm_internal.js',
  'vision_wasm_internal.wasm',
  'vision_wasm_module_internal.js',
  'vision_wasm_module_internal.wasm',
]) {
  const from = join(src, file);
  const to = join(dest, file);
  if (existsSync(to) && statSync(to).size === statSync(from).size) continue;
  cpSync(from, to);
}
console.log('[copy-mediapipe] WASM runtime ready in public/mediapipe/wasm');
