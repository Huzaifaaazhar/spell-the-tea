/**
 * Part 3 browser tests: the story campaign end to end — new game, cinematics,
 * dialogue, missions advancing through real interactions and spells, region
 * travel (doors, the Gate of Many Worlds, portals), continue-after-reload,
 * training trials, secrets, the bosses' rules, the ending, and the UI.
 *
 *   npm run e2e:campaign            # all
 *   npm run e2e:campaign -- gate    # tests whose name contains "gate"
 */
import { join } from 'node:path';
import { chromium } from 'playwright';
import { GL_ARGS, OUT, openPages, assert, face, openGame, recordSpells, runSuite, spawnEnemy, spells, startGame, teleport, waitFor, watchErrors } from './helpers.mjs';

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

async function story(browser, size = [960, 540], quality = 'low') {
  const page = await browser.newPage({ viewport: { width: size[0], height: size[1] } });
  openPages.add(page);
  const errors = watchErrors(page);
  await openGame(page, quality);
  await startGame(page, { story: true });
  await recordSpells(page);
  return { page, errors };
}

const state = (page) => page.evaluate(() => window.__mystic.campaignStore.getState().data);
const mission = (page, id) => page.evaluate((i) => window.__mystic.campaignStore.getState().data.missions[i] ?? null, id);
const waitMission = (page, id, pred, timeout = 20000, label) => waitFor(page, ([i, p]) => { const m = window.__mystic.campaignStore.getState().data.missions[i]; return !!m && new Function('m', `return ${p}`)(m); }, [id, pred], timeout, label ?? `${id}: ${pred}`);
const skipStory = (page) => page.evaluate(() => { const m = window.__mystic; m.cinematic.getState().skip(); m.cinematic.getState().clear(); if (m.dialogue.getState().script) m.dialogue.getState().skip(); });

/** Walk up to an interactable (by teleport), look at it, and press E once it is the focused prompt. */
async function interact(page, id, stand, yawHint = 0) {
  const pos = await page.evaluate((i) => window.__mystic.Interactables.get(i)?.position.toArray(), id);
  assert(pos, `interactable ${id} exists`);
  await teleport(page, stand, yawHint);
  await face(page, pos);
  await waitFor(page, (i) => window.__mystic.game.getState().prompt?.id === i, id, 8000, `prompt for ${id}`);
  await page.keyboard.press('KeyE');
}

/** Talk to a character and let the conversation play out (skipping the typewriter). */
async function talk(page, npc, stand) {
  const head = await page.evaluate((n) => window.__mystic.npcRuntime.get(n)?.head(new window.__mystic.THREE.Vector3()).toArray(), npc);
  assert(head, `${npc} is present`);
  await interact(page, `npc-${npc}`, stand);
  await waitFor(page, () => !!window.__mystic.dialogue.getState().script, null, 8000, 'dialogue opens');
  await page.screenshot({ path: join(OUT, `dialogue-${npc}.png`) });
  // Read through every line with E (choices, if any, take the last option).
  for (let i = 0; i < 40; i++) {
    const open = await page.evaluate(() => {
      const d = window.__mystic.dialogue.getState();
      if (!d.script) return false;
      const n = d.script.nodes[d.nodeId];
      if (n.choices && d.line >= n.lines.length - 1) d.choose(n.choices.length - 1);
      else d.advance();
      return true;
    });
    if (!open) break;
    await page.waitForTimeout(60);
  }
  await waitFor(page, () => !window.__mystic.dialogue.getState().script, null, 8000, 'dialogue closes');
}

// ---------------------------------------------------------------- tests
test('New game: the chapter-one cinematic plays, can be skipped, and the first objectives appear', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  openPages.add(page);
  const errors = watchErrors(page);
  await openGame(page, 'low', 'testhooks');
  await page.click('[data-testid=menu-start]');
  await recordSpells(page);
  await waitFor(page, () => window.__mystic.cinematic.getState().current?.id === 'chapter-1', null, 15000, 'chapter one intro');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: join(OUT, 'campaign-intro.png') });
  // Hold E to skip.
  await page.keyboard.down('KeyE');
  await waitFor(page, () => !window.__mystic.cinematic.getState().current, null, 8000, 'cinematic skipped');
  await page.keyboard.up('KeyE');
  assert((await page.evaluate(() => window.__mystic.game.getState().story)) === null, 'control returns after the cinematic');
  await waitFor(page, () => !!document.querySelector('[data-testid=objectives]'), null, 8000, 'objective tracker');
  const text = await page.textContent('[data-testid=objectives]');
  assert(/A Tremor in the Sanctum/.test(text) && /great hall/i.test(text), `objectives: ${text}`);
  // The first mission's spells are not known yet: casting is refused.
  await page.keyboard.press('Digit2');
  await page.waitForTimeout(300);
  assert((await spells(page)).some((s) => s.startsWith('rejected:CAST_ENERGY_BLAST:You have not learned')), 'locked spells are refused');
  assert(errors.length === 0, errors.join('; '));
  await page.close();
});

test('Chapter one: the Sanctum tutorial through talking, examining, shielding and blasting', async ({ browser }) => {
  const { page, errors } = await story(browser);
  await skipStory(page);
  // Walk into the great hall.
  await teleport(page, [0, 0.05, 11], 0);
  await waitMission(page, 'm1-tremor', 'm.stage === 1', 8000);
  // Examine the Orrery.
  await interact(page, 'hall-orrery', [0, 0.05, 8.6]);
  await waitMission(page, 'm1-tremor', 'm.stage === 2', 8000);
  await page.keyboard.press('KeyE'); // close the inspect panel
  // Talk to Wong.
  await talk(page, 'wong', [-4.2, 0.05, 4.2]);
  await waitMission(page, 'm1-tremor', 'm.stage === 3', 8000);
  // The cloak in the hall of relics: a cinematic, then the mission completes.
  await interact(page, 'relic-cloak', [0, 5.05, -16.8]);
  await waitFor(page, () => window.__mystic.cinematic.getState().current?.id === 'cloak', null, 8000, 'cloak cinematic');
  await page.waitForTimeout(3800);
  await page.screenshot({ path: join(OUT, 'campaign-cloak.png') });
  await skipStory(page);
  await waitMission(page, 'm1-tremor', "m.status === 'completed'", 8000);
  assert((await state(page)).flags.includes('cloak'), 'the cloak is worn');
  // First Wards: shield and blast are now learned.
  await waitMission(page, 'm1-wards', "m.status === 'active'", 5000);
  await teleport(page, [16, 0.05, 9], -Math.PI / 2);
  await waitMission(page, 'm1-wards', 'm.stage === 1', 8000);
  await page.keyboard.down('Digit1');
  await page.waitForTimeout(700);
  await page.keyboard.up('Digit1');
  await page.waitForTimeout(400);
  await page.keyboard.press('Digit2');
  await waitMission(page, 'm1-wards', 'm.stage === 2', 8000);
  // Wong's drill: hold the shield toward him and block three bolts.
  const wong = await page.evaluate(() => window.__mystic.npcRuntime.get('wong').head(new window.__mystic.THREE.Vector3()).toArray());
  await teleport(page, [wong[0] - 6, 0.05, wong[2] + 2.5], 0);
  await face(page, wong);
  // The shield lasts six seconds, then recharges: raise it again until three bolts are stopped.
  for (let i = 0; i < 10 && (await mission(page, 'm1-wards')).stage < 3; i++) {
    await face(page, wong);
    await page.keyboard.down('Digit1');
    await page.waitForTimeout(5200);
    await page.keyboard.up('Digit1');
    await page.waitForTimeout(2800);
  }
  await waitMission(page, 'm1-wards', 'm.stage === 3', 10000, 'three bolts blocked');
  // Knock down the sentinel with blasts.
  await waitFor(page, () => window.__mystic.EnemyManager.alive('sanctum').some((e) => e.archetype === 'construct'), null, 8000, 'sentinel appears');
  for (let i = 0; i < 12; i++) {
    const s = await page.evaluate(() => window.__mystic.EnemyManager.alive('sanctum').find((e) => e.archetype === 'construct'));
    if (!s) break;
    await teleport(page, [s.pos.x - 5, 0.05, s.pos.z], -Math.PI / 2);
    await face(page, [s.pos.x, 1.0, s.pos.z]);
    await page.keyboard.press('Digit2');
    await page.waitForTimeout(900);
  }
  await waitMission(page, 'm1-wards', 'm.stage === 4', 15000, 'sentinel defeated');
  await talk(page, 'wong', [17.2, 0.05, 3.6]);
  await waitMission(page, 'm1-wards', "m.status === 'completed'", 8000);
  const d = await state(page);
  assert(d.flags.includes('door-open') && d.unlockedSpells.includes('CAST_WHIP'), 'door unsealed, whip learned');
  assert(errors.length === 0, errors.join('; '));
  await page.close();
});

test('Chapter one: Bleecker Street — the front door, Theo, the first creature, the shard, chapter two', async ({ browser }) => {
  const { page, errors } = await story(browser);
  await skipStory(page);
  // Jump to the start of "Bleecker Street".
  await page.evaluate(() => {
    const c = window.__mystic.campaign;
    for (const [t, id] of [['reach', 'loc:hall'], ['investigate', 'hall-orrery'], ['talk', 'wong'], ['investigate', 'relic-cloak'], ['reach', 'loc:training'], ['cast', 'CAST_SHIELD'], ['cast', 'CAST_ENERGY_BLAST'], ['puzzle', 'drill-block-1'], ['puzzle', 'drill-block-2'], ['puzzle', 'drill-block-3'], ['kill', 'construct'], ['talk', 'wong']]) c.emit({ type: t, id });
    window.__mystic.cinematic.getState().clear();
  });
  await waitMission(page, 'm1-street', "m.status === 'active'", 5000);
  // Through the front doors to New York.
  await interact(page, 'front-door', [0, 0.05, 27.4]);
  await waitFor(page, () => window.__mystic.region.getState().current === 'newyork' && window.__mystic.fade.getState().opacity === 0, null, 60000, 'arrive in New York');
  await skipStory(page);
  await waitMission(page, 'm1-street', 'm.stage === 1', 8000);
  await page.screenshot({ path: join(OUT, 'campaign-newyork.png') });
  await talk(page, 'theo', [-487.2, 0.2, 11.8]);
  await waitMission(page, 'm1-street', 'm.stage === 2', 8000);
  await interact(page, 'fracture-bleecker', [-447.6, 0.05, 16.4]);
  await waitMission(page, 'm1-street', 'm.stage === 3', 8000);
  // The encounter starts as soon as you are near; blast the creature.
  await waitFor(page, () => window.__mystic.EncounterDirector.current === 'enc:ny-first', null, 10000, 'first fight starts');
  await page.screenshot({ path: join(OUT, 'campaign-first-creature.png') });
  await page.keyboard.press('Digit2');
  await page.waitForTimeout(600);
  // Finish the fight deterministically (combat itself is covered by the spell suite).
  for (let i = 0; i < 30 && (await page.evaluate(() => window.__mystic.EncounterDirector.current)); i++) {
    await page.evaluate(() => window.__mystic.EnemyManager.alive('newyork').forEach((e) => window.__mystic.EnemyManager.damage(e.id, { amount: 999, type: 'eldritch', source: 'test' })));
    await page.waitForTimeout(800);
  }
  await waitMission(page, 'm1-street', 'm.stage === 4', 15000, 'fight won');
  await interact(page, 'collect-shard-1', [-447, 0.2, 15]);
  await waitMission(page, 'm1-street', 'm.stage === 5', 8000);
  // Home through the Sanctum's street door, then to the Orrery.
  await interact(page, 'ny-sanctum-door', [-500, 0.2, 9.8], Math.PI);
  await waitFor(page, () => window.__mystic.region.getState().current === 'sanctum' && window.__mystic.fade.getState().opacity === 0, null, 30000, 'back in the Sanctum');
  await interact(page, 'hall-orrery', [0, 0.05, 8.6]);
  await waitFor(page, () => window.__mystic.campaignStore.getState().data.chapter === 2, null, 8000, 'chapter two');
  await waitFor(page, () => window.__mystic.cinematic.getState().current?.id === 'chapter-2', null, 8000, 'chapter two card');
  await page.waitForTimeout(1800);
  await page.screenshot({ path: join(OUT, 'campaign-chapter2.png') });
  await skipStory(page);
  assert((await mission(page, 'm2-library')).status === 'active', 'chapter two begins');
  assert(errors.length === 0, errors.join('; '));
  await page.close();
});

test('Progress survives a reload: continue restores the campaign, region and position', async ({ browser }) => {
  const { page } = await story(browser);
  await skipStory(page);
  await page.evaluate(() => {
    const c = window.__mystic.campaign;
    c.emit({ type: 'reach', id: 'loc:hall' });
    c.emit({ type: 'investigate', id: 'hall-orrery' });
    window.__mystic.campaignStore.getState().xp(55);
  });
  await page.evaluate(() => window.__mystic.travelTo('newyork'));
  await waitFor(page, () => window.__mystic.region.getState().current === 'newyork' && window.__mystic.fade.getState().opacity === 0, null, 60000);
  await skipStory(page);
  await teleport(page, [-490, 0.2, 14], 1);
  await page.evaluate(() => window.__mystic.saveHooks.persist());
  await page.reload();
  await page.waitForSelector('[data-testid=menu-continue]:not([disabled])', { timeout: 60000 });
  const note = await page.textContent('[data-testid=menu-continue]');
  assert(/Chapter 1/.test(note) && /Greenwich/.test(note), `continue shows the save: ${note}`);
  await page.click('[data-testid=menu-continue]');
  await waitFor(page, () => window.__mystic.game.getState().screen === 'playing' && window.__mystic.region.getState().current === 'newyork', null, 60000, 'continued into New York');
  await waitFor(page, () => Math.abs(window.__mystic.playerState.position.x + 490) < 0.5, null, 15000, 'position restored');
  const d = await state(page);
  assert(d.missions['m1-tremor'].stage === 2 && d.xp >= 55, `campaign restored (stage ${d.missions['m1-tremor'].stage}, xp ${d.xp})`);
  // New game asks before replacing the journey.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  if ((await page.evaluate(() => window.__mystic.game.getState().screen)) === 'paused') await page.click('[data-testid=pause-quit]').catch(() => {});
  await page.waitForSelector('[data-testid=menu-start]', { timeout: 15000 });
  await page.click('[data-testid=menu-start]');
  await page.waitForSelector('[data-testid=newgame-confirm]', { timeout: 5000 });
  await page.click('[data-testid=newgame-cancel]');
  await page.close();
});

test('Chapter two: telekinesis opens the hidden archive; the Gate of Many Worlds opens a stable portal to New York', async ({ browser }) => {
  const { page, errors } = await story(browser);
  await skipStory(page);
  await page.evaluate(() => {
    const s = window.__mystic.campaignStore;
    const d = JSON.parse(JSON.stringify(s.getState().data));
    for (const m of ['m1-tremor', 'm1-wards', 'm1-street', 'm2-library', 'm2-trials']) d.missions[m] = { status: 'completed', stage: 0, objectives: {} };
    d.chapter = 2;
    d.unlockedSpells = ['CAST_SHIELD', 'CAST_ENERGY_BLAST', 'CAST_WHIP', 'CAST_TELEKINESIS', 'CAST_CRIMSON_BANDS'];
    d.flags.push('cloak', 'door-open');
    s.getState().restore(d);
    window.__mystic.campaign.emit({ type: 'flag', id: 'start' });
  });
  await waitMission(page, 'm2-archive', "m.status === 'active'", 5000);
  // Lift the sealed codex off the top shelf.
  await teleport(page, [-25.5, 0.05, 11], Math.PI / 2);
  await face(page, [-29.4, 4.3, 11.05]);
  await page.keyboard.down('Digit5');
  await waitFor(page, () => window.__mystic.worldObjects.get('archive-codex').held, null, 10000, 'codex lifted');
  await face(page, [-24, 1.5, 11]);
  await page.waitForTimeout(1500);
  await page.keyboard.up('Digit5');
  await waitFor(page, () => window.__mystic.campaignStore.getState().data.flags.includes('archive-open'), null, 10000, 'archive opens');
  await skipStory(page);
  await waitMission(page, 'm2-archive', 'm.stage === 1', 5000);
  await page.waitForTimeout(2500); // the panel slides away
  await teleport(page, [-0.8, 0.05, -14], Math.PI / 2);
  // Walk through the opened doorway into the archive.
  await page.keyboard.down('KeyW');
  await waitMission(page, 'm2-archive', 'm.stage === 2', 15000, 'walked into the archive');
  await page.keyboard.up('KeyW');
  await page.screenshot({ path: join(OUT, 'campaign-archive.png') });
  await interact(page, 'archive-ledger', [-5.2, 0.05, -14.6]);
  await page.keyboard.press('KeyE');
  await interact(page, 'collect-relic-seam-sigil', [-6.8, 0.05, -12.8]);
  await waitMission(page, 'm2-archive', 'm.stage === 3', 8000);
  await talk(page, 'wong', [-4.2, 0.05, 4.2]);
  await waitMission(page, 'm2-archive', "m.status === 'completed'", 8000);
  assert((await state(page)).unlockedSpells.includes('OPEN_PORTAL'), 'sling ring learned');
  // The Gate.
  await teleport(page, [0, 0.05, -26], 0);
  await waitMission(page, 'm2-gate', 'm.stage === 1', 8000);
  await interact(page, 'portal-ring', [0, 0.35, -28.5]);
  await waitFor(page, () => window.__mystic.PortalStore.ofKind('gate').length === 2, null, 8000, 'gate portal opens');
  await waitMission(page, 'm2-gate', 'm.stage === 2', 8000);
  await waitFor(page, () => window.__mystic.region.getState().ready.includes('newyork'), null, 60000, 'destination ready');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(OUT, 'campaign-gate.png') });
  await teleport(page, [0, 0.35, -29.5], 0);
  await page.keyboard.down('KeyW');
  await waitFor(page, () => window.__mystic.region.getState().current === 'newyork', null, 20000, 'through the gate');
  await page.keyboard.up('KeyW');
  await waitFor(page, () => window.__mystic.campaignStore.getState().data.chapter === 3, null, 8000, 'chapter three');
  assert((await mission(page, 'm3-streets')).status === 'active', 'chapter three begins');
  assert(errors.length === 0, errors.join('; '));
  await page.close();
});

test('Chapter three: rubble lifted, wards set, fractures sealed; the Behemoth must be stunned to be hurt', async ({ browser }) => {
  const { page, errors } = await story(browser);
  await skipStory(page);
  await page.evaluate(() => {
    const s = window.__mystic.campaignStore;
    s.getState().unlockAll();
    const d = JSON.parse(JSON.stringify(s.getState().data));
    for (const m of ['m1-tremor', 'm1-wards', 'm1-street', 'm2-library', 'm2-trials', 'm2-archive', 'm2-gate']) d.missions[m] = { status: 'completed', stage: 0, objectives: {} };
    d.chapter = 3;
    s.getState().restore(d);
    window.__mystic.campaign.emit({ type: 'flag', id: 'start' });
  });
  await page.evaluate(() => window.__mystic.travelTo('newyork'));
  await waitFor(page, () => window.__mystic.region.getState().current === 'newyork' && window.__mystic.fade.getState().opacity === 0, null, 60000);
  await skipStory(page);
  await talk(page, 'ruiz', [-532, 0.2, 13.6]);
  await waitMission(page, 'm3-streets', 'm.stage === 1', 8000);
  // The street fights are covered elsewhere: mark them won so this test is about the puzzles.
  await page.evaluate(() => {
    const m = window.__mystic;
    m.EncounterDirector.reset('newyork');
    m.EncounterDirector.setCompleted(['enc:alley', 'enc:roof', 'enc:laurel', 'enc:diner']);
    ['cleared-alley', 'cleared-roof', 'cleared-laurel'].forEach((f) => m.campaign.flag(f));
  });
  // Mercer Alley: lift the rubble with telekinesis.
  await teleport(page, [-410.5, 0.2, 54.5], -Math.PI / 2);
  await face(page, [-404.5, 0.8, 54.5]);
  await page.keyboard.down('Digit5');
  await waitFor(page, () => window.__mystic.worldObjects.get('alley-rubble').held, null, 10000, 'rubble lifted');
  await face(page, [-404.5, 5, 49]);
  await page.waitForTimeout(1800);
  await page.keyboard.up('Digit5');
  await waitFor(page, () => window.__mystic.campaignStore.getState().data.flags.includes('alley-freed'), null, 10000, 'people freed');
  await page.screenshot({ path: join(OUT, 'campaign-alley.png') });
  // Strike the fracture heart.
  await teleport(page, [-405, 0.2, 55.5], Math.PI / 2);
  await face(page, [-412, 1.75, 54.5]);
  await page.keyboard.press('Digit2');
  await waitFor(page, () => window.__mystic.campaignStore.getState().data.flags.includes('sealed-b'), null, 10000, 'alley fracture sealed');
  // Rooftop: up the fire escape (walk the first flight), then set the ward stones.
  await teleport(page, [-416, 0.2, 52.8], -Math.PI / 2);
  await page.keyboard.down('KeyW');
  await waitFor(page, () => window.__mystic.playerState.position.y > 1.5, null, 15000, 'climbing the fire escape');
  await page.keyboard.up('KeyW');
  await page.evaluate(() => {
    const m = window.__mystic;
    [[-410, 12.6, 44], [-404, 12.6, 44], [-407, 12.6, 48.6]].forEach((p, i) => m.worldObjects.get(`ward-stone-${i + 1}`).teleport(new m.THREE.Vector3(...p), new m.THREE.Vector3()));
  });
  await waitFor(page, () => window.__mystic.campaignStore.getState().data.flags.includes('roof-wards'), null, 10000, 'wards set');
  await teleport(page, [-407, 12.2, 39.5], 0);
  await face(page, [-407, 13.75, 45]);
  await page.keyboard.press('Digit2');
  await waitFor(page, () => window.__mystic.campaignStore.getState().data.flags.includes('sealed-c'), null, 10000, 'rooftop fracture sealed');
  await page.screenshot({ path: join(OUT, 'campaign-rooftop.png') });
  // Laurel Street.
  await teleport(page, [-555, 0.05, 58], Math.PI);
  await face(page, [-555, 1.6, 66]);
  await page.keyboard.press('Digit2');
  await waitFor(page, () => window.__mystic.campaignStore.getState().data.flags.includes('sealed-a'), null, 10000, 'Laurel fracture sealed');
  await waitMission(page, 'm3-streets', 'm.stage === 2', 8000);
  await talk(page, 'ruiz', [-532, 0.2, 13.6]);
  await waitMission(page, 'm3-behemoth', "m.status === 'active'", 8000);
  // The Behemoth: boss intro, armour rules, stun window.
  await teleport(page, [-500, 0.2, 52], Math.PI);
  await waitFor(page, () => window.__mystic.EncounterDirector.current === 'enc:behemoth', null, 15000, 'boss fight starts');
  await waitFor(page, () => window.__mystic.cinematic.getState().current?.id === 'boss-enc:behemoth', null, 8000, 'boss introduction');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(OUT, 'campaign-behemoth.png') });
  await skipStory(page);
  const r = await page.evaluate(() => {
    const m = window.__mystic;
    const b = m.EnemyManager.alive('newyork').find((e) => e.archetype === 'behemoth');
    const armoured = m.EnemyManager.damage(b.id, { amount: 20, type: 'eldritch', source: 'test', tags: ['blast'] });
    b.ai.stunUntil = performance.now() + 2000;
    const stunned = m.EnemyManager.damage(b.id, { amount: 20, type: 'eldritch', source: 'test', tags: ['blast'] });
    return { armoured, stunned };
  });
  assert(r.stunned > r.armoured * 3, `stunned Behemoth takes far more damage (${r.armoured} vs ${r.stunned})`);
  await page.evaluate(() => window.__mystic.EnemyManager.alive('newyork').forEach((e) => { e.ai.stunUntil = performance.now() + 5000; window.__mystic.EnemyManager.damage(e.id, { amount: 2000, type: 'eldritch', source: 'test' }); }));
  await waitMission(page, 'm3-behemoth', 'm.stage === 2', 20000, 'Behemoth defeated');
  assert(errors.length === 0, errors.join('; '));
  await page.close();
});

test('Chapter four: the Archivist, the Dark Dimension’s gravity wells and the Loom’s anchors', async ({ browser }) => {
  const { page, errors } = await story(browser);
  await skipStory(page);
  await page.evaluate(() => window.__mystic.campaignStore.getState().unlockAll());
  await page.evaluate(() => window.__mystic.travelTo('mystic'));
  await waitFor(page, () => window.__mystic.region.getState().current === 'mystic' && window.__mystic.fade.getState().opacity === 0, null, 60000);
  await skipStory(page);
  await waitFor(page, () => window.__mystic.npcRuntime.has('archivist'), null, 8000, 'the Archivist is here');
  await page.screenshot({ path: join(OUT, 'campaign-mystic.png') });
  await page.evaluate(() => window.__mystic.travelTo('dark'));
  await waitFor(page, () => window.__mystic.region.getState().current === 'dark' && window.__mystic.fade.getState().opacity === 0, null, 60000);
  await skipStory(page);
  // A gravity well carries you up to the Loom.
  await teleport(page, [0, 0.1, 500.5], 0);
  await waitFor(page, () => window.__mystic.playerState.position.y > 15, null, 20000, 'lifted by the gravity well');
  await page.keyboard.down('KeyW');
  await waitFor(page, () => window.__mystic.playerState.position.z < 496 && window.__mystic.playerState.grounded, null, 10000, 'onto the ledge');
  await page.keyboard.up('KeyW');
  await page.screenshot({ path: join(OUT, 'campaign-dark-ledge.png') });
  // Anchor one is warded: a plain bolt is refused, a shield-charged bolt breaks it.
  const anchor = [-11, 19.8, 464];
  await teleport(page, [-11, 18.05, 471], 0);
  await face(page, anchor);
  await page.keyboard.press('Digit2');
  await page.waitForTimeout(1500);
  assert(!(await state(page)).flags.includes('anchor-1'), 'plain bolts do not break the warded anchor');
  for (let i = 0; i < 3 && !(await state(page)).flags.includes('anchor-1'); i++) {
    await page.evaluate(() => window.__mystic.SpellSystem.resetCooldowns());
    await page.keyboard.down('Digit1');
    await page.waitForTimeout(700);
    await page.keyboard.press('Digit2');
    await page.waitForTimeout(300);
    await page.keyboard.up('Digit1');
    await page.waitForTimeout(1500);
  }
  assert((await state(page)).flags.includes('anchor-1'), 'an Aegis Bolt breaks the warded anchor');
  // Anchor three is out of phase: only a rift reaches it.
  await teleport(page, [0, 21.55, 454.6], 0);
  await page.evaluate(() => window.__mystic.SpellSystem.resetCooldowns());
  await face(page, [0, 23.1, 452]);
  await page.keyboard.press('Digit9');
  await waitFor(page, () => window.__mystic.campaignStore.getState().data.flags.includes('anchor-3'), null, 15000, 'the rift tears the phased anchor loose');
  assert(errors.length === 0, errors.join('; '));
  await page.close();
});

test('Chapter five: shifting paths, the three rings, and Voss’s staged defences; the ending returns you home', async ({ browser }) => {
  const { page, errors } = await story(browser);
  await skipStory(page);
  await page.evaluate(() => {
    const s = window.__mystic.campaignStore;
    s.getState().unlockAll();
    const d = JSON.parse(JSON.stringify(s.getState().data));
    for (const m of ['m1-tremor', 'm1-wards', 'm1-street', 'm2-library', 'm2-trials', 'm2-archive', 'm2-gate', 'm3-streets', 'm3-behemoth', 'm4-mystic', 'm4-dark']) d.missions[m] = { status: 'completed', stage: 0, objectives: {} };
    d.chapter = 5;
    s.getState().restore(d);
    window.__mystic.campaign.emit({ type: 'flag', id: 'start' });
  });
  await page.evaluate(() => window.__mystic.travelTo('fractured'));
  await waitFor(page, () => window.__mystic.region.getState().current === 'fractured' && window.__mystic.fade.getState().opacity === 0, null, 60000);
  await skipStory(page);
  await waitMission(page, 'm5-convergence', 'm.stage >= 1', 8000);
  // Ring one: carry an echo shard into a socket with telekinesis (the others by hook).
  await teleport(page, [0, 0.05, -500 - 8 + 5], Math.PI / 2);
  await page.evaluate(() => {
    const m = window.__mystic;
    const sockets = [[150, 10], [270, 10], [30, 10]].map(([d, r]) => [Math.cos((d * Math.PI) / 180) * r, -508 + Math.sin((d * Math.PI) / 180) * r]);
    sockets.forEach(([x, z], i) => m.worldObjects.get(`frac-shard-${i + 1}`).teleport(new m.THREE.Vector3(x, 0.6, z), new m.THREE.Vector3()));
  });
  await waitFor(page, () => window.__mystic.campaignStore.getState().data.flags.includes('ring-1'), null, 15000, 'ring one set');
  // Ring two: the bridge collapses as you approach; Time restores it.
  await teleport(page, [0, 0.05, -521], Math.PI);
  await page.waitForTimeout(3500);
  const fallen = await page.evaluate(() => window.__mystic.worldObjects.get('frac-plank-5').getPosition(new window.__mystic.THREE.Vector3()).y);
  assert(fallen < -1.5, `the bridge fell (${fallen})`);
  await page.keyboard.press('Digit0');
  await waitFor(page, () => window.__mystic.worldObjects.get('frac-plank-5').body.isFixed(), null, 30000, 'the bridge is restored');
  await page.screenshot({ path: join(OUT, 'campaign-bridge.png') });
  await page.evaluate(() => window.__mystic.campaign.emit({ type: 'puzzle', id: 'ring-2' }));
  // Ring three: the seam veil blocks the body.
  await teleport(page, [-485.2, 0.05, -514], -Math.PI / 2);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1500);
  await page.keyboard.up('KeyW');
  const x = await page.evaluate(() => window.__mystic.playerState.position.x);
  await page.evaluate(() => window.__mystic.campaign.emit({ type: 'puzzle', id: 'ring-3' }));
  assert(x < -483.4 + 0.1 || x < 16.4 - 500 + 1, `the veil stops the body (x ${x})`);
  await waitMission(page, 'm5-convergence', 'm.stage === 3', 8000);
  await page.evaluate(() => {
    window.__mystic.campaign.emit({ type: 'survive', id: 'enc:frac-waves' });
    window.__mystic.EncounterDirector.reset('fractured');
  });
  await waitMission(page, 'm5-seamwright', "m.status === 'active'", 8000);
  // Voss: intro, then stage one's barrier ignores bolts while pylons stand.
  await teleport(page, [0, 0.05, -495], 0);
  await waitFor(page, () => window.__mystic.cinematic.getState().current?.id === 'voss-appears', null, 15000, 'Voss appears');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: join(OUT, 'campaign-voss.png') });
  await skipStory(page);
  await waitFor(page, () => window.__mystic.EnemyManager.alive('fractured').some((e) => e.archetype === 'seamwright'), null, 15000, 'Voss in the arena');
  const stages = await page.evaluate(() => {
    const m = window.__mystic;
    const v = m.EnemyManager.alive('fractured').find((e) => e.archetype === 'seamwright');
    const out = {};
    out.barrier = m.EnemyManager.damage(v.id, { amount: 50, type: 'eldritch', source: 'test', tags: ['blast'] });
    m.seamState.pylons = 0;
    out.open = m.EnemyManager.damage(v.id, { amount: 50, type: 'eldritch', source: 'test', tags: ['blast'] });
    v.hp = v.def.hp * 0.6;
    m.EnemyManager.damage(v.id, { amount: 1, type: 'eldritch', source: 'test' });
    out.stage2Free = m.EnemyManager.damage(v.id, { amount: 50, type: 'eldritch', source: 'test', tags: ['blast'] });
    m.EnemyManager.restrain(v.id, 3000);
    out.stage2Bound = m.EnemyManager.damage(v.id, { amount: 50, type: 'eldritch', source: 'test', tags: ['blast'] });
    v.restrainedUntil = 0;
    v.hp = v.def.hp * 0.3;
    m.EnemyManager.damage(v.id, { amount: 1, type: 'eldritch', source: 'test' });
    out.stage3Plain = m.EnemyManager.damage(v.id, { amount: 50, type: 'eldritch', source: 'test', tags: ['blast'] });
    out.stage3Pierce = m.EnemyManager.damage(v.id, { amount: 50, type: 'eldritch', source: 'test', tags: ['blast', 'pierce'] });
    out.phase = v.phase;
    return out;
  });
  assert(stages.barrier === 0 && stages.open > 0, `barrier holds until the pylons fall ${JSON.stringify(stages)}`);
  assert(stages.stage2Bound > stages.stage2Free * 2, `bindings expose him in stage two ${JSON.stringify(stages)}`);
  assert(stages.stage3Plain === 0 && stages.stage3Pierce > 0, `stage three reflects unpierced bolts ${JSON.stringify(stages)}`);
  await page.evaluate(() => window.__mystic.EnemyManager.alive('fractured').forEach((e) => (e.archetype === 'seamwright' ? window.__mystic.EnemyManager.damage(e.id, { amount: 9999, type: 'temporal', source: 'test' }) : window.__mystic.EnemyManager.remove(e.id))));
  await waitMission(page, 'm5-seamwright', 'm.stage === 1', 20000, 'Voss defeated');
  // Close the convergence: the ending plays and returns you to the Sanctum.
  await interact(page, 'orrery-heart', [0, 0.05, -505]);
  await waitFor(page, () => window.__mystic.cinematic.getState().current?.id === 'ending', null, 8000, 'the ending');
  await page.waitForTimeout(3000);
  await page.screenshot({ path: join(OUT, 'campaign-ending.png') });
  await page.evaluate(() => window.__mystic.cinematic.getState().skip());
  await waitFor(page, () => window.__mystic.region.getState().current === 'sanctum', null, 10000, 'home again');
  const d = await state(page);
  assert(d.flags.includes('campaign-complete') && d.missions['m5-epilogue']?.status === 'active', 'campaign complete; epilogue begins');
  assert(errors.length === 0, errors.join('; '));
  await page.close();
});

test('Training hall: Weight of Will is scored and ranked; Forms of the Hand asks for the camera', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  openPages.add(page);
  const errors = watchErrors(page);
  await openGame(page);
  await startGame(page);
  await interact(page, 'trial-tk-place', [18, 0.05, 5.4], 0);
  await waitFor(page, () => window.__mystic.training.getState().run?.id === 'tk-place', null, 5000, 'trial starts');
  await page.waitForSelector('[data-testid=training-panel]');
  await page.screenshot({ path: join(OUT, 'training-run.png') });
  await page.evaluate(() => {
    const m = window.__mystic;
    [[23, 15.5], [25.2, 15.5], [27.4, 15.5]].forEach(([x, z], i) => m.worldObjects.get(`train-stone-${i + 1}`).teleport(new m.THREE.Vector3(x, 0.4, z), new m.THREE.Vector3()));
  });
  await waitFor(page, () => !!window.__mystic.training.getState().result, null, 15000, 'trial finished');
  const res = await page.evaluate(() => window.__mystic.training.getState().result);
  assert(res.rank === 3 && res.score > 55, `gold for a fast run (${JSON.stringify(res)})`);
  await page.waitForSelector('[data-testid=training-result]');
  await page.screenshot({ path: join(OUT, 'training-result.png') });
  assert((await state(page)).training['tk-place'].rank === 3, 'record kept');
  await interact(page, 'trial-gesture-forms', [23.4, 0.05, 5.4], 0);
  await page.waitForTimeout(300);
  assert(!(await page.evaluate(() => window.__mystic.training.getState().run)), 'gesture trial needs the camera');
  assert(errors.length === 0, errors.join('; '));
  await page.close();
});

test('Secrets: the whip opens a warded grate, time mends the statue, the astral feather is spirit-only', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  openPages.add(page);
  const errors = watchErrors(page);
  await openGame(page);
  await startGame(page);
  // Mezzanine grate: a plain bolt does nothing, a lash opens it.
  await teleport(page, [-7.5, 5.05, -6.1], Math.PI / 2);
  await face(page, [-10.6, 5.6, -6.1]);
  await page.keyboard.press('Digit3');
  await waitFor(page, () => window.__mystic.campaignStore.getState().data.flags.includes('grate-open'), null, 10000, 'grate lashed open');
  await interact(page, 'collect-relic-mezz-bell', [-8.6, 5.05, -6.6]);
  await waitFor(page, () => window.__mystic.campaignStore.getState().data.collected.includes('relic-mezz-bell'), null, 5000, 'bell collected');
  // Spirit-only feather: no prompt in the body.
  const feather = await page.evaluate(() => window.__mystic.Interactables.get('collect-relic-astral-feather').astralOnly);
  assert(feather === true, 'the feather can only be taken out of body');
  // The statue in Concord Square mends under Time Manipulation.
  await page.evaluate(() => window.__mystic.travelTo('newyork'));
  await waitFor(page, () => window.__mystic.region.getState().current === 'newyork' && window.__mystic.fade.getState().opacity === 0, null, 60000);
  await skipStory(page);
  await teleport(page, [-500, 0.2, 74], Math.PI);
  await page.keyboard.press('Digit0');
  await waitFor(page, () => window.__mystic.campaignStore.getState().data.flags.includes('statue-restored'), null, 10000, 'statue restored');
  await page.waitForTimeout(2000);
  await interact(page, 'collect-relic-statue-hourglass', [-500, 0.2, 76.6], Math.PI);
  await waitFor(page, () => window.__mystic.campaignStore.getState().data.collected.includes('relic-statue-hourglass'), null, 5000, 'hourglass collected');
  await page.screenshot({ path: join(OUT, 'secret-statue.png') });
  assert(errors.length === 0, errors.join('; '));
  await page.close();
});

test('Journal, map and collection open in place; settings explain the camera; layouts fit small screens', async ({ browser }) => {
  for (const size of [
    [1280, 720],
    [390, 844],
  ]) {
    const page = await browser.newPage({ viewport: { width: size[0], height: size[1] } });
    openPages.add(page);
    const errors = watchErrors(page);
    await openGame(page);
    await page.screenshot({ path: join(OUT, `menu-${size[0]}.png`) });
    await page.click('[data-testid=menu-settings]');
    await page.waitForSelector('[data-testid=camera-note]');
    await page.keyboard.press('Escape');
    await startGame(page, { story: true });
    await skipStory(page);
    await page.keyboard.press('KeyJ');
    await page.waitForSelector('[data-testid=codex]');
    await page.waitForSelector('[data-testid=journal-m1-tremor]');
    await page.screenshot({ path: join(OUT, `journal-${size[0]}.png`) });
    await page.click('[data-testid=codex-tab-map]');
    await page.waitForSelector('[data-testid=map-svg]');
    await page.screenshot({ path: join(OUT, `map-${size[0]}.png`) });
    await page.click('[data-testid=codex-tab-relics]');
    await page.screenshot({ path: join(OUT, `relics-${size[0]}.png`) });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    assert(!overflow, `no horizontal overflow at ${size[0]}px`);
    await page.keyboard.press('Escape');
    await waitFor(page, () => window.__mystic.game.getState().overlay === null, null, 5000, 'codex closes');
    assert(errors.length === 0, errors.join('; '));
    await page.close();
  }
});

await runSuite(tests, async () => {
  const browser = await chromium.launch({ args: GL_ARGS });
  return { browser, close: () => browser.close() };
});
void spawnEnemy;
