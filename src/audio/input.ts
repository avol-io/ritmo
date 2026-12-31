import { audio, outputLag, reportedLag } from './engine'
import { MIC_MS } from '../logic/calibration'
import { OnsetDetector, type Onset } from './detector'
import { calOf, gateOf, outputOf, type Settings } from '../store'

export interface Listener {
  /** 0–1, per l'indicatore di livello */
  level(): number
  close(): void
}

export interface Mic extends Listener {
  detector: OnsetDetector
  /** acceso: toglie il click grave dell'altoparlante. Spento: lascia passare tutto. */
  filter(speaker: boolean): void
}

export class MicError extends Error {}

export const fromDb = (db: number) => 10 ** (db / 20)
export const toDb = (v: number) => 20 * Math.log10(Math.max(v, 1e-6))

/** Ritardo andata e ritorno da sottrarre a ciò che sente il microfono. */
export const latencyOf = (s: Settings) => (calOf(s).latency ?? Math.round(reportedLag() * 1000) + MIC_MS) / 1000

const WORKLET = `registerProcessor('ascolto', class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(512); this.n = 0; this.t = 0 }
  process(inputs) {
    const c = inputs[0][0]
    if (!c) return true
    if (!this.n) this.t = currentTime
    this.b.set(c, this.n)
    this.n += c.length
    if (this.n >= 512) { this.port.postMessage({ t: this.t, b: this.b.slice() }); this.n = 0 }
    return true
  }
})`

let worklet: Promise<boolean> | undefined
function loadWorklet() {
  return (worklet ??= (async () => {
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }))
    try {
      await audio().audioWorklet.addModule(url)
      return true
    } catch {
      return false // pagina con regole più strette: si usa il nodo classico
    } finally {
      URL.revokeObjectURL(url)
    }
  })())
}

export interface MicOptions {
  mode: 'mani' | 'voce'
  /** ampiezza minima perché un suono conti */
  threshold: number
  device: string
  /** filtra via il click grave dell'altoparlante */
  speaker: boolean
  refractory: number
  onRaw?: (b: Float32Array, t: number) => void
}

/** Apre il microfono. `onHit` riceve l'istante audio grezzo, senza correzione di latenza. */
export async function openMic(o: MicOptions, onHit: (o: Onset) => void): Promise<Mic> {
  let stream: MediaStream
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('', 'NotSupportedError')
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false, noiseSuppression: false, autoGainControl: false,
        ...(o.device && { deviceId: { ideal: o.device } }),
      },
    })
  } catch (e) {
    const name = (e as DOMException).name
    throw new MicError(
      name === 'NotFoundError' ? 'Non trovo nessun microfono. Collegane uno, oppure scegli "Tocco" e batti sullo schermo.'
      : name === 'NotSupportedError' ? 'Qui il microfono non è disponibile. Apri la pagina in un browser, oppure scegli "Tocco".'
      : 'Il microfono è bloccato. Consentilo dalle impostazioni del browser e riprova, oppure scegli "Tocco". Nell\'app Claude non è disponibile: apri la pagina nel browser.',
    )
  }
  const c = audio()
  const det = new OnsetDetector(c.sampleRate, { mode: o.mode, threshold: o.threshold, refractory: o.refractory })
  const nodes: AudioNode[] = [c.createMediaStreamSource(stream)]
  const chain = (n: AudioNode) => { nodes[nodes.length - 1].connect(n); nodes.push(n) }
  const passes = [c.createBiquadFilter(), c.createBiquadFilter()]
  const filter = (speaker: boolean) => passes.forEach((hp) => { hp.frequency.value = speaker ? 3000 : 60 })
  passes.forEach((hp) => { hp.type = 'highpass'; chain(hp) })
  filter(o.speaker)
  const feed = (b: Float32Array, t: number) => {
    o.onRaw?.(b.slice(), t) // copia: il nodo classico riusa sempre lo stesso buffer
    det.process(b, t).forEach(onHit)
  }
  let detach = () => {}
  if (await loadWorklet()) {
    const n = new AudioWorkletNode(c, 'ascolto', { channelCount: 1, channelCountMode: 'explicit' })
    n.port.onmessage = (e) => feed(e.data.b, e.data.t)
    detach = () => { n.port.onmessage = null }
    chain(n)
  } else {
    const n = c.createScriptProcessor(512, 1, 1)
    n.onaudioprocess = (e) => feed(e.inputBuffer.getChannelData(0), (e.playbackTime || c.currentTime) - 1024 / c.sampleRate)
    detach = () => { n.onaudioprocess = null }
    chain(n)
  }
  nodes[nodes.length - 1].connect(c.destination) // esce silenzio: serve solo a tenere vivo il nodo
  return {
    detector: det,
    filter,
    level: () => det.level,
    close() {
      detach()
      nodes.forEach((n) => n.disconnect())
      stream.getTracks().forEach((t) => t.stop())
    },
  }
}

/** Tocco o barra spaziatrice: niente microfono, si corregge solo il ritardo d'uscita. */
export function openTap(el: HTMLElement, onHit: (t: number) => void): Listener {
  const at = (e: Event) => onHit(audio().currentTime - Math.max(0, performance.now() - e.timeStamp) / 1000 - outputLag())
  const key = (e: KeyboardEvent) => {
    if (e.code !== 'Space') return
    e.preventDefault()
    if (!e.repeat) at(e)
  }
  const down = (e: PointerEvent) => {
    if (!(e.target as Element).closest('button')) at(e)
  }
  // Su Firefox è il rilascio della barra a premere il pulsante attivo.
  const up = (e: KeyboardEvent) => { if (e.code === 'Space') e.preventDefault() }
  el.addEventListener('pointerdown', down)
  window.addEventListener('keyup', up)
  window.addEventListener('keydown', key)
  return {
    level: () => 0,
    close() {
      el.removeEventListener('pointerdown', down)
      window.removeEventListener('keydown', key)
      window.removeEventListener('keyup', up)
    },
  }
}

/** Ingresso scelto nelle impostazioni; `onHit` riceve l'istante già corretto. */
export async function openInput(s: Settings, el: HTMLElement, minGapSec: number, onHit: (t: number) => void) {
  if (s.input === 'tocco') return openTap(el, onHit)
  const voice = s.input === 'voce'
  const lag = latencyOf(s)
  return openMic({
    mode: s.input, threshold: fromDb(gateOf(s)), device: s.device,
    speaker: outputOf(s) === 'altoparlante',
    refractory: voice ? Math.min(0.5, Math.max(0.18, minGapSec * 0.65)) : Math.min(0.09, minGapSec * 0.6),
  }, (o) => onHit(o.t - lag))
}
