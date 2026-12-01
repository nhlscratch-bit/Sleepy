import { useEffect, useRef, useState, type FormEvent } from 'react'
import { engine } from '../audio/engine'
import { parseYouTubeId, searchYouTube, type SearchHit } from '../lib/youtube'
import { getSecret } from '../storage'
import { useSleepy } from '../store'
import { Slider } from '../ui'

type Player = {
  loadVideoById: (id: string) => void
  playVideo: () => void
  pauseVideo: () => void
  destroy: () => void
  setVolume: (volume: number) => void
  getVideoData: () => { video_id?: string; title?: string; author?: string }
}

let apiPromise: Promise<void> | null = null

function loadYouTubeAPI(): Promise<void> {
  const yt = (window as unknown as { YT?: { Player: new (id: string, options: unknown) => Player } }).YT
  if (yt?.Player) return Promise.resolve()
  if (!apiPromise) {
    apiPromise = new Promise((resolve) => {
      const previous = window.onYouTubeIframeAPIReady
      window.onYouTubeIframeAPIReady = () => {
        previous?.()
        resolve()
      }
      const script = document.createElement('script')
      script.src = 'https://www.youtube.com/iframe_api'
      script.async = true
      document.head.appendChild(script)
    })
  }
  return apiPromise
}

export function Watch({ active }: { active: boolean }) {
  const sleepy = useSleepy()
  const [link, setLink] = useState('')
  const [videoId, setVideoId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [results, setResults] = useState<SearchHit[]>([])
  const [searchError, setSearchError] = useState<string | null>(null)
  const playerRef = useRef<Player | null>(null)
  const slotRef = useRef<HTMLDivElement>(null)
  const volumeRef = useRef(sleepy.videoVolume)
  const rememberRef = useRef(sleepy.remember)
  volumeRef.current = sleepy.videoVolume
  rememberRef.current = sleepy.remember

  useEffect(() => {
    if (!videoId || !slotRef.current) return
    let cancelled = false
    let player: Player | null = null
    const slot = slotRef.current
    void loadYouTubeAPI().then(() => {
      if (cancelled) return
      slot.replaceChildren()
      const holder = document.createElement('div')
      slot.appendChild(holder)
      const YT = (window as unknown as { YT: { Player: new (el: HTMLElement, options: unknown) => Player } }).YT
      player = new YT.Player(holder, {
        videoId,
        width: '100%',
        height: '100%',
        playerVars: {
          playsinline: 1,
          rel: 0,
          modestbranding: 1,
          autoplay: 1,
        },
        events: {
          onReady: (event: { target: Player }) => {
            playerRef.current = event.target
            event.target.setVolume(Math.round(volumeRef.current * 100))
            event.target.playVideo()
          },
          onStateChange: (event: { data: number; target: Player }) => {
            engine.nudge()
            if (event.data !== 1) return
            const data = event.target.getVideoData()
            const id = data.video_id
            if (!id) return
            void rememberRef.current({
              videoId: id,
              title: data.title || 'YouTube video',
              author: data.author || '',
              thumb: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
            })
          },
          onError: (event: { data: number }) => {
            const code = event.data
            if (code === 101 || code === 150) {
              setError('The owner has turned off playback on other sites.')
            } else if (code === 100) {
              setError('That video is unavailable.')
            } else {
              setError('YouTube could not play that video.')
            }
          },
        },
      })
    })
    return () => {
      cancelled = true
      player?.destroy()
      playerRef.current = null
      slot.replaceChildren()
    }
  }, [videoId])

  useEffect(() => {
    playerRef.current?.setVolume(Math.round(sleepy.videoVolume * 100))
  }, [sleepy.videoVolume])

  useEffect(() => {
    if (!active) playerRef.current?.pauseVideo()
  }, [active])

  function playId(id: string, title?: string) {
    setError(null)
    setVideoId(id)
    if (title) {
      void sleepy.remember({
        videoId: id,
        title,
        author: '',
        thumb: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
      })
    }
    engine.nudge()
  }

  function submitLink(event: FormEvent) {
    event.preventDefault()
    const id = parseYouTubeId(link)
    if (!id) {
      setError("That doesn't look like a YouTube link or video id.")
      return
    }
    playId(id)
  }

  async function submitSearch(event: FormEvent) {
    event.preventDefault()
    const q = query.trim()
    if (!q) return
    setSearching(true)
    setSearchError(null)
    try {
      const key = await getSecret('youtube')
      if (!key) {
        setSearchError('Add a YouTube Data API key in Settings to search.')
        return
      }
      setResults(await searchYouTube(key, q))
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'YouTube search failed.')
    } finally {
      setSearching(false)
    }
  }

  return (
    <div className="screen">
      <header className="mast">
        <div>
          <h1>Watch</h1>
          <p className="status">The mix stays underneath. Balance the two volumes here.</p>
        </div>
      </header>

      <div className="stage">
        <div className="stage-slot" ref={slotRef} />
        {!videoId && <p className="stage-copy">Paste a link when you want a picture with the sound.</p>}
      </div>

      <form className="link-row" onSubmit={submitLink}>
        <label className="field">
          <span>YouTube link or id</span>
          <input
            value={link}
            onChange={(event) => setLink(event.target.value)}
            placeholder="https://youtu.be/…"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
          />
        </label>
        <button type="submit" className="btn btn-primary">
          Play
        </button>
      </form>
      {error && <p className="error">{error}</p>}

      <section className="well balance">
        <Slider label="Mix" value={sleepy.master} onChange={sleepy.setMaster} />
        <Slider label="Video" value={sleepy.videoVolume} onChange={(value) => void sleepy.setVideoVolume(value)} />
      </section>

      <section className="group">
        <h2>Recent</h2>
        {sleepy.recents.length === 0 ? (
          <div className="empty">
            <p>Videos you play show up here, on this phone only.</p>
          </div>
        ) : (
          <ul className="rows">
            {sleepy.recents.map((video) => (
              <li key={video.videoId}>
                <button type="button" className="row media" onClick={() => playId(video.videoId, video.title)}>
                  <img src={video.thumb} alt="" width={96} height={54} />
                  <span>
                    <strong>{video.title}</strong>
                    {video.author && <small>{video.author}</small>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="group">
        <h2>Search</h2>
        {sleepy.hasYouTubeKey ? (
          <form onSubmit={(event) => void submitSearch(event)}>
            <label className="field">
              <span>Find a video</span>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Rain on a tin roof"
                enterKeyHint="search"
              />
            </label>
            <button type="submit" className="btn btn-secondary btn-block" disabled={searching}>
              {searching ? 'Searching…' : 'Search'}
            </button>
          </form>
        ) : (
          <p className="hint">
            Add a YouTube Data API key in Settings to search without leaving Sleepy. A link is enough to play.
          </p>
        )}
        {searchError && <p className="error">{searchError}</p>}
        {results.length > 0 && (
          <ul className="rows">
            {results.map((video) => (
              <li key={video.videoId}>
                <button type="button" className="row media" onClick={() => playId(video.videoId, video.title)}>
                  <img src={video.thumb} alt="" width={96} height={54} />
                  <span>
                    <strong>{video.title}</strong>
                    {video.author && <small>{video.author}</small>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
