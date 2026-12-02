import { store as db } from './db';
import { searchDailymotion } from './dailymotion';
import { addDurations, searchYouTube, SearchError, type SearchOptions, type SearchResult, type VideoSource } from './youtube';

/**
 * The Watch feed: topic rows, each filled by one or more YouTube searches whose
 * results are interleaved, de-duplicated, stripped of anything under 4 minutes,
 * and cached on the device for 12 hours. Rows only load when scrolled to.
 * YouTube searches cost 100 of the free 10,000 daily quota units; Dailymotion needs no key.
 */

export interface Topic {
  id: string;
  title: string;
  /** Search words for a custom row (single search). */
  query: string;
  /** Several searches blended into one row (built-in rows). */
  queries?: string[];
  duration?: SearchOptions['duration'];
  enabled: boolean;
  custom?: boolean;
}

const t = (id: string, title: string, queries: string[], duration: SearchOptions['duration'] = 'any'): Topic => ({
  id,
  title,
  query: queries.join(' · '),
  queries,
  duration,
  enabled: true,
});

export const DEFAULT_TOPICS: Topic[] = [
  t('full-episodes', 'Full episodes', [
    'Forensic Files full episode',
    'How It’s Made full episodes',
    'Unsolved Mysteries full episode',
    'Bob Ross Joy of Painting full episode',
  ], 'long'),
  t('cartoons', 'Adult cartoons', [
    'Futurama full episode',
    'The Boondocks full episode',
    'King of the Hill full episode',
    'American Dad full episode',
  ], 'long'),
  t('comedy', 'Comedy', ['stand up comedy full special', 'stand up comedy full set'], 'long'),
  t('aliens', 'Aliens and the unexplained', [
    'Ancient Aliens full episode',
    'UFO documentary full',
    'unexplained mysteries documentary',
    'paranormal documentary full',
  ], 'long'),
  t('murder', 'Murder investigations', [
    'murder investigation documentary full',
    'cold case documentary full episode',
    'police interrogation full',
  ]),
  t('bodycam', 'Body cam', ['police bodycam footage full', 'body cam arrest full video']),
  t('predators', 'Catching predators', ['predator catchers full video', 'To Catch a Predator full episode']),
  t('tech', 'Tech', ['technology documentary', 'how it works engineering explained', 'tech history documentary']),
  t('rain', 'Rain on the window', ['rain on window ambience 4k relaxing'], 'long'),
  t('nature', 'Nature, slowly', ['relaxing nature documentary 4k calm narration'], 'long'),
  t('fire', 'By the fire', ['cozy fireplace crackling 4k'], 'long'),
  t('ocean', 'Ocean and boats', ['ocean waves boat ambience 4k relaxing'], 'long'),
  t('bayou', 'Swamp and bayou', ['louisiana bayou swamp nature film'], 'long'),
  t('night-drive', 'Night drives', ['night drive 4k ambience no talking'], 'long'),
  t('space', 'Earth from above', ['earth from space 4k ambient ISS'], 'long'),
];

const TTL = 12 * 60 * 60 * 1000;
const MIN_SECONDS = 240;
const ROW_SIZE = 16;

export async function loadTopics(): Promise<Topic[]> {
  const saved = await db.get<Topic[]>('feed:topics');
  if (!saved?.length) return DEFAULT_TOPICS;
  // Built-in rows always use the current searches; keep the user's on/off choice and order.
  const byId = new Map(DEFAULT_TOPICS.map((d) => [d.id, d]));
  const merged = saved
    .filter((s) => s.custom || byId.has(s.id))
    .map((s) => (s.custom ? s : { ...byId.get(s.id)!, enabled: s.enabled }));
  const ids = new Set(merged.map((x) => x.id));
  // New built-in rows from an update go first, so they're noticed.
  return [...DEFAULT_TOPICS.filter((d) => !ids.has(d.id)), ...merged];
}

export async function saveTopics(topics: Topic[]) {
  await db.set('feed:topics', topics);
}

interface Cached {
  at: number;
  sig: string;
  items: SearchResult[];
}

export interface ShelfResult {
  items: SearchResult[];
  at: number;
  stale?: boolean;
  error?: SearchError;
}

/** Run one search on the chosen source. */
async function searchOne(source: VideoSource, key: string | undefined, q: string, topic: Topic, max: number, signal?: AbortSignal) {
  if (source === 'dm') {
    return searchDailymotion(q, signal, { max, minMinutes: topic.duration === 'long' ? 20 : 4 });
  }
  if (!key) throw new SearchError('bad-key', 'Add a YouTube key in Settings to load YouTube rows.');
  return searchYouTube(key, q, signal, { max, duration: topic.duration ?? 'any' });
}

export async function loadShelf(
  source: VideoSource,
  key: string | undefined,
  topic: Topic,
  force = false,
  signal?: AbortSignal,
): Promise<ShelfResult> {
  const queries = topic.queries?.length ? topic.queries : [topic.query];
  const sig = `${queries.join('|')}#${topic.duration ?? 'any'}`;
  const cacheKey = `feed:shelf:${source}:${topic.id}`;
  const cached = await db.get<Cached>(cacheKey);
  const fresh = cached && cached.sig === sig && Date.now() - cached.at < TTL;
  if (fresh && !force) return { items: cached.items, at: cached.at };

  try {
    const per = Math.min(25, Math.ceil(ROW_SIZE / queries.length) + 3);
    const settled = await Promise.allSettled(queries.map((q) => searchOne(source, key, q, topic, per, signal)));
    const lists = settled.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
    if (!lists.length) throw (settled[0] as PromiseRejectedResult).reason;

    // Interleave so a blended row mixes its shows instead of listing one after another.
    const seen = new Set<string>();
    const mixed: SearchResult[] = [];
    for (let i = 0; i < Math.max(...lists.map((l) => l.length)); i++) {
      for (const l of lists) {
        const v = l[i];
        if (v && !seen.has(v.id)) {
          seen.add(v.id);
          mixed.push(v);
        }
      }
    }
    const withDur = source === 'yt' && key ? await addDurations(key, mixed.slice(0, 50), signal) : mixed;
    // Nothing short: clips under 4 minutes don't help anyone fall asleep. Live streams (no length) stay.
    const items = withDur.filter((v) => !v.seconds || v.seconds >= MIN_SECONDS).slice(0, ROW_SIZE);

    const entry: Cached = { at: Date.now(), sig, items };
    await db.set(cacheKey, entry);
    return { items, at: entry.at };
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    const error = e instanceof SearchError ? e : new SearchError('network', 'Couldn’t load this row.');
    if (cached?.items.length) return { items: cached.items, at: cached.at, stale: true, error };
    throw error;
  }
}
