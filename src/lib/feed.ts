import { store as db } from './db';
import { addDurations, searchYouTube, SearchError, type SearchResult } from './youtube';

/**
 * The Watch feed: a handful of calm topics, each filled by one YouTube search
 * and cached on the device for 12 hours. A full refresh of 7 topics costs about
 * 707 of the free 10,000 daily quota units.
 */

export interface Topic {
  id: string;
  title: string;
  query: string;
  enabled: boolean;
  custom?: boolean;
}

export const DEFAULT_TOPICS: Topic[] = [
  { id: 'rain', title: 'Rain on the window', query: 'rain on window ambience 4k relaxing', enabled: true },
  { id: 'nature', title: 'Nature, slowly', query: 'relaxing nature documentary 4k calm narration', enabled: true },
  { id: 'fire', title: 'By the fire', query: 'cozy fireplace crackling 4k', enabled: true },
  { id: 'ocean', title: 'Ocean and boats', query: 'ocean waves boat ambience 4k relaxing', enabled: true },
  { id: 'bayou', title: 'Swamp and bayou', query: 'louisiana bayou swamp nature film', enabled: true },
  { id: 'night-drive', title: 'Night drives', query: 'night drive 4k ambience no talking', enabled: true },
  { id: 'space', title: 'Earth from above', query: 'earth from space 4k ambient ISS', enabled: true },
];

const TTL = 12 * 60 * 60 * 1000;

export async function loadTopics(): Promise<Topic[]> {
  const saved = await db.get<Topic[]>('feed:topics');
  if (!saved?.length) return DEFAULT_TOPICS;
  // Keep any new default topics a later version adds.
  const ids = new Set(saved.map((t) => t.id));
  return [...saved, ...DEFAULT_TOPICS.filter((t) => !ids.has(t.id))];
}

export async function saveTopics(topics: Topic[]) {
  await db.set('feed:topics', topics);
}

interface Cached {
  at: number;
  query: string;
  items: SearchResult[];
}

export interface ShelfResult {
  items: SearchResult[];
  at: number;
  /** True when served from cache because a fresh fetch failed. */
  stale?: boolean;
  error?: SearchError;
}

export async function loadShelf(key: string, topic: Topic, force = false, signal?: AbortSignal): Promise<ShelfResult> {
  const cacheKey = `feed:shelf:${topic.id}`;
  const cached = await db.get<Cached>(cacheKey);
  const fresh = cached && cached.query === topic.query && Date.now() - cached.at < TTL;
  if (fresh && !force) return { items: cached.items, at: cached.at };
  try {
    const items = await addDurations(
      key,
      await searchYouTube(key, topic.query, signal, { max: 12, duration: 'long' }),
      signal,
    );
    const entry: Cached = { at: Date.now(), query: topic.query, items };
    await db.set(cacheKey, entry);
    return { items, at: entry.at };
  } catch (e) {
    const error = e instanceof SearchError ? e : new SearchError('network', 'Couldn’t load this row.');
    if (cached?.items.length) return { items: cached.items, at: cached.at, stale: true, error };
    throw error;
  }
}
