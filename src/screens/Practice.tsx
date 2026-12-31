import { useRef, useState } from 'react'
import { Cues, Transport, audio, play, wake } from '../audio/engine'
import { latencyOf, fromDb, openInput, type Listener } from '../audio/input'
import { Feedback, type Voice } from '../logic/feedback'
import { Judge, PROBES, advance, allStreaks, emptyScore, type Result } from '../logic/judge'
import { EXERCISES, exerciseById, isSilent, minGap, slots } from '../logic/patterns'
import { best, type Session } from '../logic/stats'
import { patch, gateOf, outputOf, saveSession, sessions, settings, toleranceOf } from '../store'
import { Choice, Swing, Tempo } from '../ui/controls'
import { useFrame, useRunning } from '../ui/hooks'
import { CalibrationNudge, InputSettings } from '../ui/InputSettings'
import { SoundNudge } from '../ui/SoundSettings'
import { Bulbs, Meter, Ruler, Streaks, meterPos, pointText, words, type Bulb } from '../ui/stage'

const COUNT_IN = 4

interface Cue { phase: 'count' | 'on'; pos: number; silent: boolean }
interface Run { tr: Transport; input: Listener; judge: Judge; cues: Cues<Cue>; timer: number; session: Session }

export function Practice() {
  const s = settings.use()
  const history = sessions.use()
  const ex = exerciseById(s.exercise)
  const ghost = s.ghost[ex.id] ?? 0
  const run = useRef<Run>(undefined)
  const busy = useRef(false)
  const stage = useRef<HTMLElement>(null)
  const meter = useRef<HTMLElement>(null)
  const [on, setOn] = useState(false)
  const [error, setError] = useState('')
  const [cue, setCue] = useState<Cue | null>(null)
  const [score, setScore] = useState(emptyScore)
  const [last, setLast] = useState<{ id: number; r: Result } | null>(null)
  const [recent, setRecent] = useState<{ id: number; r: Result }[]>([])
  const [point, setPoint] = useState<number | null>(null)
  const live = useRef({ score: emptyScore, id: 0 })

  const reset = () => {
    live.current.score = emptyScore
    setScore(emptyScore)
    setLast(null)
    setRecent([])
    setPoint(null)
  }

  const stop = () => {
    const r = run.current
    if (!r) return
    run.current = undefined
    r.tr.stop()
    r.input.close()
    clearInterval(r.timer)
    saveSession({ ...r.session, streaks: allStreaks(live.current.score) })
    setOn(false)
    setCue(null)
  }

  const start = async () => {
    if (run.current || busy.current) return
    busy.current = true
    setError('')
    try {
      await wake(s.input === 'tocco' ? 'playback' : 'play-and-record')
      const list = slots(ex.hits, ex.cycle, s.swing)
      const beat = 60 / s.bpm
      const judge = new Judge({ tolerance: toleranceOf(s), ignoreExtras: s.input === 'voce', steady: s.steady })
      const cues = new Cues<Cue>()
      const session: Session = {
        at: Date.now(), exercise: ex.id, input: s.input, bpm: s.bpm, tolerance: toleranceOf(s), steady: s.steady,
        heard: [], silent: [], ok: 0, total: 0, streaks: [],
      }
      const feedback = s.feedback ? new Feedback(beat) : null
      let begins = Infinity
      const record = (r: Result) => {
        feedback?.note(r.kind, audio().currentTime)
        const scored = r.probe === undefined
        if (scored) session.total++
        if (scored && r.kind === 'ok') session.ok++
        if (r.delta !== null) (r.silent ? session.silent : session.heard).push(r.delta)
        if (scored) live.current.score = advance(live.current.score, r.kind === 'ok')
        setPoint(judge.point)
        const item = { id: ++live.current.id, r }
        setScore(live.current.score)
        setLast(item)
        if (r.delta !== null) setRecent((x) => [...x, item].slice(-10))
      }
      reset()

      const input = await openInput(s, stage.current!, minGap(list, ex.cycle) * beat, (t) => {
        // Prima dell'attacco si può battere a vuoto senza conseguenze.
        if (t < begins - list[0].before * beat) return
        judge.take(t).forEach(record)
      })
      const dark = s.input !== 'tocco' && outputOf(s) === 'altoparlante'
      const tr = new Transport(() => s.bpm, (i, t, dur, out) => {
        const n = i - COUNT_IN
        const volume = settings.get().volume
        if (n < 0) {
          play(out, t, 'beat', volume, dark)
          cues.push(t, { phase: 'count', pos: 4 + i, silent: false })
          return
        }
        const pos = n % ex.cycle
        if (!n) begins = t + (list[0].at % 1) * dur
        const silent = isSilent(n, ex.cycle, ghost)
        if (!silent && (s.clicks === 'tutti' || pos % 2)) {
          const mute = !settings.get().sounds.ok.volume
          if (feedback) {
            // Qui l'accento è solo più forte: più acuto si confonderebbe con "in anticipo".
            const level = volume * (pos ? 0.8 : 1)
            let cancel = () => {}
            feedback.click(t, audio().currentTime, (v: Voice) => {
              cancel()
              cancel = v !== 'ok' ? play(out, t, v, volume, dark) : mute ? () => {} : play(out, t, 'beat', level, dark)
            })
          } else if (!mute) play(out, t, pos ? 'beat' : 'accent', volume, dark)
        }
        cues.push(t, { phase: 'on', pos, silent })
        for (const x of list) {
          if (Math.floor(x.pos) !== pos) continue
          const time = t + (x.at - pos) * dur
          judge.expect({ time, before: x.before * dur, after: x.after * dur, silent })
          if (x.pos % 1) cues.push(time, { phase: 'on', pos: x.pos, silent })
        }
      }, 0.7) // i bersagli devono esistere prima di un colpo in anticipo
      const lag = s.input === 'tocco' ? 0 : latencyOf(s)
      const timer = window.setInterval(() => judge.sweep(audio().currentTime - lag - 0.2).forEach(record), 40)
      run.current = { tr, input, judge, cues, timer, session }
      setOn(true)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      busy.current = false
    }
  }

  useRunning(on, stop)
  useFrame(on, () => {
    const r = run.current
    if (!r) return
    const c = r.cues.take()
    if (c) setCue(c)
    if (meter.current) meter.current.style.width = `${meterPos(r.input.level())}%`
  })

  const past = history.filter((x) => x.exercise === ex.id && !!x.steady === s.steady)
  const mine = allStreaks(score)
  const streaks = on || mine.length ? mine : past.at(-1)?.streaks ?? []
  const record = Math.max(best(past.flatMap((x) => x.streaks)), best(mine))
  const [word, detail] = words(last?.r ?? null, s.input === 'tocco')

  const bulbs: (Bulb & { pos: number })[] = []
  for (let b = 0; b < ex.cycle; b++) {
    bulbs.push({ pos: b, label: `${b + 1}`, target: ex.hits.includes(b) })
    if (ex.hits.includes(b + 0.5)) bulbs.push({ pos: b + 0.5, label: 'e', small: true, target: true })
  }
  const counting = cue?.phase === 'count'
  const hush = !!cue?.silent
  const choose = (id: string) => {
    stop()
    patch({ exercise: id })
    reset()
  }

  return (
    <>
      <nav className="chips" aria-label="Esercizio">
        {EXERCISES.map((e) => <button key={e.id} aria-pressed={e.id === ex.id} onClick={() => choose(e.id)}>{e.name}</button>)}
      </nav>
      <section className={`stage${s.input === 'tocco' && on ? ' tappable' : ''}`} ref={stage}>
        <h1 className="hint">{ex.hint}</h1>
        <Bulbs items={bulbs} lit={cue && !counting && !hush ? bulbs.findIndex((b) => b.pos === cue.pos) : -1} dim={hush} />
        <div className="readout">
          <div className={`verdict ${last && !counting ? last.r.kind : ''}`}>
            {counting ? <><b>{cue.pos + 1}</b><span>preparati</span></>
              : last ? <><b key={last.id}>{word}</b><span>{hush ? 'silenzio: continua tu' : detail}</span></>
              : on ? <><b>Vai</b><span>{hush ? 'silenzio: continua tu' : 'ti ascolto'}</span></>
              : <><b>Pronti?</b><span>{s.bpm} BPM</span></>}
          </div>
          <div className="count"><b>{score.current}</b><span>di fila</span></div>
        </div>
        <Ruler hits={recent} tolerance={toleranceOf(s)} center={s.steady ? point : 0} />
        {s.steady && point !== null && <p className="aside">{pointText(point)}</p>}
        {on && s.input !== 'tocco' && <Meter refEl={meter} mark={fromDb(gateOf(s))} />}
        <button className="go" onClick={on ? stop : start}>{on ? 'Ferma' : 'Inizia'}</button>
        {error && <p className="error" role="alert">{error}</p>}
      </section>
      <CalibrationNudge />
      <SoundNudge />
      <section className="panel">
        <h2>Le tue serie</h2>
        <Streaks streaks={streaks} live={on && score.current > 0} record={record} />
        <h2>Regola l'esercizio</h2>
        <Tempo disabled={on} />
        <div className="grid">
          <Choice label="Battute mute" value={ghost} disabled={on} onChange={(v) => patch({ ghost: { ...s.ghost, [ex.id]: v } })}
            options={[...(ex.id === 'fantasma' ? [] : [{ v: 0, name: 'Mai' }]), { v: 1, name: '1 sì, 1 no' }, { v: 2, name: '2 e 2' }, { v: 4, name: '4 e 4' }]} />
          <Choice label="Il click suona" value={s.clicks} disabled={on} onChange={(clicks) => patch({ clicks })}
            options={[{ v: 'tutti', name: 'Ogni battito' }, { v: 'backbeat', name: 'Solo 2 e 4' }]} />
          <Choice label="Feedback con click" value={s.feedback ? 1 : 0} disabled={on} onChange={(v) => patch({ feedback: !!v })}
            options={[{ v: 0, name: 'Spento' }, { v: 1, name: 'Acceso' }]}
            note={s.feedback ? <>Il click dopo il tuo colpo ti dice com'è andato: normale se eri a tempo, un altro suono se eri in anticipo, in ritardo o hai saltato. <a href="#impostazioni">Scegli i suoni</a></> : 'Per esercitarti a occhi chiusi: il click cambia suono quando sbagli.'} />
          <Choice label="Conta la costanza" value={s.steady ? 1 : 0} disabled={on} onChange={(v) => { patch({ steady: !!v }); reset() }}
            options={[{ v: 0, name: 'Spento' }, { v: 1, name: 'Acceso' }]}
            note={s.steady ? `I primi ${PROBES} colpi trovano il tuo punto e non fanno punteggio. Poi conta quanto resti vicino a quel punto, anche se è prima o dopo il click.` : 'Per chi batte sempre un po\' prima o un po\' dopo: conta se sei regolare, non se sei sul click.'} />
          {ex.hits.some((h) => h % 1) && <Swing disabled={on} />}
          <InputSettings disabled={on} />
        </div>
      </section>
    </>
  )
}
