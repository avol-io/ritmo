import { useState, type PointerEvent } from 'react'
import { change, progress, type Point, type Session } from '../logic/stats'

const date = (at: number) => new Date(at).toLocaleDateString('it', { day: 'numeric', month: 'short' })
const say = (p: Point) => `${p.weekly ? 'Settimana dal ' : ''}${date(p.at)}: ±${p.value} ms su ${p.n} colpi`

/** Quanto sei regolare nel tempo. Si misura in ms, così non dipende dalla tolleranza scelta. */
export function Progress({ sessions, mixed }: { sessions: Session[]; mixed: boolean }) {
  const [now, setNow] = useState<number | null>(null)
  const ps = progress(sessions)
  if (ps.length < 2) {
    return (
      <div className="progress">
        <h2>I tuoi progressi</h2>
        <p className="note">Il grafico parte da due giorni diversi con almeno 20 colpi ciascuno. Contano solo le prove con almeno 8 colpi e i filtri scelti qui sopra.</p>
      </div>
    )
  }

  const step = [10, 20, 40, 100].find((x) => x * 4 >= Math.max(...ps.map((p) => p.value))) ?? 200
  const top = step * 4
  const first = ps[0].at
  const last = ps[ps.length - 1].at
  const x = (p: Point) => ((p.at - first) / (last - first)) * 100
  const y = (v: number) => 100 - (v / top) * 100
  const c = change(ps)
  const title = !c ? 'I tuoi progressi'
    : c.dir < 0 ? `Sei più regolare: da ±${c.from} a ±${c.to} ms`
    : c.dir > 0 ? `Sei meno regolare: da ±${c.from} a ±${c.to} ms`
    : `Regolarità stabile, intorno a ±${c.to} ms`

  const near = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const at = ((e.clientX - box.left) / box.width) * 100
    setNow(ps.reduce((a, p) => (Math.abs(x(p) - at) < Math.abs(x(a) - at) ? p : a)).at)
  }
  const shown = ps.find((p) => p.at === now)

  return (
    <div className="progress">
      <h2>{title}</h2>
      <p className="note">Oscillazione tipica dei colpi: più la linea scende, più sei regolare.{mixed && ' Per un confronto equo scegli qui sopra un solo esercizio e una sola velocità.'}</p>
      <figure>
        <div className="line" onPointerMove={near} onPointerDown={near} onPointerLeave={() => setNow(null)}>
          {[4, 2].map((k) => <div key={k} className="tick" style={{ top: `${y(k * step)}%` }}><span>{k * step} ms</span></div>)}
          {shown && <div className="cross" style={{ left: `${x(shown)}%` }} />}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <polyline points={ps.map((p) => `${x(p)},${y(p.value)}`).join(' ')} />
          </svg>
          {ps.map((p) => (
            <button key={p.at} aria-label={say(p)} className={p === shown ? 'now' : ''} style={{ left: `${x(p)}%`, top: `${y(p.value)}%` }}
              onFocus={() => setNow(p.at)} onBlur={() => setNow(null)} />
          ))}
        </div>
        <div className="ends"><span>{date(first)}</span><span>{date(last)}</span></div>
        <figcaption>{shown ? say(shown) : `Un punto per ${ps[0].weekly ? 'settimana' : 'giorno'} di prove`}</figcaption>
      </figure>
    </div>
  )
}
