import type { CampaignData, CampaignEffect, CampaignEvent, MissionDef, MissionState, ObjectiveDef, ObjectiveState } from './types';

/**
 * The mission state machine, written as pure functions over plain data so
 * it can be unit-tested and serialised. Missions go locked → available →
 * active → completed. Each mission is a sequence of stages; objectives in a
 * stage run in parallel, optional ones never block. Events from the world
 * advance matching objectives of active missions.
 */

export const RANK_XP = [0, 120, 320, 650, 1100, 1700, 2500];
export const RANK_NAMES = ['Novice', 'Initiate', 'Adept', 'Disciple', 'Mystic', 'Master', 'Sorcerer Supreme'];

export function rankOf(xp: number) {
  let r = 0;
  for (let i = 0; i < RANK_XP.length; i++) if (xp >= RANK_XP[i]) r = i;
  return r;
}

export function emptyCampaign(): CampaignData {
  return {
    missions: {},
    flags: [],
    chapter: 1,
    tracked: null,
    unlockedSpells: [],
    unlockedRegions: [],
    attuned: null,
    xp: 0,
    collected: [],
    training: {},
    visited: [],
  };
}

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

function freshObjectives(def: MissionDef): Record<string, ObjectiveState> {
  return Object.fromEntries(def.objectives.map((o) => [o.id, { progress: 0, done: false, seen: [] }]));
}

function needed(o: ObjectiveDef) {
  if (o.count) return o.count;
  return 1;
}

export function stagesOf(def: MissionDef) {
  return [...new Set(def.objectives.map((o) => o.stage))].sort((a, b) => a - b);
}

/** Objectives currently being pursued (current stage, plus optional ones of earlier stages). */
export function activeObjectives(def: MissionDef, st: MissionState): ObjectiveDef[] {
  if (st.status !== 'active') return [];
  return def.objectives.filter((o) => !st.objectives[o.id]?.done && (o.stage === st.stage || (o.optional && o.stage < st.stage)));
}

function requirementsMet(def: MissionDef, data: CampaignData) {
  const r = def.requires;
  if (r.chapter && data.chapter < r.chapter) return false;
  if (r.missions?.some((m) => data.missions[m]?.status !== 'completed')) return false;
  if (r.flags?.some((f) => !data.flags.includes(f))) return false;
  return true;
}

function addXp(data: CampaignData, amount: number, fx: CampaignEffect[]) {
  if (!amount) return;
  const before = rankOf(data.xp);
  data.xp += amount;
  const after = rankOf(data.xp);
  fx.push({ kind: 'xp', amount, total: data.xp, rankUp: after > before ? after : null });
}

function grant(data: CampaignData, g: { unlockSpells?: CampaignData['unlockedSpells']; unlockRegions?: CampaignData['unlockedRegions']; flags?: string[] }, fx: CampaignEffect[]) {
  for (const s of g.unlockSpells ?? []) {
    if (!data.unlockedSpells.includes(s)) {
      data.unlockedSpells.push(s);
      fx.push({ kind: 'unlock-spell', spell: s });
    }
  }
  for (const r of g.unlockRegions ?? []) {
    if (!data.unlockedRegions.includes(r)) {
      data.unlockedRegions.push(r);
      if (!data.attuned || data.attuned === 'sanctum') data.attuned = r;
      fx.push({ kind: 'unlock-region', region: r });
    }
  }
  for (const f of g.flags ?? []) {
    if (!data.flags.includes(f)) {
      data.flags.push(f);
      fx.push({ kind: 'flag', flag: f });
    }
  }
}

export function startMission(data: CampaignData, def: MissionDef, now: number, fx: CampaignEffect[]) {
  const st: MissionState = { status: 'active', stage: stagesOf(def)[0] ?? 0, objectives: freshObjectives(def), startedAt: now };
  data.missions[def.id] = st;
  if (def.kind === 'main' || !data.tracked) data.tracked = def.id;
  fx.push({ kind: 'mission-start', mission: def.id });
  if (def.onStart) grant(data, def.onStart, fx);
  startTimers(def, st, now);
}

function startTimers(def: MissionDef, st: MissionState, now: number) {
  for (const o of def.objectives) if (o.stage === st.stage && o.timeLimitSec && !st.objectives[o.id].done) st.objectives[o.id].startedAt = now;
}

/** Unlocks missions whose requirements are met and auto-starts main missions. */
export function refresh(data: CampaignData, defs: MissionDef[], now: number, fx: CampaignEffect[]) {
  let changed = true;
  // Loop: starting one mission can satisfy another's requirements (flags from onStart).
  for (let guard = 0; changed && guard < 10; guard++) {
    changed = false;
    for (const def of defs) {
      const st = data.missions[def.id];
      if (st && st.status !== 'locked') continue;
      if (!requirementsMet(def, data)) continue;
      if (def.autoStart) startMission(data, def, now, fx);
      else data.missions[def.id] = { status: 'available', stage: 0, objectives: freshObjectives(def) };
      changed = true;
    }
  }
}

function matches(o: ObjectiveDef, ev: CampaignEvent): string | null {
  const t = o.type;
  const ids = o.targets ?? [o.target];
  const hit = (id: string) => (ids.includes(id) || ids.includes('any') ? id : null);
  switch (t) {
    case 'defeat':
      if (ev.type === 'defeat') return hit(ev.id);
      if (ev.type === 'kill') return ids.includes(`kill:${ev.id}`) ? `#kill:${ev.id}:${Math.random()}` : null;
      return null;
    case 'survive':
      return ev.type === 'survive' || ev.type === 'defeat' ? hit(ev.id) : null;
    case 'protect':
      // Completed by surviving the encounter it guards; failed by protect-fail.
      return ev.type === 'defeat' || ev.type === 'survive' ? hit(ev.id) : null;
    case 'timed':
      return ev.type === 'puzzle' || ev.type === 'reach' || ev.type === 'defeat' ? hit(ev.id) : null;
    case 'training':
      return ev.type === 'training' && (ev.value ?? 0) >= (o.minRank ?? 1) ? hit(ev.id) : null;
    case 'cast':
      // Casting the same spell again keeps counting (for "cast it three times").
      return ev.type === 'cast' && ids.includes(ev.id) ? `#cast:${ev.id}:${Math.random()}` : null;
    default:
      return ev.type === t ? hit(ev.id) : null;
  }
}

function completeMission(data: CampaignData, def: MissionDef, st: MissionState, now: number, defs: MissionDef[], fx: CampaignEffect[]) {
  st.status = 'completed';
  st.completedAt = now;
  fx.push({ kind: 'mission-complete', mission: def.id });
  addXp(data, def.rewards.xp, fx);
  grant(data, def.rewards, fx);
  if (def.rewards.chapter && def.rewards.chapter > data.chapter) {
    data.chapter = def.rewards.chapter;
    fx.push({ kind: 'chapter', chapter: data.chapter });
  }
  if (data.tracked === def.id) data.tracked = null;
  refresh(data, defs, now, fx);
  if (!data.tracked) {
    const next = defs.find((d) => data.missions[d.id]?.status === 'active' && d.kind === 'main') ?? defs.find((d) => data.missions[d.id]?.status === 'active');
    data.tracked = next?.id ?? null;
  }
}

function advanceStages(data: CampaignData, def: MissionDef, st: MissionState, now: number, defs: MissionDef[], fx: CampaignEffect[]) {
  const stages = stagesOf(def);
  while (st.status === 'active') {
    const required = def.objectives.filter((o) => o.stage === st.stage && !o.optional);
    if (required.some((o) => !st.objectives[o.id].done)) return;
    const idx = stages.indexOf(st.stage);
    if (idx >= stages.length - 1) {
      completeMission(data, def, st, now, defs, fx);
      return;
    }
    st.stage = stages[idx + 1];
    fx.push({ kind: 'stage', mission: def.id, stage: st.stage });
    startTimers(def, st, now);
  }
}

/** Applies one world event to every active mission. Returns new data + effects (input is not mutated). */
export function applyEvent(input: CampaignData, defs: MissionDef[], ev: CampaignEvent, now: number): { data: CampaignData; effects: CampaignEffect[] } {
  const data = clone(input);
  const fx: CampaignEffect[] = [];
  if (ev.type === 'flag' && !data.flags.includes(ev.id)) {
    data.flags.push(ev.id);
    fx.push({ kind: 'flag', flag: ev.id });
  }
  if (ev.type === 'relic' && !data.collected.includes(ev.id)) data.collected.push(ev.id);
  if (ev.type === 'reach' && !data.visited.includes(ev.id)) data.visited.push(ev.id);
  if (ev.type === 'training') {
    const rec = data.training[ev.id] ?? { best: 0, rank: 0, attempts: 0 };
    rec.attempts++;
    rec.rank = Math.max(rec.rank, ev.value ?? 0);
    data.training[ev.id] = rec;
  }
  for (const def of defs) {
    const st = data.missions[def.id];
    if (!st || st.status !== 'active') continue;
    for (const o of activeObjectives(def, st)) {
      const os = st.objectives[o.id];
      if (o.type === 'protect' && ev.type === 'protect-fail' && (o.targets ?? [o.target]).concat(o.target).includes(ev.id)) {
        os.progress = 0;
        os.seen = [];
        os.failures = (os.failures ?? 0) + 1;
        fx.push({ kind: 'objective-failed', mission: def.id, objective: o.id });
        continue;
      }
      const key = matches(o, ev);
      if (!key) continue;
      // Keys starting with '#' count every time (kills, casts); others count once per target.
      const distinct = !key.startsWith('#');
      if (distinct && os.seen.includes(key)) continue;
      if (distinct) os.seen.push(key);
      os.progress++;
      const n = needed(o);
      if (os.progress >= n) {
        os.done = true;
        fx.push({ kind: 'objective-complete', mission: def.id, objective: o.id, optional: !!o.optional });
        if (o.optional) addXp(data, 15, fx);
      } else fx.push({ kind: 'objective-progress', mission: def.id, objective: o.id, progress: os.progress, count: n });
    }
    advanceStages(data, def, st, now, defs, fx);
  }
  // Flags and completions may unlock further missions.
  refresh(data, defs, now, fx);
  return { data, effects: fx };
}

/** Fails timed objectives that ran out of time (they restart immediately). */
export function tick(input: CampaignData, defs: MissionDef[], now: number): { data: CampaignData; effects: CampaignEffect[] } | null {
  let out: CampaignData | null = null;
  const fx: CampaignEffect[] = [];
  for (const def of defs) {
    const st = (out ?? input).missions[def.id];
    if (!st || st.status !== 'active') continue;
    for (const o of activeObjectives(def, st)) {
      const os = st.objectives[o.id];
      if (!o.timeLimitSec || os.startedAt === undefined) continue;
      if (now - os.startedAt > o.timeLimitSec * 1000) {
        out ??= clone(input);
        const os2 = out.missions[def.id].objectives[o.id];
        os2.startedAt = now;
        os2.progress = 0;
        os2.seen = [];
        os2.failures = (os2.failures ?? 0) + 1;
        fx.push({ kind: 'objective-failed', mission: def.id, objective: o.id });
      }
    }
  }
  return out ? { data: out, effects: fx } : null;
}

/** Starts a side mission the player chose (from an NPC or the journal). */
export function beginMission(input: CampaignData, defs: MissionDef[], id: string, now: number) {
  const data = clone(input);
  const fx: CampaignEffect[] = [];
  const def = defs.find((d) => d.id === id);
  if (!def || data.missions[id]?.status !== 'available') return { data: input, effects: fx };
  startMission(data, def, now, fx);
  return { data, effects: fx };
}

/** Grants XP outside missions (secrets, training, kills). */
export function awardXp(input: CampaignData, amount: number) {
  const data = clone(input);
  const fx: CampaignEffect[] = [];
  addXp(data, amount, fx);
  return { data, effects: fx };
}

/** Checks a save for internal consistency (used by save recovery). */
export function validateCampaign(d: unknown, defs: MissionDef[]): d is CampaignData {
  if (!d || typeof d !== 'object') return false;
  const c = d as CampaignData;
  if (typeof c.chapter !== 'number' || c.chapter < 1 || c.chapter > 6) return false;
  if (!c.missions || typeof c.missions !== 'object') return false;
  if (!Array.isArray(c.flags) || !Array.isArray(c.unlockedSpells) || !Array.isArray(c.collected)) return false;
  for (const [id, m] of Object.entries(c.missions)) {
    const def = defs.find((x) => x.id === id);
    if (!def) continue; // unknown (older/newer) missions are tolerated
    if (!['locked', 'available', 'active', 'completed'].includes(m.status)) return false;
    if (!m.objectives) return false;
  }
  return true;
}

/** Repairs a save made against an older mission list: adds new objectives, drops removed ones. */
export function reconcile(input: CampaignData, defs: MissionDef[]): CampaignData {
  const data = clone(input);
  const base = emptyCampaign();
  for (const k of Object.keys(base) as (keyof CampaignData)[]) if (data[k] === undefined) (data as unknown as Record<string, unknown>)[k] = base[k];
  for (const def of defs) {
    const st = data.missions[def.id];
    if (!st) continue;
    for (const o of def.objectives) st.objectives[o.id] ??= { progress: 0, done: st.status === 'completed', seen: [] };
    for (const k of Object.keys(st.objectives)) if (!def.objectives.some((o) => o.id === k)) delete st.objectives[k];
    if (!stagesOf(def).includes(st.stage)) st.stage = stagesOf(def)[0] ?? 0;
  }
  return data;
}
