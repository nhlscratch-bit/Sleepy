import { useState, type FormEvent, type ReactElement } from 'react'
import { SleepyProvider, useSleepy, type Tab } from './store'
import { IconMixer, IconMixes, IconSettings, IconWatch, Sheet } from './ui'
import { Create } from './views/Create'
import { Mixer } from './views/Mixer'
import { Mixes } from './views/Mixes'
import { Settings } from './views/Settings'
import { Watch } from './views/Watch'

const TABS: { id: Tab; label: string; icon: ReactElement }[] = [
  { id: 'mixer', label: 'Mixer', icon: <IconMixer /> },
  { id: 'mixes', label: 'Mixes', icon: <IconMixes /> },
  { id: 'watch', label: 'Watch', icon: <IconWatch /> },
  { id: 'settings', label: 'Settings', icon: <IconSettings /> },
]

export function App() {
  return (
    <SleepyProvider>
      <Shell />
    </SleepyProvider>
  )
}

function Shell() {
  const sleepy = useSleepy()
  const [watchMounted, setWatchMounted] = useState(false)
  if (sleepy.tab === 'watch' && !watchMounted) setWatchMounted(true)
  const audio = sleepy.running ? 'playing' : sleepy.paused ? 'paused' : 'idle'
  return (
    <div className="app" data-audio={audio}>
      <div
        className="noise"
        aria-hidden="true"
        style={{ backgroundImage: `url(${import.meta.env.BASE_URL}noise.png)` }}
      />
      {sleepy.stack === 'create' ? (
        <Create />
      ) : (
        <>
          <main className="scroll">
            <div hidden={sleepy.tab !== 'mixer'}>
              <Mixer active={sleepy.tab === 'mixer'} />
            </div>
            <div hidden={sleepy.tab !== 'mixes'}>
              <Mixes />
            </div>
            {watchMounted && (
              <div hidden={sleepy.tab !== 'watch'}>
                <Watch active={sleepy.tab === 'watch'} />
              </div>
            )}
            <div hidden={sleepy.tab !== 'settings'}>
              <Settings />
            </div>
          </main>
          <nav className="tabs" aria-label="Sections">
            {TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`tab${sleepy.tab === item.id ? ' is-current' : ''}`}
                aria-current={sleepy.tab === item.id ? 'page' : undefined}
                onClick={() => sleepy.setTab(item.id)}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </nav>
        </>
      )}
      <Sheets />
      <p className="sr-only" aria-live="polite">
        {sleepy.notice ?? ''}
      </p>
    </div>
  )
}

function Sheets() {
  const sleepy = useSleepy()
  const sheet = sleepy.sheet
  if (!sheet) return null

  if (sheet.kind === 'save') {
    return (
      <Sheet title="Save mix" onClose={() => sleepy.setSheet(null)}>
        <form
          className="stack-form"
          onSubmit={(event: FormEvent) => {
            event.preventDefault()
            void sleepy.commitSave(sheet.name)
          }}
        >
          <label className="field">
            <span>Name</span>
            <input
              value={sheet.name}
              maxLength={40}
              onChange={(event) => sleepy.setSheet({ kind: 'save', name: event.target.value })}
            />
          </label>
          <div className="pair">
            <button type="button" className="btn btn-secondary" onClick={() => sleepy.setSheet(null)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={!sheet.name.trim()}>
              Save
            </button>
          </div>
        </form>
      </Sheet>
    )
  }

  if (sheet.kind === 'rename') {
    return (
      <Sheet title="Rename mix" onClose={() => sleepy.setSheet(null)}>
        <form
          className="stack-form"
          onSubmit={(event: FormEvent) => {
            event.preventDefault()
            void sleepy.commitRename(sheet.id, sheet.name)
          }}
        >
          <label className="field">
            <span>Name</span>
            <input
              value={sheet.name}
              maxLength={40}
              onChange={(event) => sleepy.setSheet({ ...sheet, name: event.target.value })}
            />
          </label>
          <div className="pair">
            <button type="button" className="btn btn-secondary" onClick={() => sleepy.setSheet(null)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={!sheet.name.trim()}>
              Rename
            </button>
          </div>
        </form>
      </Sheet>
    )
  }

  if (sheet.kind === 'delete-mix' || sheet.kind === 'delete-sound') {
    const sound = sheet.kind === 'delete-sound'
    return (
      <Sheet title={sound ? 'Remove sound' : 'Delete mix'} onClose={() => sleepy.setSheet(null)}>
        <p className="hint">
          {sound
            ? `${sheet.name} will be deleted from this phone.`
            : `${sheet.name} is only stored on this phone.`}
        </p>
        <div className="pair">
          <button type="button" className="btn btn-secondary" onClick={() => sleepy.setSheet(null)}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => void (sound ? sleepy.removeCustom(sheet.id) : sleepy.commitDeleteMix(sheet.id))}
          >
            {sound ? 'Remove' : 'Delete'}
          </button>
        </div>
      </Sheet>
    )
  }

  const copy = {
    keys: 'Remove both API keys from this phone?',
    mixes: 'Delete every mix you saved? Presets stay.',
    sounds: 'Delete every sound you created? Bundled sounds stay.',
  }[sheet.target]

  return (
    <Sheet title="Are you sure?" onClose={() => sleepy.setSheet(null)}>
      <p className="hint">{copy}</p>
      <div className="pair">
        <button type="button" className="btn btn-secondary" onClick={() => sleepy.setSheet(null)}>
          Cancel
        </button>
        <button type="button" className="btn btn-danger" onClick={() => void sleepy.wipe(sheet.target)}>
          Remove
        </button>
      </div>
    </Sheet>
  )
}
