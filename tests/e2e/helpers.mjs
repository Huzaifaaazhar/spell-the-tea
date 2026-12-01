import { spawn } from 'node:child_process';
import { join, resolve } from 'node:path';
import { mkdirSync } from 'node:fs';

export const ROOT = resolve(new URL('../..', import.meta.url).pathname);
export const OUT = join(ROOT, 'test-results', 'e2e');
mkdirSync(OUT, { recursive: true });
export const GL_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
export const ctx = { BASE: process.env.BASE_URL ?? 'http://localhost:5173' };

async function reachable(url) {
  try {
    return (await fetch(url)).ok;
  } catch {
    return false;
  }
}

export async function ensureServer() {
  if (await reachable(ctx.BASE)) return null;
  ctx.BASE = 'http://localhost:5179';
  const proc = spawn('npx', ['vite', '--port', '5179', '--strictPort'], { cwd: ROOT, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) {
    if (await reachable(ctx.BASE)) return proc;
    await new Promise((r) => setTimeout(r, 500));
  }
  proc.kill();
  throw new Error('Could not start the Vite dev server');
}

export function watchErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    if (/^(INFO|WARNING):|^[IW]\d{4} /.test(t)) return;
    if (t.includes('GPU stall') || t.includes('NotAllowedError') || t.includes('NotFoundError')) return;
    errors.push(`console: ${t}`);
  });
  return errors;
}

export async function openGame(page, quality = 'low', query = 'testhooks&nointro') {
  await page.goto(`${ctx.BASE}/?${query}`);
  await page.waitForSelector('[data-testid=menu-start]', { timeout: 90000 });
  await page.evaluate((q) => {
    window.__mystic.settings.getState().set('quality', q);
    window.__mystic.settings.getState().set('cameraChoice', 'off');
  }, quality);
}

/** Starts a new game. By default every spell and region is unlocked (free play) so systems can be tested in isolation. */
export async function startGame(page, { story = false } = {}) {
  await page.click('[data-testid=menu-start]');
  await page.waitForFunction(() => window.__mystic.game.getState().screen === 'playing');
  await page.waitForFunction(() => window.__mystic.playerState.position.z > 20, null, { timeout: 30000 });
  if (!story)
    await page.evaluate(() => {
      // Systems tests: every spell and world available, story scenes off.
      window.__mystic.campaignStore.getState().unlockAll();
      window.__mystic.settings.getState().set('cinematics', false);
    });
}

export async function teleport(page, position, yaw = 0, pitch = 0) {
  await page.evaluate(([p, y, pi]) => (window.__mystic.playerState.teleport = { position: p, yaw: y, pitch: pi }), [position, yaw, pitch]);
  await page.waitForFunction(([x, z]) => {
    const p = window.__mystic.playerState.position;
    return Math.abs(p.x - x) < 0.1 && Math.abs(p.z - z) < 0.1;
  }, [position[0], position[2]], { timeout: 20000 });
  await page.waitForTimeout(400);
}

/** Points the camera at a world position. */
export async function face(page, target) {
  await page.evaluate((t) => {
    const ps = window.__mystic.playerState;
    const eye = ps.eye;
    const dx = t[0] - eye.x;
    const dy = t[1] - eye.y;
    const dz = t[2] - eye.z;
    ps.yaw = Math.atan2(-dx, -dz);
    ps.pitch = Math.atan2(dy, Math.hypot(dx, dz));
  }, target);
  await page.waitForTimeout(250);
}

export async function spawnEnemy(page, archetype, region, pos, restrainMs = 0) {
  return page.evaluate(([a, r, p, ms]) => {
    const m = window.__mystic;
    const e = m.EnemyManager.spawn(a, r, new m.THREE.Vector3(...p));
    if (ms) m.EnemyManager.restrain(e.id, ms);
    return e.id;
  }, [archetype, region, pos, restrainMs]);
}

export const enemy = (page, id) =>
  page.evaluate((i) => {
    const e = window.__mystic.EnemyManager.get(i);
    return e ? { hp: e.hp, max: e.def.hp, state: e.state, pos: e.pos.toArray(), restrained: window.__mystic.EnemyManager.isRestrained(e) } : null;
  }, id);

export const objectState = (page, id) =>
  page.evaluate((i) => {
    const o = window.__mystic.worldObjects.get(i);
    if (!o) return null;
    const p = o.getPosition(new window.__mystic.THREE.Vector3());
    const v = o.body?.linvel();
    return { pos: p.toArray(), held: o.held, destroyed: !!o.destroyed, speed: v ? Math.hypot(v.x, v.y, v.z) : 0, region: o.region, fixed: o.body?.isFixed() };
  }, id);

/** Records spell lifecycle events into window.__spells. */
export async function recordSpells(page) {
  await page.evaluate(() => {
    window.__spells = [];
    window.__cooldownAtEnd = {};
    window.__mystic.SpellSystem.subscribe((e) => {
      window.__spells.push(`${e.kind}:${e.spell.type}${e.reason ? ':' + e.reason : ''}`);
      (window.__spellTimes ??= []).push(`${e.kind}:${e.spell.type}@${Math.round(performance.now())}`);
      if (e.kind === 'end') window.__cooldownAtEnd[e.spell.type] = window.__mystic.SpellSystem.cooldownRemaining(e.spell.type);
    });
  });
}
export const spells = (page) => page.evaluate(() => window.__spells);

export async function waitFor(page, fn, arg, timeout = 20000, label) {
  try {
    await page.waitForFunction(fn, arg, { timeout, polling: 100 });
  } catch (e) {
    if (!String(e?.message).includes('Timeout')) throw e;
    const what = label ?? String(fn).replace(/\s+/g, ' ').replace(/window\.__mystic\./g, '').slice(0, 140);
    throw new Error(`timed out (${timeout} ms) waiting for: ${what}`);
  }
}

export function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

/** Pages opened by a test; closed after it whether it passed or not. */
export const openPages = new Set();

export async function runSuite(tests, setup) {
  const only = process.argv[2];
  const server = await ensureServer();
  const env = await setup();
  let failed = 0;
  for (const t of tests) {
    if (only && !t.name.includes(only)) continue;
    const t0 = Date.now();
    try {
      await t.fn(env);
      console.log(`  ✓ ${t.name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    } catch (err) {
      failed++;
      console.log(`  ✗ ${t.name}\n      ${err.message.split('\n')[0]}`);
    } finally {
      for (const p of openPages) await p.close().catch(() => {});
      openPages.clear();
    }
  }
  await env.close?.();
  server?.kill();
  console.log(failed ? `\n${failed} test(s) failed` : '\nAll tests passed');
  console.log(`Screenshots: ${OUT}`);
  process.exit(failed ? 1 : 0);
}
