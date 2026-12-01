import { Pause, Play, Power, PowerOff, Save, Volume1, Volume2 } from 'lucide-react';
import { TIMER_OPTIONS, useApp } from '../state/store';
import { Segmented, Slider } from './Controls';
import { useTimerText } from './useTimerText';

export function Transport({ onSave }: { onSave: () => void }) {
  const playing = useApp((s) => s.playing);
  const master = useApp((s) => s.master);
  const timer = useApp((s) => s.timer);
  const anyOn = useApp((s) => Object.values(s.layers).some((l) => l.on));
  const allOn = useApp((s) => Object.values(s.layers).every((l) => l.on));
  const { togglePlay, setMaster, setTimer, allOn: turnAllOn, allOff } = useApp.getState();
  const left = useTimerText();

  return (
    <section className="transport" aria-label="Playback">
      <div className="transport-row">
        <button
          type="button"
          className="play-btn"
          onClick={() => togglePlay()}
          aria-label={playing ? 'Pause mix' : 'Play mix'}
        >
          <span className="glyph" data-shown={!playing}>
            <Play size={28} fill="currentColor" strokeWidth={0} style={{ marginLeft: 3 }} />
          </span>
          <span className="glyph" data-shown={playing}>
            <Pause size={26} fill="currentColor" strokeWidth={0} />
          </span>
        </button>
        <div className="master">
          <div className="master-label">
            <span>Master volume</span>
            <strong className="tabular">{Math.round(master * 100)}%</strong>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Volume1 size={18} aria-hidden="true" color="var(--text-3)" />
            <Slider label="Master volume" value={master} onChange={setMaster} />
            <Volume2 size={18} aria-hidden="true" color="var(--text-3)" />
          </div>
        </div>
      </div>

      <div className="timer-block">
        <div className="timer-label">
          <span id="timer-label">{timer?.fading ? 'Fading out…' : 'Sleep timer'}</span>
          {left && <span className="tabular">{left}</span>}
        </div>
        <Segmented
          label="Sleep timer"
          value={timer ? timer.minutes : 0}
          onChange={(v) => setTimer(v === 0 ? null : v)}
          options={[{ value: 0, label: 'Off' }, ...TIMER_OPTIONS.map((m) => ({ value: m as number, label: `${m}m` }))]}
        />
      </div>

      <div className="transport-tools">
        <button type="button" className="btn btn-quiet" onClick={turnAllOn} disabled={allOn}>
          <Power size={17} aria-hidden="true" /> All on
        </button>
        <button type="button" className="btn btn-quiet" onClick={allOff} disabled={!anyOn}>
          <PowerOff size={17} aria-hidden="true" /> All off
        </button>
        <button type="button" className="btn btn-quiet" onClick={onSave} disabled={!anyOn}>
          <Save size={17} aria-hidden="true" /> Save mix
        </button>
      </div>
    </section>
  );
}
