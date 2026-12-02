import { AlertCircle, ClipboardPaste, ExternalLink, Loader2, Pencil, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { isIOS } from '../audio/engine';
import { Segmented, Slider, SwitchVisual } from '../components/Controls';
import { Sheet } from '../components/Sheet';
import { dailymotionEmbedUrl, dailymotionPageUrl, parseDailymotionId, searchDailymotion } from '../lib/dailymotion';
import { store as db, type RecentVideo } from '../lib/db';
import { loadShelf, loadTopics, saveTopics, type Topic } from '../lib/feed';
import {
  formatDuration,
  loadYouTubeApi,
  parseYouTubeId,
  searchYouTube,
  SearchError,
  thumbFor,
  type SearchResult,
  type VideoSource,
} from '../lib/youtube';
import { mixGainForBalance, onTimerEnd, onTimerFade, useApp, videoVolumeForBalance } from '../state/store';
import { TopBar } from './Header';

const ios = typeof navigator !== 'undefined' && isIOS();

const SOURCE_NAME: Record<VideoSource, string> = { yt: 'YouTube', dm: 'Dailymotion' };

interface VideoMeta {
  id: string;
  source: VideoSource;
  title: string;
  channel?: string;
  seconds?: number;
  thumb?: string;
}

const fromRecent = (r: RecentVideo): VideoMeta => ({
  id: r.id,
  source: r.source ?? 'yt',
  title: r.title,
  channel: r.channel,
  thumb: r.thumb,
});

const sameVideo = (a: VideoMeta | null, b: { id: string; source: VideoSource }) =>
  Boolean(a && a.id === b.id && a.source === b.source);

// ---------- Cards and shelves ----------

function VideoCard({
  v,
  playing,
  onPlay,
  showSource,
}: {
  v: VideoMeta;
  playing: boolean;
  onPlay: (v: VideoMeta) => void;
  showSource?: boolean;
}) {
  const dur = formatDuration(v.seconds);
  const thumb = v.thumb ?? (v.source === 'yt' ? thumbFor(v.id) : `https://www.dailymotion.com/thumbnail/video/${v.id}`);
  return (
    <button type="button" className="vcard" data-playing={playing} onClick={() => onPlay(v)}>
      <span className="vthumb">
        <img src={thumb} alt="" loading="lazy" decoding="async" />
        {playing ? <span className="vbadge vbadge-live">Playing</span> : dur && <span className="vbadge tabular">{dur}</span>}
      </span>
      <span className="vtitle">{v.title}</span>
      <span className="vchannel">
        {[v.channel, showSource ? SOURCE_NAME[v.source] : null].filter(Boolean).join(' · ')}
      </span>
    </button>
  );
}

function SkeletonCards() {
  return (
    <>
      {[0, 1, 2].map((i) => (
        <span className="vcard vcard-skeleton" key={i} aria-hidden="true">
          <span className="vthumb" />
          <span className="sk-line" />
          <span className="sk-line short" />
        </span>
      ))}
    </>
  );
}

function Shelf({
  title,
  action,
  children,
  note,
}: {
  title: string;
  action?: React.ReactNode;
  note?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="feed-shelf" aria-label={title}>
      <div className="feed-head">
        <h2 className="section-title">{title}</h2>
        {action}
      </div>
      {note}
      <div className="vshelf">{children}</div>
    </section>
  );
}

/** One topic row. Loads itself the first time it scrolls near the screen. */
function TopicShelf({
  topic,
  source,
  apiKey,
  refreshToken,
  current,
  onPlay,
}: {
  topic: Topic;
  source: VideoSource;
  apiKey?: string;
  refreshToken: number;
  current: VideoMeta | null;
  onPlay: (v: VideoMeta) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [items, setItems] = useState<SearchResult[] | null>(null);
  const [error, setError] = useState<SearchError | null>(null);
  const [stale, setStale] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const lastToken = useRef(refreshToken);

  useEffect(() => {
    const el = ref.current;
    if (!el || visible) return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && setVisible(true), { rootMargin: '300px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    const force = lastToken.current !== refreshToken || attempt > 0;
    lastToken.current = refreshToken;
    const ac = new AbortController();
    setError(null);
    loadShelf(source, apiKey, topic, force, ac.signal)
      .then((r) => {
        setItems(r.items);
        setStale(Boolean(r.stale));
        if (r.error) setError(r.error);
      })
      .catch((e) => {
        if ((e as Error).name !== 'AbortError') setError(e as SearchError);
      });
    return () => ac.abort();
  }, [visible, source, apiKey, topic, refreshToken, attempt]);

  return (
    <div ref={ref}>
      <Shelf
        title={topic.title}
        note={
          error && (
            <div className="callout callout-error feed-error" role="alert">
              <AlertCircle size={18} aria-hidden="true" />
              <div>
                {stale ? `Showing saved results. ${error.message}` : error.message}
                {error.kind !== 'bad-key' && (
                  <div>
                    <button type="button" className="btn btn-quiet" onClick={() => setAttempt((n) => n + 1)}>
                      Try again
                    </button>
                  </div>
                )}
              </div>
            </div>
          )
        }
      >
        {items === null && !error && <SkeletonCards />}
        {items?.length === 0 && <p className="field-help feed-none">Nothing found for this topic right now.</p>}
        {items?.map((v) => (
          <VideoCard key={v.id} v={v} playing={sameVideo(current, v)} onPlay={onPlay} />
        ))}
      </Shelf>
    </div>
  );
}

// ---------- Screen ----------

export function WatchScreen({ active }: { active: boolean }) {
  const ytKey = useApp((s) => s.settings.youtubeKey);
  const dmPlayer = useApp((s) => s.settings.dailymotionPlayerId);
  const balance = useApp((s) => s.balance);
  const videoPlaying = useApp((s) => s.videoPlaying);
  const mixOn = useApp((s) => s.playing);

  const [source, setSource] = useState<VideoSource>('yt');
  const [current, setCurrent] = useState<VideoMeta | null>(null);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [loadingPlayer, setLoadingPlayer] = useState(false);
  const [recents, setRecents] = useState<RecentVideo[]>([]);
  const [topics, setTopics] = useState<Topic[] | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const [editing, setEditing] = useState(false);
  const [seen, setSeen] = useState(active);

  const [query, setQuery] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [results, setResults] = useState<{ q: string; source: VideoSource; items: SearchResult[] } | null>(null);
  const [searching, setSearching] = useState(false);
  const searchAbort = useRef<AbortController | null>(null);

  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YT.Player | null>(null);
  const currentRef = useRef<VideoMeta | null>(null);

  useEffect(() => {
    if (active) setSeen(true);
  }, [active]);

  useEffect(() => {
    db.listRecents().then(setRecents).catch(() => {});
    loadTopics().then(setTopics).catch(() => setTopics([]));
    db.get<VideoSource>('watch:source').then((s) => s && setSource(s)).catch(() => {});
  }, []);

  useEffect(() => {
    playerRef.current?.setVolume?.(videoVolumeForBalance(balance));
  }, [balance]);

  // The sleep timer fades and then stops the video along with the mix.
  useEffect(() => {
    const offEnd = onTimerEnd(() => {
      playerRef.current?.pauseVideo?.();
      if (currentRef.current?.source === 'dm') closeRef.current();
    });
    const offFade = onTimerFade((seconds) => {
      const p = playerRef.current;
      if (!p?.getVolume || currentRef.current?.source !== 'yt') return;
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

  function chooseSource(s: VideoSource) {
    setSource(s);
    setResults(null);
    setFieldError(null);
    db.set('watch:source', s).catch(() => {});
  }

  const remember = useCallback(async (meta: VideoMeta) => {
    let title = meta.title;
    let channel = meta.channel;
    if (meta.source === 'yt') {
      const data = (playerRef.current as unknown as { getVideoData?: () => { title?: string; author?: string } })?.getVideoData?.();
      if (title === 'YouTube video' && data?.title) title = data.title;
      channel = channel || data?.author;
      if (title !== meta.title || channel !== meta.channel) {
        const next = { ...meta, title, channel };
        currentRef.current = next;
        setCurrent(next);
      }
    }
    const v: RecentVideo = { id: meta.id, source: meta.source, thumb: meta.thumb, title, channel, watchedAt: Date.now() };
    await db.putRecent(v).catch(() => {});
    setRecents((r) => [v, ...r.filter((x) => x.id !== v.id)].slice(0, 30));
  }, []);

  const play = useCallback(
    async (meta: VideoMeta) => {
      setPlayerError(null);
      currentRef.current = meta;
      setCurrent(meta);
      window.scrollTo({ top: 0, behavior: 'smooth' });

      if (meta.source === 'dm') {
        // Dailymotion plays in its own embed; pause any YouTube video first.
        playerRef.current?.pauseVideo?.();
        setLoadingPlayer(false);
        useApp.getState().setVideoPlaying(true);
        if (meta.title !== 'Dailymotion video') remember(meta);
        return;
      }

      if (playerRef.current) {
        playerRef.current.loadVideoById(meta.id);
        return;
      }
      setLoadingPlayer(true);
      try {
        const YTApi = await loadYouTubeApi();
        if (!hostRef.current) return;
        playerRef.current = new YTApi.Player(hostRef.current, {
          videoId: meta.id,
          width: '100%',
          height: '100%',
          playerVars: { playsinline: 1, rel: 0, modestbranding: 1, autoplay: 1 },
          events: {
            onReady: (e) => {
              setLoadingPlayer(false);
              e.target.setVolume(videoVolumeForBalance(useApp.getState().balance));
              if (currentRef.current?.source === 'yt') e.target.playVideo();
            },
            onStateChange: (e) => {
              if (currentRef.current?.source !== 'yt') return;
              const isPlaying = e.data === YTApi.PlayerState.PLAYING;
              useApp.getState().setVideoPlaying(isPlaying);
              if (isPlaying && currentRef.current) remember(currentRef.current);
            },
            onError: (e) => {
              setLoadingPlayer(false);
              useApp.getState().setVideoPlaying(false);
              setPlayerError(
                e.data === 101 || e.data === 150
                  ? 'The owner of this video doesn’t allow it to play outside YouTube. Pick another.'
                  : e.data === 100
                    ? 'This video was removed or made private.'
                    : 'This video can’t be played. Try another.',
              );
            },
          },
        });
      } catch (err) {
        setLoadingPlayer(false);
        setPlayerError((err as Error).message);
      }
    },
    [remember],
  );

  function close() {
    playerRef.current?.stopVideo?.();
    useApp.getState().setVideoPlaying(false);
    currentRef.current = null;
    setCurrent(null);
  }
  const closeRef = useRef(close);
  closeRef.current = close;

  async function submit(value = query) {
    const text = value.trim();
    if (!text) return;
    const yt = parseYouTubeId(text);
    const dm = yt ? null : parseDailymotionId(text);
    if (yt || dm) {
      setFieldError(null);
      setQuery('');
      play(yt ? { id: yt, source: 'yt', title: 'YouTube video' } : { id: dm!, source: 'dm', title: 'Dailymotion video' });
      return;
    }
    if (source === 'yt' && !ytKey) {
      setFieldError('That isn’t a video link. Add a YouTube key in Settings to search, or switch to Dailymotion.');
      return;
    }
    searchAbort.current?.abort();
    const ac = new AbortController();
    searchAbort.current = ac;
    setSearching(true);
    setFieldError(null);
    try {
      const items =
        source === 'yt'
          ? await searchYouTube(ytKey!, text, ac.signal, { max: 12 })
          : await searchDailymotion(text, ac.signal, { max: 16, minMinutes: 1 });
      setResults({ q: text, source, items });
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setFieldError(err instanceof SearchError ? err.message : 'Search failed. Try again.');
    } finally {
      setSearching(false);
    }
  }

  async function paste() {
    try {
      const text = await navigator.clipboard.readText();
      setQuery(text);
      submit(text);
    } catch {
      setFieldError('Couldn’t read the clipboard. Long-press the field and choose Paste.');
    }
  }

  const mixPct = Math.round(mixGainForBalance(balance, true) * 100);
  const vidPct = videoVolumeForBalance(balance);
  const shown = topics?.filter((t) => t.enabled) ?? [];
  const feedReady = source === 'dm' || Boolean(ytKey);
  const isDm = current?.source === 'dm';
  // Dailymotion's player volume can't be set from here; the slider then only moves the mix.
  const videoLabel = ios || isDm ? 'device' : `${vidPct}%`;

  return (
    <div className="screen" hidden={!active}>
      <TopBar />
      <div className="title-row">
        <h1 className="large-title">Watch</h1>
        {feedReady && (
          <button
            type="button"
            className="icon-btn"
            aria-label="Refresh feed"
            onClick={() => {
              setRefreshToken((n) => n + 1);
              toast('Refreshing your feed');
            }}
          >
            <RefreshCw size={20} />
          </button>
        )}
      </div>
      <p className="subtitle">Something on screen, your mix underneath.</p>

      {/* Player */}
      <div className="watch-player" hidden={!current}>
        <div className="player-frame">
          <div hidden={isDm} style={{ position: 'absolute', inset: 0 }}>
            <div ref={hostRef} />
          </div>
          {isDm && current && (
            <iframe
              key={`${current.id}:${dmPlayer ?? ''}`}
              src={dailymotionEmbedUrl(current.id, dmPlayer)}
              title={current.title}
              allow="autoplay; fullscreen; picture-in-picture; web-share"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
            />
          )}
          {loadingPlayer && !isDm && (
            <div className="player-loading">
              <Loader2 className="spinner" size={28} aria-label="Loading video" />
            </div>
          )}
        </div>
        <div className="now-watching">
          <div className="row-text">
            <span className="row-title" style={{ whiteSpace: 'normal' }}>
              {current?.title}
            </span>
            <span className="row-sub">
              {[current?.channel, current ? SOURCE_NAME[current.source] : null].filter(Boolean).join(' · ')}
            </span>
          </div>
          <button type="button" className="icon-btn" aria-label="Close video" onClick={close}>
            <X size={20} />
          </button>
        </div>
        {isDm && current && !dmPlayer && (
          <div className="callout callout-info" style={{ marginTop: 10 }}>
            <AlertCircle size={18} aria-hidden="true" />
            <div>
              Seeing “Forbidden”? Dailymotion needs a free player ID to play inside Sleepy.
              <div>
                <button type="button" className="btn btn-quiet" onClick={() => useApp.getState().setSettingsOpen(true)}>
                  Add player ID
                </button>
              </div>
            </div>
          </div>
        )}
        {isDm && current && (
          <a className="btn btn-quiet btn-block dm-open" href={dailymotionPageUrl(current.id)} target="_blank" rel="noreferrer">
            <ExternalLink size={17} aria-hidden="true" /> Won’t play? Open in Dailymotion
          </a>
        )}
        {playerError && (
          <div className="callout callout-error" role="alert" style={{ marginTop: 10 }}>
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
              Video <strong className="tabular">{videoLabel}</strong>
            </span>
          </div>
          <Slider
            label="Balance between your mix and the video"
            value={balance}
            onChange={(b) => useApp.getState().setBalance(b)}
            valueText={`Mix ${mixPct}%, video ${videoLabel}`}
          />
          <p className="field-help" style={{ paddingBottom: 4 }}>
            {!mixOn
              ? 'Your mix is paused. Start it from the Mixer to hear it underneath.'
              : !videoPlaying
                ? 'The mix plays at full level until the video starts.'
                : ios || isDm
                  ? 'The video’s volume follows your device; this sets how far the mix steps back.'
                  : 'Slide right to let the video lead and tuck the mix underneath.'}
          </p>
        </div>
      </div>

      <div className="source-switch">
        <Segmented
          label="Video source"
          value={source}
          onChange={chooseSource}
          options={[
            { value: 'yt', label: 'YouTube' },
            { value: 'dm', label: 'Dailymotion' },
          ]}
        />
      </div>

      {/* One field: search the current source, or paste a link from either */}
      <form
        className="watch-search"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="input-group">
          <Search size={18} className="input-lead" aria-hidden="true" />
          <input
            className="input input-with-lead"
            type="search"
            inputMode="search"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder={feedReady ? `Search ${SOURCE_NAME[source]}, or paste a link` : 'Paste a YouTube link'}
            aria-label={feedReady ? `Search ${SOURCE_NAME[source]} or paste a link` : 'Paste a YouTube link'}
            value={query}
            aria-invalid={Boolean(fieldError)}
            onChange={(e) => {
              setQuery(e.target.value);
              setFieldError(null);
            }}
            enterKeyHint={feedReady ? 'search' : 'go'}
          />
          {searching ? (
            <span className="icon-btn" aria-hidden="true">
              <Loader2 size={19} className="spinner" />
            </span>
          ) : query ? (
            <button type="button" className="icon-btn" aria-label="Clear" onClick={() => setQuery('')}>
              <X size={18} />
            </button>
          ) : (
            <button type="button" className="icon-btn" aria-label="Paste link" onClick={paste}>
              <ClipboardPaste size={19} />
            </button>
          )}
        </div>
        {fieldError && (
          <p className="field-error" role="alert" style={{ marginTop: 8 }}>
            {fieldError}
          </p>
        )}
      </form>

      {results && results.source === source && (
        <Shelf
          title={`“${results.q}”`}
          action={
            <button type="button" className="btn btn-ghost" onClick={() => setResults(null)}>
              Clear
            </button>
          }
        >
          {results.items.length === 0 ? (
            <p className="field-help feed-none">Nothing found. Try fewer words.</p>
          ) : (
            results.items.map((v) => <VideoCard key={v.id} v={v} playing={sameVideo(current, v)} onPlay={play} />)
          )}
        </Shelf>
      )}

      {recents.length > 0 && (
        <Shelf
          title="Watch again"
          action={
            <button
              type="button"
              className="btn btn-ghost"
              onClick={async () => {
                await Promise.all(recents.map((r) => db.deleteRecent(r.id).catch(() => {})));
                setRecents([]);
              }}
            >
              Clear
            </button>
          }
        >
          {recents.map((r) => {
            const v = fromRecent(r);
            return <VideoCard key={`${v.source}:${v.id}`} v={v} playing={sameVideo(current, v)} onPlay={play} showSource />;
          })}
        </Shelf>
      )}

      {feedReady ? (
        <>
          {seen &&
            shown.map((t) => (
              <TopicShelf
                key={`${source}:${t.id}:${t.query}`}
                topic={t}
                source={source}
                apiKey={ytKey}
                refreshToken={refreshToken}
                current={current}
                onPlay={play}
              />
            ))}
          {topics && shown.length === 0 && (
            <div className="empty" style={{ marginTop: 28 }}>
              <h3>All topics are hidden</h3>
              <p>Turn some back on to fill your feed.</p>
            </div>
          )}
          <button type="button" className="btn btn-quiet btn-block" style={{ marginTop: 32 }} onClick={() => setEditing(true)}>
            <Pencil size={17} aria-hidden="true" /> Edit topics
          </button>
          <p className="field-help" style={{ textAlign: 'center', marginTop: 10 }}>
            Rows refresh twice a day. Nothing under 4 minutes, and everything plays right here.
          </p>
        </>
      ) : (
        <FeedSetup onUseDailymotion={() => chooseSource('dm')} />
      )}

      {topics && (
        <TopicsSheet
          open={editing}
          onOpenChange={setEditing}
          topics={topics}
          onChange={(t) => {
            setTopics(t);
            saveTopics(t).catch(() => {});
          }}
        />
      )}
    </div>
  );
}

function FeedSetup({ onUseDailymotion }: { onUseDailymotion: () => void }) {
  return (
    <section className="feed-setup">
      <h2 className="section-title">Turn on your YouTube feed</h2>
      <p>
        With a free YouTube key, this page fills itself with full episodes, cartoons, comedy, true crime and calm videos
        so you can just pick one. Takes about five minutes, once. Dailymotion works right now with no key.
      </p>
      <ol className="steps">
        <li>
          Open{' '}
          <a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noreferrer">
            YouTube Data API v3
          </a>{' '}
          in Google Cloud and sign in with any Google account.
        </li>
        <li>Create a project if it asks, then tap Enable.</li>
        <li>Go to Credentials → Create credentials → API key, and copy it.</li>
        <li>Paste it in Sleepy’s Settings under YouTube.</li>
      </ol>
      <div className="btn-row">
        <button type="button" className="btn btn-primary" onClick={() => useApp.getState().setSettingsOpen(true)}>
          Add YouTube key
        </button>
        <button type="button" className="btn btn-quiet" onClick={onUseDailymotion}>
          Use Dailymotion
        </button>
      </div>
      <p className="field-help">It’s free for personal use, and the key stays on this device.</p>
    </section>
  );
}

function TopicsSheet({
  open,
  onOpenChange,
  topics,
  onChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  topics: Topic[];
  onChange: (t: Topic[]) => void;
}) {
  const [title, setTitle] = useState('');
  const [words, setWords] = useState('');

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Topics" description="Choose what fills your Watch feed, on both YouTube and Dailymotion.">
      <div className="list" style={{ marginBottom: 24 }}>
        {topics.map((t) => (
          <div className="row" key={t.id}>
            <button
              type="button"
              className="row-main"
              role="switch"
              aria-checked={t.enabled}
              onClick={() => onChange(topics.map((x) => (x.id === t.id ? { ...x, enabled: !x.enabled } : x)))}
            >
              <span className="row-text">
                <span className="row-title">{t.title}</span>
                <span className="row-sub">{t.query}</span>
              </span>
              <SwitchVisual on={t.enabled} />
            </button>
            {t.custom ? (
              <button
                type="button"
                className="icon-btn"
                aria-label={`Delete ${t.title}`}
                onClick={() => onChange(topics.filter((x) => x.id !== t.id))}
              >
                <Trash2 size={18} />
              </button>
            ) : (
              <span style={{ width: 8 }} />
            )}
          </div>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim() || !words.trim()) return;
          onChange([
            ...topics,
            { id: `custom-${Date.now().toString(36)}`, title: title.trim(), query: words.trim(), enabled: true, custom: true },
          ]);
          setTitle('');
          setWords('');
          toast.success(`Added “${title.trim()}”`);
        }}
      >
        <h3 style={{ margin: '0 0 12px', fontSize: '1rem' }}>Add your own</h3>
        <div className="field">
          <label className="field-label" htmlFor="topic-title">
            <span>Row name</span>
          </label>
          <input
            id="topic-title"
            className="input"
            value={title}
            maxLength={30}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Rick and Morty"
            autoComplete="off"
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="topic-words">
            <span>Search words</span>
          </label>
          <input
            id="topic-words"
            className="input"
            value={words}
            maxLength={80}
            onChange={(e) => setWords(e.target.value)}
            placeholder="rick and morty full episode"
            autoComplete="off"
            enterKeyHint="done"
          />
        </div>
        <button type="submit" className="btn btn-primary btn-block" disabled={!title.trim() || !words.trim()}>
          <Plus size={18} aria-hidden="true" /> Add row
        </button>
      </form>
    </Sheet>
  );
}
