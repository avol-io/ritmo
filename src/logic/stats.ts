export type Input = 'mani' | 'voce' | 'tocco'

export interface Session {
  at: number
  exercise: string
  input: Input
  bpm: number
  tolerance: number
  /** giudicata rispetto al punto di chi batte: `ok` e `streaks` non si confrontano con le altre */
  steady?: boolean
  /** scarti in ms dei colpi abbinati a un battito, col click udibile */
  heard: number[]
  /** gli stessi, nelle battute mute */
  silent: number[]
  ok: number
  /** battiti attesi più colpi in più */
  total: number
  streaks: number[]
}

export function median(xs: number[]) {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** Dispersione robusta attorno alla mediana. */
export const spread = (xs: number[]) => {
  const m = median(xs)
  return median(xs.map((x) => Math.abs(x - m)))
}

export const deltas = (ss: Session[]) => ss.flatMap((s) => [...s.heard, ...s.silent])
export const best = (streaks: number[]) => streaks.reduce((a, b) => Math.max(a, b), 0)

export interface Bin { from: number; to: number; n: number }

/** Fasce centrate sullo zero; gli estremi raccolgono tutto ciò che sta oltre. */
export function histogram(xs: number[], size = 20, half = 7): Bin[] {
  const bins = Array.from({ length: half * 2 + 1 }, (_, i) => ({
    from: (i - half) * size - size / 2, to: (i - half) * size + size / 2, n: 0,
  }))
  for (const x of xs) bins[Math.max(-half, Math.min(half, Math.round(x / size))) + half].n++
  return bins
}

export interface Row { label: string; value: number; n: number }

export function groupBy(ss: Session[], key: (s: Session) => string, order: string[]): Row[] {
  const m = new Map<string, number[]>()
  for (const s of ss) m.set(key(s), [...(m.get(key(s)) ?? []), ...s.heard, ...s.silent])
  return order.filter((k) => m.get(k)?.length).map((k) => ({ label: k, value: Math.round(median(m.get(k)!)), n: m.get(k)!.length }))
}

export const BANDS = ['Sotto 90', '90–119', '120–149', '150–179', '180 e oltre']
export const band = (bpm: number) => BANDS[bpm < 90 ? 0 : bpm < 120 ? 1 : bpm < 150 ? 2 : bpm < 180 ? 3 : 4]

export const signed = (v: number) => (v === 0 ? '0 ms' : `${Math.abs(v)} ms ${v < 0 ? 'prima' : 'dopo'}`)
