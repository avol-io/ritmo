import { median } from './stats'

export type Kind = 'ok' | 'early' | 'late' | 'miss' | 'extra'

export interface Target {
  time: number
  before: number
  after: number
  silent?: boolean
  tag?: number
}

export interface Result {
  kind: Kind
  /** ms; negativo = anticipo, positivo = ritardo. null se non c'è stato un colpo da misurare. */
  delta: number | null
  silent: boolean
  tag?: number
  /** solo con la costanza: ms rispetto al punto di chi batte, non al click */
  off?: number
  /** presente finché si cerca il punto: quanti colpi sono già serviti. Il risultato non fa punteggio. */
  probe?: number
}

const CAP = 0.35

/** Colpi che servono a trovare il punto di chi batte. */
export const PROBES = 8
/** Oltre questi ms dal click non è più "costante ma spostato". */
export const MAX_POINT = 120

/** Abbina i colpi ai battiti attesi. Tutti i tempi sono in secondi, già corretti dalla latenza. */
export class Judge {
  private pending: Target[] = []
  private probes: number[] = []
  /**
   * Scarto abituale in ms, trovato coi primi colpi se `steady`. Poi resta fermo:
   * se inseguisse i colpi, chi scivola piano fuori tempo risulterebbe sempre giusto.
   */
  point: number | null = null

  constructor(private opts: { tolerance: number; ignoreExtras?: boolean; steady?: boolean }) {}

  private get probe() {
    return this.opts.steady && this.point === null ? { probe: this.probes.length } : {}
  }

  expect(t: Target) {
    this.pending.push({ ...t, before: Math.min(t.before, CAP), after: Math.min(t.after, CAP) })
  }

  hit(time: number): Result | null {
    const at = time - (this.point ?? 0) / 1000
    const i = this.pending.findIndex((t) => at >= t.time - t.before && at < t.time + t.after)
    if (i < 0) return this.opts.ignoreExtras ? null : { kind: 'extra', delta: null, silent: false, ...this.probe }
    const [t] = this.pending.splice(i, 1)
    const delta = Math.round((time - t.time) * 1000)
    const base = { delta, silent: !!t.silent, tag: t.tag }
    if (this.opts.steady && this.point === null) {
      this.probes.push(delta)
      if (this.probes.length === PROBES) {
        this.point = Math.max(-MAX_POINT, Math.min(MAX_POINT, Math.round(median(this.probes))))
      }
      return { ...base, kind: 'ok', probe: this.probes.length }
    }
    const off = delta - (this.point ?? 0)
    const kind: Kind = Math.abs(off) <= this.opts.tolerance ? 'ok' : off < 0 ? 'early' : 'late'
    return { ...base, kind, ...(this.opts.steady && { off }) }
  }

  /**
   * Come `hit`, ma chiude prima i battiti già scaduti: i colpi arrivano in ordine,
   * quindi un salto precedente va contato prima del colpo nuovo.
   */
  take(time: number): Result[] {
    const missed = this.sweep(time)
    const r = this.hit(time)
    return r ? [...missed, r] : missed
  }

  /** Segna come saltati i battiti la cui finestra è chiusa a `now`. */
  sweep(now: number): Result[] {
    const at = now - (this.point ?? 0) / 1000
    const gone = this.pending.filter((t) => t.time + t.after < at)
    if (gone.length) this.pending = this.pending.filter((t) => t.time + t.after >= at)
    return gone.map((t) => ({ kind: 'miss', delta: null, silent: !!t.silent, tag: t.tag, ...this.probe }))
  }
}

export interface Score {
  current: number
  streaks: number[]
}

export const emptyScore: Score = { current: 0, streaks: [] }

/** Un colpo giusto allunga la serie; qualsiasi errore la chiude e si ricomincia. */
export function advance(s: Score, good: boolean): Score {
  if (good) return { ...s, current: s.current + 1 }
  return s.current ? { current: 0, streaks: [...s.streaks, s.current] } : s
}

export const allStreaks = (s: Score) => (s.current ? [...s.streaks, s.current] : s.streaks)
