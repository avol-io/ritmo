import { useState } from 'react'
import { EXERCISES, exerciseName } from '../logic/patterns'
import { BANDS, band, best, deltas, groupBy, histogram, median, signed, wobble, type Input, type Row } from '../logic/stats'
import { sessions, settings } from '../store'
import { Progress } from '../ui/Progress'

const INPUTS: Record<Input, string> = { mani: 'Mani', voce: 'Voce', tocco: 'Tocco' }

function Diverging({ title, rows }: { title: string; rows: Row[] }) {
  if (!rows.length) return null
  const top = Math.max(40, ...rows.map((r) => Math.abs(r.value)))
  return (
    <div className="diverging">
      <h3>{title}</h3>
      {rows.map((r) => (
        <div key={r.label} className="row" title={`${r.n} colpi`}>
          <span>{r.label}</span>
          <div><i className={r.value < 0 ? 'early' : 'late'} style={{ width: `${(Math.abs(r.value) / top) * 50}%`, [r.value < 0 ? 'right' : 'left']: '50%' }} /></div>
          <b>{signed(r.value)}</b>
        </div>
      ))}
    </div>
  )
}

export function Trends() {
  const all = sessions.use()
  const { cal } = settings.use()
  const latency = cal.cuffie.latency ?? cal.altoparlante.latency
  const [ex, setEx] = useState('')
  const [inp, setInp] = useState('')
  const [speed, setSpeed] = useState('')
  const [tip, setTip] = useState('')
  const [ask, setAsk] = useState(false)
  const ss = all.filter((s) => (!ex || s.exercise === ex) && (!inp || s.input === inp) && (!speed || band(s.bpm) === speed))
  const xs = deltas(ss)

  if (!all.length) {
    return (
      <section className="stage">
        <h1>Ancora niente da raccontare</h1>
        <p className="aside">Fai qualche prova in "A tempo" o in "Eco". Dopo una ventina di colpi qui vedrai se tendi ad anticipare o a ritardare, e a quali velocità.</p>
        <a className="go" href="#a-tempo">Vai agli esercizi</a>
      </section>
    )
  }

  const mid = Math.round(median(xs))
  const title = xs.length < 20 ? 'Servono almeno 20 colpi per una tendenza'
    : Math.abs(mid) < 10 ? 'Sei centrato sul battito'
    : mid < 0 ? `Di solito anticipi di ${-mid} ms` : `Di solito ritardi di ${mid} ms`
  const bins = histogram(xs)
  const top = Math.max(1, ...bins.map((b) => b.n))
  // Con la costanza il metro è un altro: percentuale e serie non si mescolano.
  const strict = ss.filter((s) => !s.steady)
  const total = strict.reduce((a, s) => a + s.total, 0)
  const heard = ss.flatMap((s) => (s.silent.length ? s.heard : []))
  const silent = ss.flatMap((s) => s.silent)
  const binName = (i: number) => (i === 0 ? 'Oltre 130 ms prima' : i === bins.length - 1 ? 'Oltre 130 ms dopo' : `Da ${bins[i].from} a ${bins[i].to} ms`)

  return (
    <>
      <section className="stage trends">
        <h1>{title}</h1>
        <div className="filters">
          <label>Esercizio
            <select id="f-ex" value={ex} onChange={(e) => setEx(e.target.value)}>
              <option value="">Tutti</option>
              {[...EXERCISES.map((e) => e.id), 'eco'].map((id) => <option key={id} value={id}>{exerciseName(id)}</option>)}
            </select>
          </label>
          <label>Batti con
            <select id="f-in" value={inp} onChange={(e) => setInp(e.target.value)}>
              <option value="">Tutto</option>
              {Object.entries(INPUTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label>BPM
            <select id="f-bpm" value={speed} onChange={(e) => setSpeed(e.target.value)}>
              <option value="">Tutti</option>
              {BANDS.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          </label>
        </div>
        {xs.length > 0 ? (
          <figure className="histo">
            <div className="cols" onPointerLeave={() => setTip('')}>
              {bins.map((b, i) => {
                const say = `${binName(i)}: ${b.n} colpi`
                return (
                  <button key={i} aria-label={say} onPointerEnter={() => setTip(say)} onFocus={() => setTip(say)} onBlur={() => setTip('')}>
                    <i className={i < 7 ? 'early' : i > 7 ? 'late' : 'ok'} style={{ height: `${(b.n / top) * 100}%` }} />
                  </button>
                )
              })}
            </div>
            <div className="ends"><span>prima</span><span>sul battito</span><span>dopo</span></div>
            <figcaption>{tip || `${xs.length} colpi, divisi in fasce di 20 ms`}</figcaption>
          </figure>
        ) : <p className="aside">Nessun colpo con questi filtri.</p>}
      </section>
      {latency === null && ss.some((s) => s.input !== 'tocco') && <p className="nudge">Senza calibrazione questi valori includono il ritardo del tuo dispositivo. <a href="#microfono">Calibra ora</a></p>}
      {xs.length > 0 && (
        <section className="panel">
          <Progress sessions={ss} mixed={!ex || !speed} />
          <dl className="figures">
            <div><dt>Colpi a tempo</dt><dd>{total ? `${Math.round((strict.reduce((a, s) => a + s.ok, 0) / total) * 100)}%` : '–'}</dd></div>
            <div><dt>Oscillazione tipica</dt><dd>±{Math.round(wobble(ss))} ms</dd></div>
            <div><dt>Serie più lunga</dt><dd>{best(strict.filter((s) => s.exercise !== 'eco').flatMap((s) => s.streaks))}</dd></div>
            <div><dt>Prove</dt><dd>{ss.length}</dd></div>
          </dl>
          <div className="grid">
            <Diverging title="Per velocità (BPM)" rows={groupBy(ss, (s) => band(s.bpm), BANDS)} />
            <Diverging title="Per esercizio" rows={groupBy(ss, (s) => exerciseName(s.exercise), [...EXERCISES.map((e) => e.name), 'Eco'])} />
            {silent.length > 0 && heard.length > 0 && (
              <Diverging title="Quando il metronomo tace" rows={[
                { label: 'Col click', value: Math.round(median(heard)), n: heard.length },
                { label: 'In silenzio', value: Math.round(median(silent)), n: silent.length },
              ]} />
            )}
          </div>
          <h2>Ultime prove</h2>
          <div className="scroll">
            <table>
              <thead><tr><th>Quando</th><th>Esercizio</th><th>BPM</th><th>A tempo</th><th>Scarto</th><th>Oscillazione</th><th>Serie max</th></tr></thead>
              <tbody>
                {ss.slice(-12).reverse().map((s) => (
                  <tr key={s.at}>
                    <td>{new Date(s.at).toLocaleString('it', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
                    <td>{exerciseName(s.exercise)}, {INPUTS[s.input].toLowerCase()}</td>
                    <td>{s.bpm}</td><td>{s.ok}/{s.total}</td>
                    <td>{s.heard.length + s.silent.length ? signed(Math.round(median(deltas([s])))) : 'nessun colpo'}</td><td>{s.heard.length + s.silent.length ? `±${Math.round(wobble([s]))} ms` : '–'}</td><td>{best(s.streaks)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="note">Tutto resta in questo browser. {ask
            ? <>Cancellare tutte le prove e i record? <button className="ghost" onClick={() => { sessions.set([]); setAsk(false) }}>Sì, cancella</button> <button className="ghost" onClick={() => setAsk(false)}>No</button></>
            : <button className="ghost" onClick={() => setAsk(true)}>Cancella le prove</button>}</p>
        </section>
      )}
    </>
  )
}
