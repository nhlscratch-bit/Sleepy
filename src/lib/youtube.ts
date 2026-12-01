const ID = /^[\w-]{11}$/

export function parseYouTubeId(input: string): string | null {
  const raw = input.trim()
  if (ID.test(raw)) return raw
  try {
    const url = new URL(raw)
    const host = url.hostname.replace(/^www\./, '')
    if (host === 'youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0] ?? ''
      return ID.test(id) ? id : null
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      const parts = url.pathname.split('/').filter(Boolean)
      if (parts[0] === 'watch') {
        const v = url.searchParams.get('v') ?? ''
        return ID.test(v) ? v : null
      }
      if (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live' || parts[0] === 'v') {
        const id = parts[1] ?? ''
        return ID.test(id) ? id : null
      }
      const v = url.searchParams.get('v')
      if (v && ID.test(v)) return v
    }
  } catch {
    return null
  }
  return null
}

export function decodeEntities(value: string): string {
  return value
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
}

export type SearchHit = {
  videoId: string
  title: string
  author: string
  thumb: string
}

export function youtubeSearchUrl(key: string, query: string): string {
  const url = new URL('https://www.googleapis.com/youtube/v3/search')
  url.searchParams.set('part', 'snippet')
  url.searchParams.set('type', 'video')
  url.searchParams.set('maxResults', '8')
  url.searchParams.set('safeSearch', 'moderate')
  url.searchParams.set('q', query)
  url.searchParams.set('key', key)
  return url.toString()
}

export async function searchYouTube(key: string, query: string): Promise<SearchHit[]> {
  let response: Response
  try {
    response = await fetch(youtubeSearchUrl(key, query))
  } catch {
    throw new Error('Could not reach YouTube. Check your connection and try again.')
  }
  const json = (await response.json()) as {
    items?: Array<{
      id?: { videoId?: string }
      snippet?: {
        title?: string
        channelTitle?: string
        thumbnails?: { medium?: { url?: string }; default?: { url?: string } }
      }
    }>
    error?: { message?: string }
  }
  if (!response.ok) {
    const message = json.error?.message ?? 'YouTube search failed.'
    if (/API key/i.test(message)) {
      throw new Error("YouTube didn't accept that key. Check it in Settings.")
    }
    throw new Error(message)
  }
  return (json.items ?? [])
    .map((item) => {
      const videoId = item.id?.videoId ?? ''
      if (!ID.test(videoId)) return null
      const snippet = item.snippet
      return {
        videoId,
        title: decodeEntities(snippet?.title || 'Untitled video'),
        author: decodeEntities(snippet?.channelTitle || ''),
        thumb:
          snippet?.thumbnails?.medium?.url ||
          snippet?.thumbnails?.default?.url ||
          `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
      }
    })
    .filter((item): item is SearchHit => item != null)
}
