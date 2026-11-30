import { create } from 'zustand';
import { MISSIONS, missionById } from './missions';
import { applyEvent, awardXp, beginMission, emptyCampaign, refresh, tick } from './missionLogic';
import type { CampaignData, CampaignEffect, CampaignEvent } from './types';
import type { SpellCommandType } from '../spells/commands';
import { SPELL_COMMANDS } from '../spells/commands';
import type { RegionId } from '../regions/regions';

type EffectListener = (fx: CampaignEffect[], data: CampaignData) => void;
const effectListeners = new Set<EffectListener>();
const eventListeners = new Set<(e: CampaignEvent) => void>();

interface CampaignStore {
  data: CampaignData;
  /** Free play: every spell and region available (after the campaign, or for testing). */
  freePlay: boolean;
  emit: (e: CampaignEvent) => void;
  /** Starts a fresh campaign (new game). */
  reset: () => void;
  /** Replaces state from a save. */
  restore: (d: CampaignData) => void;
  track: (missionId: string) => void;
  attune: (r: RegionId) => void;
  begin: (missionId: string) => void;
  xp: (amount: number) => void;
  setTraining: (id: string, score: number, rank: number) => void;
  hasFlag: (f: string) => boolean;
  unlockAll: () => void;
}

function dispatch(fx: CampaignEffect[], data: CampaignData) {
  if (!fx.length) return;
  for (const fn of [...effectListeners]) fn(fx, data);
}

export const useCampaign = create<CampaignStore>((set, get) => ({
  data: emptyCampaign(),
  freePlay: false,
  emit: (e) => {
    for (const fn of [...eventListeners]) fn(e);
    const { data, effects } = applyEvent(get().data, MISSIONS, e, Date.now());
    // Finishing the story opens everything for free play.
    set({ data, freePlay: get().freePlay || data.flags.includes('campaign-complete') });
    dispatch(effects, data);
  },
  reset: () => {
    const data = emptyCampaign();
    const fx: CampaignEffect[] = [];
    refresh(data, MISSIONS, Date.now(), fx);
    set({ data, freePlay: false });
    dispatch(fx, data);
  },
  restore: (d) => {
    set({ data: d, freePlay: d.flags.includes('campaign-complete') });
  },
  track: (id) => {
    if (get().data.missions[id]?.status !== 'active') return;
    set({ data: { ...get().data, tracked: id } });
  },
  attune: (r) => {
    const d = get().data;
    if (r !== 'sanctum' && !d.unlockedRegions.includes(r) && !get().freePlay) return;
    set({ data: { ...d, attuned: r } });
  },
  begin: (id) => {
    const { data, effects } = beginMission(get().data, MISSIONS, id, Date.now());
    set({ data });
    dispatch(effects, data);
  },
  xp: (amount) => {
    const { data, effects } = awardXp(get().data, amount);
    set({ data });
    dispatch(effects, data);
  },
  setTraining: (id, score, rank) => {
    const d = get().data;
    const rec = d.training[id] ?? { best: 0, rank: 0, attempts: 0 };
    set({ data: { ...d, training: { ...d.training, [id]: { ...rec, best: Math.max(rec.best, score), rank: Math.max(rec.rank, rank) } } } });
  },
  hasFlag: (f) => get().data.flags.includes(f),
  unlockAll: () => {
    const d = get().data;
    set({
      freePlay: true,
      data: { ...d, unlockedSpells: [...SPELL_COMMANDS], unlockedRegions: ['newyork', 'mystic', 'dark', 'fractured'], attuned: d.attuned ?? 'mystic', flags: [...new Set([...d.flags, 'door-open', 'cloak', 'gate-attuned', 'ny-open'])] },
    });
  },
}));

export const campaign = {
  get: () => useCampaign.getState(),
  data: () => useCampaign.getState().data,
  emit: (e: CampaignEvent) => useCampaign.getState().emit(e),
  flag: (f: string) => useCampaign.getState().emit({ type: 'flag', id: f }),
  hasFlag: (f: string) => useCampaign.getState().data.flags.includes(f),
  isSpellUnlocked: (s: SpellCommandType) => useCampaign.getState().freePlay || useCampaign.getState().data.unlockedSpells.includes(s),
  isRegionUnlocked: (r: RegionId) => r === 'sanctum' || useCampaign.getState().freePlay || useCampaign.getState().data.unlockedRegions.includes(r),
  missionStatus: (id: string) => useCampaign.getState().data.missions[id]?.status ?? 'locked',
  /** True while a mission is active and on (or past) the given stage of the objective. */
  objectiveActive: (missionId: string, objectiveId: string) => {
    const d = useCampaign.getState().data;
    const st = d.missions[missionId];
    const def = missionById(missionId);
    if (!st || st.status !== 'active' || !def) return false;
    const o = def.objectives.find((x) => x.id === objectiveId);
    return !!o && st.stage === o.stage && !st.objectives[objectiveId]?.done;
  },
  objectiveDone: (missionId: string, objectiveId: string) => {
    const st = useCampaign.getState().data.missions[missionId];
    return st?.status === 'completed' || !!st?.objectives[objectiveId]?.done;
  },
  missionDone: (id: string) => useCampaign.getState().data.missions[id]?.status === 'completed',
  onEffects(fn: EffectListener) {
    effectListeners.add(fn);
    return () => {
      effectListeners.delete(fn);
    };
  },
  onEvent(fn: (e: CampaignEvent) => void) {
    eventListeners.add(fn);
    return () => {
      eventListeners.delete(fn);
    };
  },
  /** Called ~2×/s: timed objectives. */
  tick() {
    const r = tick(useCampaign.getState().data, MISSIONS, Date.now());
    if (!r) return;
    useCampaign.setState({ data: r.data });
    dispatch(r.effects, r.data);
  },
};
