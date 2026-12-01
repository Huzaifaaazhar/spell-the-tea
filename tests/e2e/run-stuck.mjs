/**
 * "Never stuck" browser tests: walk the real player (keyboard, real physics)
 * through every doorway, into every wall and corner, and around every world,
 * and check they can always move away again. Also checks the safety net that
 * frees a player trapped inside something solid.
 *
 *   npm run e2e:stuck            # all
 *   npm run e2e:stuck -- doorway # tests whose name contains "doorway"
 */
import { join } from 'node:path';
import { chromium } from 'playwright';
import { GL_ARGS, OUT, openPages, assert, openGame, runSuite, startGame, teleport, waitFor, watchErrors } from './helpers.mjs';

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

async function fresh(browser) {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  openPages.add(page);
  const errors = watchErrors(page);
  await openGame(page);
  await startGame(page);
  return { page, errors };
}

const pos = (page) => page.evaluate(() => window.__mystic.playerState.position.toArray());
const resolves = (page) => page.evaluate(() => window.__mystic.unstuckState.resolves);
const flat = (a, b) => Math.hypot(b[0] - a[0], b[2] - a[2]);

async function hold(page, key, ms) {
  const a = await pos(page);
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
  await page.waitForTimeout(120);
  return flat(a, await pos(page));
}

/** Walk forward into whatever is ahead, then make sure we can back away and step sideways. */
async function bumpAndRecover(page, start, yaw, label, walkMs = 2600) {
  await teleport(page, start, yaw);
  await page.waitForTimeout(350);
  await hold(page, 'KeyW', walkMs);
  const at = await pos(page);
  const back = await hold(page, 'KeyS', 900);
  const side = Math.max(await hold(page, 'KeyA', 700), await hold(page, 'KeyD', 700));
  return { label, at: at.map((v) => +v.toFixed(2)), back: +back.toFixed(2), side: +side.toFixed(2), ok: back > 0.25 || side > 0.25 };
}

const report = (rows) => rows.filter((r) => !r.ok).map((r) => `${r.label} at ${r.at.join(',')} (back ${r.back}, side ${r.side})`);

// ------------------------------------------------------------------------ tests

test('doorways: every Sanctum doorway can be crossed both ways, and you can move freely after', async ({ browser }) => {
  const { page, errors } = await fresh(browser);
  await page.evaluate(() => window.__mystic.campaign.flag('archive-open'));
  await page.waitForTimeout(3500); // let the archive panel finish sinking
  const doors = await page.evaluate(async () => (await import('/src/data/sanctumLayout.ts')).DOORWAYS);
  const fails = [];
  for (const d of doors) {
    for (const dir of [1, -1]) {
      const y0 = d.bottom + 0.05;
      const start = d.plane === 'z' ? [d.center, y0, d.at + dir * 3] : [d.at + dir * 3, y0, d.center];
      const yaw = d.plane === 'z' ? (dir > 0 ? 0 : Math.PI) : dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      const axis = d.plane === 'z' ? 2 : 0;
      await teleport(page, start, yaw);
      await page.waitForTimeout(350);
      await page.keyboard.down('KeyW');
      let crossed = false;
      for (let i = 0; i < 60 && !crossed; i++) {
        const p = await pos(page);
        crossed = dir > 0 ? p[axis] < d.at - 1 : p[axis] > d.at + 1;
        if (!crossed) await page.waitForTimeout(200);
      }
      await page.keyboard.up('KeyW');
      if (!crossed) fails.push(`${d.id} (${dir > 0 ? 'in' : 'out'}) not crossed`);
      const back = await hold(page, 'KeyS', 900);
      if (back < 0.25) fails.push(`${d.id} (${dir > 0 ? 'in' : 'out'}) could not step back (${back.toFixed(2)} m)`);
    }
  }
  assert(fails.length === 0, fails.join('; '));
  assert(errors.length === 0, errors.join('; '));
});

test('the closed archive panel: walk into it, then back away and slide along it (the reported trap)', async ({ browser }) => {
  const { page, errors } = await fresh(browser);
  const r0 = await resolves(page);
  const rows = [];
  for (const [label, start, yaw] of [
    ['panel from the corridor', [0, 0.05, -14], Math.PI / 2],
    ['panel at an angle', [0, 0.05, -12.5], Math.PI / 2 + 0.5],
    ['panel at the other angle', [0, 0.05, -15.5], Math.PI / 2 - 0.5],
  ]) rows.push(await bumpAndRecover(page, start, yaw, label, 3000));
  assert(report(rows).length === 0, report(rows).join('; '));
  // Specifically: right up against it, every direction except into it works.
  await teleport(page, [-1.72, 0.05, -14], Math.PI / 2);
  await page.waitForTimeout(400);
  const back = await hold(page, 'KeyS', 900);
  const left = await hold(page, 'KeyA', 700);
  const right = await hold(page, 'KeyD', 700);
  assert(back > 0.4 && left > 0.25 && right > 0.25, `free against the panel: back ${back.toFixed(2)}, left ${left.toFixed(2)}, right ${right.toFixed(2)}`);
  const r1 = await resolves(page);
  assert(r1 === r0, `normal movement handled it, no emergency rescue needed (${r1 - r0} rescues)`);
  assert(errors.length === 0, errors.join('; '));
});

test('walls and corners: from the middle of every Sanctum room, bump into everything in eight directions and recover', async ({ browser }) => {
  const { page, errors } = await fresh(browser);
  await page.evaluate(() => window.__mystic.campaign.flag('archive-open'));
  const rooms = await page.evaluate(async () => (await import('/src/data/sanctumLayout.ts')).ROOMS.map((r) => ({ id: r.id, min: r.min, max: r.max })));
  const rows = [];
  for (const r of rooms) {
    const c = [(r.min[0] + r.max[0]) / 2, r.min[1] + 0.05, (r.min[2] + r.max[2]) / 2];
    // The great hall's centre holds the Orrery; start a little south of it.
    if (r.id === 'hall') c[2] += 6;
    for (let i = 0; i < 8; i++) rows.push(await bumpAndRecover(page, c, (i / 8) * Math.PI * 2 + 0.2, `${r.id} dir ${i}`, 2200));
  }
  const bad = report(rows);
  assert(bad.length === 0, `trapped: ${bad.join('; ')}`);
  const max = await page.evaluate(() => window.__mystic.unstuckState.resolves);
  console.log(`      ${rows.length} bumps, ${max} emergency rescues`);
  assert(errors.length === 0, errors.join('; '));
});

test('other worlds: from each world’s arrival point, bump around in eight directions and recover', async ({ browser }) => {
  const { page, errors } = await fresh(browser);
  const info = await page.evaluate(async () => {
    const m = await import('/src/game/regions/regions.ts');
    return Object.fromEntries(Object.entries(m.REGION_INFO).map(([k, v]) => [k, v.spawn]));
  });
  const rows = [];
  for (const region of ['newyork', 'mystic', 'dark', 'fractured']) {
    await page.evaluate((r) => window.__mystic.region.getState().request(r), region);
    await waitFor(page, (r) => window.__mystic.region.getState().ready.includes(r), region, 90000, `${region} ready`);
    const s = info[region];
    for (let i = 0; i < 8; i++) {
      await page.evaluate((r) => window.__mystic.region.getState().request(r), region);
      rows.push(await bumpAndRecover(page, s.position, s.yaw + (i / 8) * Math.PI * 2, `${region} dir ${i}`, 2200));
    }
    await page.screenshot({ path: join(OUT, `stuck-${region}.png`) });
  }
  const bad = report(rows);
  assert(bad.length === 0, `trapped: ${bad.join('; ')}`);
  assert(errors.length === 0, errors.join('; '));
});

test('safety net: a player put inside something solid is freed as soon as they try to move', async ({ browser }) => {
  const { page, errors } = await fresh(browser);
  const r0 = await resolves(page);
  // Inside a column of the great hall (a solid cylinder).
  const col = await page.evaluate(async () => (await import('/src/data/sanctumLayout.ts')).PROPS.find((p) => p.type === 'column' && p.room === 'hall').pos);
  await teleport(page, [col[0], 0.05, col[2]], 0);
  await page.waitForTimeout(400);
  // Either the controller walks straight out, or the safety net moves you clear.
  await page.keyboard.down('KeyW');
  await waitFor(page, (c) => Math.hypot(window.__mystic.playerState.position.x - c[0], window.__mystic.playerState.position.z - c[2]) > 0.9, col, 10000, 'out of the column');
  await page.keyboard.up('KeyW');
  void r0;
  const p = await pos(page);
  assert(flat(p, col) > 0.5, `moved out of the column (${flat(p, col).toFixed(2)} m from its centre)`);
  const move = Math.max(await hold(page, 'KeyW', 800), await hold(page, 'KeyS', 800));
  assert(move > 0.3, 'free to walk afterwards');

  // A character walking into you no longer pins you: put Wong right on top of the player.
  await teleport(page, [0, 0.05, 14], 0);
  await page.waitForTimeout(400);
  const wong = await page.evaluate(() => window.__mystic.npcRuntime.has('wong'));
  if (wong) {
    await page.evaluate(() => {
      const w = window.__mystic.npcRuntime.get('wong');
      w.pos.copy(window.__mystic.playerState.position);
    });
    await page.waitForTimeout(500);
    const r1 = await resolves(page);
    const moved = Math.max(await hold(page, 'KeyS', 1500), await hold(page, 'KeyA', 900));
    assert(moved > 0.3, `can walk away from a character standing inside you (moved ${moved.toFixed(2)} m, rescues ${(await resolves(page)) - r1})`);
  }
  assert(errors.length === 0, errors.join('; '));
});

await runSuite(tests, async () => {
  const browser = await chromium.launch({ args: GL_ARGS });
  return { browser, close: () => browser.close() };
});
