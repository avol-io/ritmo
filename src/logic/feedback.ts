import type { Kind } from './judge'

export type Voice = 'ok' | 'early' | 'late' | 'weak'

const voiceOf = (k: Kind): Voice => (k === 'miss' || k === 'extra' ? 'weak' : k)

interface Click { t: number; voice: Voice; set: (v: Voice) => void }

/**
 * Fa dire al prossimo click com'è andato l'ultimo colpo. I click sono già programmati:
 * qui se ne cambia solo il suono, mai l'istante. Tutti i tempi sono dell'orologio audio.
 */
export class Feedback {
  private clicks: Click[] = []
  private mark: { voice: Voice; at: number } | null = null

  /** `beat`: durata di un battito. `lead`: margine sotto il quale un click non si tocca più. */
  constructor(private beat: number, private lead = 0.015) {}

  /** Aggiunge un click programmato; `set` lo fa suonare con la voce indicata, sostituendo la precedente. */
  click(t: number, now: number, set: (v: Voice) => void) {
    this.expire(now)
    set('ok')
    this.clicks.push({ t, voice: 'ok', set })
    this.apply()
  }

  note(kind: Kind, now: number) {
    this.expire(now)
    const voice = voiceOf(kind)
    if (voice !== 'ok') this.mark = { voice, at: now }
    // Un errore appena fatto non viene coperto dal colpo buono che lo segue prima del click.
    else if (this.mark && now - this.mark.at >= this.beat) this.mark = null
    this.apply()
  }

  private expire(now: number) {
    while (this.clicks.length && this.clicks[0].t < now + this.lead) {
      if (this.clicks.shift()!.voice !== 'ok') this.mark = null
    }
  }

  private apply() {
    const c = this.clicks[0]
    const voice = this.mark?.voice ?? 'ok'
    if (!c || c.voice === voice) return
    c.voice = voice
    c.set(voice)
  }
}
