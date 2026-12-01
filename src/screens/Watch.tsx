import { AlertCircle, ClipboardPaste, Loader2, Play, Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { isIOS } from '../audio/engine';
import { Slider } from '../components/Controls';
import { store as db, type RecentVideo } from '../lib/db';
import { loadYouTubeApi, parseYouTubeId, searchYouTube, SearchError, thumbFor, type SearchResult } from '../lib/youtube';
import { mixGainForBalance, onTimerEnd, onTimerFade, useApp, videoVolumeForBalance } from '../state/store';
import { TopBar } from './Header';

const ios = typeof navigator !== 'undefined' && isIOS();

export function WatchScreen({ active }: { active: boolean }) {
  const ytKey = useApp((s) => s.settings.youtubeKey);
  const balance = useApp((s) => s.balance);
  const videoPlaying = useApp((s) => s.videoPlaying);
  const mixOn = useApp((s) => s.playing);

  const [link, setLink] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [videoId, setVideoId] = useState<string | null>(null);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [loadingPlayer, setLoadingPlayer] = useState(false);
  const [recents, setRecents] = useState<RecentVideo[]>([]);

  const [q, setQ] = useState('');
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<SearchError | null>(null);
  const searchAbort = useRef<AbortController | null>(null);

  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YT.Player | null>(null);
  const titleHint = useRef<Record<string, { title: string; channel?: string }>>({});

  useEffect(() => {
    db.listRecents().then(setRecents).catch(() => {});
  }, []);

  // Keep the video's volume tracking the balance (no effect on iOS, where the hardware buttons own it).
  useEffect(() => {
    playerRef.current?.setVolume?.(videoVolumeForBalance(balance));
  }, [balance]);

  // The sleep timer fades and then stops the video along with the mix.
  useEffect(() => {
    const offEnd = onTimerEnd(() => playerRef.current?.pauseVideo?.());
    const offFade = onTimerFade((seconds) => {
      const p = playerRef.current;
      if (!p?.getVolume) return;
      const start = p.getVolume();
      const t0 = Date.now();
      const id = setInterval(() => {
        const k = Math.min(1, (Date.now() - t0) / (seconds * 1000));
        p.setVolume(Math.round(start * (1 - k)));
        if (k >= 1 || !useApp.getState().timer) clearInterval(id);
      }, 1000);
    });
    return () => {
      offEnd();
      offFade();
    };
  }, []);

  async function remember(id: string) {
    const p = playerRef.current;
    const data = (p as unknown as { getVideoData?: () => { title?: string; author?: string } })?.getVideoData?.();
    const hint = titleHint.current[id];
    const v: RecentVideo = {
      id,
      title: data?.title || hint?.title || 'YouTube video',
      channel: data?.author || hint?.channel,
      watchedAt: Date.now(),
    };
    await db.putRecent(v).catch(() => {});
    setRecents((r) => [v, ...r.filter((x) => x.id !== id)].slice(0, 30));
  }

  async function open(id: string) {
    setPlayerError(null);
    setVideoId(id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (playerRef.current) {
      playerRef.current.loadVideoById(id);
      return;
    }
    setLoadingPlayer(true);
    try {
      const YT = await loadYouTubeApi();
      if (!hostRef.current) return;
      playerRef.current = new YT.Player(hostRef.current, {
        videoId: id,
        width: '100%',
        height: '100%',
        playerVars: { playsinline: 1, rel: 0, modestbranding: 1, autoplay: 1 },
        events: {
          onReady: (e) => {
            setLoadingPlayer(false);
            e.target.setVolume(videoVolumeForBalance(useApp.getState().balance));
            e.target.playVideo();
          },
          onStateChange: (e) => {
            const playing = e.data === YT.PlayerState.PLAYING;
            useApp.getState().setVideoPlaying(playing);
            if (playing) {
              const vid = (e.target as unknown as { getVideoData?: () => { video_id?: string } }).getVideoData?.()?.video_id;
              if (vid) remember(vid);
            }
          },
          onError: (e) => {
            setLoadingPlayer(false);
            useApp.getState().setVideoPlaying(false);
            setPlayerError(
              e.data === 101 || e.data === 150
                ? 'The owner of this video doesn’t allow it to play outside YouTube.'
                : e.data === 100
                  ? 'This video was removed or made private.'
                  : 'This video can’t be played. Try another link.',
            );
          },
        },
      });
    } catch (err) {
      setLoadingPlayer(false);
      setPlayerError((err as Error).message);
    }
  }

  function submitLink(value = link) {
    const id = parseYouTubeId(value);
    if (!id) {
      setLinkError('That doesn’t look like a YouTube link. Try one that starts with youtube.com or youtu.be.');
      return;
    }
    setLinkError(null);
    setLink('');
    open(id);
  }

  async function paste() {
    try {
      const text = await navigator.clipboard.readText();
      setLink(text);
      if (parseYouTubeId(text)) submitLink(text);
      else setLinkError('The clipboard doesn’t have a YouTube link in it.');
    } catch {
      setLinkError('Couldn’t read the clipboard. Long-press the field and choose Paste.');
    }
  }

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (!ytKey || !q.trim()) return;
    searchAbort.current?.abort();
    const ac = new AbortController();
    searchAbort.current = ac;
    setSearching(true);
    setSearchError(null);
    try {
      const r = await searchYouTube(ytKey, q.trim(), ac.signal);
      r.forEach((x) => (titleHint.current[x.id] = { title: x.title, channel: x.channel }));
      setResults(r);
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setSearchError(err instanceof SearchError ? err : new SearchError('server', 'Search failed.'));
    } finally {
      setSearching(false);
    }
  }

  const mixPct = Math.round(mixGainForBalance(balance, true) * 100);
  const vidPct = videoVolumeForBalance(balance);

  return (
    <div className={active ? 'screen screen-enter' : 'screen'} hidden={!active}>
      <TopBar />
      <h1 className="large-title">Watch</h1>
      <p className="subtitle">Something quiet on screen, your mix underneath.</p>

      <div style={{ marginTop: 20, display: videoId ? 'block' : 'none' }}>
        <div className="player-frame">
          <div ref={hostRef} />
          {loadingPlayer && (
            <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
              <Loader2 className="spinner" size={28} color="var(--text-2)" aria-label="Loading video" />
            </div>
          )}
        </div>
        {playerError && (
          <div className="callout callout-error" role="alert" style={{ marginTop: 12 }}>
            <AlertCircle size={18} aria-hidden="true" />
            <div>{playerError}</div>
          </div>
        )}
        <div className="balance">
          <div className="balance-labels">
            <span>
              Mix <strong className="tabular">{mixPct}%</strong>
            </span>
            <span>
              Video <strong className="tabular">{ios ? 'device' : `${vidPct}%`}</strong>
            </span>
          </div>
          <Slider
            label="Balance between your mix and the video"
            value={balance}
            onChange={(b) => useApp.getState().setBalance(b)}
            valueText={`Mix ${mixPct}%, video ${vidPct}%`}
          />
          <p className="field-help" style={{ paddingBottom: 4 }}>
            {!mixOn
              ? 'Your mix is paused. Start it from the Mixer to hear it underneath.'
              : !videoPlaying
                ? 'The mix plays at full level until the video starts.'
                : ios
                  ? 'On iPhone the video follows the side buttons; this slider sets how far the mix steps back.'
                  : 'Slide right to let the video lead and tuck the mix underneath.'}
          </p>
        </div>
      </div>

      <section className="section" style={{ marginTop: videoId ? 28 : 24 }} aria-labelledby="link-h">
        <h2 className="visually-hidden" id="link-h">
          Play a link
        </h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitLink();
          }}
        >
          <div className="field" style={{ marginBottom: 0 }}>
            <label className="field-label" htmlFor="yt-link">
              <span>YouTube link</span>
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="yt-link"
                className="input"
                inputMode="url"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                placeholder="youtube.com/watch?v=…"
                value={link}
                aria-invalid={Boolean(linkError)}
                aria-describedby={linkError ? 'yt-link-err' : undefined}
                onChange={(e) => {
                  setLink(e.target.value);
                  setLinkError(null);
                }}
                enterKeyHint="go"
              />
              {link.trim() ? (
                <button type="submit" className="btn btn-primary" aria-label="Play link">
                  <Play size={17} fill="currentColor" strokeWidth={0} /> Play
                </button>
              ) : (
                <button type="button" className="btn btn-quiet" onClick={paste}>
                  <ClipboardPaste size={17} aria-hidden="true" /> Paste
                </button>
              )}
            </div>
            {linkError && (
              <p className="field-error" id="yt-link-err" role="alert">
                {linkError}
              </p>
            )}
          </div>
        </form>
      </section>

      <section className="section" style={{ marginTop: 24 }} aria-labelledby="search-h">
        <h2 className="visually-hidden" id="search-h">
          Search
        </h2>
        {ytKey ? (
          <form onSubmit={search} role="search">
            <div className="input-group">
              <input
                className="input"
                type="search"
                placeholder="Search YouTube"
                aria-label="Search YouTube"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                enterKeyHint="search"
              />
              <button type="submit" className="icon-btn" aria-label="Search" disabled={!q.trim()}>
                {searching ? <Loader2 size={20} className="spinner" /> : <Search size={20} />}
              </button>
            </div>
          </form>
        ) : (
          <p className="field-help">
            Want search here?{' '}
            <button
              type="button"
              className="btn-ghost"
              style={{ color: 'var(--lantern)', fontWeight: 600, minHeight: 44 }}
              onClick={() => useApp.getState().setSettingsOpen(true)}
            >
              Add a YouTube API key
            </button>
          </p>
        )}

        {searchError && (
          <div className="callout callout-error" role="alert" style={{ marginTop: 12 }}>
            <AlertCircle size={18} aria-hidden="true" />
            <div>{searchError.message}</div>
          </div>
        )}

        {results && (
          <div style={{ marginTop: 14 }}>
            {results.length === 0 ? (
              <p className="field-help">Nothing found for “{q}”. Try fewer words.</p>
            ) : (
              <div className="list">
                {results.map((r) => (
                  <div className="row" key={r.id}>
                    <button type="button" className="row-main" onClick={() => open(r.id)}>
                      <img className="thumb" src={r.thumb} alt="" loading="lazy" />
                      <span className="row-text">
                        <span className="row-title" style={{ whiteSpace: 'normal', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                          {r.title}
                        </span>
                        <span className="row-sub">{r.channel}</span>
                      </span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      <section className="section" aria-labelledby="recent-h">
        <div className="section-head">
          <h2 className="section-title" id="recent-h">
            Recently watched
          </h2>
        </div>
        {recents.length === 0 ? (
          <div className="empty">
            <h3>Nothing here yet</h3>
            <p>Paste a link above. A slow nature documentary or a long fireplace video works well over rain.</p>
          </div>
        ) : (
          <div className="list">
            {recents.map((v) => (
              <div className="row" key={v.id} data-current={v.id === videoId}>
                <button type="button" className="row-main" onClick={() => open(v.id)}>
                  <img className="thumb" src={thumbFor(v.id)} alt="" loading="lazy" />
                  <span className="row-text">
                    <span className="row-title">{v.title}</span>
                    <span className="row-sub">{v.channel ?? 'YouTube'}</span>
                  </span>
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Remove ${v.title} from recents`}
                  onClick={async () => {
                    await db.deleteRecent(v.id).catch(() => {});
                    setRecents((r) => r.filter((x) => x.id !== v.id));
                  }}
                >
                  <X size={18} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
