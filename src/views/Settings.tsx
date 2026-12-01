import { useState, type FormEvent } from 'react'
import { engine } from '../audio/engine'
import { useSleepy } from '../store'

export function Settings() {
  const sleepy = useSleepy()
  const [eleven, setEleven] = useState('')
  const [youtube, setYoutube] = useState('')
  const [elevenNote, setElevenNote] = useState<string | null>(null)
  const [youtubeNote, setYoutubeNote] = useState<string | null>(null)
  const [showEleven, setShowEleven] = useState(false)
  const [showYouTube, setShowYouTube] = useState(false)

  async function saveEleven(event: FormEvent) {
    event.preventDefault()
    if (!eleven.trim()) {
      setElevenNote('Paste a key first.')
      return
    }
    await sleepy.saveElevenKey(eleven)
    setEleven('')
    setElevenNote('Saved on this phone.')
  }

  async function saveYouTube(event: FormEvent) {
    event.preventDefault()
    if (!youtube.trim()) {
      setYoutubeNote('Paste a key first.')
      return
    }
    await sleepy.saveYouTubeKey(youtube)
    setYoutube('')
    setYoutubeNote('Saved on this phone.')
  }

  const output =
    engine.outputMode === 'element'
      ? 'Playing through the media element, which is what iOS will keep alive in the background.'
      : engine.outputMode === 'destination'
        ? 'Playing directly from the audio engine. Background playback may be less reliable on this browser.'
        : 'Sound starts on the first tap.'

  return (
    <div className="screen">
      <header className="mast">
        <div>
          <h1>Settings</h1>
          <p className="status">Keys stay on this phone. Nothing here is sent anywhere except when you generate or search.</p>
        </div>
      </header>

      <section className="group">
        <h2>ElevenLabs</h2>
        <form className="stack-form" onSubmit={(event) => void saveEleven(event)}>
          <p className="hint">{sleepy.hasElevenKey ? 'A key is saved on this phone.' : 'No key saved yet.'}</p>
          <label className="field">
            <span>API key</span>
            <input
              type={showEleven ? 'text' : 'password'}
              value={eleven}
              onChange={(event) => setEleven(event.target.value)}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              autoComplete="off"
              placeholder="Paste, then save"
            />
          </label>
          <div className="pair">
            <button type="button" className="btn btn-secondary" onClick={() => setShowEleven((value) => !value)}>
              {showEleven ? 'Hide' : 'Show'}
            </button>
            <button type="submit" className="btn btn-primary">
              Save key
            </button>
          </div>
          {elevenNote && <p className="hint">{elevenNote}</p>}
        </form>
      </section>

      <section className="group">
        <h2>YouTube</h2>
        <form className="stack-form" onSubmit={(event) => void saveYouTube(event)}>
          <p className="hint">
            {sleepy.hasYouTubeKey
              ? 'A Data API key is saved on this phone. It is only used for search.'
              : 'Optional. Playback works without a key. Search needs a YouTube Data API key.'}
          </p>
          <label className="field">
            <span>Data API key</span>
            <input
              type={showYouTube ? 'text' : 'password'}
              value={youtube}
              onChange={(event) => setYoutube(event.target.value)}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              autoComplete="off"
              placeholder="Paste, then save"
            />
          </label>
          <div className="pair">
            <button type="button" className="btn btn-secondary" onClick={() => setShowYouTube((value) => !value)}>
              {showYouTube ? 'Hide' : 'Show'}
            </button>
            <button type="submit" className="btn btn-primary">
              Save key
            </button>
          </div>
          {youtubeNote && <p className="hint">{youtubeNote}</p>}
        </form>
      </section>

      <section className="group prose">
        <h2>Lock screen</h2>
        <p>{output}</p>
        <p>
          iOS only starts audio after a tap. Sleepy routes the mix through an audio element and sets the playback
          audio session when the browser allows it, then publishes play and pause to the lock screen.
        </p>
        <p>
          A locked phone can still stop a website. If the mix goes quiet, open Sleepy and press Play. There is no
          seek bar because this is a generated mix, not a song. YouTube can take the audio session on iOS; pause the
          video if the mix drops out.
        </p>
      </section>

      <section className="group">
        <h2>Later</h2>
        <div className="row is-static" aria-disabled="true">
          <span>
            <strong>Games</strong>
            <small>Not yet. This spot is reserved.</small>
          </span>
        </div>
      </section>

      <section className="group">
        <h2>On this phone</h2>
        <button type="button" className="text-danger block" onClick={() => sleepy.setSheet({ kind: 'wipe', target: 'keys' })}>
          Remove API keys
        </button>
        <button type="button" className="text-danger block" onClick={() => sleepy.setSheet({ kind: 'wipe', target: 'mixes' })}>
          Remove saved mixes
        </button>
        <button type="button" className="text-danger block" onClick={() => sleepy.setSheet({ kind: 'wipe', target: 'sounds' })}>
          Remove your sounds
        </button>
      </section>
    </div>
  )
}
