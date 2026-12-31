import { useState } from 'react'
import { MAX_POINT, PROBES, type Result } from '../logic/judge'
import { signed } from '../logic/stats'

export interface Bulb { label: string; small?: boolean; target?: boolean; on?: boolean }

/** La fila di lampadine: una per battito, piccole quelle in levare. */
export function Bulbs({ items, lit, dim }: { items: Bulb[]; lit: number; dim?: boolean }) {
  return (
    <ol className={`bulbs${dim ? ' dim' : ''}`} aria-hidden="true">
      {items.map((b, i) => (
        <li key={i} className={`${b.small ? 'small ' : ''}${b.target ? 'target ' : ''}${i === lit || b.on ? 'lit' : ''}`}>{b.label}</li>
      ))}
    </ol>
  )
}

export function words(r: Result | null, tap = false): [string, string] {
  if (!r) return ['', '']
  if (r.kind === 'miss') return ['Saltato', tap ? 'nessun tocco su quel battito' : 'non ho sentito il colpo']
  if (r.kind === 'extra') return ['Di troppo', 'colpo dove non serviva']
  if (r.probe !== undefined) return ['Ti ascolto', `cerco il tuo punto: ${r.probe} di ${PROBES}`]
  const d = r.off ?? r.delta!
  const ms = Math.abs(d)
  const own = r.off !== undefined
  if (r.kind === 'ok') return ['A tempo', ms < 5 ? 'preciso' : `${ms} ms ${d < 0 ? 'prima' : 'dopo'}${own ? ` ${d < 0 ? 'del' : 'il'} tuo solito` : ''}`]
  return [r.kind === 'early' ? 'Anticipi' : 'Ritardi', `di ${ms} ms${own ? ' rispetto al tuo solito' : ''}`]
}

/** Dove batte di solito, quando si giudica la costanza. */
export const pointText = (p: number) =>
  Math.abs(p) >= MAX_POINT ? `Batti ${MAX_POINT} ms o più ${p < 0 ? 'prima' : 'dopo'} del click: è tanto, prova a ricalibrare.`
  : p === 0 ? 'Il tuo punto: proprio sul click.'
  : `Il tuo punto: ${signed(p)} ${p < 0 ? 'del' : 'il'} click.`

const RANGE = 160

/** Il righello: a sinistra l'anticipo, a destra il ritardo, al centro il click. `center` sposta la zona buona; null = non c'è ancora. */
export function Ruler({ hits, tolerance, center = 0 }: { hits: { id: number; r: Result }[]; tolerance: number; center?: number | null }) {
  const x = (ms: number) => 50 + (Math.max(-RANGE, Math.min(RANGE, ms)) / RANGE) * 48
  return (
    <div className="ruler" aria-hidden="true">
      <div className="track">
        {center !== null && <i className="zone" style={{ left: `${x(center - tolerance)}%`, right: `${100 - x(center + tolerance)}%` }} />}
        <i className="zero" />
        {hits.map(({ id, r }, i) => (
          <i key={id} className={`dot ${r.kind}${i === hits.length - 1 ? ' last' : ''}`} style={{ left: `${x(r.delta!)}%`, opacity: 0.25 + (0.75 * (i + 1)) / hits.length }} />
        ))}
      </div>
      <div className="ends"><span>prima</span><span>±{tolerance} ms</span><span>dopo</span></div>
    </div>
  )
}

const SHOWN = 40

/** Una barra per ogni serie positiva, in ordine; quella in corso è l'ultima. */
export function Streaks({ streaks, live, record, unit = ['colpo', 'colpi'] }: { streaks: number[]; live: boolean; record: number; unit?: [string, string] }) {
  const [tip, setTip] = useState<number | null>(null)
  const from = Math.max(0, streaks.length - SHOWN)
  const shown = streaks.slice(from)
  const top = Math.max(record, ...shown, 4)
  const say = (i: number) => `${shown[i]} ${unit[shown[i] === 1 ? 0 : 1]}, serie ${from + i + 1}${live && i === shown.length - 1 ? ' (in corso)' : ''}`
  if (!shown.length) return <p className="empty">Qui comparirà una barra per ogni serie di {unit[1]} giusti di fila. Più è alta, più hai tenuto il tempo.</p>
  return (
    <figure className="streaks">
      <div className="plot" onPointerLeave={() => setTip(null)}>
        {record > 0 && <div className="record" style={{ bottom: `${(record / top) * 100}%` }}><span>Record {record}</span></div>}
        <div className="bars">
          {shown.map((n, i) => (
            <button key={from + i} className={live && i === shown.length - 1 ? 'now' : ''} aria-label={say(i)}
              onPointerEnter={() => setTip(i)} onFocus={() => setTip(i)} onBlur={() => setTip(null)}>
              <i style={{ height: `${(n / top) * 100}%` }} />
            </button>
          ))}
        </div>
      </div>
      <figcaption>{tip !== null && shown[tip] ? say(tip) : from ? `Ultime ${SHOWN} serie di ${streaks.length}` : `${streaks.length} serie in questa prova`}</figcaption>
    </figure>
  )
}

/** Livello del microfono con la soglia oltre la quale un suono conta. */
export function Meter({ refEl, mark }: { refEl: React.RefObject<HTMLElement | null>; mark: number }) {
  return <div className="meter" aria-hidden="true"><i ref={refEl} /><b style={{ left: `${meterPos(mark)}%` }} /></div>
}
export const meterPos = (v: number) => Math.max(0, Math.min(100, ((20 * Math.log10(Math.max(v, 1e-5)) + 70) / 70) * 100))
