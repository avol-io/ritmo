import { useEffect, useRef, useState } from 'react'
import { Cues, Transport, audio, outputLag, play, wake, type Sound } from '../audio/engine'
import { fromDb, latencyOf, openMic, toDb, type Mic } from '../audio/input'
import type { Onset } from '../audio/detector'
import { disturbing, levelsOf, measureDelay, pickGate, FLOOR, type Block } from '../logic/calibration'
import { VOICE_NAMES } from '../logic/sounds'
import { median, spread } from '../logic/stats'
import { calOf, gateOf, outputOf, patch, patchCal, settings } from '../store'
import { Choice, Slider } from '../ui/controls'
import { useFrame, useRunning } from '../ui/hooks'
import { Sensitivity } from '../ui/InputSettings'
import { Bulbs, Meter, meterPos } from '../ui/stage'

type Task = 'guidata' | 'livelli' | 'mani' | 'prova'
interface Run { mic?: Mic; tr?: Transport; cues?: Cues<number>; cancel: () => void; cancelled: Promise<never> }
interface Step { title: string; text: string; lit?: number; of?: number; next?: () => void }

const HITS = 4
// Tutti i suoni che il microfono può sentire durante gli esercizi.
const NAMES: Partial<Record<Sound, string>> = {
  accent: VOICE_NAMES.ok, beat: VOICE_NAMES.ok, eco: 'Eco', early: VOICE_NAMES.early, late: VOICE_NAMES.late, weak: VOICE_NAMES.weak,
}
const quiet = (): Sound[] => {
  const { sounds } = settings.get()
  const once: Sound[] = ['accent', 'eco', ...(['early', 'late', 'weak'] as const).filter((v) => sounds[v].volume)]
  // Al secondo giro l'ordine è inverso: una coda lunga non finisce sempre in conto allo stesso vicino.
  return [...once, ...[...once].reverse()]
}
class Failed extends Error {}
class Cancelled extends Error {}

export function Calibrate() {
  const s = settings.use()
  const [task, setTask] = useState<Task | null>(null)
  const [step, setStep] = useState<Step | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [gate, setGate] = useState(0)
  const [lit, setLit] = useState(-1)
  const run = useRef<Run>(undefined)
  const meter = useRef<HTMLElement>(null)
  const voice = s.input === 'voce'
  const speaker = outputOf(s) === 'altoparlante'

  const list = () => navigator.mediaDevices?.enumerateDevices().then((d) => setDevices(d.filter((x) => x.kind === 'audioinput' && x.deviceId && x.label)), () => {})
  useEffect(() => { list() }, [])

  const stop = () => {
    const r = run.current
    if (!r) return
    run.current = undefined
    r.cancel()
    r.tr?.stop()
    r.mic?.close()
    setTask(null)
    setStep(null)
    setLit(-1)
  }

  const start = async (t: Task) => {
    if (run.current) return stop()
    let cancel = () => {}
    const cancelled = new Promise<never>((_, no) => { cancel = () => no(new Cancelled()) })
    cancelled.catch(() => {})
    const r: Run = { cancel, cancelled }
    run.current = r
    setTask(t)
    setMsg(null)

    const until = <T,>(p: Promise<T>) => Promise.race([p, cancelled])
    const wait = (sec: number) => until(new Promise<void>((ok) => setTimeout(ok, sec * 1000)))
    const blocks: Block[] = []
    let recording = false
    let onHit: (o: Onset) => void = () => {}
    /** Suona una fila di click e restituisce i loro istanti, a cose fatte. */
    const sequence = async (n: number, gap: number, tail: number, sound: (i: number) => Sound, volume: number, dark: boolean, each?: (i: number) => void) => {
      const times: number[] = []
      r.tr = new Transport(() => 60 / gap, (i, at, _d, out) => {
        if (i >= n) return
        play(out, at, sound(i), volume, dark)
        times.push(at)
      })
      for (let i = 0; i < n; i++) {
        await wait(i ? gap : gap + 0.15)
        each?.(i)
      }
      await wait(tail)
      r.tr.stop()
      return times
    }

    try {
      await wake('play-and-record')
      const mic = await openMic({
        mode: voice ? 'voce' : 'mani', threshold: fromDb(gateOf(s)), device: s.device, speaker, refractory: voice ? 0.3 : 0.15,
        onRaw: (b, at) => { if (recording) blocks.push({ t: at, b }) },
      }, (o) => onHit(o))
      if (run.current !== r) return mic.close()
      r.mic = mic
      list()
      const detect = (v: number) => { mic.detector.opts.threshold = v; setGate(v) }
      detect(fromDb(gateOf(s)))

      const delay = async () => {
        setStep({ title: 'Misuro il ritardo', text: speaker ? 'Resta in silenzio: suono 8 click e li riascolto.' : 'Tieni una cuffia attaccata al microfono: suono 8 click e li riascolto.' })
        mic.filter(false)
        await wait(0.4)
        recording = true
        const clicks = await sequence(8, 0.5, 0.5, () => 'prova', 1, false)
        recording = false
        const d = measureDelay(blocks, audio().sampleRate, clicks)
        mic.filter(speaker)
        if (d === null) throw new Failed(speaker
          ? 'Non riconosco i miei click. Alza un po\' il volume, togli il silenzioso, controlla che nulla copra il microfono e riprova.'
          : 'Non riconosco i miei click. Avvicina di più la cuffia al microfono e riprova. Se non usi le cuffie, scegli "Altoparlante" qui sopra.')
        const latency = Math.round(d * 1000)
        patchCal({ latency })
        return latency
      }

      const levels = async () => {
        if (!speaker) await until(new Promise<void>((next) => setStep({ title: 'Mettiti le cuffie', text: 'Indossale come farai negli esercizi, poi continua.', next })))
        setStep({ title: 'Ora stai fermo', text: 'Suono il click e i suoni di correzione: non battere, così imparo a ignorarli.' })
        await wait(1)
        mic.detector.takePeak()
        const tested = settings.get().sounds
        const list = quiet()
        const plays: { name: string; peak: number }[] = []
        await sequence(list.length, 0.6, 0.1, (i) => list[i], s.volume, speaker, (i) => plays.push({ name: NAMES[list[i]]!, peak: mic.detector.takePeak() }))
        const levels = levelsOf(plays)
        const bleed = levels[0].level
        detect(Math.max(bleed * 1.8, 0.002))
        const got: number[] = []
        const show = () => setStep({
          title: voice ? 'Conta fino a quattro' : `Batti le mani ${HITS} volte`,
          text: voice ? 'A voce normale, un numero al secondo.' : 'Con calma, alla distanza e con la forza che userai negli esercizi.',
          lit: got.length, of: HITS,
        })
        show()
        await Promise.race([
          until(new Promise<void>((ok) => { onHit = (o) => { got.push(o.peak); show(); if (got.length === HITS) ok() } })),
          wait(10),
        ])
        onHit = () => {}
        const g = got.length === HITS ? pickGate(bleed, got) : null
        const weakest = Math.min(...got)
        const fix = 'Nelle impostazioni abbassane il volume o l\'acutezza, oppure cambia tipo.'
        if (g === null) throw new Failed(
          (got.length < HITS ? `Ho sentito ${got.length} ${voice ? 'numeri' : 'colpi'} su ${HITS}. ` : '')
          + `Al microfono i miei suoni arrivano forti quasi quanto ${voice ? 'la tua voce' : 'le tue mani'}. `
          + `Disturba di più: ${(got.length === HITS && disturbing(levels, weakest, 1.8).join(', ')) || levels[0].name}. ${fix} Oppure: `
          + (speaker ? 'abbassa il volume del telefono, oppure batti più vicino, e rifai solo la sensibilità.' : 'se in realtà ascolti dall\'altoparlante, sceglilo qui sopra, altrimenti abbassa il volume e riprova.'))
        const key = voice ? 'voce' : 'mani'
        patchCal({ [key]: Math.round(toDb(g) * 10) / 10, tested: { ...calOf(settings.get()).tested, [key]: tested } })
        const near = disturbing(levels, weakest, 4)
        return {
          margin: Math.round(toDb(weakest) - toDb(Math.max(bleed, FLOOR))),
          verdict: near.length ? `Al limite: ${near.join(', ')}. ${fix}` : 'Nessuno dei suoni scelti disturba il microfono.',
        }
      }

      if (t === 'guidata' || t === 'livelli') {
        const ms = t === 'guidata' ? await delay() : null
        if (t === 'guidata' && speaker) await wait(0.3)
        const { margin, verdict } = await levels()
        setMsg({
          ok: true,
          text: `Fatto. ${ms === null ? '' : `Ritardo: ${ms} ms. `}${voice ? 'La tua voce supera' : 'Le tue mani superano'} i miei suoni di ${margin} dB. ${verdict} Tieni il volume a questo livello.`,
        })
      } else if (t === 'mani') {
        setStep({ title: 'Batti con me', text: 'Ascolta 4 click, poi batti le mani sui 12 che seguono.' })
        const hits: number[] = []
        onHit = (o) => hits.push(o.t)
        const clicks = (await sequence(16, 0.6, 0.6, (i) => (i < 4 ? 'accent' : 'beat'), s.volume, speaker)).slice(4)
        const d = clicks.flatMap((c) => hits.filter((h) => h - c > -0.12 && h - c < 0.45).slice(0, 1).map((h) => (h - c) * 1000))
        const good = d.filter((x) => Math.abs(x - median(d)) < 90)
        if (good.length < 7 || spread(good) > 35) throw new Failed(`Ho riconosciuto ${good.length} colpi regolari su 12. Riprova battendo una volta per click, vicino al microfono.`)
        const latency = Math.max(0, Math.round(median(good)))
        patchCal({ latency })
        setMsg({ ok: true, text: `Fatto: ritardo di ${latency} ms, da ora lo tolgo da ogni misura.` })
      } else {
        let n = 0
        const show = () => setStep({ title: `${n} ${n === 1 ? 'colpo sentito' : 'colpi sentiti'}`, text: 'Il metronomo suona. Se stai fermo il numero non deve salire; se batti, sale di uno per colpo. Se le luci non vanno insieme al click, regola "Ritardo delle luci" qui sotto.' })
        show()
        onHit = () => { n++; show() }
        const cues = r.cues = new Cues<number>()
        r.tr = new Transport(() => 100, (i, at, _d, out) => {
          play(out, at, i % 4 ? 'beat' : 'accent', settings.get().volume, speaker)
          cues.push(at, i % 4)
        })
        await cancelled
      }
      if (run.current === r) stop()
    } catch (e) {
      if (e instanceof Cancelled) return
      if (run.current === r) stop()
      setMsg({ ok: false, text: (e as Error).message })
    }
  }

  useRunning(!!task, stop)
  useFrame(!!task, () => {
    const b = run.current?.cues?.take()
    if (b !== undefined) setLit(b)
    if (meter.current && run.current?.mic) meter.current.style.width = `${meterPos(run.current.mic.level())}%`
  })

  const cal = calOf(s)
  const done = cal.latency !== null && cal[voice ? 'voce' : 'mani'] !== null
  return (
    <>
      <section className="stage">
        {task ? (
          <>
            <h1 aria-live="polite">{step?.title ?? 'Apro il microfono'}</h1>
            <p className="aside">{step?.text}</p>
            {step?.of && <Bulbs lit={-1} items={Array.from({ length: step.of }, (_, i) => ({ label: `${i + 1}`, target: true, on: i < step.lit! }))} />}
            {task === 'prova' && <Bulbs lit={lit} items={[1, 2, 3, 4].map((n) => ({ label: `${n}` }))} />}
            <Meter refEl={meter} mark={gate} />
            {step?.next && <button className="go" onClick={step.next}>Continua</button>}
            <button className={step?.next ? 'ghost' : 'go'} onClick={stop}>{task === 'prova' ? 'Basta così' : 'Annulla'}</button>
          </>
        ) : (
          <>
            <h1>{done ? 'Microfono calibrato' : 'Calibra il microfono'}</h1>
            <p className="aside">In mezzo minuto misuro il ritardo del dispositivo e imparo a distinguere {voice ? 'la tua voce' : 'le tue mani'} dal mio click. Metti il volume che userai negli esercizi: non serve il massimo.</p>
            <div className="ask">
              <Choice label="Batti con" value={voice ? 'voce' : 'mani'} onChange={(input) => patch({ input })} options={[{ v: 'mani', name: 'Mani' }, { v: 'voce', name: 'Voce, in cuffia' }]} />
              {!voice && <Choice label="Ascolti il click da" value={s.headphones ? 1 : 0} onChange={(v) => patch({ headphones: !!v })} options={[{ v: 0, name: 'Altoparlante' }, { v: 1, name: 'Cuffie' }]} />}
            </div>
            <button className="go" onClick={() => start('guidata')}>{done ? 'Ricalibra' : 'Inizia'}</button>
            {msg && <p className={msg.ok ? 'done' : 'error'} role="status">{msg.text}</p>}
            <div className="presets center">
              <button className="ghost" onClick={() => start('prova')}>Prova col metronomo</button>
              <button className="ghost" onClick={() => start('livelli')}>Rifai solo la sensibilità</button>
            </div>
          </>
        )}
      </section>
      <section className="panel">
        <h2>Regolazioni a mano</h2>
        <div className="grid">
          <Sensitivity disabled={!!task} />
          <Slider label="Ritardo" value={Math.round(latencyOf(s) * 1000)} min={0} max={450} show={`${Math.round(latencyOf(s) * 1000)} ms`} disabled={!!task}
            onChange={(latency) => patchCal({ latency })} note="Se risulti sempre in ritardo, alzalo. Se risulti sempre in anticipo, abbassalo." />
          <Slider label="Ritardo delle luci" value={Math.round(outputLag() * 1000)} min={0} max={450} show={cal.light == null ? 'automatico' : `${cal.light} ms`} disabled={!!task && task !== 'prova'}
            onChange={(light) => patchCal({ light })} note={<>Apri "Prova col metronomo" e guarda le luci: se si accendono prima del click, alzalo; se dopo, abbassalo. Non cambia il giudizio sui colpi al microfono.{cal.light != null && <> <button className="ghost" onClick={() => patchCal({ light: null })}>Torna in automatico</button></>}</>} />
          {devices.length > 1 && (
            <label className="pick">Microfono
              <select id="mic" value={s.device} disabled={!!task} onChange={(e) => patch({ device: e.target.value })}>
                <option value="">Predefinito</option>
                {devices.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label}</option>)}
              </select>
            </label>
          )}
        </div>
        <p className="note">Se la misura del ritardo non riesce, puoi ricavarla battendo a tempo. In quel caso, se di solito anticipi, l'abitudine finisce nella misura.</p>
        <button className="ghost" disabled={!!task} onClick={() => start('mani')}>Misura il ritardo con le mani</button>
        <p className="note">Ricalibra quando cambi cuffie, microfono, browser o volume. L'audio serve solo alla misura: non viene salvato né inviato.</p>
      </section>
    </>
  )
}
