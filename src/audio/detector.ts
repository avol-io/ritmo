export interface DetectorOptions {
  mode: 'mani' | 'voce'
  /** livello minimo (ampiezza lineare) perché un suono conti */
  threshold: number
  /** secondi in cui, dopo un colpo, non se ne accetta un altro */
  refractory: number
}

export interface Onset { t: number; peak: number }

const HOP = 0.002

/**
 * Riconosce l'attacco dei suoni. Lavora sui campioni con il loro istante audio,
 * quindi la misura non dipende da quanto è occupata la pagina.
 */
export class OnsetDetector {
  private hop: number
  private acc = 0
  private n = 0
  private env = 0
  private noise = 1
  private valley = 1
  private last = -Infinity
  private capture: { t: number; env: number }[] | null = null
  level = 0
  private max = 0

  constructor(private sampleRate: number, public opts: DetectorOptions) {
    this.hop = Math.max(16, Math.round(sampleRate * HOP))
  }

  /** Il livello più alto dall'ultima chiamata. */
  takePeak() {
    const m = this.max
    this.max = 0
    return m
  }

  process(samples: Float32Array, t0: number): Onset[] {
    const out: Onset[] = []
    for (let i = 0; i < samples.length; i++) {
      this.acc += samples[i] * samples[i]
      if (++this.n < this.hop) continue
      const t = this.step(Math.sqrt(this.acc / this.n), t0 + (i + 1 - this.n) / this.sampleRate)
      if (t !== null) out.push(t)
      this.acc = this.n = 0
    }
    return out
  }

  private step(rms: number, t: number): Onset | null {
    const voice = this.opts.mode === 'voce'
    // La voce ha bisogno di un inviluppo più morbido, le mani di uno rapidissimo.
    const up = voice ? 0.25 : 1
    const down = voice ? 0.08 : 0.2
    this.env += (rms - this.env) * (rms > this.env ? up : down)
    const env = this.env
    this.level = Math.max(env, this.level * 0.985)
    this.max = Math.max(this.max, env)
    this.noise = Math.min(env, this.noise * 1.0005 + 1e-7)

    if (this.capture) {
      this.capture.push({ t, env })
      if (t - this.capture[0].t < (voice ? 0.09 : 0.012)) return null
      const peak = Math.max(...this.capture.map((c) => c.env))
      const at = this.capture.find((c) => c.env >= peak * (voice ? 0.5 : 0.3))!.t
      this.capture = null
      this.valley = env
      this.last = at
      return { t: at, peak }
    }

    if (t - this.last < this.opts.refractory) {
      this.valley = env
      return null
    }
    const ratio = voice ? 2 : 3
    if (env > this.opts.threshold && env > this.noise * 4 && env > this.valley * ratio) {
      this.capture = [{ t, env }]
      return null
    }
    this.valley = Math.min(env, this.valley * 1.002)
    return null
  }
}
