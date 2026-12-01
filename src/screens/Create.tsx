import { AlertCircle, KeyRound, Pencil, Play, RotateCcw, Sparkles, Square, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { engine } from '../audio/engine';
import { Segmented, Slider } from '../components/Controls';
import { SoundIcon } from '../components/Icons';
import { Sheet } from '../components/Sheet';
import type { CustomSound } from '../lib/db';
import { generateSound, MAX_DURATION, MIN_DURATION, SfxError } from '../lib/elevenlabs';
import { useApp } from '../state/store';
import { TopBar } from './Header';

type Kind = 'loop' | 'oneshot';

const IDEAS: { text: string; kind: Kind; duration: number }[] = [
  { text: 'Gentle rain on a canvas tent at night, steady, no thunder', kind: 'loop', duration: 22 },
  { text: 'Box fan humming on low in a quiet bedroom', kind: 'loop', duration: 20 },
  { text: 'Crickets and distant bullfrogs by a still pond at night', kind: 'loop', duration: 24 },
  { text: 'A single loon calling across a lake, far away', kind: 'oneshot', duration: 5 },
  { text: 'Wind chimes stirring once in a soft breeze', kind: 'oneshot', duration: 4 },
];

type Phase =
  | { t: 'idle' }
  | { t: 'working'; started: number }
  | { t: 'ready'; buffer: AudioBuffer; blob: Blob; peaks: number[] }
  | { t: 'error'; error: SfxError };

function computePeaks(buffer: AudioBuffer, bars = 72): number[] {
  const d = buffer.getChannelData(0);
  const step = Math.floor(d.length / bars);
  const out: number[] = [];
  for (let i = 0; i < bars; i++) {
    let m = 0;
    for (let j = i * step; j < (i + 1) * step; j += 16) m = Math.max(m, Math.abs(d[j]));
    out.push(m);
  }
  const max = Math.max(...out, 1e-4);
  return out.map((v) => Math.max(0.04, v / max));
}

function Waveform({ peaks }: { peaks: number[] }) {
  const w = 4;
  const gap = 2;
  const width = peaks.length * (w + gap);
  return (
    <svg className="waveform" viewBox={`0 0 ${width} 64`} preserveAspectRatio="none" aria-hidden="true">
      {peaks.map((p, i) => {
        const h = Math.max(3, p * 60);
        return <rect key={i} x={i * (w + gap)} y={32 - h / 2} width={w} height={h} rx={2} fill="currentColor" opacity={0.9} />;
      })}
    </svg>
  );
}

function nameFromPrompt(p: string) {
  const words = p
    .replace(/[^\w\s'-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 4)
    .join(' ');
  return words ? words[0].toUpperCase() + words.slice(1) : 'New sound';
}

export function CreateScreen() {
  const key = useApp((s) => s.settings.elevenLabsKey);
  const customMeta = useApp((s) => s.customMeta);
  const sounds = useMemo(() => Object.values(customMeta).sort((a, b) => a.createdAt - b.createdAt), [customMeta]);

  const [prompt, setPrompt] = useState('');
  const [kind, setKind] = useState<Kind>('loop');
  const [duration, setDuration] = useState(20);
  const [influence, setInfluence] = useState(0.4);
  const [name, setName] = useState('');
  const [phase, setPhase] = useState<Phase>({ t: 'idle' });
  const [previewing, setPreviewing] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const [editing, setEditing] = useState<CustomSound | null>(null);

  useEffect(() => () => {
    abortRef.current?.abort();
    engine.stopPreview();
  }, []);

  useEffect(() => {
    if (phase.t !== 'working') return;
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - phase.started) / 1000)), 500);
    return () => clearInterval(id);
  }, [phase]);

  function chooseKind(k: Kind) {
    setKind(k);
    setDuration(k === 'loop' ? 20 : 4);
  }

  async function generate() {
    if (!key || !prompt.trim()) return;
    engine.stopPreview();
    setPreviewing(false);
    const ac = new AbortController();
    abortRef.current = ac;
    setElapsed(0);
    setPhase({ t: 'working', started: Date.now() });
    try {
      const data = await generateSound(
        key,
        { text: prompt.trim(), durationSeconds: duration, loop: kind === 'loop', promptInfluence: influence },
        ac.signal,
      );
      const buffer = await engine.decode(data);
      const blob = new Blob([data], { type: 'audio/mpeg' });
      setPhase({ t: 'ready', buffer, blob, peaks: computePeaks(buffer) });
      if (!name.trim()) setName(nameFromPrompt(prompt));
      // Play it straight away: the moment of payoff.
      await engine.preview(buffer, kind === 'loop', () => setPreviewing(false));
      setPreviewing(true);
    } catch (e) {
      if (e instanceof SfxError && e.kind === 'aborted') {
        setPhase({ t: 'idle' });
        return;
      }
      const err = e instanceof SfxError ? e : new SfxError('server', 'That sound couldn’t be decoded. Try again.');
      setPhase({ t: 'error', error: err });
    } finally {
      abortRef.current = null;
    }
  }

  async function togglePreview() {
    if (phase.t !== 'ready') return;
    if (previewing) {
      engine.stopPreview();
      setPreviewing(false);
    } else {
      await engine.preview(phase.buffer, kind === 'loop', () => setPreviewing(false));
      setPreviewing(true);
    }
  }

  async function save() {
    if (phase.t !== 'ready') return;
    engine.stopPreview();
    setPreviewing(false);
    try {
      const s = await useApp.getState().addCustomSound({
        name: name.trim() || nameFromPrompt(prompt),
        kind,
        prompt: prompt.trim(),
        duration,
        blob: phase.blob,
      });
      toast.success(`“${s.name}” added to Your sounds`, {
        action: { label: 'Open mixer', onClick: () => useApp.getState().setTab('mixer') },
      });
      setPhase({ t: 'idle' });
      setPrompt('');
      setName('');
    } catch {
      toast.error('Couldn’t save the sound. Storage may be full or blocked in this browser.');
    }
  }

  function discard() {
    engine.stopPreview();
    setPreviewing(false);
    setPhase({ t: 'idle' });
  }

  const working = phase.t === 'working';

  return (
    <div className="screen screen-enter">
      <TopBar />
      <h1 className="large-title">Create a sound</h1>
      <p className="subtitle">Describe it. ElevenLabs makes it; Sleepy keeps it as a layer.</p>

      {!key && (
        <div className="callout callout-info" style={{ marginTop: 20 }}>
          <KeyRound size={18} aria-hidden="true" />
          <div>
            Add your ElevenLabs API key to start making sounds. It stays on this device and is only ever sent to
            ElevenLabs.
            <div>
              <button type="button" className="btn btn-primary" onClick={() => useApp.getState().setSettingsOpen(true)}>
                Add API key
              </button>
            </div>
          </div>
        </div>
      )}

      <form
        className="panel"
        style={{ marginTop: 20 }}
        onSubmit={(e) => {
          e.preventDefault();
          generate();
        }}
      >
        <div className="field">
          <label className="field-label" htmlFor="sfx-prompt">
            <span>What should it sound like?</span>
            <span className="tabular">{prompt.length}/450</span>
          </label>
          <textarea
            id="sfx-prompt"
            className="textarea"
            value={prompt}
            maxLength={450}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Slow drips from a gutter after the rain has stopped"
            disabled={working}
          />
          {!prompt && (
            <div className="chips" aria-label="Ideas">
              {IDEAS.map((i) => (
                <button
                  key={i.text}
                  type="button"
                  className="chip"
                  onClick={() => {
                    setPrompt(i.text);
                    setKind(i.kind);
                    setDuration(i.duration);
                  }}
                >
                  {i.text.split(',')[0]}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="field">
          <span className="field-label">
            <span>Type</span>
          </span>
          <Segmented
            label="Sound type"
            value={kind}
            onChange={chooseKind}
            options={[
              { value: 'loop', label: 'Loop' },
              { value: 'oneshot', label: 'One-shot' },
            ]}
          />
          <p className="field-help">
            {kind === 'loop'
              ? 'A bed that repeats seamlessly, like rain or a fan.'
              : 'A short event that drifts in at random, like a bird call.'}
          </p>
        </div>

        <div className="field">
          <span className="field-label">
            <span>Length</span>
            <span className="tabular">{duration.toFixed(duration < 10 ? 1 : 0)} s</span>
          </span>
          <Slider
            label="Length in seconds"
            min={MIN_DURATION}
            max={MAX_DURATION}
            step={0.5}
            value={duration}
            onChange={setDuration}
            valueText={`${duration} seconds`}
            disabled={working}
          />
        </div>

        <div className="field">
          <span className="field-label">
            <span>Follow my words</span>
            <span>{influence < 0.34 ? 'Loosely' : influence < 0.67 ? 'Balanced' : 'Closely'}</span>
          </span>
          <Slider label="How closely to follow the description" value={influence} onChange={setInfluence} disabled={working} />
        </div>

        {phase.t !== 'working' && phase.t !== 'ready' && (
          <button type="submit" className="btn btn-primary btn-block" disabled={!key || !prompt.trim()}>
            <Sparkles size={18} aria-hidden="true" /> Generate
          </button>
        )}

        {phase.t === 'working' && (
          <div className="gen-status" role="status" aria-live="polite">
            <span className="gen-wave" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
              <i />
            </span>
            <span style={{ flex: 1 }}>
              <strong style={{ display: 'block' }}>Making your sound…</strong>
              <span className="row-sub tabular">{elapsed}s · usually 5 to 20 seconds</span>
            </span>
            <button type="button" className="btn btn-ghost" onClick={() => abortRef.current?.abort()}>
              Cancel
            </button>
          </div>
        )}

        {phase.t === 'error' && (
          <div className="callout callout-error" role="alert" style={{ marginTop: 14 }}>
            <AlertCircle size={18} aria-hidden="true" />
            <div>
              {phase.error.message}
              <div className="btn-row">
                {phase.error.kind === 'bad-key' ? (
                  <button type="button" className="btn btn-quiet" onClick={() => useApp.getState().setSettingsOpen(true)}>
                    Check API key
                  </button>
                ) : (
                  phase.error.kind !== 'quota' && (
                    <button type="button" className="btn btn-quiet" onClick={generate}>
                      <RotateCcw size={16} aria-hidden="true" /> Try again
                    </button>
                  )
                )}
              </div>
            </div>
          </div>
        )}

        {phase.t === 'ready' && (
          <div className="preview-card">
            <Waveform peaks={phase.peaks} />
            <div className="btn-row">
              <button type="button" className="btn btn-quiet" onClick={togglePreview}>
                {previewing ? <Square size={15} fill="currentColor" aria-hidden="true" /> : <Play size={16} fill="currentColor" aria-hidden="true" />}
                {previewing ? 'Stop' : 'Preview'}
              </button>
              <button type="button" className="btn btn-quiet" onClick={generate}>
                <RotateCcw size={16} aria-hidden="true" /> Again
              </button>
              <button type="button" className="btn btn-ghost" onClick={discard} aria-label="Discard">
                <X size={18} aria-hidden="true" /> Discard
              </button>
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label className="field-label" htmlFor="sfx-name">
                <span>Layer name</span>
              </label>
              <input
                id="sfx-name"
                className="input"
                value={name}
                maxLength={40}
                onChange={(e) => setName(e.target.value)}
                autoComplete="off"
                enterKeyHint="done"
              />
            </div>
            <button type="button" className="btn btn-primary btn-block" onClick={save}>
              Save as a layer
            </button>
          </div>
        )}
      </form>

      {sounds.length > 0 && (
        <section className="section" aria-labelledby="mine-h">
          <div className="section-head">
            <h2 className="section-title" id="mine-h">
              Your sounds
            </h2>
            <p className="section-note">{sounds.length} saved</p>
          </div>
          <div className="list">
            {sounds.map((s) => (
              <div className="row" key={s.id}>
                <span className="tile-icon" style={{ ['--h' as string]: s.hue }} aria-hidden="true">
                  <SoundIcon name="sparkle" size={20} />
                </span>
                <span className="row-text">
                  <span className="row-title">{s.name}</span>
                  <span className="row-sub">
                    {s.kind === 'loop' ? 'Loop' : 'One-shot'} · {s.duration}s · {s.prompt}
                  </span>
                </span>
                <button type="button" className="icon-btn" aria-label={`Edit ${s.name}`} onClick={() => setEditing(s)}>
                  <Pencil size={19} />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <EditSoundSheet sound={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function EditSoundSheet({ sound, onClose }: { sound: CustomSound | null; onClose: () => void }) {
  const [name, setName] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [last, setLast] = useState<CustomSound | null>(null);
  if (sound && sound !== last) {
    setLast(sound);
    setName(sound.name);
    setConfirm(false);
  }
  const s = sound ?? last;

  return (
    <Sheet open={Boolean(sound)} onOpenChange={(o) => !o && onClose()} title={s?.name ?? 'Sound'} description={s ? `“${s.prompt}”` : undefined}>
      {s && !confirm && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await useApp.getState().renameCustomSound(s.id, name);
            toast.success('Renamed');
            onClose();
          }}
        >
          <div className="field">
            <label className="field-label" htmlFor="rename-sound">
              <span>Name</span>
            </label>
            <input
              id="rename-sound"
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={40}
              autoComplete="off"
              enterKeyHint="done"
            />
          </div>
          <div className="btn-row">
            <button type="button" className="btn btn-danger" onClick={() => setConfirm(true)}>
              <Trash2 size={17} aria-hidden="true" /> Delete
            </button>
            <button type="submit" className="btn btn-primary" disabled={!name.trim() || name === s.name}>
              Save name
            </button>
          </div>
        </form>
      )}
      {s && confirm && (
        <div>
          <p className="sheet-desc">
            “{s.name}” will be deleted from this device and dropped from any saved mixes. Generating it again will use
            ElevenLabs credits.
          </p>
          <div className="btn-row">
            <button type="button" className="btn btn-quiet" onClick={() => setConfirm(false)}>
              Keep it
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={async () => {
                await useApp.getState().deleteCustomSound(s.id);
                toast(`Deleted “${s.name}”`);
                onClose();
              }}
            >
              Delete sound
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
