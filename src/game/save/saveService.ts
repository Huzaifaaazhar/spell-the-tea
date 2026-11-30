import { dbDelete, dbGet, dbSet } from './db';

export const SAVE_VERSION = 1;

export interface SaveGame {
  version: number;
  savedAt: number;
  position: [number, number, number];
  yaw: number;
  pitch: number;
  roomId: string;
  discoveredLore: string[];
  playTimeSeconds: number;
}

const SAVE_KEY = 'save:slot-1';

export async function loadGame(): Promise<SaveGame | null> {
  const data = await dbGet<SaveGame>(SAVE_KEY);
  if (!data || data.version !== SAVE_VERSION) return null;
  if (!Array.isArray(data.position) || data.position.some((n) => !Number.isFinite(n))) return null;
  return data;
}

export async function saveGame(save: Omit<SaveGame, 'version' | 'savedAt'>): Promise<void> {
  await dbSet<SaveGame>(SAVE_KEY, { ...save, version: SAVE_VERSION, savedAt: Date.now() });
}

export async function deleteSave(): Promise<void> {
  await dbDelete(SAVE_KEY);
}
