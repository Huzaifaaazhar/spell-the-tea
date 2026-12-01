/**
 * Camera / gesture onboarding: the game asks for the camera when play starts,
 * turning it on triggers the browser permission request and gesture casting,
 * real hand tracking (fake camera fed with photos of hands) casts spells in
 * the game, the choice is remembered across visits, and refusing or a blocked
 * camera keeps the game playable. Desktop and phone.
 *
 *   npm run e2e:camera
 */
import { join } from 'node:path';
import { chromium } from 'playwright';
import { GL_ARGS, OUT, ROOT, ctx, openPages, assert, runSuite, waitFor, watchErrors } from './helpers.mjs';
import { buildFakeWebcam } from './fixtures.mjs';

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

const camArgs = (y4m) => [...GL_ARGS, '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${y4m}`];

async function open(context, query = 'testhooks&nointro&nofullscreen') {
  const page = await context.newPage();
  openPages.add(page);
  const errors = watchErrors(page);
  // Count camera permission requests the page makes.
  await page.addInitScript(() => {
    window.__gumCalls = 0;
    const md = navigator.mediaDevices;
    if (md?.getUserMedia) {
      const orig = md.getUserMedia.bind(md);
      md.getUserMedia = (c) => {
        window.__gumCalls++;
        return orig(c);
      };
    }
  });
  await page.goto(`${ctx.BASE}/?${query}`);
  await page.waitForSelector('[data-testid=menu-start]', { timeout: 90000 });
  await page.evaluate(() => window.__mystic.settings.getState().set('quality', 'low'));
  return { page, errors };
}

async function recordGestureCasts(page) {
  await page.evaluate(() => {
    window.__gestureCasts = [];
    window.__mystic.SpellSystem.subscribe((e) => {
      if (e.kind === 'activate' && e.spell.source === 'gesture') window.__gestureCasts.push(e.spell.type);
    });
  });
}

const press = (page, sel, touch) => (touch ? page.tap(sel) : page.click(sel));

async function startAndAccept(page, touch = false) {
  const gum0 = await page.evaluate(() => window.__gumCalls);
  await press(page, '[data-testid=menu-start]', touch);
  await page.waitForSelector('[data-testid=camera-prompt]', { timeout: 20000 });
  assert((await page.evaluate(() => window.__gumCalls)) === gum0, 'no camera request before the player chooses');
  await page.screenshot({ path: join(OUT, `camera-prompt${touch ? '-phone' : ''}.png`) });
  await press(page, '[data-testid=camera-prompt-yes]', touch);
  await waitFor(page, () => window.__mystic.tracking.getState().status === 'running', null, 90000, 'tracking running');
  await waitFor(page, () => !document.querySelector('[data-testid=camera-prompt]'), null, 10000, 'prompt closes');
  assert((await page.evaluate(() => window.__gumCalls)) > gum0, 'the camera was requested');
  const s = await page.evaluate(() => ({ casting: window.__mystic.settings.getState().gestureCasting, choice: window.__mystic.settings.getState().cameraChoice }));
  assert(s.casting && s.choice === 'on', `gesture casting on and remembered (${JSON.stringify(s)})`);
}

// ------------------------------------------------------------------------ tests

test('desktop: starting play asks about the camera; turning it on casts spells from real hand gestures', async ({ y4m }) => {
  const browser = await chromium.launch({ args: camArgs(y4m) });
  try {
    const context = await browser.newContext({ viewport: { width: 960, height: 540 }, permissions: ['camera'] });
    const { page, errors } = await open(context);
    await startAndAccept(page);
    await page.evaluate(() => window.__mystic.campaignStore.getState().unlockAll());
    await recordGestureCasts(page);
    await waitFor(page, () => window.__gestureCasts.length > 0, null, 90000, 'a spell cast by a hand gesture in the game');
    console.log(`      cast by gesture: ${(await page.evaluate(() => window.__gestureCasts)).join(', ')}`);
    await page.screenshot({ path: join(OUT, 'camera-casting.png') });

    // Next visit: the choice is remembered and the camera comes back on by itself, without asking.
    await page.reload();
    await page.waitForSelector('[data-testid=menu-continue]', { timeout: 90000 });
    await page.click('[data-testid=menu-continue]');
    await waitFor(page, () => window.__mystic.tracking.getState().status === 'running', null, 90000, 'camera back on after continuing');
    await page.waitForTimeout(1500);
    assert(!(await page.$('[data-testid=camera-prompt]')), 'not asked again');
    assert(await page.evaluate(() => window.__mystic.settings.getState().gestureCasting), 'gesture casting on again');
    assert(errors.length === 0, errors.join('; '));
    await context.close();
  } finally {
    await browser.close();
  }
});

test('phone: tapping New game asks for the front camera; one-hand gestures are tracked', async ({ y4m }) => {
  const browser = await chromium.launch({ args: camArgs(y4m) });
  try {
    const context = await browser.newContext({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1, permissions: ['camera'] });
    const { page, errors } = await open(context);
    await startAndAccept(page, true);
    assert(!(await page.evaluate(() => window.__mystic.settings.getState().twoHandedSpells)), 'one-hand mode on the phone');
    await waitFor(page, () => !!window.__mystic.HandTrackingService.latest?.hands?.length, null, 30000, 'hand seen through the camera');
    await page.waitForSelector('[data-testid=touch-layer]', { timeout: 10000 });
    assert(errors.length === 0, errors.join('; '));
    await context.close();
  } finally {
    await browser.close();
  }
});

test('turning the camera on in Gesture calibration also turns on gesture casting for the game', async ({ y4m }) => {
  const browser = await chromium.launch({ args: camArgs(y4m) });
  try {
    const context = await browser.newContext({ viewport: { width: 960, height: 540 }, permissions: ['camera'] });
    const { page, errors } = await open(context);
    await page.click('[data-testid=menu-calibration]');
    await page.click('[data-testid=calib-enable-camera]');
    await waitFor(page, () => window.__mystic.tracking.getState().status === 'running', null, 90000, 'tracking running');
    assert(await page.evaluate(() => window.__mystic.settings.getState().gestureCasting), 'gesture casting is on after enabling the camera in calibration');
    await page.keyboard.press('Escape');
    await page.click('[data-testid=menu-start]');
    await waitFor(page, () => window.__mystic.game.getState().screen === 'playing', null, 30000, 'playing');
    await page.waitForTimeout(1500);
    assert(!(await page.$('[data-testid=camera-prompt]')), 'no need to ask: the camera is already on');
    await page.evaluate(() => window.__mystic.campaignStore.getState().unlockAll());
    await recordGestureCasts(page);
    await waitFor(page, () => window.__gestureCasts.length > 0, null, 90000, 'gesture cast in the game');
    assert(errors.length === 0, errors.join('; '));
    await context.close();
  } finally {
    await browser.close();
  }
});

test('"Not now" keeps the camera off and is remembered; a blocked camera explains itself and play continues', async ({ browser }) => {
  // No fake camera and no permission granted: the request is refused.
  const context = await browser.newContext({ viewport: { width: 960, height: 540 } });
  const { page, errors } = await open(context);
  await page.click('[data-testid=menu-start]');
  await page.waitForSelector('[data-testid=camera-prompt]', { timeout: 20000 });
  await page.click('[data-testid=camera-prompt-yes]');
  await page.waitForSelector('[data-testid=camera-prompt-error]', { timeout: 30000 });
  const msg = await page.textContent('[data-testid=camera-prompt-error]');
  assert(msg.length > 10, `explains the problem ("${msg.trim()}")`);
  await page.click('[data-testid=camera-prompt-no]');
  await waitFor(page, () => window.__mystic.game.getState().overlay === null, null, 5000, 'back to play');
  const s = await page.evaluate(() => window.__mystic.settings.getState().cameraChoice);
  assert(s === 'off', `remembered as off (${s})`);
  // Fresh visit: not asked again.
  await page.reload();
  await page.waitForSelector('[data-testid=menu-start]', { timeout: 90000 });
  await page.evaluate(() => window.__mystic.settings.getState().set('quality', 'low'));
  await page.click('[data-testid=menu-continue]').catch(() => page.click('[data-testid=menu-start]'));
  await waitFor(page, () => window.__mystic.game.getState().screen === 'playing', null, 30000, 'playing');
  await page.waitForTimeout(2000);
  assert(!(await page.$('[data-testid=camera-prompt]')), 'not asked again after "Not now"');
  assert(errors.filter((e) => !/camera|Permission|NotAllowed|NotFound|Requested device/i.test(e)).length === 0, errors.join('; '));
  await context.close();
});

await runSuite(tests, async () => {
  const browser = await chromium.launch({ args: GL_ARGS });
  const y4m = await buildFakeWebcam(join(ROOT, 'test-results', 'fixtures'));
  return { browser, y4m, close: () => browser.close() };
});
