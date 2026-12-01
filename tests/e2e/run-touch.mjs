/**
 * Phone / touch-screen browser tests: real multi-touch input through the
 * Chrome DevTools protocol on emulated phones (landscape and portrait).
 * Covers the invisible touch zones (move, look, sprint, jump, blast, shield,
 * interact, pause), the tappable spell row and objectives, story controls
 * (dialogue, cinematics), phone defaults, layout, and one-hand camera
 * gestures with a fake phone camera.
 *
 *   npm run e2e:touch            # all
 *   npm run e2e:touch -- look    # tests whose name contains "look"
 */
import { join } from 'node:path';
import { chromium } from 'playwright';
import { GL_ARGS, OUT, ROOT, ctx, openPages, assert, face, recordSpells, runSuite, spells, teleport, waitFor, watchErrors } from './helpers.mjs';
import { buildFakeWebcam } from './fixtures.mjs';

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

const LANDSCAPE = { width: 915, height: 412 };
const PORTRAIT = { width: 412, height: 915 };

/** A phone-like page (touch, mobile viewport) with a CDP session for multi-touch. */
async function phone(browser, { viewport = LANDSCAPE, story = false, query = 'testhooks&nointro&nofullscreen' } = {}) {
  const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const page = await context.newPage();
  openPages.add(page);
  page.once('close', () => context.close().catch(() => {}));
  const errors = watchErrors(page);
  const cdp = await context.newCDPSession(page);
  await page.goto(`${ctx.BASE}/?${query}`);
  await page.waitForSelector('[data-testid=menu-start]', { timeout: 90000 });
  await page.evaluate(() => {
    window.__mystic.settings.getState().set('quality', 'low');
    window.__mystic.settings.getState().set('cameraChoice', 'off');
  });
  return { page, cdp, errors, viewport };
}

/** Starts a game by tapping "New game" like a player would. */
async function tapStart(p, { story = false } = {}) {
  await p.page.tap('[data-testid=menu-start]');
  await waitFor(p.page, () => window.__mystic.game.getState().screen === 'playing', null, 30000, 'playing');
  await waitFor(p.page, () => window.__mystic.playerState.position.z > 20, null, 30000, 'spawned');
  if (!story)
    await p.page.evaluate(() => {
      window.__mystic.campaignStore.getState().unlockAll();
      window.__mystic.settings.getState().set('cinematics', false);
      window.__mystic.cinematic.getState().clear();
    });
  await waitFor(p.page, () => window.__mystic.game.getState().story === null, null, 20000, 'no story moment');
  await p.page.waitForSelector('[data-testid=touch-layer]');
}

const pts = (list) => list.map(([x, y], i) => ({ x, y, id: list[i][2] ?? i }));
const touch = (p, type, list) => p.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts(list) });

/** One finger: down at `from`, glide to `to` over `ms`, optionally hold, then lift. */
async function drag(p, from, to, ms = 400, holdMs = 0, id = 1) {
  await touch(p, 'touchStart', [[from[0], from[1], id]]);
  const steps = Math.max(2, Math.round(ms / 40));
  for (let i = 1; i <= steps; i++) {
    const k = i / steps;
    await touch(p, 'touchMove', [[from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k, id]]);
    await p.page.waitForTimeout(ms / steps);
  }
  if (holdMs) await p.page.waitForTimeout(holdMs);
  await touch(p, 'touchEnd', []);
}

/** A quick tap: down and up sent together (each CDP round trip waits for a frame here). */
async function tapAt(p, x, y) {
  await Promise.all([touch(p, 'touchStart', [[x, y, 7]]), touch(p, 'touchEnd', [])]);
}

async function hold(p, x, y, ms) {
  await touch(p, 'touchStart', [[x, y, 8]]);
  await p.page.waitForTimeout(ms);
  await touch(p, 'touchEnd', []);
}

const player = (page) => page.evaluate(() => { const s = window.__mystic.playerState; return { pos: s.position.toArray(), yaw: s.yaw, pitch: s.pitch, vy: s.velocity.y, sprinting: s.sprinting, grounded: s.grounded }; });
const left = (p) => [p.viewport.width * 0.2, p.viewport.height * 0.7];
const right = (p) => [p.viewport.width * 0.72, p.viewport.height * 0.5];

// ------------------------------------------------------------------------ tests

test('phone: touch mode, start by tapping, no on-screen buttons, phone defaults', async ({ browser }) => {
  const p = await phone(browser);
  const info = await p.page.evaluate(() => ({ touch: window.__mystic.touch.getState().active, quality: window.__mystic.settings.getState().quality, two: window.__mystic.settings.getState().twoHandedSpells }));
  assert(info.touch, 'touch mode detected on a phone');
  assert(info.quality === 'low', `phone default quality is low (got ${info.quality})`);
  assert(info.two === false, 'phone default is one-hand spell gestures');
  const blurb = await p.page.textContent('.title-footnote');
  assert(/Drag on the left/.test(blurb), 'menu explains touch controls');
  await tapStart(p);
  const ui = await p.page.evaluate(() => ({
    clickToPlay: !!document.querySelector('[data-testid=click-to-play]'),
    hudButtons: [...document.querySelectorAll('.hud button')].filter((b) => b.offsetParent !== null).length,
    layerVisible: getComputedStyle(document.querySelector('[data-testid=touch-layer]')).backgroundColor,
    layerChildren: document.querySelector('[data-testid=touch-layer]').children.length,
    hint: document.querySelector('.objectives-hint')?.textContent ?? '',
  }));
  assert(!ui.clickToPlay, 'no "click to look around" on a phone');
  assert(ui.hudButtons === 0, `no buttons drawn on the HUD (found ${ui.hudButtons})`);
  assert(ui.layerChildren === 0 && /rgba\(0, 0, 0, 0\)|transparent/.test(ui.layerVisible), 'touch layer draws nothing');
  assert(/Drag on the left/.test(ui.hint), `objective hint uses touch wording (got "${ui.hint}")`);
  await p.page.screenshot({ path: join(OUT, 'touch-landscape.png') });
  assert(p.errors.length === 0, p.errors.join('; '));
});

test('phone: left drag walks (analogue), right drag looks, pushing far sprints', async ({ browser }) => {
  const p = await phone(browser);
  await tapStart(p);
  await teleport(p.page, [0, 0.05, 20], 0);
  await p.page.waitForTimeout(300);
  const a = await player(p.page);
  // Push the stick up (forward) and hold it.
  const [lx, ly] = left(p);
  await drag(p, [lx, ly], [lx, ly - 50], 200, 1500);
  const b = await player(p.page);
  const dz = b.pos[2] - a.pos[2];
  const dx = b.pos[0] - a.pos[0];
  assert(dz < -1.0 && Math.abs(dx) < Math.abs(dz) * 0.3, `walked forward (-z): dz ${dz.toFixed(2)}, dx ${dx.toFixed(2)}`);
  assert(Math.abs(b.yaw - a.yaw) < 0.01, 'moving does not turn the camera');
  // Strafe right.
  await drag(p, [lx, ly], [lx + 50, ly], 200, 1000);
  const c = await player(p.page);
  assert(c.pos[0] - b.pos[0] > 0.6, `strafed right: dx ${(c.pos[0] - b.pos[0]).toFixed(2)}`);
  // A light push moves slower than a full push.
  await teleport(p.page, [0, 0.05, 20], 0);
  await p.page.waitForTimeout(300);
  const s0 = await player(p.page);
  await drag(p, [lx, ly], [lx, ly - 22], 150, 1200);
  const s1 = await player(p.page);
  await teleport(p.page, [0, 0.05, 20], 0);
  await p.page.waitForTimeout(300);
  await drag(p, [lx, ly], [lx, ly - 56], 150, 1200);
  const s2 = await player(p.page);
  const slow = s0.pos[2] - s1.pos[2];
  const full = s0.pos[2] - s2.pos[2];
  assert(slow > 0.1 && slow < full * 0.75, `light push is slower (${slow.toFixed(2)} vs ${full.toFixed(2)} m)`);
  // Sprint: push far forward.
  await touch(p, 'touchStart', [[lx, ly, 3]]);
  for (let i = 1; i <= 6; i++) await touch(p, 'touchMove', [[lx, ly - i * 14, 3]]);
  await waitFor(p.page, () => window.__mystic.playerState.sprinting, null, 5000, 'sprinting');
  await touch(p, 'touchEnd', []);
  await waitFor(p.page, () => !window.__mystic.playerState.sprinting, null, 5000, 'sprint ends on release');
  // Look: drag right turns right (yaw decreases), drag up looks up.
  const d0 = await player(p.page);
  const [rx, ry] = right(p);
  await drag(p, [rx, ry], [rx + 150, ry - 60], 300);
  await p.page.waitForTimeout(200);
  const d1 = await player(p.page);
  assert(d1.yaw - d0.yaw < -0.5, `turned right: ${(d1.yaw - d0.yaw).toFixed(2)} rad`);
  assert(d1.pitch - d0.pitch > 0.15, `looked up: ${(d1.pitch - d0.pitch).toFixed(2)} rad`);
  const moved = Math.hypot(d1.pos[0] - d0.pos[0], d1.pos[2] - d0.pos[2]);
  assert(moved < 0.3, `looking does not move the player (${moved.toFixed(2)} m)`);
  assert(p.errors.length === 0, p.errors.join('; '));
});

test('phone: move and look at the same time with two thumbs', async ({ browser }) => {
  const p = await phone(browser);
  await tapStart(p);
  await teleport(p.page, [0, 0.05, 20], 0);
  await p.page.waitForTimeout(300);
  const a = await player(p.page);
  const [lx, ly] = left(p);
  const [rx, ry] = right(p);
  await touch(p, 'touchStart', [[lx, ly, 1]]);
  await touch(p, 'touchMove', [[lx, ly - 50, 1]]);
  await touch(p, 'touchStart', [[lx, ly - 50, 1], [rx, ry, 2]]);
  for (let i = 1; i <= 10; i++) {
    await touch(p, 'touchMove', [[lx, ly - 50, 1], [rx + i * 12, ry, 2]]);
    await p.page.waitForTimeout(80);
  }
  await p.page.waitForTimeout(600);
  await touch(p, 'touchEnd', []);
  const b = await player(p.page);
  assert(Math.hypot(b.pos[0] - a.pos[0], b.pos[2] - a.pos[2]) > 1, 'moved while looking');
  assert(b.yaw - a.yaw < -0.5, 'turned while moving');
  assert(p.errors.length === 0, p.errors.join('; '));
});

test('phone: tap left jumps; tap right fires a blast; hold right raises and drops the shield', async ({ browser }) => {
  const p = await phone(browser);
  await tapStart(p);
  await recordSpells(p.page);
  await teleport(p.page, [0, 0.05, 20], 0);
  await p.page.waitForTimeout(500);
  const y0 = (await player(p.page)).pos[1];
  const [lx, ly] = left(p);
  await tapAt(p, lx, ly);
  await waitFor(p.page, (y) => window.__mystic.playerState.position.y > y + 0.3, y0, 4000, 'jumped');
  await waitFor(p.page, () => window.__mystic.playerState.grounded, null, 6000, 'landed');
  const [rx, ry] = right(p);
  await tapAt(p, rx, ry);
  await waitFor(p.page, () => window.__spells.some((s) => s.startsWith('activate:CAST_ENERGY_BLAST')), null, 6000, 'blast from a tap');
  const before = (await spells(p.page)).length;
  assert(!(await spells(p.page)).some((s) => s.includes('CAST_SHIELD')), 'a tap is not a shield');
  await touch(p, 'touchStart', [[rx, ry, 4]]);
  await waitFor(p.page, () => window.__mystic.SpellSystem.isActive('CAST_SHIELD'), null, 5000, 'shield up while held');
  await p.page.waitForTimeout(700);
  assert(await p.page.evaluate(() => window.__mystic.SpellSystem.isActive('CAST_SHIELD')), 'shield stays up while the finger stays down');
  await touch(p, 'touchEnd', []);
  await waitFor(p.page, () => !window.__mystic.SpellSystem.isActive('CAST_SHIELD'), null, 5000, 'shield drops on release');
  const after = await spells(p.page);
  assert(!after.slice(before).some((s) => s.startsWith('activate:CAST_ENERGY_BLAST')), 'releasing the shield does not also fire a blast');
  // Browsers also send emulated mouse clicks after taps: they must not cast extra blasts.
  const blasts = after.filter((s) => s.startsWith('activate:CAST_ENERGY_BLAST')).length;
  assert(blasts === 1, `exactly one blast from one tap (got ${blasts})`);
  assert(p.errors.length === 0, p.errors.join('; '));
});

test('phone: tap-and-hold on the left holds jump (cloak glide), long-press descends in astral form', async ({ browser }) => {
  const p = await phone(browser);
  await tapStart(p);
  const [lx, ly] = left(p);
  await teleport(p.page, [0, 0.05, 20], 0);
  await p.page.waitForTimeout(400);
  await Promise.all([touch(p, 'touchStart', [[lx, ly, 7]]), touch(p, 'touchEnd', []), touch(p, 'touchStart', [[lx, ly, 5]])]);
  await p.page.waitForTimeout(250);
  const held = await p.page.evaluate(() => window.__mystic.InputManager.isDown('jump'));
  await touch(p, 'touchEnd', []);
  const released = await p.page.evaluate(() => window.__mystic.InputManager.isDown('jump'));
  assert(held && !released, `tap then hold keeps jump held (held ${held}, after ${released})`);
  // Long press (no movement) = descend.
  await waitFor(p.page, () => window.__mystic.playerState.grounded, null, 6000, 'landed');
  await p.page.waitForTimeout(400);
  await touch(p, 'touchStart', [[lx, ly, 6]]);
  await p.page.waitForTimeout(800);
  const desc = await p.page.evaluate(() => window.__mystic.InputManager.isDown('descend'));
  await touch(p, 'touchEnd', []);
  assert(desc, 'long-press on the left holds descend');
  assert(!(await p.page.evaluate(() => window.__mystic.InputManager.isDown('descend'))), 'descend released');
  assert(p.errors.length === 0, p.errors.join('; '));
});

test('phone: tapping interacts with what is highlighted, tapping again closes the panel', async ({ browser }) => {
  const p = await phone(browser);
  await tapStart(p);
  await recordSpells(p.page);
  // A journal page in the foyer opens an inspect panel.
  const target = await p.page.evaluate(() => {
    const it = window.__mystic.Interactables.all().find((i) => i.region === 'sanctum' && /journal|lore|book|note/i.test(i.id) && (!i.enabled || i.enabled()));
    return it ? { id: it.id, pos: it.position.toArray() } : null;
  });
  assert(target, 'found a readable object in the Sanctum');
  const stand = [target.pos[0] + 1.2, 0.05, target.pos[2] + 1.2];
  await teleport(p.page, stand, 0);
  await face(p.page, target.pos);
  await waitFor(p.page, (i) => window.__mystic.game.getState().prompt?.id === i, target.id, 8000, 'prompt');
  const tag = await p.page.textContent('[data-testid=interact-prompt]');
  assert(/Tap/.test(tag), `prompt says Tap (got "${tag}")`);
  const [rx, ry] = right(p);
  await tapAt(p, rx, ry);
  await waitFor(p.page, () => !!window.__mystic.game.getState().inspect, null, 6000, 'inspect panel opens');
  assert(!(await spells(p.page)).some((s) => s.includes('ENERGY_BLAST')), 'interacting did not fire a blast');
  const close = await p.page.textContent('[data-testid=inspect-panel] .close-hint');
  assert(/Tap to close/.test(close), 'panel says tap to close');
  await tapAt(p, ...left(p));
  await waitFor(p.page, () => !window.__mystic.game.getState().inspect, null, 6000, 'panel closes on tap');
  assert(p.errors.length === 0, p.errors.join('; '));
});

test('phone: spell row slots cast on tap and sustain while held', async ({ browser }) => {
  const p = await phone(browser);
  await tapStart(p);
  await recordSpells(p.page);
  await teleport(p.page, [0, 0.05, 20], 0);
  await p.page.waitForTimeout(400);
  const slot = async (n) => {
    const b = await p.page.locator(`[data-testid=spell-slot-${n}]`).boundingBox();
    return [b.x + b.width / 2, b.y + b.height / 2];
  };
  const [wx, wy] = await slot(3);
  await tapAt(p, wx, wy);
  await waitFor(p.page, () => window.__spells.some((s) => s.startsWith('activate:CAST_WHIP')), null, 6000, 'whip from its slot');
  const [sx, sy] = await slot(1);
  await touch(p, 'touchStart', [[sx, sy, 9]]);
  await waitFor(p.page, () => window.__mystic.SpellSystem.isActive('CAST_SHIELD'), null, 5000, 'shield from its slot');
  await p.page.waitForTimeout(600);
  assert(await p.page.evaluate(() => window.__mystic.SpellSystem.isActive('CAST_SHIELD')), 'held slot sustains');
  await touch(p, 'touchEnd', []);
  await waitFor(p.page, () => !window.__mystic.SpellSystem.isActive('CAST_SHIELD'), null, 5000, 'released');
  const s = await spells(p.page);
  assert(!s.some((x) => x.startsWith('activate:CAST_ENERGY_BLAST')), `slot taps do not leak into the look zone (${s.join(',')})`);
  const p0 = await player(p.page);
  assert(Math.abs(p0.yaw) < 0.05, 'tapping slots did not turn the camera');
  assert(p.errors.length === 0, p.errors.join('; '));
});

test('phone: two-finger tap pauses; tapping the objectives opens the journal', async ({ browser }) => {
  const p = await phone(browser);
  await tapStart(p);
  await Promise.all([
    touch(p, 'touchStart', [[300, 200, 1]]),
    touch(p, 'touchStart', [[300, 200, 1], [600, 220, 2]]),
    touch(p, 'touchEnd', [[300, 200, 1]]),
    touch(p, 'touchEnd', []),
  ]);
  await waitFor(p.page, () => window.__mystic.game.getState().screen === 'paused', null, 5000, 'paused');
  await p.page.screenshot({ path: join(OUT, 'touch-paused.png') });
  await p.page.tap('[data-testid=pause-resume]').catch(async () => p.page.getByText('Resume').first().tap());
  await waitFor(p.page, () => window.__mystic.game.getState().screen === 'playing', null, 5000, 'resumed');
  await p.page.waitForSelector('[data-testid=touch-layer]');
  await p.page.waitForSelector('[data-testid=objectives]');
  await p.page.tap('[data-testid=objectives]');
  await waitFor(p.page, () => window.__mystic.game.getState().overlay === 'codex', null, 5000, 'journal opens');
  await p.page.screenshot({ path: join(OUT, 'touch-journal.png') });
  const overflow = await p.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  assert(!overflow, 'no horizontal overflow');
  assert(p.errors.length === 0, p.errors.join('; '));
});

test('phone: story — hold the screen to skip a cinematic, tap through and hold to skip a conversation', async ({ browser }) => {
  const p = await phone(browser, { query: 'testhooks&nofullscreen' });
  await p.page.tap('[data-testid=menu-start]');
  await waitFor(p.page, () => !!window.__mystic.cinematic.getState().current, null, 20000, 'intro cinematic plays');
  const label = await p.page.textContent('.cine-skip');
  assert(/Hold the screen to skip/.test(label), `cinematic skip hint for touch (got "${label}")`);
  await hold(p, 450, 200, 1200);
  await waitFor(p.page, () => !window.__mystic.cinematic.getState().current, null, 8000, 'cinematic skipped by holding');
  // A conversation with Wong.
  await waitFor(p.page, () => window.__mystic.npcRuntime.has('wong'), null, 20000, 'Wong present');
  await p.page.evaluate(() => window.__mystic.dialogue.getState().start('wong'));
  await waitFor(p.page, () => !!window.__mystic.dialogue.getState().script, null, 5000, 'conversation open');
  await p.page.waitForTimeout(400);
  const hint = await p.page.textContent('[data-testid=dialogue] .dialogue-hint');
  assert(/Tap to/.test(hint) && /hold to skip/.test(hint), `dialogue hint for touch (got "${hint}")`);
  const s0 = await p.page.evaluate(() => { const d = window.__mystic.dialogue.getState(); return { shown: d.shown, line: d.line, node: d.nodeId }; });
  await tapAt(p, 450, 120);
  await p.page.waitForTimeout(300);
  await tapAt(p, 450, 120);
  await p.page.waitForTimeout(300);
  const s1 = await p.page.evaluate(() => { const d = window.__mystic.dialogue.getState(); return { shown: d.shown, line: d.line, node: d.nodeId, open: !!d.script }; });
  assert(!s1.open || s1.line !== s0.line || s1.node !== s0.node || s1.shown !== s0.shown, 'taps advance the conversation');
  if (s1.open) {
    await hold(p, 450, 120, 900);
    await waitFor(p.page, () => !window.__mystic.dialogue.getState().script, null, 5000, 'hold skips the conversation');
  }
  assert(p.errors.length === 0, p.errors.join('; '));
});

test('phone: portrait layout widens the view and fits the HUD', async ({ browser }) => {
  const p = await phone(browser, { viewport: PORTRAIT });
  await tapStart(p);
  await p.page.waitForTimeout(1200);
  const cam = await p.page.evaluate(() => {
    const fov = window.__mystic.settings.getState().fov;
    const c = document.querySelector('canvas');
    return { fov, aspect: c.clientWidth / c.clientHeight };
  });
  const overflow = await p.page.evaluate(() => {
    const bad = [];
    for (const sel of ['[data-testid=spell-bar]', '[data-testid=objectives]']) {
      const r = document.querySelector(sel)?.getBoundingClientRect();
      if (r && (r.left < 0 || r.right > window.innerWidth + 1)) bad.push(sel);
    }
    return bad;
  });
  assert(overflow.length === 0, `HUD fits the screen: ${overflow.join(', ')}`);
  await p.page.screenshot({ path: join(OUT, 'touch-portrait.png') });
  // Moving still works upright.
  await teleport(p.page, [0, 0.05, 20], 0);
  await p.page.waitForTimeout(300);
  const a = await player(p.page);
  await drag(p, [80, 700], [80, 640], 200, 1200);
  const b = await player(p.page);
  assert(a.pos[2] - b.pos[2] > 1, 'walked forward in portrait');
  assert(cam.aspect < 1, 'portrait canvas');
  assert(p.errors.length === 0, p.errors.join('; '));
});

test('desktop is unchanged: no touch mode, mouse click still casts', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  openPages.add(page);
  const errors = watchErrors(page);
  await page.goto(`${ctx.BASE}/?testhooks&nointro`);
  await page.waitForSelector('[data-testid=menu-start]', { timeout: 90000 });
  assert(!(await page.evaluate(() => window.__mystic.touch.getState().active)), 'no touch mode with a mouse');
  assert(await page.evaluate(() => window.__mystic.settings.getState().twoHandedSpells), 'desktop keeps two-hand gestures by default');
  await page.click('[data-testid=menu-start]');
  await waitFor(page, () => window.__mystic.game.getState().screen === 'playing', null, 30000, 'playing');
  assert(!(await page.$('[data-testid=touch-layer]')), 'no touch layer on desktop');
  assert(errors.length === 0, errors.join('; '));
});

test('phone camera: one-hand gesture mode tracks a hand from the front camera', async ({ y4m }) => {
  const browser = await chromium.launch({ args: [...GL_ARGS, '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${y4m}`] });
  try {
    const context = await browser.newContext({ viewport: LANDSCAPE, hasTouch: true, isMobile: true, deviceScaleFactor: 1, permissions: ['camera'] });
    const page = await context.newPage();
    const errors = watchErrors(page);
    await page.goto(`${ctx.BASE}/?testhooks&nointro&nofullscreen`);
    await page.waitForSelector('[data-testid=menu-start]', { timeout: 90000 });
    await page.tap('[data-testid=menu-calibration]');
    await page.waitForSelector('[data-testid=calib-enable-camera]');
    await page.tap('[data-testid=calib-enable-camera]');
    await waitFor(page, () => window.__mystic.tracking.getState().status === 'running', null, 90000, 'tracking running');
    await waitFor(page, () => !!window.__mystic.HandTrackingService.latest?.hands?.length, null, 30000, 'hand seen');
    const info = await page.evaluate(() => ({ two: window.__mystic.settings.getState().twoHandedSpells, aspect: window.__mystic.HandTrackingService.latest.aspect, runtime: window.__mystic.tracking.getState().runtime }));
    assert(info.two === false, 'one-hand gestures on the phone');
    assert(info.aspect > 0.5 && info.aspect < 2.5, `camera aspect reported (${info.aspect})`);
    const cards = await page.evaluate(() => [...document.querySelectorAll('[data-testid^=test-] p')].map((p) => p.textContent).join(' | '));
    assert(/Chop one open hand/.test(cards) && /Point one finger up/.test(cards) && /Roll one open hand forwards/.test(cards), 'calibration shows the one-hand gestures');
    assert(!/Needs two hands/.test(cards), 'no spell is marked two-hands-only');
    await page.screenshot({ path: join(OUT, 'touch-camera.png') });
    assert(errors.length === 0, errors.join('; '));
    await context.close();
  } finally {
    await browser.close();
  }
});

await runSuite(tests, async () => {
  const browser = await chromium.launch({ args: GL_ARGS });
  const y4m = await buildFakeWebcam(join(ROOT, 'test-results', 'fixtures'));
  return { browser, y4m, close: () => browser.close() };
});
