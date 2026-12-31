import { PROBE_HZ, hearingLag } from '../logic/calibration'
import { STANDARD, notesOf, type Note } from '../logic/sounds'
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

export type Sound = 'accent' | 'beat' | 'sub' | 'eco' | 'prova' | 'early' | 'late' | 'weak'

const note = (f: number, v: number, attack: number, decay: number, soft: boolean): Note => ({ f, v, attack, decay, soft, at: 0 })

function notes(sound: Sound, dark: boolean): Note[] {
  if (sound === 'prova') return [note(PROBE_HZ, 1, 0.001, 0.045, true)]
  if (sound === 'eco') return [dark ? note(640, 1, 0.006, 0.14, true) : note(620, 0.9, 0.001, 0.11, false)]
  const { sounds } = settings.get()
  if (sound === 'early' || sound === 'late' || sound === 'weak') return notesOf(sounds[sound], dark)
  // Accento e suddivisioni seguono il click principale. Se è muto qui suona lo stesso:
  // il silenzio lo decide chi chiama, perché un metronomo muto non serve.
  const main = { ...sounds.ok, volume: sounds.ok.volume || STANDARD.volume }
  const [pitch, volume] = sound === 'accent' ? [1.5, 1.4] : sound === 'sub' ? [0.75, 0.44] : [1, 1]
  return notesOf({ ...main, pitch: main.pitch * pitch, volume: Math.min(1, main.volume * volume) }, dark)
}

/** Programma un suono. La funzione restituita lo annulla, se non è ancora partito. */
export function play(out: AudioNode, t: number, sound: Sound, volume: number, dark = false) {
  const c = audio()
  const gains = notes(sound, dark).map((n) => {
    const o = c.createOscillator()
    const g = c.createGain()
    const start = t + n.at
    const end = start + n.attack + n.decay
    o.type = n.soft ? 'sine' : 'triangle'
    o.frequency.setValueAtTime(n.from ?? n.f, start)
    if (n.from) o.frequency.exponentialRampToValueAtTime(n.f, start + 0.05)
    g.gain.setValueAtTime(0, start)
    g.gain.linearRampToValueAtTime(Math.max(0.0001, n.v * volume), start + n.attack)
    g.gain.exponentialRampToValueAtTime(0.0001, end)
    o.connect(g).connect(out)
    o.start(start)
    o.stop(end + 0.02)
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
