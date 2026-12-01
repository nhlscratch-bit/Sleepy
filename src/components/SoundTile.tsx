import { Loader2 } from 'lucide-react';
import { memo, useCallback, useSyncExternalStore } from 'react';
import { frequencyLabel, type LayerDef } from '../audio/catalog';
import { engine } from '../audio/engine';
import type { MixLayerState } from '../lib/db';
import { useApp } from '../state/store';
import { Slider, SwitchVisual } from './Controls';
import { registerGlow } from './glow';
import { SoundIcon } from './Icons';

function useLoading(id: string) {
  return useSyncExternalStore(
    (cb) => engine.subscribe(cb),
    () => engine.loading.has(id),
  );
}

export const SoundTile = memo(function SoundTile({
  def,
  state,
  playing,
}: {
  def: LayerDef;
  state: MixLayerState;
  playing: boolean;
}) {
  const toggle = useApp((s) => s.toggleLayer);
  const setVolume = useApp((s) => s.setVolume);
  const setFrequency = useApp((s) => s.setFrequency);
  const loading = useLoading(def.id);
  const ref = useCallback((el: HTMLDivElement | null) => registerGlow(def.id, el), [def.id]);
  const vol = Math.round(state.volume * 100);
  const lit = state.on && playing;

  let status: string;
  if (!state.on) status = 'Off';
  else if (loading) status = 'Loading…';
  else if (!playing) status = 'Paused';
  else status = `${vol}%`;

  return (
    <div className="tile" data-on={lit} ref={ref} style={{ ['--h' as string]: def.hue }}>
      <button
        type="button"
        className="tile-toggle"
        role="switch"
        aria-checked={state.on}
        aria-label={`${def.name}, ${state.on ? 'on' : 'off'}`}
        onClick={() => toggle(def.id)}
      >
        <span className="tile-top">
          <span className="tile-icon">
            {loading ? <Loader2 size={20} className="spinner" aria-hidden="true" /> : <SoundIcon name={def.icon} />}
          </span>
          <SwitchVisual on={state.on} />
        </span>
        <span>
          <span className="tile-name">{def.name}</span>
          <span className="tile-state tabular">{status}</span>
        </span>
      </button>
      <div className="tile-controls">
        <Slider
          label={`${def.name} volume`}
          value={state.volume}
          onChange={(v) => setVolume(def.id, v)}
          valueText={`${vol}%`}
        />
        {def.kind === 'oneshot' && (
          <>
            <Slider
              label={`How often ${def.name} plays`}
              value={state.frequency}
              onChange={(v) => setFrequency(def.id, v)}
              valueText={frequencyLabel(state.frequency)}
            />
            <div className="tile-freq" aria-hidden="true">
              <span>How often</span>
              <strong>{frequencyLabel(state.frequency)}</strong>
            </div>
          </>
        )}
      </div>
    </div>
  );
});
