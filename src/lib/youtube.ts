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

export interface SearchResult {
  id: string;
  title: string;
  channel: string;
  thumb: string;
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

export async function searchYouTube(key: string, q: string, signal?: AbortSignal): Promise<SearchResult[]> {
  const params = new URLSearchParams({ part: 'snippet', type: 'video', maxResults: '15', q, key, safeSearch: 'none' });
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
      title: decodeEntities(it.snippet?.title ?? ''),
      channel: decodeEntities(it.snippet?.channelTitle ?? ''),
      thumb: it.snippet?.thumbnails?.medium?.url ?? `https://i.ytimg.com/vi/${it.id.videoId}/mqdefault.jpg`,
    }));
}

export const thumbFor = (id: string) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
