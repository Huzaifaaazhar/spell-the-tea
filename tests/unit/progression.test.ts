import { beforeEach, describe, expect, it } from 'vitest';
import { migrate, isValidSave, SAVE_VERSION, type SaveGame } from '../../src/game/save/saveService';
import { emptyCampaign, refresh } from '../../src/game/campaign/missionLogic';
import { MISSIONS } from '../../src/game/campaign/missions';
import { CHALLENGES, rankFor, feedbackFor, challengeById } from '../../src/game/training/challenges';
import { masteryBonus } from '../../src/game/progression/mastery';
import { useProgress, MASTERY_THRESHOLDS } from '../../src/game/state/progressStore';
import { regionAt, REGION_INFO, REGION_IDS } from '../../src/game/regions/regions';
import { dialogueFor } from '../../src/game/dialogue/dialogues';
import { NPCS } from '../../src/game/npc/npcDefs';
import { COLLECTIBLES, isReachable } from '../../src/game/campaign/collectibles';
import { LOCATIONS } from '../../src/game/campaign/locations';
import type { CampaignData } from '../../src/game/campaign/types';

function freshCampaign(): CampaignData {
  const d = emptyCampaign();
  refresh(d, MISSIONS, 0, []);
  return d;
}

describe('save system', () => {
  const v2 = (): SaveGame => ({ version: SAVE_VERSION, savedAt: 1, region: 'newyork', position: [1, 2, 3], yaw: 0.5, pitch: 0, roomId: 'foyer', discoveredLore: ['orrery'], playTimeSeconds: 99, campaign: freshCampaign(), mastery: null });

  it('migrates a Part 1/2 (v1) save forward, keeping position and lore', () => {
    const m = migrate({ version: 1, savedAt: 5, position: [0, 0.05, 25], yaw: 1, pitch: 0.1, roomId: 'hall', discoveredLore: ['gate'], playTimeSeconds: 600 });
    expect(m?.from).toBe(1);
    expect(m!.save.version).toBe(SAVE_VERSION);
    expect(m!.save.region).toBe('sanctum');
    expect(m!.save.discoveredLore).toEqual(['gate']);
    expect(m!.save.campaign.chapter).toBe(1);
  });

  it('accepts current saves and rejects corrupt or future ones', () => {
    expect(isValidSave(v2())).toBe(true);
    expect(migrate({ version: 99 })).toBeNull();
    expect(migrate(null)).toBeNull();
    expect(isValidSave({ ...v2(), position: [NaN, 0, 0] })).toBe(false);
    expect(isValidSave({ ...v2(), region: 'atlantis' as never })).toBe(false);
    expect(isValidSave({ ...v2(), campaign: { chapter: 9 } as never })).toBe(false);
  });

  it('never stores camera data: only gameplay fields are part of a save', () => {
    const keys = Object.keys(v2());
    expect(keys.some((k) => /frame|image|video|landmark|webcam/i.test(k))).toBe(false);
  });
});

describe('training trials', () => {
  it('ranks scores against bronze/silver/gold thresholds', () => {
    const shield = challengeById('shield-hold')!;
    expect(rankFor(shield, 3)).toBe(0);
    expect(rankFor(shield, 6)).toBe(1);
    expect(rankFor(shield, 9)).toBe(2);
    expect(rankFor(shield, 12)).toBe(3);
    const tk = challengeById('tk-place')!;
    expect(rankFor(tk, 0, false)).toBe(0);
    expect(rankFor(tk, 10)).toBe(1);
    expect(rankFor(tk, 60)).toBe(3);
  });

  it('gives specific feedback, and there are seven distinct trials', () => {
    expect(CHALLENGES).toHaveLength(7);
    expect(new Set(CHALLENGES.map((c) => c.id)).size).toBe(7);
    expect(feedbackFor(challengeById('blast-targets')!, 3, 0, { accuracy: 0.3 })).toMatch(/Accuracy 30%/);
    expect(feedbackFor(challengeById('combo-trial')!, 0, 0)).toMatch(/Shatter/);
  });
});

describe('spell mastery upgrades', () => {
  beforeEach(() => useProgress.getState().reset());

  it('start neutral and grow modestly with mastery', () => {
    expect(masteryBonus('CAST_SHIELD').durationScale).toBe(1);
    useProgress.getState().award('CAST_SHIELD', MASTERY_THRESHOLDS[4]);
    const max = masteryBonus('CAST_SHIELD');
    expect(max.level).toBe(5);
    expect(max.durationScale).toBeCloseTo(1.4);
    useProgress.getState().award('CAST_TELEKINESIS', MASTERY_THRESHOLDS[2]);
    expect(masteryBonus('CAST_TELEKINESIS').rangeAdd).toBeCloseTo(2.4);
    // Nothing doubles: upgrades never replace gestures or combinations.
    useProgress.getState().award('CAST_ENERGY_BLAST', 9999);
    expect(masteryBonus('CAST_ENERGY_BLAST').damageScale).toBeLessThan(1.3);
  });
});

describe('world regions', () => {
  it('maps every region origin and spawn back to its region', () => {
    for (const id of REGION_IDS) {
      const r = REGION_INFO[id];
      expect(regionAt(r.origin.x, r.origin.z)).toBe(id);
      expect(regionAt(r.spawn.position[0], r.spawn.position[2])).toBe(id);
      expect(regionAt(r.portalAnchor.position.x, r.portalAnchor.position.z)).toBe(id);
    }
  });

  it('places every story location and collectible inside its region', () => {
    for (const l of LOCATIONS) expect(regionAt(l.center[0], l.center[2]), l.id).toBe(l.region);
    for (const c of COLLECTIBLES) expect(regionAt(c.position[0], c.position[2]), c.id).toBe(c.region);
    for (const n of NPCS) for (const p of n.placements) expect(regionAt(p.position[0], p.position[2]), n.id).toBe(p.region);
  });
});

describe('characters and dialogue', () => {
  it('every talkable character has something to say at the start, and lines reference real speakers', () => {
    const d = freshCampaign();
    for (const n of NPCS.filter((x) => x.talk)) {
      const s = dialogueFor(n.id, d);
      expect(s, n.id).toBeTruthy();
      for (const node of Object.values(s!.nodes)) {
        for (const line of node.lines) expect(['strange', ...NPCS.map((x) => x.id)]).toContain(line.speaker);
        for (const c of node.choices ?? []) expect(s!.nodes[c.next], `${n.id}: ${c.next}`).toBeTruthy();
      }
    }
  });

  it('mission dialogue appears exactly when its talk objective is active', () => {
    const d = freshCampaign();
    d.missions['m1-tremor'].stage = 2;
    expect(dialogueFor('wong', d)!.id).toBe('wong-m1');
    d.missions['m1-tremor'].stage = 1;
    expect(dialogueFor('wong', d)!.id).toBe('wong-idle');
  });

  it('mission items only appear when their objective is reached', () => {
    const d = freshCampaign();
    const shard = COLLECTIBLES.find((c) => c.id === 'shard-1')!;
    expect(isReachable(shard, d)).toBe(false);
    d.missions['m1-street'] = { status: 'active', stage: 4, objectives: { shard: { progress: 0, done: false, seen: [] } } };
    expect(isReachable(shard, d)).toBe(true);
  });
});
