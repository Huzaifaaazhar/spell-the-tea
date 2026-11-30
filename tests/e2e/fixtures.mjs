// Builds a fake webcam feed (Y4M) from public MediaPipe test photos of hands,
// so hand tracking can be exercised in headless Chromium without a camera.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const IMAGES = {
  woman_hands: 'https://storage.googleapis.com/mediapipe-tasks/hand_landmarker/woman_hands.jpg',
  fist: 'https://storage.googleapis.com/mediapipe-assets/fist.jpg',
  right_hands: 'https://storage.googleapis.com/mediapipe-assets/right_hands.jpg',
  pointing_up: 'https://storage.googleapis.com/mediapipe-assets/pointing_up.jpg',
};

export async function buildFakeWebcam(dir) {
  mkdirSync(dir, { recursive: true });
  const out = join(dir, 'hands.y4m');
  if (existsSync(out)) return out;
  for (const [name, url] of Object.entries(IMAGES)) {
    const file = join(dir, `${name}.jpg`);
    if (existsSync(file)) continue;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Could not download ${url}: ${res.status}`);
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  // Single right hand (right half of right_hands.jpg).
  const single = join(dir, 'right_single.jpg');
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', join(dir, 'right_hands.jpg'), '-vf', 'crop=iw/2:ih:iw/2:0', single]);
  // Sequence: two open palms → fist → open hand → pointing → empty frame.
  const segments = [
    ['woman_hands.jpg', 3.0],
    ['fist.jpg', 2.0],
    ['right_single.jpg', 2.0],
    ['pointing_up.jpg', 2.0],
  ];
  const args = ['-hide_banner', '-loglevel', 'error', '-y'];
  for (const [img, dur] of segments) args.push('-loop', '1', '-t', String(dur), '-i', join(dir, img));
  args.push('-f', 'lavfi', '-t', '1.2', '-i', 'color=c=0x5a5a5a:s=640x480:r=15');
  const n = segments.length;
  const scale = segments
    .map((_, i) => `[${i}:v]scale=640:480:force_original_aspect_ratio=decrease,pad=640:480:(ow-iw)/2:(oh-ih)/2:color=0x5a5a5a,fps=15,format=yuv420p,setsar=1[v${i}]`)
    .join(';');
  const filter = `${scale};[${n}:v]format=yuv420p,setsar=1[v${n}];${Array.from({ length: n + 1 }, (_, i) => `[v${i}]`).join('')}concat=n=${n + 1}:v=1:a=0[out]`;
  args.push('-filter_complex', filter, '-map', '[out]', '-pix_fmt', 'yuv420p', out);
  execFileSync('ffmpeg', args);
  return out;
}
