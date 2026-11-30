import { dbDelete, dbGet, dbSet } from './db';
import type { CampaignData } from '../campaign/types';
import type { RegionId } from '../regions/regions';
import { REGION_IDS } from '../regions/regions';
import { emptyCampaign, reconcile, validateCampaign } from '../campaign/missionLogic';
import { MISSIONS } from '../campaign/missions';
import type { SpellCommandType } from '../spells/commands';

/**
 * Save format history:
 *  v1 (Part 1/2): position, look angles, room and discovered lore.
 *  v2 (Part 3):   adds region, the campaign (missions, flags, chapter,
 *                 unlocks, collectibles, training) and spell mastery.
 *
 * Saves are migrated forward on load. Every write keeps the previous save
 * as a backup, so a corrupted or half-written save can be recovered.
 * Only gameplay data is stored, never webcam frames or landmarks.
 */
export const SAVE_VERSION = 2;

export interface MasterySnapshot {
  xp: Record<SpellCommandType, number>;
  combos: string[];
  hintsSeen: Record<string, number>;
}

export interface SaveGame {
  version: number;
  savedAt: number;
  region: RegionId;
  position: [number, number, number];
  yaw: number;
  pitch: number;
  roomId: string;
  discoveredLore: string[];
  playTimeSeconds: number;
  campaign: CampaignData;
  mastery: MasterySnapshot | null;
  /** World state that is not part of the campaign (puzzle mechanisms, cleared fights, seen cinematics). */
  world?: { mechanisms?: Record<string, unknown>; encounters?: string[]; cinematics?: string[] };
}

interface SaveV1 {
  version: 1;
  savedAt: number;
  position: [number, number, number];
  yaw: number;
  pitch: number;
  roomId: string;
  discoveredLore: string[];
  playTimeSeconds: number;
}

export const SAVE_KEY = 'save:slot-1';
export const BACKUP_KEY = 'save:slot-1:backup';

export type LoadResult = { save: SaveGame; recovered: boolean; migratedFrom: number | null } | null;

/** Upgrades any known older save to the current version; returns null if it cannot. */
export function migrate(raw: unknown): { save: SaveGame; from: number | null } | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { version?: number };
  if (r.version === 1) {
    const v1 = raw as SaveV1;
    const campaign = emptyCampaign();
    return {
      from: 1,
      save: {
        version: SAVE_VERSION,
        savedAt: v1.savedAt ?? Date.now(),
        region: 'sanctum',
        position: v1.position,
        yaw: v1.yaw ?? 0,
        pitch: v1.pitch ?? 0,
        roomId: v1.roomId ?? 'foyer',
        discoveredLore: v1.discoveredLore ?? [],
        playTimeSeconds: v1.playTimeSeconds ?? 0,
        campaign,
        mastery: null,
      },
    };
  }
  if (r.version === SAVE_VERSION) return { save: raw as SaveGame, from: null };
  return null; // unknown (future) version: refuse rather than corrupt
}

/** Structural validation of a current-version save. */
export function isValidSave(s: SaveGame | null | undefined): s is SaveGame {
  if (!s || s.version !== SAVE_VERSION) return false;
  if (!Array.isArray(s.position) || s.position.length !== 3 || s.position.some((n) => typeof n !== 'number' || !Number.isFinite(n))) return false;
  if (!REGION_IDS.includes(s.region)) return false;
  if (!Number.isFinite(s.yaw) || !Number.isFinite(s.pitch)) return false;
  if (!Array.isArray(s.discoveredLore)) return false;
  if (!validateCampaign(s.campaign, MISSIONS)) return false;
  return true;
}

function finish(m: { save: SaveGame; from: number | null } | null): { save: SaveGame; from: number | null } | null {
  if (!m) return null;
  m.save.campaign = reconcile(m.save.campaign, MISSIONS);
  return isValidSave(m.save) ? m : null;
}

export async function loadGame(): Promise<LoadResult> {
  const main = finish(migrate(await dbGet<unknown>(SAVE_KEY)));
  if (main) return { save: main.save, recovered: false, migratedFrom: main.from };
  const backup = finish(migrate(await dbGet<unknown>(BACKUP_KEY)));
  if (backup) return { save: backup.save, recovered: true, migratedFrom: backup.from };
  return null;
}

export async function hasSave(): Promise<boolean> {
  return !!(await loadGame());
}

let writing: Promise<void> = Promise.resolve();

export async function saveGame(save: Omit<SaveGame, 'version' | 'savedAt'>): Promise<void> {
  const next: SaveGame = { ...save, version: SAVE_VERSION, savedAt: Date.now() };
  if (!isValidSave(next)) return; // never overwrite a good save with a broken one
  // Serialise writes so the backup is always the previous complete save.
  writing = writing.then(async () => {
    const prev = await dbGet<unknown>(SAVE_KEY);
    if (prev && finish(migrate(prev))) await dbSet(BACKUP_KEY, prev);
    await dbSet<SaveGame>(SAVE_KEY, JSON.parse(JSON.stringify(next)) as SaveGame);
  });
  return writing;
}

export async function deleteSave(): Promise<void> {
  await dbDelete(SAVE_KEY);
  await dbDelete(BACKUP_KEY);
}
