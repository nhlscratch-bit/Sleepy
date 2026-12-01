import { Sparkles } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { SoundTile } from '../components/SoundTile';
import { Sheet } from '../components/Sheet';
import { Transport } from '../components/Transport';
import { useTimerText } from '../components/useTimerText';
import { useApp, useDefs } from '../state/store';
import { TopBar } from './Header';

export function MixerScreen() {
  const defs = useDefs();
  const layers = useApp((s) => s.layers);
  const playing = useApp((s) => s.playing);
  const current = useApp((s) => s.current);
  const [saveOpen, setSaveOpen] = useState(false);
  const left = useTimerText();

  const loops = defs.filter((d) => d.kind === 'loop' && !d.custom);
  const visitors = defs.filter((d) => d.kind === 'oneshot' && !d.custom);
  const custom = defs.filter((d) => d.custom);
  const onCount = defs.filter((d) => layers[d.id]?.on).length;

  const title = current.name ?? (onCount ? 'Your mix' : 'Build a mix');
  let sub: string;
  if (!onCount) sub = 'Tap any sound to start. Layer as many as you like.';
  else {
    sub = `${onCount} ${onCount === 1 ? 'layer' : 'layers'}`;
    if (current.name && current.dirty) sub += ' · edited';
    if (!playing) sub += ' · paused';
    if (left) sub += ` · sleeps in ${left}`;
  }

  return (
    <div className="screen">
      <TopBar />
      <h1 className="large-title">{title}</h1>
      <p className="subtitle tabular" aria-live="polite">
        {sub}
      </p>

      <Transport onSave={() => setSaveOpen(true)} />

      <section className="section" aria-labelledby="beds-h">
        <div className="section-head">
          <h2 className="section-title" id="beds-h">
            Beds
          </h2>
          <p className="section-note">Continuous, gapless loops</p>
        </div>
        <div className="tiles">
          {loops.map((d) => (
            <SoundTile key={d.id} def={d} state={layers[d.id]} playing={playing} />
          ))}
        </div>
      </section>

      <section className="section" aria-labelledby="visitors-h">
        <div className="section-head">
          <h2 className="section-title" id="visitors-h">
            Visitors
          </h2>
          <p className="section-note">Drift in at random, left and right</p>
        </div>
        <div className="tiles">
          {visitors.map((d) => (
            <SoundTile key={d.id} def={d} state={layers[d.id]} playing={playing} />
          ))}
        </div>
      </section>

      <section className="section" aria-labelledby="custom-h">
        <div className="section-head">
          <h2 className="section-title" id="custom-h">
            Your sounds
          </h2>
          {custom.length > 0 && <p className="section-note">Made with ElevenLabs</p>}
        </div>
        {custom.length ? (
          <div className="tiles">
            {custom.map((d) => (
              <SoundTile key={d.id} def={d} state={layers[d.id]} playing={playing} />
            ))}
          </div>
        ) : (
          <div className="empty">
            <span className="empty-icon" aria-hidden="true">
              <Sparkles size={20} />
            </span>
            <h3>Nothing of your own yet</h3>
            <p>Describe a sound, like “a ceiling fan on low in a cabin”, and Sleepy will make it into a new layer.</p>
            <button type="button" className="btn btn-quiet" onClick={() => useApp.getState().setTab('create')}>
              <Sparkles size={17} aria-hidden="true" /> Create a sound
            </button>
          </div>
        )}
      </section>

      <SaveMixSheet open={saveOpen} onOpenChange={setSaveOpen} />
    </div>
  );
}

function SaveMixSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const current = useApp((s) => s.current);
  const mixes = useApp((s) => s.mixes);
  const savedCurrent = mixes.find((m) => m.id === current.id);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const suggested = current.name && !savedCurrent ? `${current.name} (mine)` : '';

  async function save(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true);
    try {
      const m = await useApp.getState().saveMix(name || suggested || 'Untitled mix');
      toast.success(`Saved “${m.name}”`);
      onOpenChange(false);
      setName('');
    } catch {
      toast.error('Couldn’t save. Storage may be full or blocked in this browser.');
    } finally {
      setBusy(false);
    }
  }

  async function update() {
    if (!savedCurrent) return;
    setBusy(true);
    try {
      await useApp.getState().overwriteMix(savedCurrent.id);
      toast.success(`Updated “${savedCurrent.name}”`);
      onOpenChange(false);
    } catch {
      toast.error('Couldn’t save. Storage may be full or blocked in this browser.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Save mix"
      description="Saves every layer, its volume and how often visitors drop by. Stored on this device only."
    >
      {savedCurrent && (
        <>
          <button type="button" className="btn btn-primary btn-block" onClick={update} disabled={busy}>
            Update “{savedCurrent.name}”
          </button>
          <p className="field-help" style={{ textAlign: 'center', margin: '14px 0' }}>
            or save as a new mix
          </p>
        </>
      )}
      <form onSubmit={save}>
        <div className="field">
          <label className="field-label" htmlFor="mix-name">
            <span>Name</span>
          </label>
          <input
            id="mix-name"
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={suggested || 'Morning after a long shift'}
            maxLength={60}
            autoComplete="off"
            enterKeyHint="done"
          />
        </div>
        <button type="submit" className={`btn btn-block ${savedCurrent ? 'btn-quiet' : 'btn-primary'}`} disabled={busy}>
          Save new mix
        </button>
      </form>
    </Sheet>
  );
}
