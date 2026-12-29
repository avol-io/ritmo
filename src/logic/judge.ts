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
}

const CAP = 0.35

/** Abbina i colpi ai battiti attesi. Tutti i tempi sono in secondi, già corretti dalla latenza. */
export class Judge {
  private pending: Target[] = []

  constructor(private opts: { tolerance: number; ignoreExtras?: boolean }) {}

  expect(t: Target) {
    this.pending.push({ ...t, before: Math.min(t.before, CAP), after: Math.min(t.after, CAP) })
  }

  hit(time: number): Result | null {
    const i = this.pending.findIndex((t) => time >= t.time - t.before && time < t.time + t.after)
    if (i < 0) return this.opts.ignoreExtras ? null : { kind: 'extra', delta: null, silent: false }
    const [t] = this.pending.splice(i, 1)
    const delta = Math.round((time - t.time) * 1000)
    const kind: Kind = Math.abs(delta) <= this.opts.tolerance ? 'ok' : delta < 0 ? 'early' : 'late'
    return { kind, delta, silent: !!t.silent, tag: t.tag }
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
    const gone = this.pending.filter((t) => t.time + t.after < now)
    if (gone.length) this.pending = this.pending.filter((t) => t.time + t.after >= now)
    return gone.map((t) => ({ kind: 'miss', delta: null, silent: !!t.silent, tag: t.tag }))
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
