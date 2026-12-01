import { useEffect, useRef } from 'react'
import type { SoundKind } from '../lib/elevenlabs'
import { useSleepy } from '../store'
import { IconBack, useReducedMotion } from '../ui'

export function Create() {
  const sleepy = useSleepy()
  const reduced = useReducedMotion()
  const root = useRef<HTMLDivElement>(null)
  const draft = sleepy.draft

  useEffect(() => {
    const node = root.current
    if (!node) return
    let startX = 0
    let startY = 0
    let tracking = false
    const start = (event: TouchEvent) => {
      const touch = event.touches[0]
      if (!touch || touch.clientX > 28) return
      tracking = true
      startX = touch.clientX
      startY = touch.clientY
    }
    const move = (event: TouchEvent) => {
      if (!tracking) return
      const touch = event.touches[0]
      if (!touch) return
      const dx = touch.clientX - startX
      const dy = Math.abs(touch.clientY - startY)
      if (dx > 80 && dy < 48) {
        tracking = false
        sleepy.closeCreate()
      }
    }
    node.addEventListener('touchstart', start, { passive: true })
    node.addEventListener('touchmove', move, { passive: true })
    return () => {
      node.removeEventListener('touchstart', start)
      node.removeEventListener('touchmove', move)
    }
  }, [sleepy])

  return (
    <div className={`screen create-screen${reduced ? '' : ' is-push'}`} ref={root}>
      <header className="nav-bar">
        <button type="button" className="icon-btn" onClick={sleepy.closeCreate} aria-label="Back">
          <IconBack />
        </button>
        <h1>Create a sound</h1>
      </header>
      <form
        className="stack-form"
        onSubmit={(event) => {
          event.preventDefault()
          void sleepy.generate()
        }}
      >
        <label className="field">
          <span>Description</span>
          <textarea
            value={draft.prompt}
            onChange={(event) => sleepy.updateDraft({ prompt: event.target.value })}
            placeholder="Crickets near a creek at night"
            rows={4}
            maxLength={450}
            required
          />
        </label>
        <div className="segments" role="radiogroup" aria-label="Sound type">
          {(['loop', 'oneshot'] as SoundKind[]).map((kind) => (
            <button
              key={kind}
              type="button"
              role="radio"
              aria-checked={draft.kind === kind}
              className={draft.kind === kind ? 'is-selected' : ''}
              onClick={() => sleepy.updateDraft({ kind })}
            >
              {kind === 'loop' ? 'Loop' : 'One-shot'}
            </button>
          ))}
        </div>
        <label className="slider">
          <div className="slider-head">
            <span>Duration</span>
            <span className="nums">{draft.duration.toFixed(0)}s</span>
          </div>
          <input
            type="range"
            min={1}
            max={30}
            step={1}
            value={draft.duration}
            aria-valuetext={`${draft.duration} seconds`}
            style={{ ['--pct' as string]: `${((draft.duration - 1) / 29) * 100}%` }}
            onChange={(event) =>
              sleepy.updateDraft({ duration: Number(event.target.value), durationTouched: true })
            }
          />
        </label>
        <label className="slider">
          <div className="slider-head">
            <span>Follow the words</span>
            <span className="nums">{draft.influence.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={draft.influence}
            aria-valuetext={`${Math.round(draft.influence * 100)} percent`}
            style={{ ['--pct' as string]: `${draft.influence * 100}%` }}
            onChange={(event) => sleepy.updateDraft({ influence: Number(event.target.value) })}
          />
        </label>
        <p className="hint">Uses your ElevenLabs key. The audio stays on this phone.</p>
        {draft.error && <p className="error">{draft.error}</p>}
        <button type="submit" className="btn btn-primary btn-block" disabled={draft.phase === 'loading'}>
          {draft.phase === 'loading' ? 'Generating…' : 'Generate'}
        </button>
        {draft.phase === 'loading' && <p className="hint">This usually takes a few seconds.</p>}
      </form>

      {draft.phase === 'ready' && draft.blob && (
        <section className="well preview-well">
          <h2>Preview</h2>
          <label className="field">
            <span>Name</span>
            <input
              value={draft.name}
              onChange={(event) => sleepy.updateDraft({ name: event.target.value })}
              maxLength={40}
            />
          </label>
          <div className="pair">
            <button type="button" className="btn btn-secondary" onClick={() => void sleepy.previewDraft()}>
              {draft.previewing ? 'Stop preview' : 'Play preview'}
            </button>
            <button type="button" className="btn btn-primary" onClick={() => void sleepy.saveCreated()}>
              Save to mixer
            </button>
          </div>
        </section>
      )}
    </div>
  )
}
