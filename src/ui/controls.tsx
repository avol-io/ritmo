import { useId, useRef, type ReactNode } from 'react'
import { patch, settings } from '../store'
import { Icon } from './icons'

export function Choice<T extends string | number>(p: {
  label: string; value: T; options: { v: T; name: string }[]; onChange: (v: T) => void; disabled?: boolean; note?: ReactNode
}) {
  const id = useId()
  return (
    <fieldset className="choice" disabled={p.disabled}>
      <legend>{p.label}</legend>
      <div>
        {p.options.map((o) => (
          <label key={o.v}>
            <input type="radio" name={id} checked={o.v === p.value} onChange={() => p.onChange(o.v)} />
            <span>{o.name}</span>
          </label>
        ))}
      </div>
      {p.note && <small>{p.note}</small>}
    </fieldset>
  )
}

export function Slider(p: {
  label: string; value: number; min: number; max: number; step?: number; show: string; onChange: (v: number) => void; disabled?: boolean; note?: ReactNode
}) {
  const id = useId()
  return (
    <div className="slider">
      <label htmlFor={id}>{p.label}</label>
      <output htmlFor={id}>{p.show}</output>
      <input id={id} type="range" min={p.min} max={p.max} step={p.step ?? 1} value={p.value} disabled={p.disabled}
        aria-valuetext={p.show} onChange={(e) => p.onChange(+e.target.value)} />
      {p.note && <small>{p.note}</small>}
    </div>
  )
}

export const clampBpm = (v: number) => Math.min(300, Math.max(30, Math.round(v)))

export function Tempo({ disabled }: { disabled?: boolean }) {
  const { bpm } = settings.use()
  const taps = useRef<number[]>([])
  const set = (v: number) => patch({ bpm: clampBpm(v) })
  const tap = (now: number) => {
    const last = taps.current.at(-1)
    if (last && now - last > 2000) taps.current = []
    taps.current = [...taps.current, now].slice(-8)
    const t = taps.current
    if (t.length > 2) set(60000 / ((t[t.length - 1] - t[0]) / (t.length - 1)))
  }
  return (
    <div className="tempo">
      <button className="round" disabled={disabled} onClick={() => set(bpm - 1)} aria-label="Un battito in meno"><Icon name="meno" /></button>
      <Slider label="Velocità" value={bpm} min={30} max={300} show={`${bpm} BPM`} onChange={set} disabled={disabled} />
      <button className="round" disabled={disabled} onClick={() => set(bpm + 1)} aria-label="Un battito in più"><Icon name="piu" /></button>
      <button className="ghost" disabled={disabled} onPointerDown={(e) => tap(e.timeStamp)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.repeat) tap(e.timeStamp) }}>Batti il tempo</button>
    </div>
  )
}

export const Swing = ({ disabled }: { disabled?: boolean }) => {
  const { swing } = settings.use()
  return (
    <Choice label="Levare" value={swing} disabled={disabled} onChange={(v) => patch({ swing: v })}
      options={[{ v: 0.5, name: 'Dritto' }, { v: 0.6, name: 'Swing leggero' }, { v: 0.667, name: 'Swing' }]} />
  )
}
