/**
 * Browser end-to-end tests (Playwright + headless Chromium).
 *
 *   npm run e2e                 # starts Vite automatically if needed
 *   BASE_URL=http://localhost:5173 npm run e2e
 *
 * Covers: menu & viewports, movement, wall/prop collision, jumping, stairs,
 * interaction, keyboard spells, pause/resume, save/continue, camera
 * permission denied / missing camera, and real MediaPipe hand tracking from a
 * fake webcam feed built from photos of hands (recognition + gesture casts +
 * main-thread responsiveness).
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { buildFakeWebcam } from './fixtures.mjs';

const ROOT = resolve(new URL('../..', import.meta.url).pathname);
const OUT = join(ROOT, 'test-results', 'e2e');
mkdirSync(OUT, { recursive: true });
let BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const ONLY = process.argv[2];

const GL_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

async function reachable(url) {
  try {
    const r = await fetch(url);
    return r.ok;
  } catch {
    return false;
  }
}

async function ensureServer() {
  if (await reachable(BASE)) return null;
  BASE = 'http://localhost:5179';
  const proc = spawn('npx', ['vite', '--port', '5179', '--strictPort'], { cwd: ROOT, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) {
    if (await reachable(BASE)) return proc;
    await new Promise((r) => setTimeout(r, 500));
  }
  proc.kill();
  throw new Error('Could not start the Vite dev server');
}

// ---------------------------------------------------------------- helpers
function watchErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    // MediaPipe routes its native INFO/WARNING logs through console.error.
    if (/^(INFO|WARNING):|^[IW]\d{4} /.test(t)) return;
    if (t.includes('GPU stall') || t.includes('Permission denied') || t.includes('NotAllowedError') || t.includes('NotFoundError')) return;
    errors.push(`console: ${t}`);
  });
  return errors;
}

async function openGame(page, query = '') {
  // ?testhooks exposes read-only handles (window.__mystic) in production builds too.
  // nointro: these tests exercise the foundation systems, not the story's opening cinematic.
  await page.goto(`${BASE}/?testhooks&nointro${query ? `&${query.replace(/^\?/, '')}` : ''}`);
  await page.waitForSelector('[data-testid=menu-start]', { timeout: 90000 });
  await page.evaluate(() => { window.__mystic.settings.getState().set('quality', 'low'); window.__mystic.settings.getState().set('cameraChoice', 'off'); });
}

async function startGame(page) {
  await page.click('[data-testid=menu-start]');
  await page.waitForFunction(() => window.__mystic.game.getState().screen === 'playing');
  await page.waitForFunction(() => window.__mystic.playerState.position.z > 20, null, { timeout: 30000 });
  // Free play: every spell available (the campaign's spell unlocks are tested in run-campaign).
  await page.evaluate(() => {
    window.__mystic.campaignStore.getState().unlockAll();
    window.__mystic.settings.getState().set('cinematics', false);
  });
}

async function teleport(page, position, yaw = 0, pitch = 0) {
  await page.evaluate(([p, y, pi]) => (window.__mystic.playerState.teleport = { position: p, yaw: y, pitch: pi }), [position, yaw, pitch]);
  await page.waitForFunction(([x, z]) => {
    const p = window.__mystic.playerState.position;
    return Math.abs(p.x - x) < 0.05 && Math.abs(p.z - z) < 0.05;
  }, [position[0], position[2]], { timeout: 20000 });
  await page.waitForTimeout(300);
}

const pos = (page) => page.evaluate(() => window.__mystic.playerState.position.toArray());

/** Holds a key until `done(position)` is true or timeout; returns final position. */
async function holdUntil(page, key, predicate, timeoutMs = 25000) {
  await page.keyboard.down(key);
  try {
    await page.waitForFunction(predicate, null, { timeout: timeoutMs, polling: 100 });
  } catch {
    /* fall through: caller asserts */
  } finally {
    await page.keyboard.up(key);
  }
  return pos(page);
}

async function fps(page, ms = 2000) {
  return page.evaluate(
    (dur) =>
      new Promise((r) => {
        let n = 0;
        const t0 = performance.now();
        const f = () => {
          n++;
          if (performance.now() - t0 < dur) requestAnimationFrame(f);
          else r((n * 1000) / (performance.now() - t0));
        };
        requestAnimationFrame(f);
      }),
    ms,
  );
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

// ---------------------------------------------------------------- tests
const tests = [];
const test = (name, fn, opts = {}) => tests.push({ name, fn, opts });

test('menu loads without errors at several viewport sizes', async ({ browser }) => {
  for (const [w, h] of [
    [1280, 720],
    [1920, 1080],
    [390, 844],
    [820, 1180],
  ]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    const errors = watchErrors(page);
    await openGame(page);
    await page.waitForTimeout(1500);
    const layout = await page.evaluate(() => {
      const btns = [...document.querySelectorAll('.menu-item')].map((b) => b.getBoundingClientRect());
      return {
        overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
        allVisible: btns.every((r) => r.right <= window.innerWidth && r.bottom <= window.innerHeight && r.left >= 0),
        title: document.querySelector('.title-name')?.textContent,
      };
    });
    await page.screenshot({ path: join(OUT, `menu-${w}x${h}.png`) });
    assert(!layout.overflowX, `${w}x${h}: horizontal overflow`);
    assert(layout.allVisible, `${w}x${h}: menu buttons outside the viewport`);
    assert(layout.title?.includes('Mystic Arts'), 'title missing');
    assert(errors.length === 0, `${w}x${h}: ${errors.join('; ')}`);
    await page.close();
  }
});

test('first-person movement, sprint and jump', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
  const errors = watchErrors(page);
  await openGame(page);
  await startGame(page);
  await page.screenshot({ path: join(OUT, 'game-start.png') });
  const start = await pos(page);
  const after = await holdUntil(page, 'KeyW', () => window.__mystic.playerState.position.z < 25.5, 20000);
  assert(after[2] < start[2] - 1.5, `W should move forward (z ${start[2]} → ${after[2]})`);
  assert(Math.abs(after[0] - start[0]) < 0.2, 'forward movement should not drift sideways');
  // Jump
  await page.evaluate(() => {
    window.__maxY = 0;
    const f = () => {
      window.__maxY = Math.max(window.__maxY, window.__mystic.playerState.position.y);
      requestAnimationFrame(f);
    };
    f();
  });
  await page.keyboard.press('Space');
  await page.waitForFunction(() => window.__maxY > 0.5, null, { timeout: 15000 });
  await page.waitForFunction(() => window.__mystic.playerState.grounded && window.__mystic.playerState.position.y < 0.1, null, { timeout: 15000 });
  const maxY = await page.evaluate(() => window.__maxY);
  assert(maxY > 0.6 && maxY < 1.6, `jump height should be sensible, got ${maxY.toFixed(2)} m`);
  // Sprint vs walk speed (measured from velocity)
  // Clear 20 m run down the east side of the hall.
  await teleport(page, [3, 0.05, 17], 0);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1200);
  const walk = await page.evaluate(() => Math.hypot(window.__mystic.playerState.velocity.x, window.__mystic.playerState.velocity.z));
  await page.keyboard.down('ShiftLeft');
  await page.waitForTimeout(1200);
  const sprint = await page.evaluate(() => Math.hypot(window.__mystic.playerState.velocity.x, window.__mystic.playerState.velocity.z));
  await page.keyboard.up('ShiftLeft');
  await page.keyboard.up('KeyW');
  assert(walk > 3 && walk < 4.5, `walk speed ${walk.toFixed(2)}`);
  assert(sprint > walk + 1.5, `sprint ${sprint.toFixed(2)} should exceed walk ${walk.toFixed(2)}`);
  assert(errors.length === 0, errors.join('; '));
  await page.close();
});

test('collision with walls, furniture and columns', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  await openGame(page);
  await startGame(page);
  // Foyer west wall (interior face x = -4.75), facing west (yaw = +90°).
  await teleport(page, [-3, 0.05, 22], Math.PI / 2);
  let p = await holdUntil(page, 'KeyW', () => window.__mystic.playerState.position.x < -4.6, 6000);
  assert(p[0] > -4.75 + 0.3, `walked into the foyer wall: x=${p[0].toFixed(3)}`);
  assert(p[0] < -4.2, `should reach the wall: x=${p[0].toFixed(3)}`);
  // Bench against the same wall (x -4.65…-4.05, z 23.5…25.5).
  await teleport(page, [-2.5, 0.05, 24.5], Math.PI / 2);
  p = await holdUntil(page, 'KeyW', () => window.__mystic.playerState.position.x < -4.2, 6000);
  assert(p[0] > -4.05, `walked through the bench: x=${p[0].toFixed(3)}`);
  // Hall column at (6.5, 10.5), r = 0.55: approach from the west.
  await teleport(page, [4.5, 0.05, 10.5], -Math.PI / 2);
  p = await holdUntil(page, 'KeyW', () => window.__mystic.playerState.position.x > 6.2, 6000);
  // Column collider r=0.55 (visual shaft is 0.46), capsule r=0.32.
  assert(p[0] < 6.5 - 0.46 - 0.2, `walked into a column: x=${p[0].toFixed(3)}`);
  // Doorway is passable: foyer → hall.
  await teleport(page, [0, 0.05, 22.5], 0);
  p = await holdUntil(page, 'KeyW', () => window.__mystic.playerState.position.z < 18, 12000);
  assert(p[2] < 18.5, `could not walk through the hall doorway: z=${p[2].toFixed(2)}`);
  await page.close();
});

test('staircase climbs to the mezzanine and relic room', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  await openGame(page);
  await startGame(page);
  await teleport(page, [-10.1, 0.05, 14.3], 0);
  await page.keyboard.down('ShiftLeft');
  const p = await holdUntil(page, 'KeyW', () => window.__mystic.playerState.position.y > 4.8 && window.__mystic.playerState.position.z < -3.2, 40000);
  await page.keyboard.up('ShiftLeft');
  assert(p[1] > 4.8, `did not reach the top of the stairs: y=${p[1].toFixed(2)}`);
  // Walk along the mezzanine into the relic room.
  await teleport(page, [0, 5.05, -4.2], 0);
  const r = await holdUntil(page, 'KeyW', () => window.__mystic.game.getState().currentRoom === 'relics', 20000);
  const room = await page.evaluate(() => window.__mystic.game.getState().currentRoom);
  assert(room === 'relics', `expected relic room, got ${room} at ${r.map((n) => n.toFixed(1))}`);
  await page.screenshot({ path: join(OUT, 'relic-room.png') });
  await page.close();
});

test('interaction prompt and inspect panel', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  await openGame(page);
  await startGame(page);
  await teleport(page, [-17.3, 0.05, 10], -Math.PI / 2, -0.35);
  await page.waitForSelector('[data-testid=interact-prompt]', { timeout: 15000 });
  const text = await page.textContent('[data-testid=interact-prompt]');
  assert(text.includes('Codex'), `unexpected prompt: ${text}`);
  await page.keyboard.press('KeyE');
  await page.waitForSelector('[data-testid=inspect-panel]', { timeout: 10000 });
  await page.screenshot({ path: join(OUT, 'interaction-library.png') });
  const lore = await page.evaluate(() => window.__mystic.game.getState().discoveredLore);
  assert(lore.includes('codex'), 'lore not recorded');
  await page.keyboard.press('KeyE');
  await page.waitForSelector('[data-testid=inspect-panel]', { state: 'detached', timeout: 10000 });
  await page.close();
});

test('keyboard and mouse spell casting (fallback controls)', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = watchErrors(page);
  await openGame(page);
  await startGame(page);
  await teleport(page, [21, 0.05, 12], -Math.PI / 2 - 0.5); // training hall, facing the dummies
  await page.evaluate(() => {
    window.__casts = [];
    window.__mystic.SpellSystem.subscribe((e) => (e.kind === 'activate' || e.kind === 'rejected') && window.__casts.push(`${e.kind}:${e.spell.type}:${e.spell.source}`));
  });
  for (const k of ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit0']) {
    await page.keyboard.press(k);
    await page.waitForTimeout(k === 'Digit2' ? 500 : 900);
    if (k === 'Digit2') await page.screenshot({ path: join(OUT, 'spell-blast-core.png') });
  }
  await page.mouse.click(480, 270);
  const casts = await page.evaluate(() => window.__casts);
  for (const t of ['CAST_SHIELD', 'CAST_ENERGY_BLAST', 'CAST_WHIP', 'CAST_CRIMSON_BANDS', 'CAST_TIME_REVERSAL'])
    assert(casts.includes(`activate:${t}:keyboard`), `${t} not cast from keyboard (${casts.join(',')})`);
  // Cooldown prevents spamming: a second Time Manipulation right away is refused.
  await page.keyboard.press('Digit0');
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => window.__casts.filter((c) => c.includes('CAST_TIME_REVERSAL')));
  assert(after.includes('rejected:CAST_TIME_REVERSAL:keyboard'), `time cooldown not enforced (${after})`);
  assert(errors.length === 0, errors.join('; '));
  await page.close();
});

test('pause, resume, save and continue', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  await openGame(page);
  await startGame(page);
  await teleport(page, [3, 0.05, 12], 0.4);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__mystic.game.getState().screen === 'paused', null, { timeout: 10000 });
  await page.screenshot({ path: join(OUT, 'pause.png') });
  await page.click('[data-testid=pause-resume]');
  await page.waitForFunction(() => window.__mystic.game.getState().screen === 'playing');
  // Wait for the pointer lock to settle (Esc during a pending lock only cancels the lock).
  await page.waitForFunction(() => !!document.pointerLockElement || window.__mystic.InputManager.usingDragLook, null, { timeout: 10000 });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__mystic.game.getState().screen === 'paused', null, { timeout: 10000 });
  await page.click('[data-testid=pause-quit]');
  await page.waitForSelector('[data-testid=menu-continue]:not([disabled])', { timeout: 10000 });
  await page.click('[data-testid=menu-continue]');
  await page.waitForFunction(() => {
    const p = window.__mystic.playerState.position;
    return window.__mystic.game.getState().screen === 'playing' && Math.abs(p.x - 3) < 0.3 && Math.abs(p.z - 12) < 0.3;
  }, null, { timeout: 20000 });
  await page.close();
});

test('camera permission denied keeps the game playable', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 700 } });
  await ctx.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error('denied'), { name: 'NotAllowedError' }));
  });
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  await openGame(page);
  await page.click('[data-testid=menu-calibration]');
  await page.click('[data-testid=calib-enable-camera]');
  await page.waitForSelector('[data-testid=calib-camera-error]', { timeout: 15000 });
  const msg = await page.textContent('[data-testid=calib-camera-error]');
  assert(/blocked/i.test(msg), `unexpected error text: ${msg}`);
  await page.screenshot({ path: join(OUT, 'camera-denied.png') });
  await page.keyboard.press('Escape');
  await startGame(page);
  await page.keyboard.press('Digit2');
  await page.waitForFunction(() => window.__mystic.commandBus.recent().some((c) => c.type === 'CAST_ENERGY_BLAST'));
  assert(errors.length === 0, errors.join('; '));
  await ctx.close();
});

test('missing camera shows a clear message', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 700 } });
  await ctx.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error('none'), { name: 'NotFoundError' }));
  });
  const page = await ctx.newPage();
  await openGame(page);
  await page.click('[data-testid=menu-calibration]');
  await page.click('[data-testid=calib-enable-camera]');
  await page.waitForSelector('[data-testid=calib-camera-error]', { timeout: 15000 });
  const msg = await page.textContent('[data-testid=calib-camera-error]');
  assert(/No camera/i.test(msg), `unexpected: ${msg}`);
  await ctx.close();
});

test('webcam hand tracking: landmarks, poses, gestures, casting, responsiveness', async ({ y4m }) => {
  const browser = await chromium.launch({
    args: [...GL_ARGS, '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${y4m}`],
  });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ['camera'] });
    const page = await ctx.newPage();
    const errors = watchErrors(page);
    // Default (GPU-preferred) path; the worker benchmarks and may fall back to CPU.
    await openGame(page);
    await page.click('[data-testid=menu-calibration]');
    await page.click('[data-testid=calib-enable-camera]');
    await page.waitForFunction(() => window.__mystic.tracking.getState().status === 'running', null, { timeout: 90000 });
    const info = await page.evaluate(() => window.__mystic.tracking.getState());
    assert(info.runtime === 'worker', `tracking should run in a worker, got ${info.runtime}`);

    const seen = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const m = window.__mystic;
          const poses = new Set();
          const hands = new Set();
          const gestures = [];
          let maxHands = 0;
          let landmarkCount = 0;
          m.GestureEngine.onEvent((e) => e.type === 'complete' && gestures.push(e.gesture));
          const t0 = performance.now();
          const id = setInterval(() => {
            const frame = m.HandTrackingService.latest;
            maxHands = Math.max(maxHands, frame.hands.length);
            for (const h of frame.hands) {
              landmarkCount = Math.max(landmarkCount, h.landmarks.length);
              hands.add(h.handedness);
            }
            for (const h of Object.values(m.GestureEngine.recognizer.snapshot.hands)) if (h && h.pose !== 'NONE') poses.add(h.pose);
            if (performance.now() - t0 > 42000) {
              clearInterval(id);
              resolve({ poses: [...poses], hands: [...hands], maxHands, landmarkCount, gestures, delegate: m.tracking.getState().delegate, inference: m.tracking.getState().inferenceMs });
            }
          }, 150);
        }),
    );
    await page.screenshot({ path: join(OUT, 'calibration-tracking.png') });
    console.log('      tracking:', JSON.stringify(seen));
    assert(seen.landmarkCount === 21, '21 landmarks per hand expected');
    assert(seen.maxHands === 2, `both hands should be tracked at once (max ${seen.maxHands})`);
    assert(seen.hands.includes('Left') && seen.hands.includes('Right'), 'left and right hands should both be detected');
    for (const p of ['OPEN', 'FIST', 'POINT']) assert(seen.poses.includes(p), `pose ${p} never recognised (${seen.poses})`);
    // Recognition rate depends on how fast this machine runs the model; the
    // feed contains a held open palm (shield) and a fist→open burst (bolt).
    assert(seen.gestures.some((g) => g === 'shield' || g === 'blast'), `no spell gesture recognised (${seen.gestures})`);
    const noCasts = await page.evaluate(() => window.__mystic.commandBus.recent().filter((c) => c.source === 'gesture').length);
    assert(noCasts === 0, 'calibration test mode must not cast spells');

    // Turning the camera on also turned gesture casting on (calibration itself never casts).
    assert(await page.evaluate(() => window.__mystic.settings.getState().gestureCasting), 'enabling the camera turns gesture casting on');
    assert(await page.isChecked('[role=switch][aria-label="Use gestures to cast spells"]').catch(async () => (await page.getAttribute('[role=switch][aria-label="Use gestures to cast spells"]', 'aria-checked')) === 'true'), 'the switch shows it');
    await page.keyboard.press('Escape');
    await startGame(page);
    await page.evaluate(() => {
      window.__gestureCasts = [];
      window.__mystic.SpellSystem.subscribe((e) => e.kind === 'activate' && e.spell.source === 'gesture' && window.__gestureCasts.push(e.spell.type));
    });
    const fpsOn = await fps(page, 3000);
    await page.waitForFunction(() => window.__mystic.commandBus.recent().some((c) => c.source === 'gesture'), null, { timeout: 45000 });
    const cmds = await page.evaluate(() => window.__mystic.commandBus.recent().filter((c) => c.source === 'gesture').map((c) => `${c.type}:${c.phase}`));
    console.log('      gesture commands:', cmds.join(', '));
    // The full chain: a gesture-driven spell must actually activate (charge → effect).
    await page.waitForFunction(() => window.__gestureCasts.length > 0, null, { timeout: 20000 });
    console.log('      gesture spells activated:', (await page.evaluate(() => window.__gestureCasts)).join(', '));
    await page.screenshot({ path: join(OUT, 'gesture-cast-ingame.png') });
    // Tracking must not freeze the game: compare frame rate with tracking off.
    await page.evaluate(() => window.__mystic.HandTrackingService.stop());
    const fpsOff = await fps(page, 3000);
    console.log(`      fps with tracking ${fpsOn.toFixed(1)}, without ${fpsOff.toFixed(1)}`);
    assert(fpsOn > fpsOff * 0.55, `tracking slowed rendering too much (${fpsOn.toFixed(1)} vs ${fpsOff.toFixed(1)} fps)`);
    assert(errors.length === 0, errors.join('; '));
  } finally {
    await browser.close();
  }
});

// ---------------------------------------------------------------- runner
const server = await ensureServer();
const y4m = await buildFakeWebcam(join(ROOT, 'test-results', 'fixtures'));
const browser = await chromium.launch({ args: GL_ARGS });
let failed = 0;
for (const t of tests) {
  if (ONLY && !t.name.includes(ONLY)) continue;
  const t0 = Date.now();
  try {
    await t.fn({ browser, y4m });
    console.log(`  ✓ ${t.name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  } catch (err) {
    failed++;
    console.log(`  ✗ ${t.name}\n      ${err.message}`);
  }
}
await browser.close();
server?.kill();
console.log(failed ? `\n${failed} test(s) failed` : '\nAll e2e tests passed');
console.log(`Screenshots: ${OUT}`);
process.exit(failed ? 1 : 0);
