import { MoreHorizontal, Pencil, Play, RefreshCw, Trash2, Volume2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { PRESETS, type Preset } from '../audio/presets';
import { Sheet } from '../components/Sheet';
import type { SavedMix } from '../lib/db';
import { useApp, useDefs } from '../state/store';
import { TopBar } from './Header';

const WASH_SPOTS = [
  [-12, -20],
  [55, -30],
  [20, 40],
  [70, 30],
  [-10, 60],
];

function relTime(t: number) {
  const d = (Date.now() - t) / 1000;
  if (d < 60) return 'just now';
  if (d < 3600) return `${Math.floor(d / 60)} min ago`;
  if (d < 86400) return `${Math.floor(d / 3600)} h ago`;
  const days = Math.floor(d / 86400);
  if (days < 7) return `${days} ${days === 1 ? 'day' : 'days'} ago`;
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function MixesScreen() {
  const defs = useDefs();
  const mixes = useApp((s) => s.mixes);
  const current = useApp((s) => s.current);
  const playing = useApp((s) => s.playing);
  const hue = (id: string) => defs.find((d) => d.id === id)?.hue ?? 150;
  const [menuFor, setMenuFor] = useState<SavedMix | null>(null);

  function playPreset(p: Preset) {
    useApp.getState().applyPreset(p);
    useApp.getState().play();
    toast(`Playing ${p.name}`);
  }
  function playMix(m: SavedMix) {
    useApp.getState().applyMix(m);
    useApp.getState().play();
    toast(`Playing ${m.name}`);
  }

  return (
    <div className="screen screen-enter">
      <TopBar />
      <h1 className="large-title">Mixes</h1>
      <p className="subtitle">Start from a scene, or one you’ve saved.</p>

      <section className="section" aria-labelledby="presets-h" style={{ marginTop: 24 }}>
        <div className="section-head">
          <h2 className="section-title" id="presets-h">
            Scenes
          </h2>
        </div>
        <div className="shelf">
          {PRESETS.map((p) => {
            const ids = Object.keys(p.layers);
            const isCurrent = current.id === p.id;
            return (
              <button key={p.id} type="button" className="preset" data-current={isCurrent} onClick={() => playPreset(p)}>
                <span className="preset-wash" aria-hidden="true">
                  {ids.slice(0, 5).map((id, i) => (
                    <i
                      key={id}
                      style={{
                        left: `${WASH_SPOTS[i][0]}%`,
                        top: `${WASH_SPOTS[i][1]}%`,
                        ['--h' as string]: hue(id),
                      }}
                    />
                  ))}
                </span>
                <span>
                  <span className="preset-name" style={{ display: 'block' }}>
                    {p.name}
                  </span>
                  <span className="preset-blurb" style={{ display: 'block' }}>
                    {p.blurb}
                  </span>
                </span>
                <span className="preset-foot">
                  <span>{ids.length} layers</span>
                  <span className="play-chip" aria-hidden="true">
                    {isCurrent && playing ? <Volume2 size={17} /> : <Play size={16} fill="currentColor" strokeWidth={0} />}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="section" aria-labelledby="saved-h" style={{ marginTop: 20 }}>
        <div className="section-head">
          <h2 className="section-title" id="saved-h">
            Saved
          </h2>
          {mixes.length > 0 && <p className="section-note">{mixes.length} on this device</p>}
        </div>
        {mixes.length === 0 ? (
          <div className="empty">
            <h3>No saved mixes yet</h3>
            <p>Get a mix sounding right in the Mixer, then tap Save mix. It’ll be here next time.</p>
            <button type="button" className="btn btn-quiet" onClick={() => useApp.getState().setTab('mixer')}>
              Open the mixer
            </button>
          </div>
        ) : (
          <div className="list">
            {mixes.map((m) => {
              const on = Object.entries(m.layers).filter(([, l]) => l.on);
              return (
                <div key={m.id} className="row" data-current={current.id === m.id}>
                  <button type="button" className="row-main" onClick={() => playMix(m)}>
                    <span className="dots" aria-hidden="true">
                      {on.slice(0, 8).map(([id]) => (
                        <i key={id} style={{ ['--h' as string]: hue(id) }} />
                      ))}
                    </span>
                    <span className="row-text">
                      <span className="row-title">{m.name}</span>
                      <span className="row-sub">
                        {on.length} {on.length === 1 ? 'layer' : 'layers'} · {relTime(m.updatedAt)}
                      </span>
                    </span>
                  </button>
                  <button type="button" className="icon-btn" aria-label={`More for ${m.name}`} onClick={() => setMenuFor(m)}>
                    <MoreHorizontal size={22} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <MixActions mix={menuFor} onClose={() => setMenuFor(null)} onPlay={playMix} />
    </div>
  );
}

function MixActions({ mix, onClose, onPlay }: { mix: SavedMix | null; onClose: () => void; onPlay: (m: SavedMix) => void }) {
  const [mode, setMode] = useState<'menu' | 'rename' | 'delete'>('menu');
  const [name, setName] = useState('');
  const [last, setLast] = useState<SavedMix | null>(null);
  if (mix && mix !== last) {
    setLast(mix);
    setMode('menu');
    setName(mix.name);
  }
  const m = mix ?? last;

  function close() {
    onClose();
  }

  return (
    <Sheet open={Boolean(mix)} onOpenChange={(o) => !o && close()} title={m?.name ?? 'Mix'}>
      {m && mode === 'menu' && (
        <div className="action-list">
          <button
            type="button"
            className="btn btn-quiet"
            onClick={() => {
              onPlay(m);
              close();
            }}
          >
            <Play size={18} aria-hidden="true" /> Play now
          </button>
          <button type="button" className="btn btn-quiet" onClick={() => setMode('rename')}>
            <Pencil size={18} aria-hidden="true" /> Rename
          </button>
          <button
            type="button"
            className="btn btn-quiet"
            onClick={async () => {
              await useApp.getState().overwriteMix(m.id);
              toast.success(`“${m.name}” now matches the mixer`);
              close();
            }}
          >
            <RefreshCw size={18} aria-hidden="true" /> Replace with what’s in the mixer
          </button>
          <button type="button" className="btn btn-danger" onClick={() => setMode('delete')}>
            <Trash2 size={18} aria-hidden="true" /> Delete
          </button>
        </div>
      )}
      {m && mode === 'rename' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await useApp.getState().renameMix(m.id, name);
            toast.success('Renamed');
            close();
          }}
        >
          <div className="field">
            <label className="field-label" htmlFor="rename-mix">
              <span>New name</span>
            </label>
            <input
              id="rename-mix"
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              autoFocus
              autoComplete="off"
              enterKeyHint="done"
            />
          </div>
          <div className="btn-row">
            <button type="button" className="btn btn-quiet" onClick={() => setMode('menu')}>
              Back
            </button>
            <button type="submit" className="btn btn-primary" disabled={!name.trim()}>
              Rename
            </button>
          </div>
        </form>
      )}
      {m && mode === 'delete' && (
        <div>
          <p className="sheet-desc">“{m.name}” will be removed from this device. This can’t be undone.</p>
          <div className="btn-row">
            <button type="button" className="btn btn-quiet" onClick={() => setMode('menu')}>
              Keep it
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={async () => {
                await useApp.getState().deleteMix(m.id);
                toast(`Deleted “${m.name}”`);
                close();
              }}
            >
              Delete mix
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
