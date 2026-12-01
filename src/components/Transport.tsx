import { Pause, Play, Power, PowerOff, Save, Volume1, Volume2 } from 'lucide-react';
import { TIMER_OPTIONS, useApp } from '../state/store';
import { Segmented, Slider } from './Controls';
import { useTimerText } from './useTimerText';

const R = 45;
const C = 2 * Math.PI * R;

/** Play control wrapped in the sleep-timer ring, which empties as the timer runs down. */
function PlayRing() {
  const playing = useApp((s) => s.playing);
  const timer = useApp((s) => s.timer);
  useTimerText(); // re-render each second while a timer runs
  const frac = timer ? Math.max(0, (timer.endsAt - Date.now()) / (timer.minutes * 60_000)) : 1;

  return (
    <div className="play-ring" data-playing={playing}>
      <svg viewBox="0 0 96 96" aria-hidden="true">
        <circle className="ring-track" cx="48" cy="48" r={R} />
        <circle
          className="ring-progress"
          cx="48"
          cy="48"
          r={R}
          strokeDasharray={C}
          strokeDashoffset={C * (1 - frac)}
          style={{ opacity: timer ? 1 : 0 }}
        />
      </svg>
      <button
        type="button"
        className="play-btn"
        onClick={() => useApp.getState().togglePlay()}
        aria-label={playing ? 'Pause mix' : 'Play mix'}
      >
        <span className="glyph" data-shown={!playing}>
          <Play size={30} fill="currentColor" strokeWidth={0} style={{ marginLeft: 4 }} />
        </span>
        <span className="glyph" data-shown={playing}>
          <Pause size={28} fill="currentColor" strokeWidth={0} />
        </span>
      </button>
    </div>
  );
}

export function Transport({ onSave }: { onSave: () => void }) {
  const playing = useApp((s) => s.playing);
  const master = useApp((s) => s.master);
  const timer = useApp((s) => s.timer);
  const anyOn = useApp((s) => Object.values(s.layers).some((l) => l.on));
  const allOn = useApp((s) => Object.values(s.layers).every((l) => l.on));
  const { setMaster, setTimer, allOn: turnAllOn, allOff } = useApp.getState();
  const left = useTimerText();

  return (
    <section className="stage" aria-label="Playback">
      <div className="stage-top">
        <PlayRing />
        <div className="stage-status" aria-live="polite">
          <span className="stage-label">{timer?.fading ? 'Fading out' : 'Sleep timer'}</span>
          <span className="stage-value" data-timer={Boolean(left)}>
            {left ?? 'Off'}
          </span>
          <span className="stage-sub">
            {left ? `of ${timer!.minutes} min` : playing ? 'Plays until you stop it' : 'Choose a length below'}
          </span>
        </div>
      </div>

      <Segmented
        label="Sleep timer"
        tone="blue"
        active={Boolean(timer)}
        value={timer ? timer.minutes : 0}
        onChange={(v) => setTimer(v === 0 ? null : v)}
        options={[{ value: 0, label: 'Off' }, ...TIMER_OPTIONS.map((m) => ({ value: m as number, label: `${m}m` }))]}
      />

      <div className="master">
        <Volume1 size={18} aria-hidden="true" />
        <Slider label="Master volume" value={master} onChange={setMaster} style={{ ['--fill' as string]: 'var(--cream)' }} />
        <Volume2 size={18} aria-hidden="true" />
        <span className="master-value tabular" aria-hidden="true">
          {Math.round(master * 100)}
        </span>
      </div>

      <div className="tools">
        <button type="button" className="tool" onClick={turnAllOn} disabled={allOn}>
          <Power size={19} aria-hidden="true" /> All on
        </button>
        <button type="button" className="tool" onClick={allOff} disabled={!anyOn}>
          <PowerOff size={19} aria-hidden="true" /> All off
        </button>
        <button type="button" className="tool" onClick={onSave} disabled={!anyOn}>
          <Save size={19} aria-hidden="true" /> Save mix
        </button>
      </div>
    </section>
  );
}
