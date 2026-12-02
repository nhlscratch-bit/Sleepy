import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { LayerKind } from '../audio/catalog';

export interface MixLayerState {
  on: boolean;
  volume: number;
  frequency: number;
}

export interface SavedMix {
  id: string;
  name: string;
  layers: Record<string, MixLayerState>;
  master: number;
  createdAt: number;
  updatedAt: number;
}

export interface CustomSound {
  id: string;
  name: string;
  kind: LayerKind;
  prompt: string;
  duration: number;
  hue: number;
  blob: Blob;
  createdAt: number;
}

export interface RecentVideo {
  id: string; // video id on its source
  title: string;
  channel?: string;
  watchedAt: number;
  /** Missing on entries saved before Dailymotion support: those are YouTube. */
  source?: 'yt' | 'dm';
  thumb?: string;
}

export interface Settings {
  elevenLabsKey?: string;
  youtubeKey?: string;
  /** Dailymotion player ID (from their Partner HQ) used to embed videos. Not a secret. */
  dailymotionPlayerId?: string;
  lockScreenMode?: boolean;
}

interface SleepyDB extends DBSchema {
  mixes: { key: string; value: SavedMix };
  sounds: { key: string; value: CustomSound };
  recents: { key: string; value: RecentVideo; indexes: { watchedAt: number } };
  kv: { key: string; value: unknown };
}

let dbp: Promise<IDBPDatabase<SleepyDB>> | null = null;

function db() {
  if (!dbp) {
    dbp = openDB<SleepyDB>('sleepy', 1, {
      upgrade(d) {
        d.createObjectStore('mixes', { keyPath: 'id' });
        d.createObjectStore('sounds', { keyPath: 'id' });
        const r = d.createObjectStore('recents', { keyPath: 'id' });
        r.createIndex('watchedAt', 'watchedAt');
        d.createObjectStore('kv');
      },
    });
  }
  return dbp;
}

export const store = {
  async listMixes() {
    const all = await (await db()).getAll('mixes');
    return all.sort((a, b) => b.updatedAt - a.updatedAt);
  },
  async putMix(m: SavedMix) {
    await (await db()).put('mixes', m);
  },
  async deleteMix(id: string) {
    await (await db()).delete('mixes', id);
  },

  async listSounds() {
    const all = await (await db()).getAll('sounds');
    return all.sort((a, b) => a.createdAt - b.createdAt);
  },
  async putSound(s: CustomSound) {
    await (await db()).put('sounds', s);
  },
  async deleteSound(id: string) {
    await (await db()).delete('sounds', id);
  },

  async listRecents() {
    const all = await (await db()).getAllFromIndex('recents', 'watchedAt');
    return all.reverse().slice(0, 30);
  },
  async putRecent(v: RecentVideo) {
    await (await db()).put('recents', v);
  },
  async deleteRecent(id: string) {
    await (await db()).delete('recents', id);
  },

  async get<T>(key: string): Promise<T | undefined> {
    return (await (await db()).get('kv', key)) as T | undefined;
  },
  async set(key: string, value: unknown) {
    await (await db()).put('kv', value, key);
  },
  async del(key: string) {
    await (await db()).delete('kv', key);
  },
};

export function uid() {
  return crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
