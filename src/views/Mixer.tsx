import { useEffect, useState } from 'react'
import { engine } from '../audio/engine'
import { formatClock, formatTime, isStandalone } from '../lib/format'
import type { TimerChoice } from '../store'
import { useSleepy } from '../store'
import { Slider, Switch, useReducedMotion } from '../ui'

const TIMERS: TimerChoice[] = [0, 15, 30, 60, 90]

export function Mixer({ active = true }: { active?: boolean }) {
  const sleepy = useSleepy()
  const reduced = useReducedMotion()
  const [boot] = useState(() => {
    if (reduced) return false
    try {
      return sessionStorage.getItem('sleepy-boot') !== '1'
    } catch {
      return false
    }
  })
  const [clock, setClock] = useState(() => formatTime())
  const [how, setHow] = useState(false)

  useEffect(() => {
    try {
      sessionStorage.setItem('sleepy-boot', '1')
    } catch {
      /* private mode */
    }
  }, [])

  useEffect(() => {
    const id = window.setInterval(() => setClock(formatTime()), 15000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    if (!active) return
    let frame = 0
    let last = 0
    const tick = (time: number) => {
      frame = requestAnimationFrame(tick)
      if (time - last < 120) return
      last = time
      const levels = engine.levels()
      for (const layer of sleepy.layers) {
        const node = document.querySelector<HTMLElement>(`[data-layer="${layer.id}"]`)
        if (!node) continue
        const level = layer.on ? (levels[layer.id] ?? 0) : 0
        node.style.setProperty('--level', level.toFixed(3))
      }
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [active, sleepy.layers])

  const onCount = sleepy.layers.filter((layer) => layer.on).length
  const status = statusLine(sleepy, onCount)
  const beds = sleepy.layers.filter((layer) => layer.group === 'bed')
  const events = sleepy.layers.filter((layer) => layer.group === 'event')
  const custom = sleepy.layers.filter((layer) => layer.group === 'custom')
  const showBanner = !sleepy.bannerDismissed && !isStandalone()

  return (
    <div className="screen">
      <header className={`mast${boot ? ' is-boot' : ''}`}>
        <div>
          <h1 className="boot-1">Sleepy</h1>
          <p className="status boot-2">{status}</p>
        </div>
        <time className="clock nums" dateTime={new Date().toISOString()}>
          {clock}
        </time>
      </header>
      {sleepy.notice && <p className="notice">{sleepy.notice}</p>}

      {showBanner && (
        <section className="banner">
          <p>Add Sleepy to your Home Screen so the mix can keep playing with the phone locked.</p>
          <div className="banner-actions">
            <button type="button" className="btn btn-quiet" onClick={() => setHow((value) => !value)}>
              {how ? 'Hide steps' : 'How'}
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => void sleepy.dismissBanner()}>
              Not now
            </button>
          </div>
          {how && (
            <ol>
              <li>On iPhone, open the Share sheet and tap Add to Home Screen.</li>
              <li>On Android, use the browser menu and tap Install app or Add to Home screen.</li>
              <li>Open Sleepy from the icon, then press Play.</li>
            </ol>
          )}
        </section>
      )}

      {sleepy.offline && (
        <p className="note">Offline. Saved mixes and bundled sounds still play. Search and new sounds need a connection.</p>
      )}
      {sleepy.storageWarning && <p className="note">{sleepy.storageWarning}</p>}

      <section className={`well${boot ? ' boot-3' : ''}`} aria-label="Master controls">
        <Slider label="Master" value={sleepy.master} onChange={sleepy.setMaster} />
        <div className="timer-block">
          <div className="slider-head">
            <span id="timer-label">Sleep timer</span>
            <span className="nums">
              {sleepy.fading
                ? 'Fading'
                : sleepy.timerActive && sleepy.timerRemaining != null
                  ? formatClock(sleepy.timerRemaining)
                  : sleepy.timer
                    ? 'Starts with play'
                    : 'Off'}
            </span>
          </div>
          <div className="segments" role="radiogroup" aria-labelledby="timer-label">
            {TIMERS.map((choice) => (
              <button
                key={choice}
                type="button"
                role="radio"
                aria-checked={sleepy.timer === choice}
                className={sleepy.timer === choice ? 'is-selected' : ''}
                onClick={() => sleepy.chooseTimer(choice)}
              >
                {choice === 0 ? 'Off' : choice}
              </button>
            ))}
          </div>
        </div>
        <div className="pair">
          <button type="button" className="btn btn-secondary" onClick={() => void sleepy.allOn()} disabled={onCount === sleepy.layers.length}>
            All on
          </button>
          <button type="button" className="btn btn-secondary" onClick={sleepy.allOff} disabled={onCount === 0}>
            All off
          </button>
        </div>
        {sleepy.anyOn && (
          <button
            type="button"
            className={sleepy.running ? 'btn btn-secondary' : 'btn btn-primary'}
            onClick={() => (sleepy.running ? sleepy.pause() : void sleepy.play())}
          >
            {sleepy.running ? 'Pause' : 'Play'}
          </button>
        )}
      </section>

      <div className="chips" role="list">
        {sleepy.presets.map((preset) => (
          <button
            key={preset.id}
            type="button"
            role="listitem"
            className={`chip${sleepy.activeMixName === preset.name ? ' is-current' : ''}`}
            onClick={() => void sleepy.loadMix(preset)}
          >
            {preset.name}
          </button>
        ))}
        <button type="button" className="chip" onClick={() => sleepy.setSheet({ kind: 'save', name: '' })}>
          Save mix
        </button>
      </div>

      <LayerGroup title="Beds" layers={beds} />
      <LayerGroup title="Weather and animals" layers={events} />
      {custom.length > 0 && <LayerGroup title="Your sounds" layers={custom} />}

      <button type="button" className="btn btn-secondary btn-block create-entry" onClick={sleepy.openCreate}>
        Create a sound
      </button>
    </div>
  )
}

function LayerGroup({
  title,
  layers,
}: {
  title: string
  layers: ReturnType<typeof useSleepy>['layers']
}) {
  const sleepy = useSleepy()
  if (layers.length === 0) return null
  return (
    <section className="group">
      <h2>{title}</h2>
      <div className="stack">
        {layers.map((layer) => (
          <article
            key={layer.id}
            data-layer={layer.id}
            className={`card${layer.on ? ' is-on' : ''}`}
            style={{ ['--level' as string]: 0 }}
          >
            <div className="card-top">
              <div>
                <h3>
                  {layer.on && <span className="live" aria-hidden="true" />}
                  {layer.name}
                </h3>
                <p>{layer.loading ? 'Opening…' : layer.error ? layer.error : layer.detail}</p>
              </div>
              <Switch
                checked={layer.on}
                busy={Boolean(layer.loading)}
                label={`${layer.on ? 'Turn off' : 'Turn on'} ${layer.name}`}
                onChange={() => void sleepy.toggle(layer.id)}
              />
            </div>
            <Slider label="Volume" value={layer.volume} onChange={(value) => sleepy.setVolume(layer.id, value)} />
            {layer.kind === 'oneshot' && (
              <Slider
                label="How often"
                value={layer.frequency}
                onChange={(value) => sleepy.setFrequency(layer.id, value)}
              />
            )}
            {!layer.builtin && (
              <button
                type="button"
                className="text-danger"
                onClick={() => sleepy.setSheet({ kind: 'delete-sound', id: layer.id, name: layer.name })}
              >
                Remove
              </button>
            )}
          </article>
        ))}
      </div>
    </section>
  )
}

function statusLine(
  sleepy: ReturnType<typeof useSleepy>,
  onCount: number,
): string {
  if (sleepy.fading) return 'Fading out'
  if (sleepy.paused) return 'Paused'
  if (!sleepy.running && onCount > 0) {
    return sleepy.activeMixName ? `${sleepy.activeMixName} · ready` : `${onCount} ready`
  }
  if (onCount === 0) return 'Nothing playing'
  const noun = onCount === 1 ? 'layer' : 'layers'
  return sleepy.activeMixName ? `${sleepy.activeMixName} · ${onCount} ${noun}` : `${onCount} ${noun}`
}
