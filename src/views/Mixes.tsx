import { mixSummary } from '../lib/presets'
import { useSleepy } from '../store'

export function Mixes() {
  const sleepy = useSleepy()
  const saved = sleepy.mixes.filter((mix) => !mix.builtin)

  return (
    <div className="screen">
      <header className="mast">
        <div>
          <h1>Mixes</h1>
          <p className="status">Presets are built in. Anything you save stays on this phone.</p>
        </div>
      </header>
      {sleepy.notice && <p className="notice">{sleepy.notice}</p>}
      <button
        type="button"
        className="btn btn-primary btn-block"
        onClick={() => sleepy.setSheet({ kind: 'save', name: '' })}
      >
        Save current mix
      </button>

      <section className="group">
        <h2>Presets</h2>
        <ul className="rows">
          {sleepy.presets.map((mix) => (
            <li key={mix.id}>
              <button type="button" className="row" onClick={() => void sleepy.loadMix(mix)}>
                <span>
                  <strong>{mix.name}</strong>
                  <small>{mixSummary(mix, sleepy.names)}</small>
                </span>
                <em>Built in</em>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="group">
        <h2>On this phone</h2>
        {saved.length === 0 ? (
          <div className="empty">
            <p>No mixes saved on this phone yet.</p>
            <p>Set the layers you want, then save them.</p>
          </div>
        ) : (
          <ul className="rows">
            {saved.map((mix) => (
              <li key={mix.id} className="row-wrap">
                <button type="button" className="row" onClick={() => void sleepy.loadMix(mix)}>
                  <span>
                    <strong>{mix.name}</strong>
                    <small>{mixSummary(mix, sleepy.names)}</small>
                  </span>
                </button>
                <button
                  type="button"
                  className="btn btn-quiet"
                  onClick={() => sleepy.setSheet({ kind: 'rename', id: mix.id, name: mix.name })}
                >
                  Rename
                </button>
                <button
                  type="button"
                  className="text-danger"
                  onClick={() => sleepy.setSheet({ kind: 'delete-mix', id: mix.id, name: mix.name })}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
