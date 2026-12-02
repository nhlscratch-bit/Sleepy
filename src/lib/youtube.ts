/** Extract an 11-character YouTube video id from any common link shape (or a bare id). */
export function parseYouTubeId(input: string): string | null {
  const s = input.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  let url: URL;
  try {
    url = new URL(s.startsWith('http') ? s : `https://${s}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www\.|m\.|music\.)/, '');
  const ok = (id: string | null | undefined) => (id && /^[\w-]{11}$/.test(id) ? id : null);
  if (host === 'youtu.be') return ok(url.pathname.slice(1, 12));
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const v = url.searchParams.get('v');
    if (v) return ok(v);
    const m = url.pathname.match(/^\/(?:embed|shorts|live|v)\/([\w-]{11})/);
    if (m) return ok(m[1]);
  }
  return null;
}

let apiPromise: Promise<typeof YT> | null = null;

/** Load the IFrame Player API once. */
export function loadYouTubeApi(): Promise<typeof YT> {
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT);
    const w = window as Window & { onYouTubeIframeAPIReady?: () => void };
    const prev = w.onYouTubeIframeAPIReady;
    w.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve(window.YT);
    };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    tag.async = true;
    tag.onerror = () => {
      apiPromise = null;
      reject(new Error('Couldn’t load the YouTube player. Check your connection.'));
    };
    document.head.appendChild(tag);
  });
  return apiPromise;
}

export type VideoSource = 'yt' | 'dm';

/** A video from either source, in one shape the feed and player share. */
export interface SearchResult {
  id: string;
  source: VideoSource;
  title: string;
  channel: string;
  thumb: string;
  /** Length in seconds, when known (0 or missing for live streams). */
  seconds?: number;
}

function decodeEntities(s: string) {
  const t = document.createElement('textarea');
  t.innerHTML = s;
  return t.value;
}

export class SearchError extends Error {
  constructor(public kind: 'bad-key' | 'quota' | 'network' | 'server', message: string) {
    super(message);
  }
}

export interface SearchOptions {
  max?: number;
  /** 'long' = over 20 minutes, ideal for watching over a mix. */
  duration?: 'any' | 'medium' | 'long';
}

export async function searchYouTube(
  key: string,
  q: string,
  signal?: AbortSignal,
  opts: SearchOptions = {},
): Promise<SearchResult[]> {
  const params = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    maxResults: String(opts.max ?? 15),
    q,
    key,
    safeSearch: 'moderate',
    // Only videos that are allowed to play inside other sites.
    videoEmbeddable: 'true',
    videoSyndicated: 'true',
  });
  if (opts.duration && opts.duration !== 'any') params.set('videoDuration', opts.duration);
  let res: Response;
  try {
    res = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`, { signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new SearchError('network', 'Couldn’t reach YouTube. Check your connection.');
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const reason: string = body?.error?.errors?.[0]?.reason ?? '';
    if (reason.includes('quota')) throw new SearchError('quota', 'Your YouTube API key is out of quota for today.');
    if (res.status === 400 || res.status === 403)
      throw new SearchError('bad-key', 'YouTube didn’t accept that API key. Check it in Settings.');
    throw new SearchError('server', `YouTube search failed (${res.status}).`);
  }
  const j = await res.json();
  return (j.items ?? [])
    .filter((it: any) => it?.id?.videoId)
    .map((it: any) => ({
      id: it.id.videoId,
      source: 'yt' as const,
      title: decodeEntities(it.snippet?.title ?? ''),
      channel: decodeEntities(it.snippet?.channelTitle ?? ''),
      thumb: it.snippet?.thumbnails?.medium?.url ?? `https://i.ytimg.com/vi/${it.id.videoId}/mqdefault.jpg`,
    }));
}

export const thumbFor = (id: string) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;

/** ISO-8601 duration ("PT1H2M3S") to seconds. */
export function isoToSeconds(iso?: string): number | undefined {
  const m = iso?.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return undefined;
  return Number(m[1] ?? 0) * 86400 + Number(m[2] ?? 0) * 3600 + Number(m[3] ?? 0) * 60 + Number(m[4] ?? 0);
}

/** Fill in durations for up to 50 YouTube videos in one cheap call (1 quota unit). */
export async function addDurations(key: string, items: SearchResult[], signal?: AbortSignal): Promise<SearchResult[]> {
  if (!items.length) return items;
  try {
    const params = new URLSearchParams({ part: 'contentDetails', id: items.map((i) => i.id).join(','), key });
    const res = await fetch(`https://www.googleapis.com/youtube/v3/videos?${params}`, { signal });
    if (!res.ok) return items;
    const j = await res.json();
    const d = new Map<string, string>((j.items ?? []).map((it: any) => [it.id, it.contentDetails?.duration]));
    return items.map((i) => ({ ...i, seconds: isoToSeconds(d.get(i.id)) ?? i.seconds }));
  } catch {
    return items;
  }
}

/** 3725 → "1:02:05"; 36000 → "10:00:00". */
export function formatDuration(seconds?: number): string | null {
  if (!seconds) return null; // unknown, or a live stream
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
