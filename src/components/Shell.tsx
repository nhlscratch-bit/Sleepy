import { Clapperboard, LibraryBig, Pause, Play, SlidersHorizontal, Sparkles, type LucideIcon } from 'lucide-react';
import { useApp, useDefs, type Tab } from '../state/store';
import { useTimerText } from './useTimerText';

/**
 * Navigation is data-driven so a future “Games” destination slots in as one entry.
 */
export const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: 'mixer', label: 'Mixer', icon: SlidersHorizontal },
  { id: 'mixes', label: 'Mixes', icon: LibraryBig },
  { id: 'create', label: 'Create', icon: Sparkles },
  { id: 'watch', label: 'Watch', icon: Clapperboard },
  // { id: 'games', label: 'Games', icon: Gamepad2 },
];

export function TabBar() {
  const tab = useApp((s) => s.tab);
  const setTab = useApp((s) => s.setTab);
  return (
    <nav className="tabbar" aria-label="Main">
      <div className="tabbar-inner">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className="tab"
            aria-current={tab === id ? 'page' : undefined}
            onClick={() => {
              setTab(id);
              window.scrollTo({ top: 0 });
            }}
          >
            <Icon size={24} strokeWidth={tab === id ? 2.1 : 1.75} />
            {label}
          </button>
        ))}
      </div>
    </nav>
  );
}

export function useMiniShown() {
  return useApp((s) => s.tab !== 'mixer' && Object.values(s.layers).some((l) => l.on));
}

export function MiniPlayer() {
  const shown = useMiniShown();
  const playing = useApp((s) => s.playing);
  const name = useApp((s) => s.current.name);
  const dirty = useApp((s) => s.current.dirty);
  const defs = useDefs();
  const layers = useApp((s) => s.layers);
  const left = useTimerText();
  const active = defs.filter((d) => layers[d.id]?.on);
  const title = name ? `${name}${dirty ? ' (edited)' : ''}` : 'Your mix';

  return (
    <div className="mini" data-shown={shown} aria-hidden={!shown}>
      <button
        type="button"
        className="mini-main"
        onClick={() => useApp.getState().setTab('mixer')}
        tabIndex={shown ? 0 : -1}
        aria-label={`Open mixer, ${title}`}
      >
        <span className="dots" aria-hidden="true">
          {active.slice(0, 6).map((d) => (
            <i key={d.id} style={{ ['--h' as string]: d.hue }} />
          ))}
        </span>
        <span className="row-text">
          <span className="row-title" style={{ fontSize: 15 }}>
            {title}
          </span>
          <span className="row-sub tabular">
            {active.length} {active.length === 1 ? 'layer' : 'layers'}
            {left ? ` · sleeps in ${left}` : playing ? '' : ' · paused'}
          </span>
        </span>
      </button>
      <button
        type="button"
        className="mini-play"
        onClick={() => useApp.getState().togglePlay()}
        aria-label={playing ? 'Pause mix' : 'Play mix'}
        tabIndex={shown ? 0 : -1}
      >
        {playing ? (
          <Pause size={20} fill="currentColor" strokeWidth={0} />
        ) : (
          <Play size={20} fill="currentColor" strokeWidth={0} style={{ marginLeft: 2 }} />
        )}
      </button>
    </div>
  );
}

const BLOB_SPOTS = [
  [18, 22],
  [82, 30],
  [30, 70],
  [76, 78],
  [50, 45],
  [10, 92],
  [92, 60],
  [55, 8],
];

/** The room quietly takes on the colour of what is playing. */
export function Ambient() {
  const defs = useDefs();
  const layers = useApp((s) => s.layers);
  const playing = useApp((s) => s.playing);
  return (
    <div className="ambient" aria-hidden="true">
      {defs.map((d, i) => {
        const [x, y] = BLOB_SPOTS[i % BLOB_SPOTS.length];
        return (
          <span
            key={d.id}
            className="ambient-blob"
            data-on={Boolean(playing && layers[d.id]?.on)}
            style={{ left: `${x}%`, top: `${y}%`, ['--h' as string]: d.hue }}
          />
        );
      })}
    </div>
  );
}
