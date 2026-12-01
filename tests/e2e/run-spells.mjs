/**
 * Part 2 browser tests: every spell through its real input path (keyboard
 * fallback → command → spell system → hands/effects → gameplay), plus
 * world interactions, enemies, combinations, cooldowns and the Proving
 * Grounds. A spell passes only if its gameplay consequence is observed.
 *
 *   npm run e2e:spells            # all
 *   npm run e2e:spells -- portal  # tests whose name contains "portal"
 */
import { join } from 'node:path';
import { chromium } from 'playwright';
import { GL_ARGS, OUT, openPages, assert, enemy, face, objectState, openGame, recordSpells, runSuite, spawnEnemy, spells, startGame, teleport, waitFor, watchErrors } from './helpers.mjs';

const tests = [];
const test = (name, fn) => tests.push({ name, fn });
const E = -Math.PI / 2; // facing +x
const W = Math.PI / 2; // facing -x

async function fresh(browser, size = [800, 450]) {
  const page = await browser.newPage({ viewport: { width: size[0], height: size[1] } });
  openPages.add(page);
  const errors = watchErrors(page);
  await openGame(page);
  await startGame(page);
  await recordSpells(page);
  return { page, errors };
}

async function enemyShot(page, from, speed = 12) {
  await page.evaluate(([f, s]) => {
    const m = window.__mystic;
    const pos = new m.THREE.Vector3(...f);
    const vel = m.playerState.eye.clone().sub(pos).normalize().multiplyScalar(s);
    window.__shot = m.Projectiles.spawn({ owner: 'enemy', source: 'test-orb', pos, vel, radius: 0.22, damage: 12, type: 'void', color: '#a45bff', size: 0.45, life: 4 });
  }, [from, speed]);
  await waitFor(page, () => !window.__shot.alive, null, 15000);
}
const hp = (page) => page.evaluate(() => window.__mystic.combat.getState().hp);

test('Eldritch Shield: blocks projectiles while held, releases, then cools down', async ({ browser }) => {
  const { page, errors } = await fresh(browser);
  await teleport(page, [18, 0.05, 9], E);
  await page.keyboard.down('Digit1');
  await waitFor(page, () => window.__mystic.Defenses.all().some((d) => d.id.startsWith('shield') && d.active));
  await page.screenshot({ path: join(OUT, 'spell-shield.png') });
  await enemyShot(page, [25, 1.6, 9]);
  assert((await hp(page)) === 100, `shield should block the orb (hp ${await hp(page)})`);
  await page.keyboard.up('Digit1');
  await waitFor(page, () => !window.__mystic.SpellSystem.isActive('CAST_SHIELD'));
  // Measured at the moment the shield ends, so a slow page cannot let it lapse first.
  assert((await page.evaluate(() => window.__cooldownAtEnd.CAST_SHIELD)) > 1500, 'shield cooldown should start after release');
  await page.keyboard.press('Digit1');
  await waitFor(page, () => window.__spells.includes('rejected:CAST_SHIELD:cooldown'), null, 4000, 'recast during cooldown must be refused');
  await enemyShot(page, [25, 1.6, 9]);
  assert((await hp(page)) < 100, 'without the shield the orb should hurt');
  assert(errors.length === 0, errors.join('; '));
  await page.close();
});

test('Energy Blast: damages enemies and breaks destructible objects', async ({ browser }) => {
  const { page, errors } = await fresh(browser);
  await teleport(page, [18, 0.05, 9], E);
  const id = await spawnEnemy(page, 'zealot', 'sanctum', [24, 0, 9], 20000);
  await face(page, [24, 1.0, 9]);
  await page.keyboard.press('Digit2');
  await waitFor(page, (i) => window.__mystic.EnemyManager.get(i).hp < 60, id);
  await page.screenshot({ path: join(OUT, 'spell-blast.png') });
  const s = await spells(page);
  assert(s.includes('charge:CAST_ENERGY_BLAST') && s.includes('activate:CAST_ENERGY_BLAST'), 'blast must charge then activate');
  await teleport(page, [24.2, 0.05, 4.6], 0);
  await face(page, [24.2, 0.37, 1.3]);
  for (let i = 0; i < 4 && !(await objectState(page, 'train-crate-1')).destroyed; i++) {
    await page.keyboard.press('Digit2');
    await page.waitForTimeout(900);
  }
  assert((await objectState(page, 'train-crate-1')).destroyed, 'crate should break');
  assert(errors.length === 0, errors.join('; '));
  await page.close();
});

test('Eldritch Whip: lashes along the aim and staggers enemies', async ({ browser }) => {
  const { page } = await fresh(browser);
  await teleport(page, [18, 0.05, 9], E);
  const id = await spawnEnemy(page, 'zealot', 'sanctum', [22, 0, 9], 20000);
  await face(page, [22, 1.0, 9]);
  await page.keyboard.press('Digit3');
  await waitFor(page, (i) => window.__mystic.EnemyManager.get(i).hp < 60, id, 15000);
  await page.screenshot({ path: join(OUT, 'spell-whip.png') });
  const e = await enemy(page, id);
  assert(e.hp <= 60 - 16 * 1.3 + 0.01, `whip damage too low: ${e.hp}`);
  await page.close();
});

test('Crimson Bands: binds an enemy, which then shatters under an Energy Blast', async ({ browser }) => {
  const { page } = await fresh(browser);
  await teleport(page, [18, 0.05, 9], E);
  const id = await spawnEnemy(page, 'ravager', 'sanctum', [26, 0, 9]);
  await face(page, [26, 0.6, 9]);
  await page.keyboard.press('Digit4');
  await waitFor(page, (i) => window.__mystic.EnemyManager.isRestrained(window.__mystic.EnemyManager.get(i)), id, 15000, 'ravager bound by the bands');
  await page.evaluate(() => (window.__boundAt = Math.round(performance.now())));
  const a = (await enemy(page, id)).pos;
  await page.waitForTimeout(1200);
  const b = await enemy(page, id);
  assert(b.restrained, 'still bound');
  assert(Math.hypot(a[0] - b.pos[0], a[2] - b.pos[2]) < 0.25, 'a bound enemy must not move');
  await face(page, [b.pos[0], 0.6, b.pos[2]]);
  await page.keyboard.press('Digit2');
  // (Screenshot after firing: software rendering makes it slow enough to outlast the bind.)
  await page.screenshot({ path: join(OUT, 'spell-bands.png') });
  await waitFor(page, () => window.__mystic.progress.getState().combos.includes('shatter'), null, 15000, 'shatter combination').catch(async (e) => {
    const t = await page.evaluate((i) => ({ now: Math.round(performance.now()), until: Math.round(window.__mystic.EnemyManager.get(i)?.restrainedUntil ?? 0), times: window.__spellTimes, boundAt: window.__boundAt }), id);
    throw new Error(`${e.message}; enemy ${JSON.stringify(await enemy(page, id))}; ${JSON.stringify(t)}`);
  });
  assert((await enemy(page, id))?.state !== undefined, 'enemy exists');
  await page.close();
});

test('Telekinesis: lifts a highlighted object, steers it, throws it (and only eligible objects)', async ({ browser }) => {
  const { page } = await fresh(browser);
  await teleport(page, [19.5, 0.05, 8], W);
  await face(page, [16.4, 0.3, 8]);
  await page.keyboard.down('Digit5');
  await waitFor(page, () => window.__mystic.worldObjects.get('train-stone-2').held, null, 15000);
  await face(page, [13, 2.2, 8]);
  await waitFor(page, () => window.__mystic.worldObjects.get('train-stone-2').getPosition(new window.__mystic.THREE.Vector3()).y > 0.9, null, 15000);
  await page.screenshot({ path: join(OUT, 'spell-telekinesis.png') });
  const releasedAt = (await objectState(page, 'train-stone-2')).pos;
  await page.keyboard.up('Digit5');
  // Thrown along the aim (west): judged by where it travels, not one velocity sample.
  await waitFor(page, (x0) => {
    const o = window.__mystic.worldObjects.get('train-stone-2');
    return !o.held && o.thrownAt && o.getPosition(new window.__mystic.THREE.Vector3()).x < x0 - 1.5;
  }, releasedAt[0], 15000);
  // Static furniture is not telekinetic: aiming at a lectern finds nothing.
  await teleport(page, [-17.6, 0.05, 10], -Math.PI / 2);
  await face(page, [-16, 1.0, 10]);
  await page.keyboard.press('Digit5');
  await page.waitForTimeout(300);
  assert((await spells(page)).some((s) => s.startsWith('rejected:CAST_TELEKINESIS')), 'non-telekinetic objects must not be liftable');
  await page.close();
});

test('Telekinesis throw hits an enemy (Hurl combination)', async ({ browser }) => {
  const { page } = await fresh(browser);
  // Bound for the whole test (slow software rendering makes the setup take a while).
  const id = await spawnEnemy(page, 'ravager', 'sanctum', [13.4, 0, 9.8], 90000);
  await teleport(page, [19.5, 0.05, 9.8], W);
  await face(page, [16.4, 0.3, 9.8]);
  await page.keyboard.down('Digit5');
  await waitFor(page, () => window.__mystic.worldObjects.get('train-stone-3').held, null, 15000, 'stone lifted');
  await face(page, [13.4, 1.6, 9.8]);
  await page.waitForTimeout(1500);
  await face(page, [13.4, 0.5, 9.8]);
  // Let the stone settle at the hold point before throwing.
  await waitFor(page, () => window.__mystic.worldObjects.get('train-stone-3').body.linvel().y > -3 && Math.hypot(...Object.values(window.__mystic.worldObjects.get('train-stone-3').body.linvel())) < 2.5, null, 10000).catch(() => {});
  await page.keyboard.up('Digit5');
  await waitFor(page, (i) => window.__mystic.EnemyManager.get(i).hp < 45, id, 15000, 'thrown stone wounds the ravager').catch(async (e) => {
    throw new Error(`${e.message}; enemy ${JSON.stringify(await enemy(page, id))}; stone ${JSON.stringify(await objectState(page, 'train-stone-3'))}`);
  });
  assert((await page.evaluate(() => window.__mystic.progress.getState().combos)).includes('hurl'), 'Hurl combination should be discovered');
  await page.close();
});

test('Sling Ring Portal: validates placement, opens a live portal, carries the player and objects', async ({ browser }) => {
  const { page, errors } = await fresh(browser, [960, 540]);
  await page.evaluate(() => { window.__mystic.settings.getState().set('quality', 'medium'); window.__mystic.settings.getState().set('cameraChoice', 'off'); });
  // Too close to a wall: refused with a reason.
  await teleport(page, [1.3, 0.05, -14], E);
  await page.keyboard.press('Digit6');
  await page.waitForTimeout(300);
  assert((await spells(page)).some((s) => s.startsWith('rejected:OPEN_PORTAL:Not enough room')), 'portal into a wall must be refused');
  // Open floor in the portal chamber.
  await teleport(page, [0, 0.05, -21.5], 0);
  await page.keyboard.press('Digit6');
  await waitFor(page, () => window.__mystic.PortalStore.all().length === 2 && window.__mystic.PortalStore.all().every((p) => p.open > 0.9), null, 20000);
  await page.screenshot({ path: join(OUT, 'spell-portal.png') });
  await page.keyboard.down('KeyW');
  await waitFor(page, () => window.__mystic.region.getState().current === 'mystic', null, 30000);
  await page.keyboard.up('KeyW');
  await page.waitForTimeout(1500);
  // Throw a stone back through the exit portal: it arrives in the Sanctum.
  await teleport(page, [403, 0.05, 28], Math.PI);
  await page.evaluate(() => {
    const m = window.__mystic;
    const o = m.worldObjects.get('pg-stone-0');
    o.teleport(new m.THREE.Vector3(400, 1.2, 31.2), new m.THREE.Vector3(0, 0, 7));
  });
  await waitFor(page, () => window.__mystic.worldObjects.get('pg-stone-0').region === 'sanctum', null, 15000).catch(async (e) => {
    const portals = await page.evaluate(() => window.__mystic.PortalStore.all().map((p) => ({ region: p.region, c: p.center.toArray().map((x) => +x.toFixed(2)), open: p.open, closesIn: Math.round(p.closesAt - performance.now()) })));
    throw new Error(`${e.message}; stone ${JSON.stringify(await objectState(page, 'pg-stone-0'))}; portals ${JSON.stringify(portals)}`);
  });
  assert((await page.evaluate(() => window.__mystic.progress.getState().combos)).includes('looking-ring'), 'portal + object combination');
  assert(errors.length === 0, errors.join('; '));
  await page.close();
});

test('Mystic Mandala: stands as a barrier, then launches as a weapon', async ({ browser }) => {
  const { page } = await fresh(browser);
  await teleport(page, [18, 0.05, 9], E);
  const id = await spawnEnemy(page, 'ravager', 'sanctum', [24.5, 0, 9], 20000);
  await page.keyboard.down('Digit7');
  await waitFor(page, () => window.__mystic.Defenses.all().some((d) => d.id.startsWith('mandala')), null, 15000);
  await page.screenshot({ path: join(OUT, 'spell-mandala.png') });
  await enemyShot(page, [24, 1.6, 9.6]);
  assert((await hp(page)) === 100, 'mandala should block the orb');
  await page.keyboard.up('Digit7');
  await waitFor(page, (i) => window.__mystic.EnemyManager.get(i).hp < 45, id, 15000, 'thrown stone wounds the ravager').catch(async (e) => {
    throw new Error(`${e.message}; enemy ${JSON.stringify(await enemy(page, id))}; stone ${JSON.stringify(await objectState(page, 'train-stone-3'))}`);
  });
  await page.close();
});

test('Astral Projection: leaves the body behind, cannot cast, returns to the body', async ({ browser }) => {
  const { page } = await fresh(browser);
  await teleport(page, [20, 0.05, 12], 0);
  await page.keyboard.press('Digit8');
  await waitFor(page, () => window.__mystic.playerState.mode === 'astral', null, 15000);
  const body = await page.evaluate(() => window.__mystic.playerState.body.position.toArray());
  await page.keyboard.down('KeyW');
  await waitFor(page, (b) => Math.hypot(window.__mystic.playerState.position.x - b[0], window.__mystic.playerState.position.z - b[2]) > 2, body, 20000);
  await page.keyboard.up('KeyW');
  await page.screenshot({ path: join(OUT, 'spell-astral.png') });
  const body2 = await page.evaluate(() => window.__mystic.playerState.body.position.toArray());
  assert(Math.hypot(body[0] - body2[0], body[2] - body2[2]) < 0.01, 'the body must stay put');
  await page.keyboard.press('Digit2');
  await page.waitForTimeout(200);
  assert((await spells(page)).some((s) => s.startsWith('rejected:CAST_ENERGY_BLAST:Your astral form')), 'astral form cannot cast other spells');
  await page.keyboard.press('Digit8');
  await waitFor(page, () => window.__mystic.playerState.mode === 'physical', null, 15000);
  await waitFor(page, (b) => Math.hypot(window.__mystic.playerState.position.x - b[0], window.__mystic.playerState.position.z - b[2]) < 0.3, body, 15000);
  await page.close();
});

test('Dimension Rift: drags light objects and wounds enemies, then collapses', async ({ browser }) => {
  const { page } = await fresh(browser);
  await teleport(page, [20.5, 0.05, 6.2], W);
  await face(page, [15, 1.6, 6.2]);
  const before = (await objectState(page, 'train-stone-1')).pos;
  const id = await spawnEnemy(page, 'ravager', 'sanctum', [15.6, 0, 7.4], 30000);
  await page.keyboard.press('Digit9');
  await waitFor(page, () => window.__mystic.SpellSystem.isActive('CAST_DIMENSION_RIFT'), null, 15000);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: join(OUT, 'spell-rift.png') });
  const after = (await objectState(page, 'train-stone-1')).pos;
  assert(Math.hypot(after[0] - before[0], after[1] - before[1], after[2] - before[2]) > 0.3, 'the rift should pull the stone');
  await waitFor(page, (i) => window.__mystic.EnemyManager.get(i).hp < 45, id, 15000, 'thrown stone wounds the ravager').catch(async (e) => {
    throw new Error(`${e.message}; enemy ${JSON.stringify(await enemy(page, id))}; stone ${JSON.stringify(await objectState(page, 'train-stone-3'))}`);
  });
  await waitFor(page, () => !window.__mystic.SpellSystem.isActive('CAST_DIMENSION_RIFT'), null, 20000);
  await page.close();
});

test('Time Manipulation: rewinds an object’s recent movement', async ({ browser }) => {
  const { page } = await fresh(browser);
  await teleport(page, [19.5, 0.05, 8], W);
  const start = (await objectState(page, 'train-stone-2')).pos;
  await page.evaluate(() => window.__mystic.worldObjects.get('train-stone-2').body.setLinvel({ x: 2, y: 5, z: 6 }, true));
  await page.waitForTimeout(2000);
  const moved = (await objectState(page, 'train-stone-2')).pos;
  assert(Math.hypot(moved[0] - start[0], moved[2] - start[2]) > 1, 'the stone should have been knocked away');
  await page.keyboard.press('Digit0');
  await waitFor(page, () => window.__mystic.worldObjects.get('train-stone-2').reversing, null, 15000).catch(async (e) => {
    throw new Error(`${e.message}; spells ${(await spells(page)).join(',')}; stone ${JSON.stringify(await objectState(page, 'train-stone-2'))}; start ${start}`);
  });
  await page.screenshot({ path: join(OUT, 'spell-time.png') });
  await waitFor(page, () => !window.__mystic.worldObjects.get('train-stone-2').reversing, null, 20000);
  const back = (await objectState(page, 'train-stone-2')).pos;
  assert(Math.hypot(back[0] - start[0], back[2] - start[2]) < 0.6, `stone should return (off by ${Math.hypot(back[0] - start[0], back[2] - start[2]).toFixed(2)} m)`);
  await page.close();
});

test('Combat: enemies hurt the player; death returns you to the spawn at full health', async ({ browser }) => {
  const { page } = await fresh(browser);
  await teleport(page, [20, 0.05, 9], E);
  await page.evaluate(() => window.__mystic.combat.getState().set({ hp: 10, lastHitAt: performance.now() }));
  await spawnEnemy(page, 'ravager', 'sanctum', [22.5, 0, 9]);
  await waitFor(page, () => window.__mystic.combat.getState().dead, null, 30000);
  await waitFor(page, () => !window.__mystic.combat.getState().dead && window.__mystic.combat.getState().hp === 100, null, 15000);
  const p = await page.evaluate(() => window.__mystic.playerState.position.toArray());
  assert(p[2] > 25, 'respawned in the foyer');
  assert((await page.evaluate(() => window.__mystic.EnemyManager.list().length)) === 0, 'enemies reset');
  await page.close();
});

test('Proving Grounds: beam puzzle, breakable wall, rune, platform, astral veil and seal, gate, Warden shield', async ({ browser }) => {
  const { page, errors } = await fresh(browser);
  await page.evaluate(() => window.__mystic.region.getState().request('mystic'));
  await waitFor(page, () => !!window.__mystic.worldObjects.get('pg-prism'), null, 60000);
  await teleport(page, [400, 0.05, 10], 0);
  // Bridge collapses once you are in the arena.
  await waitFor(page, () => window.__mystic.mechanisms.getState().bridgeCollapsed, null, 15000);
  // Beam puzzle: place the prism in the beam.
  await page.evaluate(() => {
    const m = window.__mystic;
    m.worldObjects.get('pg-prism').teleport(new m.THREE.Vector3(398, 0.5, -6.75), new m.THREE.Vector3());
  });
  await waitFor(page, () => window.__mystic.mechanisms.getState().runes.prism, null, 20000);
  // Breakable wall, then the rune behind it, with Energy Blasts.
  await teleport(page, [413.5, 0.05, 4], E);
  await face(page, [417.4, 1.4, 4]);
  for (let i = 0; i < 5 && !(await objectState(page, 'pg-wall')).destroyed; i++) {
    await page.keyboard.press('Digit2');
    await page.waitForTimeout(950);
  }
  assert((await objectState(page, 'pg-wall')).destroyed, 'the cracked wall should break');
  await page.screenshot({ path: join(OUT, 'proving-wall.png') });
  await face(page, [421.5, 1.4, 4]);
  await page.keyboard.press('Digit2');
  await waitFor(page, () => window.__mystic.mechanisms.getState().runes.ember, null, 15000).catch(async (e) => {
    const diag = await page.evaluate(() => ({ eye: window.__mystic.playerState.eye.toArray(), fwd: window.__mystic.playerState.forward.toArray(), proj: window.__mystic.Projectiles.all().map((p) => [p.source, p.alive, p.pos.toArray().map((x) => +x.toFixed(2))]) }));
    throw new Error(`${e.message}; spells ${(await spells(page)).slice(-6).join(',')}; ${JSON.stringify(diag)}`);
  });
  // Time restores the broken wall (environment + time combination).
  await page.keyboard.press('Digit0');
  await waitFor(page, () => !window.__mystic.worldObjects.get('pg-wall').destroyed, null, 15000);
  // Platform sigil (interact) moves the platform.
  await teleport(page, [385.9, 0.05, -4.2], -Math.PI / 2 - 0.2);
  await face(page, [385.4, 1.0, -4.2]);
  await waitFor(page, () => window.__mystic.game.getState().prompt?.id === 'platform-sigil', null, 10000);
  await page.keyboard.press('KeyE');
  await waitFor(page, () => window.__mystic.mechanisms.getState().platformActive, null, 10000);
  await page.evaluate(() => window.__mystic.mechanisms.getState().activateRune('tide'));
  // Spirit veil: the body is stopped; the astral form passes and dispels the seal.
  await teleport(page, [398.6, 0.05, -19.5], W);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(2500);
  await page.keyboard.up('KeyW');
  assert((await page.evaluate(() => window.__mystic.playerState.position.x)) > 396.6, 'the veil must block the body');
  await page.keyboard.press('Digit8');
  await waitFor(page, () => window.__mystic.playerState.mode === 'astral', null, 15000);
  await page.keyboard.down('KeyW');
  await waitFor(page, () => window.__mystic.playerState.position.x < 395.2, null, 20000);
  await page.keyboard.up('KeyW');
  await face(page, [393, 1.4, -19.5]);
  await waitFor(page, () => window.__mystic.game.getState().prompt?.id === 'astral-seal', null, 10000);
  await page.screenshot({ path: join(OUT, 'proving-astral-seal.png') });
  await page.keyboard.press('KeyE');
  await waitFor(page, () => window.__mystic.mechanisms.getState().gateOpen, null, 10000);
  await page.keyboard.press('Digit8');
  await waitFor(page, () => window.__mystic.playerState.mode === 'physical', null, 15000);
  // Through the gate: the Warden wakes. Its shield turns aside a frontal blast; bands open it up.
  await teleport(page, [400, 0.05, -24], 0);
  await waitFor(page, () => window.__mystic.EnemyManager.list().some((e) => e.archetype === 'warden'), null, 15000);
  await page.waitForTimeout(1500);
  const warden = await page.evaluate(() => window.__mystic.EnemyManager.list().find((e) => e.archetype === 'warden').id);
  await page.evaluate((i) => {
    const w = window.__mystic.EnemyManager.get(i);
    w.attackCooldown = 99;
  }, warden);
  const w0 = (await enemy(page, warden)).hp;
  const wpos = (await enemy(page, warden)).pos;
  await face(page, [wpos[0], 1.8, wpos[2]]);
  await page.keyboard.press('Digit2');
  await page.waitForTimeout(1600);
  const w1 = (await enemy(page, warden)).hp;
  assert(w0 - w1 < 6, `a frontal blast should be mostly blocked (lost ${w0 - w1})`);
  await page.screenshot({ path: join(OUT, 'proving-warden.png') });
  await page.keyboard.press('Digit4');
  await waitFor(page, (i) => window.__mystic.EnemyManager.isRestrained(window.__mystic.EnemyManager.get(i)), warden, 15000);
  await page.keyboard.press('Digit2');
  await waitFor(page, ([i, h]) => window.__mystic.EnemyManager.get(i).hp < h - 20, [warden, w1], 15000);
  assert(await page.evaluate(() => !!window.__mystic.combat.getState().boss), 'boss bar should show');
  assert(errors.length === 0, errors.join('; '));
  await page.close();
});

test('Time Manipulation restores the collapsed bridge (Unbroken)', async ({ browser }) => {
  const { page } = await fresh(browser);
  await page.evaluate(() => window.__mystic.region.getState().request('mystic'));
  await waitFor(page, () => !!window.__mystic.worldObjects.get('pg-plank-3'), null, 60000);
  await teleport(page, [400, 0.05, 8], 0);
  await waitFor(page, () => window.__mystic.mechanisms.getState().bridgeCollapsed, null, 15000);
  await page.waitForTimeout(2500);
  const fallen = await objectState(page, 'pg-plank-3');
  assert(!fallen.fixed, 'planks should have fallen');
  await teleport(page, [400, 0.05, 14.8], Math.PI);
  await page.keyboard.press('Digit0');
  await waitFor(page, () => window.__mystic.worldObjects.get('pg-plank-3').body.isFixed(), null, 25000);
  await page.screenshot({ path: join(OUT, 'proving-bridge-restored.png') });
  assert((await page.evaluate(() => window.__mystic.progress.getState().combos)).includes('unbroken'), 'Unbroken combination');
  await page.close();
});

test('Spell guide (grimoire) and gesture preview toggle', async ({ browser }) => {
  const { page } = await fresh(browser, [1100, 700]);
  await page.keyboard.press('Tab');
  await page.waitForSelector('[data-testid=grimoire]');
  await page.click('[data-testid=grimoire-CAST_TIME_REVERSAL]');
  await page.waitForTimeout(400);
  const text = await page.textContent('[data-testid=grimoire]');
  assert(text.includes('Time Manipulation') && text.includes('Rotate one open hand backwards'), 'grimoire shows the selected spell');
  await page.screenshot({ path: join(OUT, 'grimoire.png') });
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid=grimoire]', { state: 'detached' });
  await page.keyboard.press('KeyT');
  await waitFor(page, () => window.__mystic.settings.getState().gesturePreview, null, 5000);
  await page.close();
});

await runSuite(tests, async () => {
  const browser = await chromium.launch({ args: GL_ARGS });
  return { browser, close: () => browser.close() };
});
