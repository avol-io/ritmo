import { useRef, useState } from 'react'
import { Cues, Transport, audio, play, wake } from '../audio/engine'
import { latencyOf, fromDb, openInput, type Listener } from '../audio/input'
import { LEVELS, pick, type Rhythm } from '../logic/echo'
import { Judge, advance, allStreaks, emptyScore, type Result } from '../logic/judge'
import { minGap, slots } from '../logic/patterns'
import { best, type Session } from '../logic/stats'
import { patch, gateOf, outputOf, saveSession, sessions, settings, toleranceOf } from '../store'
import { Choice, Swing, Tempo } from '../ui/controls'
import { useFrame, useRunning } from '../ui/hooks'
import { Icon } from '../ui/icons'
import { CalibrationNudge, InputSettings } from '../ui/InputSettings'
import { Bulbs, Meter, Streaks, meterPos, words } from '../ui/stage'

type Phase = 'count' | 'listen' | 'repeat' | 'check'
interface Cue { phase: Phase; pos: number; rhythm: Rhythm | null }
interface Outcome { ok: boolean; worst: Result | null; marks: Record<number, Result>; extras: number }
interface Run { tr: Transport; input: Listener; cues: Cues<Cue>; timer: number; session: Session }
interface Phrase { judge: Judge; from: number; to: number; results: Result[]; total: number }

const TITLES: Record<Phase, string> = { count: 'Preparati', listen: 'Ascolta', repeat: 'Tocca a te', check: '' }

export function Echo() {
  const s = settings.use()
  const history = sessions.use()
  const run = useRef<Run>(undefined)
  const busy = useRef(false)
  const stage = useRef<HTMLElement>(null)
  const meter = useRef<HTMLElement>(null)
  const live = useRef(emptyScore)
  const [on, setOn] = useState(false)
  const [error, setError] = useState('')
  const [cue, setCue] = useState<Cue | null>(null)
  const [score, setScore] = useState(emptyScore)
  const [out, setOut] = useState<Outcome | null>(null)

  const stop = () => {
    const r = run.current
    if (!r) return
    run.current = undefined
    r.tr.stop()
    r.input.close()
    clearInterval(r.timer)
    saveSession({ ...r.session, streaks: allStreaks(live.current) })
    setOn(false)
    setCue(null)
  }

  const start = async () => {
    if (run.current || busy.current) return
    busy.current = true
    setError('')
    try {
      await wake(s.input === 'tocco' ? 'playback' : 'play-and-record')
      const beat = 60 / s.bpm
      const tolerance = toleranceOf(s)
      const cues = new Cues<Cue>()
      const session: Session = { at: Date.now(), exercise: 'eco', input: s.input, bpm: s.bpm, tolerance, heard: [], silent: [], ok: 0, total: 0, streaks: [] }
      let rhythm: Rhythm | null = null
      let again = false
      let phrase: Phrase | null = null
      live.current = emptyScore
      setScore(emptyScore)
      setOut(null)

      const gap = Math.min(...LEVELS[s.echoLevel].rhythms.map((r) => minGap(slots(r.hits, 4, s.swing), 4))) * beat
      const input = await openInput(s, stage.current!, gap, (t) => {
        if (!phrase || t < phrase.from || t > phrase.to) return
        phrase.results.push(...phrase.judge.take(t))
      })
      const lag = s.input === 'tocco' ? 0 : latencyOf(s)
      const dark = s.input !== 'tocco' && outputOf(s) === 'altoparlante'

      const evaluate = (p: Phrase) => {
        const all = p.results
        const ok = all.length === p.total && all.every((r) => r.kind === 'ok')
        const rank = (r: Result) => (r.kind === 'miss' ? 900 : r.kind === 'extra' ? 800 : Math.abs(r.delta!))
        const worst = all.filter((r) => r.kind !== 'ok').sort((a, b) => rank(b) - rank(a))[0] ?? null
        const marks: Record<number, Result> = {}
        all.forEach((r) => { if (r.tag !== undefined) marks[r.tag] = r })
        session.total += all.length
        session.ok += all.filter((r) => r.kind === 'ok').length
        session.heard.push(...all.flatMap((r) => (r.delta === null ? [] : [r.delta])))
        again = !ok
        live.current = advance(live.current, ok)
        setScore(live.current)
        setOut({ ok, worst, marks, extras: all.filter((r) => r.kind === 'extra').length })
      }

      const tr = new Transport(() => s.bpm, (i, t, dur, dest) => {
        const n = i - 4
        const volume = settings.get().volume
        const beatPos = ((n % 4) + 4) % 4
        const phase: Phase = n < 0 ? 'count' : (['listen', 'repeat', 'check'] as const)[Math.floor(n / 4) % 3]
        play(dest, t, 'sub', phase === 'count' ? volume * 2 : volume, dark)
        if (phase === 'listen' && !beatPos) rhythm = again && rhythm ? rhythm : pick(settings.get().echoLevel, rhythm)
        cues.push(t, { phase, pos: beatPos, rhythm })
        if (!rhythm || phase === 'count' || phase === 'check') return
        const list = slots(rhythm.hits, 4, s.swing)
        if (phase === 'repeat' && !beatPos) {
          phrase = { judge: new Judge({ tolerance, ignoreExtras: s.input === 'voce' }), from: t - dur * 0.45, to: t + dur * 4.3, results: [], total: list.length }
        }
        for (const x of list) {
          if (Math.floor(x.pos) !== beatPos) continue
          const time = t + (x.at - beatPos) * dur
          if (phase === 'listen') play(dest, time, 'eco', volume, dark)
          else phrase!.judge.expect({ time, before: x.before * dur, after: x.after * dur, tag: x.pos })
          if (x.pos % 1) cues.push(time, { phase, pos: x.pos, rhythm })
        }
      }, 0.5)
      const timer = window.setInterval(() => {
        const p = phrase
        const now = audio().currentTime - lag - 0.2
        if (!p || now < p.to) return
        phrase = null
        p.results.push(...p.judge.sweep(Infinity))
        evaluate(p)
      }, 30)
      run.current = { tr, input, cues, timer, session }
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
    if (c) {
      if (c.phase === 'repeat' && cue?.phase === 'listen') setOut(null)
      setCue(c)
    }
    if (meter.current) meter.current.style.width = `${meterPos(r.input.level())}%`
  })

  const past = history.filter((x) => x.exercise === 'eco')
  const mine = allStreaks(score)
  const phase = cue?.phase
  const reveal = !!cue?.rhythm && (s.echoShow || phase === 'check')
  const showOut = out && phase === 'check'
  const slotsUi = Array.from({ length: 8 }, (_, i) => ({ pos: i / 2, label: i % 2 ? 'e' : `${i / 2 + 1}`, small: !!(i % 2), target: reveal && cue!.rhythm!.hits.includes(i / 2) }))
  const [word, detail] = words(out?.worst ?? null, s.input === 'tocco')

  return (
    <>
      <nav className="chips" aria-label="Livello">
        {LEVELS.map((l, i) => <button key={l.name} aria-pressed={i === s.echoLevel} onClick={() => { stop(); patch({ echoLevel: i }) }}>{l.name}</button>)}
      </nav>
      <section className={`stage${s.input === 'tocco' && on ? ' tappable' : ''}`} ref={stage}>
        <h1 className="hint">Senti una battuta di ritmo, poi rifalla uguale. Se sbagli, la riascolti.</h1>
        <Bulbs items={slotsUi} lit={cue && phase !== 'count' && phase !== 'check' ? slotsUi.findIndex((b) => b.pos === cue.pos) : -1} />
        <div className="marks" aria-hidden="true">
          {slotsUi.map((b) => {
            const m = showOut ? out.marks[b.pos] : undefined
            return <span key={b.pos} className={`${m?.kind ?? ''}${b.small ? ' small' : ''}`}>{m && <Icon name={m.delta === null ? 'saltato' : m.kind === 'ok' ? 'giusto' : m.delta < 0 ? 'prima' : 'dopo'} />}</span>
          })}
        </div>
        <div className="readout">
          <div className={`verdict ${showOut ? (out.ok ? 'ok' : out.worst?.kind ?? '') : ''}`}>
            {phase === 'check' ? (out
              ? <><b>{out.ok ? 'Giusto' : word}</b><span>{out.ok ? cue?.rhythm?.name ?? 'ne arriva uno nuovo' : `${detail}, riascoltalo`}</span></>
              : <><b>…</b><span>controllo</span></>)
              : phase ? <><b>{TITLES[phase]}</b><span>{phase === 'count' ? cue!.pos + 1 : phase === 'listen' ? 'non battere ancora' : 'rifai il ritmo'}</span></>
              : <><b>Pronti?</b><span>{s.bpm} BPM</span></>}
          </div>
          <div className="count"><b>{score.current}</b><span>ritmi di fila</span></div>
        </div>
        {on && s.input !== 'tocco' && <Meter refEl={meter} mark={fromDb(gateOf(s))} />}
        <button className="go" onClick={on ? stop : start}>{on ? 'Ferma' : 'Inizia'}</button>
        {error && <p className="error" role="alert">{error}</p>}
      </section>
      <CalibrationNudge />
      <section className="panel">
        <h2>Le tue serie</h2>
        <Streaks unit={['ritmo', 'ritmi']} streaks={on || mine.length ? mine : past.at(-1)?.streaks ?? []} live={on && score.current > 0}
          record={Math.max(best(past.flatMap((x) => x.streaks)), best(mine))} />
        <h2>Regola l'esercizio</h2>
        <Tempo disabled={on} />
        <div className="grid">
          <Choice label="Il ritmo sulle lampadine" value={s.echoShow ? 1 : 0} onChange={(v) => patch({ echoShow: !!v })}
            options={[{ v: 0, name: 'Solo alla fine' }, { v: 1, name: 'Sempre' }]} />
          {s.echoLevel > 0 && <Swing disabled={on} />}
          <InputSettings disabled={on} />
        </div>
      </section>
    </>
  )
}
