import { SearchError, type SearchResult } from './youtube';

/**
 * Dailymotion: public search API (no key needed) and an embeddable player.
 *   GET https://api.dailymotion.com/videos?search=…&fields=…&longer_than=<minutes>
 *   player: https://www.dailymotion.com/embed/video/<id>
 */

const FIELDS = 'id,title,owner.screenname,duration,thumbnail_480_url,allow_embed';

export async function searchDailymotion(
  q: string,
  signal?: AbortSignal,
  opts: { max?: number; minMinutes?: number } = {},
): Promise<SearchResult[]> {
  const params = new URLSearchParams({
    search: q,
    fields: FIELDS,
    limit: String(Math.min(100, opts.max ?? 15)),
    sort: 'relevance',
  });
  if (opts.minMinutes) params.set('longer_than', String(opts.minMinutes));
  let res: Response;
  try {
    res = await fetch(`https://api.dailymotion.com/videos?${params}`, { signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new SearchError('network', 'Couldn’t reach Dailymotion. Check your connection.');
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new SearchError('server', body?.error?.message ? `Dailymotion: ${body.error.message}` : `Dailymotion search failed (${res.status}).`);
  }
  const j = await res.json();
  return (j.list ?? [])
    .filter((v: any) => v?.id && v.allow_embed !== false)
    .map((v: any) => ({
      id: String(v.id),
      source: 'dm' as const,
      title: String(v.title ?? ''),
      channel: String(v['owner.screenname'] ?? ''),
      thumb: v.thumbnail_480_url ?? `https://www.dailymotion.com/thumbnail/video/${v.id}`,
      seconds: typeof v.duration === 'number' ? v.duration : undefined,
    }));
}

export function dailymotionEmbedUrl(id: string) {
  const p = new URLSearchParams({ autoplay: '1', 'queue-enable': 'false', 'sharing-enable': 'false', 'ui-start-screen-info': '0' });
  return `https://www.dailymotion.com/embed/video/${encodeURIComponent(id)}?${p}`;
}

/** Accept dailymotion.com/video/<id> and dai.ly/<id> links. */
export function parseDailymotionId(input: string): string | null {
  let url: URL;
  try {
    const s = input.trim();
    url = new URL(s.startsWith('http') ? s : `https://${s}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\./, '');
  if (host === 'dai.ly') return url.pathname.slice(1).match(/^[a-zA-Z0-9]+/)?.[0] ?? null;
  if (host === 'dailymotion.com' || host.endsWith('.dailymotion.com')) {
    return url.pathname.match(/\/video\/([a-zA-Z0-9]+)/)?.[1] ?? url.searchParams.get('video');
  }
  return null;
}
