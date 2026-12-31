import { PROBE_HZ, hearingLag } from '../logic/calibration'
import { calOf, settings } from '../store'

let ctx: AudioContext | undefined

export const audio = () => (ctx ??= new AudioContext({ latencyHint: 'interactive' }))

/** Da chiamare dentro un clic: i browser non fanno partire l'audio da soli. */
export async function wake(use: 'playback' | 'play-and-record') {
  const session = (navigator as { audioSession?: { type: string } }).audioSession
  if (session) session.type = use // su iPhone evita che la levetta del silenzioso spenga il click
  await audio().resume()
}

/** Quanto passa fra "programmato" e "uscito dalle casse" secondo il browser. */
export const reportedLag = () => audio().outputLatency || audio().baseLatency || 0

/** Lo stesso ritardo, corretto con la calibrazione e la regolazione a mano. */
export const outputLag = () => {
  const { light, latency } = calOf(settings.get())
  return hearingLag({ light, latency, reported: audio().outputLatency, base: audio().baseLatency })
}

export type Sound = 'accent' | 'beat' | 'sub' | 'eco' | 'prova' | 'early' | 'late'

// [frequenza, volume, attacco, coda, inizio]
type Note = [number, number, number, number, number?]
// Le correzioni si distinguono per ritmo e timbro, non solo per altezza.
// Anticipo: due note acute e rapide. Ritardo: una nota bassa e lunga, resa ruvida da due frequenze vicine.
const BRIGHT: Record<Sound, Note[]> = {
  accent: [[1760, 0.7, 0.001, 0.045]], beat: [[1175, 0.5, 0.001, 0.04]], sub: [[880, 0.22, 0.001, 0.03]],
  eco: [[620, 0.9, 0.001, 0.11]], prova: [[PROBE_HZ, 1, 0.001, 0.045]],
  early: [[1900, 0.5, 0.001, 0.05], [2500, 0.5, 0.001, 0.06, 0.08]],
  late: [[300, 0.45, 0.001, 0.28], [335, 0.45, 0.001, 0.28]],
}
// Suoni gravi e morbidi: senza cuffie il microfono li filtra via e sente solo le mani.
const DARK: Record<Sound, Note[]> = {
  accent: [[560, 0.9, 0.006, 0.09]], beat: [[420, 0.8, 0.006, 0.08]], sub: [[360, 0.35, 0.006, 0.06]],
  eco: [[640, 1, 0.006, 0.14]], prova: BRIGHT.prova,
  early: [[560, 0.8, 0.006, 0.06], [700, 0.75, 0.006, 0.07, 0.085]],
  late: [[300, 0.45, 0.006, 0.28], [335, 0.45, 0.006, 0.28]],
}

/** Programma un suono. La funzione restituita lo annulla, se non è ancora partito. */
export function play(out: AudioNode, t: number, sound: Sound, volume: number, dark = false) {
  const c = audio()
  const gains = (dark ? DARK : BRIGHT)[sound].map(([f, v, attack, decay, at = 0]) => {
    const o = c.createOscillator()
    const g = c.createGain()
    const from = t + at
    o.type = dark || sound === 'prova' ? 'sine' : 'triangle'
    o.frequency.setValueAtTime(f, from)
    g.gain.setValueAtTime(0, from)
    g.gain.linearRampToValueAtTime(Math.max(0.0001, v * volume), from + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, from + attack + decay)
    o.connect(g).connect(out)
    o.start(from)
    o.stop(from + attack + decay + 0.02)
    return g
  })
  return () => gains.forEach((g) => g.disconnect())
}

export type OnBeat = (beat: number, time: number, dur: number, out: AudioNode) => void

/** Programma i battiti in anticipo sull'orologio audio: il timer della pagina non influisce sul tempo. */
export class Transport {
  private out: GainNode
  private timer = 0
  private next: number
  private beat = 0

  constructor(private bpm: () => number, private onBeat: OnBeat, private ahead = 0.15) {
    this.out = audio().createGain()
    this.out.connect(audio().destination)
    this.next = audio().currentTime + 0.15
    this.tick()
    this.timer = window.setInterval(() => this.tick(), 25)
  }

  private tick() {
    const now = audio().currentTime
    // In secondo piano i timer rallentano a circa uno al secondo.
    const horizon = now + (document.hidden ? Math.max(1.6, this.ahead) : this.ahead)
    while (this.next < horizon) {
      const dur = 60 / this.bpm()
      if (this.next > now - 0.05) this.onBeat(this.beat, Math.max(this.next, now), dur, this.out)
      this.beat++
      this.next += dur
    }
  }

  stop() {
    clearInterval(this.timer)
    this.out.gain.value = 0
    this.out.disconnect()
  }
}

/** Eventi da mostrare quando l'orecchio li sente davvero, non quando vengono programmati. */
export class Cues<T> {
  private q: { t: number; v: T }[] = []
  push(t: number, v: T) {
    this.q.push({ t, v })
  }
  /** L'ultimo evento già udito, se ce n'è uno nuovo. */
  take(): T | undefined {
    const now = audio().currentTime - outputLag()
    let v: T | undefined
    while (this.q.length && this.q[0].t <= now) v = this.q.shift()!.v
    return v
  }
}
