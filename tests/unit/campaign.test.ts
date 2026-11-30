import { describe, expect, it } from 'vitest';
import { MISSIONS, CHAPTERS } from '../../src/game/campaign/missions';
import { activeObjectives, applyEvent, emptyCampaign, reconcile, refresh, tick, validateCampaign, rankOf } from '../../src/game/campaign/missionLogic';
import type { CampaignData, CampaignEffect, CampaignEvent, MissionDef, ObjectiveDef } from '../../src/game/campaign/types';
import { LOCATIONS } from '../../src/game/campaign/locations';

function start(): CampaignData {
  const d = emptyCampaign();
  const fx: CampaignEffect[] = [];
  refresh(d, MISSIONS, 0, fx);
  return d;
}

function fire(d: CampaignData, ev: CampaignEvent, defs: MissionDef[] = MISSIONS) {
  return applyEvent(d, defs, ev, 1000);
}

/** The event that satisfies an objective (used to play the campaign through). */
function eventFor(o: ObjectiveDef): CampaignEvent[] {
  const ids = o.targets ?? [o.target];
  const n = o.count ?? 1;
  switch (o.type) {
    case 'defeat':
      return ids[0].startsWith('kill:') ? Array.from({ length: n }, () => ({ type: 'kill' as const, id: ids[0].slice(5) })) : [{ type: 'defeat', id: ids[0] }];
    case 'protect':
    case 'survive':
      return [{ type: 'survive', id: ids[0] }];
    case 'timed':
      return [{ type: 'puzzle', id: ids[0] }];
    case 'training':
      return (ids[0] === 'any' ? ['tk-place'] : ids.slice(0, n)).map((id) => ({ type: 'training', id, value: o.minRank ?? 1 }));
    case 'cast':
      return Array.from({ length: n }, () => ({ type: 'cast' as const, id: ids[0] }));
    default:
      return (n > 1 ? ids.slice(0, n) : [ids[0]]).map((id) => ({ type: o.type as CampaignEvent['type'], id }));
  }
}

describe('mission state machine', () => {
  it('starts the first mission of chapter one on a new game', () => {
    const d = start();
    expect(d.missions['m1-tremor'].status).toBe('active');
    expect(d.tracked).toBe('m1-tremor');
    expect(d.chapter).toBe(1);
    expect(d.missions['m1-wards']).toBeUndefined();
  });

  it('advances stage by stage; optional objectives never block', () => {
    let d = start();
    d = fire(d, { type: 'reach', id: 'loc:hall' }).data;
    expect(d.missions['m1-tremor'].stage).toBe(1);
    expect(d.missions['m1-tremor'].objectives.mirror.done).toBe(false);
    // Out-of-order events are ignored.
    d = fire(d, { type: 'talk', id: 'wong' }).data;
    expect(d.missions['m1-tremor'].objectives.wong.done).toBe(false);
    d = fire(d, { type: 'investigate', id: 'hall-orrery' }).data;
    d = fire(d, { type: 'talk', id: 'wong' }).data;
    // The optional mirror objective can still be completed later.
    const r = fire(d, { type: 'flag', id: 'calibrated' });
    expect(r.data.missions['m1-tremor'].objectives.mirror.done).toBe(true);
    expect(r.effects.some((e) => e.kind === 'xp')).toBe(true);
    const done = fire(r.data, { type: 'investigate', id: 'relic-cloak' });
    expect(done.data.missions['m1-tremor'].status).toBe('completed');
    expect(done.data.flags).toContain('cloak');
    // The next mission starts and grants its spells.
    expect(done.data.missions['m1-wards'].status).toBe('active');
    expect(done.data.unlockedSpells).toEqual(expect.arrayContaining(['CAST_SHIELD', 'CAST_ENERGY_BLAST']));
    expect(done.effects.map((e) => e.kind)).toEqual(expect.arrayContaining(['mission-complete', 'mission-start', 'unlock-spell']));
  });

  it('counts distinct targets once, and repeatable events (kills, casts) every time', () => {
    let d = start();
    d.missions['m1-tremor'].status = 'completed';
    d = fire(d, { type: 'flag', id: 'noop' }).data; // refresh
    d.missions['m1-wards'].stage = 2;
    d = fire(d, { type: 'puzzle', id: 'drill-block-1' }).data;
    d = fire(d, { type: 'puzzle', id: 'drill-block-1' }).data;
    expect(d.missions['m1-wards'].objectives.drill.progress).toBe(1);
    d = fire(d, { type: 'puzzle', id: 'drill-block-2' }).data;
    d = fire(d, { type: 'puzzle', id: 'drill-block-3' }).data;
    expect(d.missions['m1-wards'].stage).toBe(3);
    // Kills count every time.
    d = fire(d, { type: 'kill', id: 'construct' }).data;
    expect(d.missions['m1-wards'].stage).toBe(4);
  });

  it('counts each library journal once', () => {
    let d = start();
    for (const m of ['m1-tremor', 'm1-wards', 'm1-street']) d.missions[m] = { status: 'completed', stage: 0, objectives: {} };
    d = fire(d, { type: 'flag', id: 'x' }).data;
    expect(d.missions['m2-library'].status).toBe('active');
    d = fire(d, { type: 'talk', id: 'wong' }).data;
    d = fire(d, { type: 'investigate', id: 'journal-orrery-1' }).data;
    d = fire(d, { type: 'investigate', id: 'journal-orrery-1' }).data;
    expect(d.missions['m2-library'].objectives.read.progress).toBe(1);
    d = fire(d, { type: 'investigate', id: 'journal-orrery-2' }).data;
    d = fire(d, { type: 'investigate', id: 'journal-orrery-3' }).data;
    expect(d.missions['m2-library'].objectives.read.done).toBe(true);
    expect(d.missions['m2-library'].stage).toBe(2);
  });

  it('training objectives need the minimum rank', () => {
    let d = start();
    d.missions['m2-trials'] = { status: 'active', stage: 0, objectives: { tk: { progress: 0, done: false, seen: [] }, bands: { progress: 0, done: false, seen: [] }, more: { progress: 0, done: false, seen: [] }, maya: { progress: 0, done: false, seen: [] } } };
    d = fire(d, { type: 'training', id: 'tk-place', value: 0 }).data;
    expect(d.missions['m2-trials'].objectives.tk.done).toBe(false);
    d = fire(d, { type: 'training', id: 'tk-place', value: 2 }).data;
    expect(d.missions['m2-trials'].objectives.tk.done).toBe(true);
    expect(d.missions['m2-trials'].objectives.more.done).toBe(true);
    expect(d.training['tk-place'].rank).toBe(2);
  });

  it('a protect objective resets when the protected people go down', () => {
    let d = start();
    d.missions['m3-streets'] = { status: 'active', stage: 1, objectives: Object.fromEntries(MISSIONS.find((m) => m.id === 'm3-streets')!.objectives.map((o) => [o.id, { progress: 0, done: false, seen: [] }])) };
    const r = fire(d, { type: 'protect-fail', id: 'enc:diner' });
    expect(r.effects.some((e) => e.kind === 'objective-failed')).toBe(true);
    expect(r.data.missions['m3-streets'].objectives.diner.failures).toBe(1);
    d = fire(r.data, { type: 'survive', id: 'enc:diner' }).data;
    expect(d.missions['m3-streets'].objectives.diner.done).toBe(true);
  });

  it('timed objectives fail and restart when time runs out', () => {
    const defs: MissionDef[] = [
      { id: 't', chapter: 1, kind: 'main', autoStart: true, title: 'T', location: 'sanctum', intro: '', outcome: '', requires: {}, requiredSpells: [], encounters: [], interactables: [], rewards: { xp: 1 }, objectives: [{ id: 'race', stage: 0, type: 'timed', target: 'finish', timeLimitSec: 10, text: '' }] },
    ];
    const d = emptyCampaign();
    refresh(d, defs, 0, []);
    expect(tick(d, defs, 5000)).toBeNull();
    const failed = tick(d, defs, 11000)!;
    expect(failed.effects[0].kind).toBe('objective-failed');
    expect(failed.data.missions.t.objectives.race.startedAt).toBe(11000);
    const ok = applyEvent(failed.data, defs, { type: 'puzzle', id: 'finish' }, 12000);
    expect(ok.data.missions.t.status).toBe('completed');
  });

  it('the whole campaign can be played through in order, chapter by chapter', () => {
    let d = start();
    const chapters: number[] = [];
    for (let guard = 0; guard < 400; guard++) {
      const def = MISSIONS.find((m) => m.kind === 'main' && d.missions[m.id]?.status === 'active');
      if (!def) break;
      const [o] = activeObjectives(def, d.missions[def.id]).filter((x) => !x.optional);
      expect(o, `${def.id} has no required objective in stage ${d.missions[def.id].stage}`).toBeTruthy();
      for (const ev of eventFor(o)) {
        const r = applyEvent(d, MISSIONS, ev, guard);
        d = r.data;
        for (const e of r.effects) if (e.kind === 'chapter') chapters.push(e.chapter);
      }
    }
    expect(chapters).toEqual([2, 3, 4, 5, 6]);
    expect(MISSIONS.filter((m) => m.kind === 'main').every((m) => d.missions[m.id]?.status === 'completed')).toBe(true);
    expect(d.flags).toContain('campaign-complete');
    expect(d.unlockedSpells.length).toBe(10);
    expect(d.unlockedRegions).toEqual(expect.arrayContaining(['newyork', 'mystic', 'dark', 'fractured']));
    expect(rankOf(d.xp)).toBeGreaterThanOrEqual(4);
  });

  it('mission data is consistent', () => {
    const ids = new Set(MISSIONS.map((m) => m.id));
    expect(ids.size).toBe(MISSIONS.length);
    for (const m of MISSIONS) {
      for (const r of m.requires.missions ?? []) expect(ids.has(r), `${m.id} requires unknown ${r}`).toBe(true);
      const oids = new Set(m.objectives.map((o) => o.id));
      expect(oids.size, `${m.id} duplicate objective ids`).toBe(m.objectives.length);
      for (const o of m.objectives) {
        if (o.type === 'reach') expect(LOCATIONS.some((l) => l.id === o.target), `${m.id}.${o.id}: unknown location ${o.target}`).toBe(true);
        expect(o.text.length).toBeGreaterThan(5);
      }
      expect(m.intro.length).toBeGreaterThan(10);
      expect(m.outcome.length).toBeGreaterThan(10);
    }
    expect(CHAPTERS.map((c) => c.n)).toEqual([1, 2, 3, 4, 5]);
    for (const c of [1, 2, 3, 4, 5]) expect(MISSIONS.some((m) => m.chapter === c && m.kind === 'main')).toBe(true);
  });

  it('validates saves and reconciles them with a changed mission list', () => {
    const d = start();
    expect(validateCampaign(d, MISSIONS)).toBe(true);
    expect(validateCampaign({ chapter: 'x' }, MISSIONS)).toBe(false);
    expect(validateCampaign(null, MISSIONS)).toBe(false);
    const old = JSON.parse(JSON.stringify(d)) as CampaignData;
    delete old.missions['m1-tremor'].objectives.cloak;
    old.missions['m1-tremor'].objectives.removed = { progress: 1, done: true, seen: [] };
    delete (old as Partial<CampaignData>).visited;
    const fixed = reconcile(old, MISSIONS);
    expect(fixed.missions['m1-tremor'].objectives.cloak).toBeTruthy();
    expect(fixed.missions['m1-tremor'].objectives.removed).toBeUndefined();
    expect(fixed.visited).toEqual([]);
  });

  it('awards rank as experience grows', () => {
    expect(rankOf(0)).toBe(0);
    expect(rankOf(120)).toBe(1);
    expect(rankOf(99999)).toBe(6);
  });
});
