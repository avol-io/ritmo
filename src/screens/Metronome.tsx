import { useEffect, useRef, useState } from 'react'
import { Cues, Transport, play, wake } from '../audio/engine'
import { patch, settings, type Accent, type Sub } from '../store'
import { Choice, Slider, Swing, Tempo } from '../ui/controls'
import { useFrame, useRunning } from '../ui/hooks'

const NAMES = ['muto', 'normale', 'forte']
const SPEEDS = [{ bpm: 100, name: 'Blues' }, { bpm: 125, name: 'Lindy lento' }, { bpm: 150, name: 'Lindy medio' }, { bpm: 185, name: 'Lindy veloce' }]

export function Metronome() {
  const s = settings.use()
  const [on, setOn] = useState(false)
  const [lit, setLit] = useState(-1)
  const tr = useRef<Transport>(undefined)
  const cues = useRef(new Cues<number>())

  const stop = () => {
    tr.current?.stop()
    tr.current = undefined
    setOn(false)
    setLit(-1)
  }
  const start = async () => {
    await wake('playback')
    if (tr.current) return
    cues.current = new Cues()
    tr.current = new Transport(() => settings.get().bpm, (i, t, dur, out) => {
      const { accents, sub, swing, volume } = settings.get()
      const beat = i % accents.length
      const a = accents[beat]
      if (a) play(out, t, a === 2 ? 'accent' : 'beat', volume)
      const subs = sub === 'ottavi' ? [swing] : sub === 'terzine' ? [1 / 3, 2 / 3] : sub === 'sedicesimi' ? [0.25, 0.5, 0.75] : []
      subs.forEach((x) => play(out, t + x * dur, 'sub', volume))
      cues.current.push(t, beat)
    })
    setOn(true)
  }
  useRunning(on, stop)
  useFrame(on, () => {
    const b = cues.current.take()
    if (b !== undefined) setLit(b)
  })
  const toggle = useRef(() => {})
  toggle.current = on ? stop : start
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || (e.target as Element).closest('button,input')) return
      e.preventDefault()
      if (!e.repeat) toggle.current()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])

  const cycle = (i: number) => patch({ accents: s.accents.map((a, k) => (k === i ? (((a + 2) % 3) as Accent) : a)) })
  const resize = (n: number) => patch({ accents: Array.from({ length: n }, (_, i) => s.accents[i] ?? 1) })

  return (
    <>
      <section className="stage">
        <h1 className="sr">Metronomo</h1>
        <ol className="bulbs keys">
          {s.accents.map((a, i) => (
            <li key={i}>
              <button className={`a${a}${i === lit ? ' lit' : ''}`} onClick={() => cycle(i)} aria-label={`Battito ${i + 1}: ${NAMES[a]}. Tocca per cambiare`}>{i + 1}</button>
            </li>
          ))}
        </ol>
        <p className="huge">{s.bpm}<small>BPM</small></p>
        <button className="go" onClick={on ? stop : start}>{on ? 'Ferma' : 'Avvia'}</button>
        <p className="aside">Tocca una lampadina per renderla forte, normale o muta.</p>
      </section>
      <section className="panel">
        <Tempo />
        <div className="presets">
          {SPEEDS.map((p) => <button key={p.bpm} className="ghost" onClick={() => patch({ bpm: p.bpm })}>{p.name} {p.bpm}</button>)}
          <button className="ghost" onClick={() => patch({ accents: [1, 2, 1, 2] })}>Accento su 2 e 4</button>
        </div>
        <div className="grid">
          <Choice label="Battiti per giro" value={s.accents.length} onChange={resize} options={[2, 3, 4, 6, 8].map((v) => ({ v, name: `${v}` }))} />
          <Choice<Sub> label="Suddivisione" value={s.sub} onChange={(sub) => patch({ sub })}
            options={[{ v: 'no', name: 'Nessuna' }, { v: 'ottavi', name: 'Ottavi' }, { v: 'terzine', name: 'Terzine' }, { v: 'sedicesimi', name: 'Sedicesimi' }]} />
          <Swing disabled={s.sub !== 'ottavi'} />
          <Slider label="Volume" value={s.volume} min={0} max={1} step={0.05} show={`${Math.round(s.volume * 100)}%`} onChange={(volume) => patch({ volume })} />
        </div>
      </section>
    </>
  )
}
