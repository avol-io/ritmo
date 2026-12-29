/** Posizioni in battiti dentro il ciclo; ".5" è il levare, spostato poi dallo swing. */
export interface Exercise {
  id: string
  name: string
  hint: string
  cycle: number
  hits: number[]
}

export const EXERCISES: Exercise[] = [
  { id: 'battere', name: 'Ogni battito', hint: 'Un colpo su ogni battito.', cycle: 4, hits: [0, 1, 2, 3] },
  { id: 'fantasma', name: 'Fantasma', hint: 'Il metronomo ogni tanto tace: tu continua uguale.', cycle: 4, hits: [0, 1, 2, 3] },
  { id: 'backbeat', name: '2 e 4', hint: 'Mani solo sul 2 e sul 4, come in sala con lo swing.', cycle: 4, hits: [1, 3] },
  { id: 'levare', name: 'In levare', hint: 'Mani sugli "e", tra un battito e l\'altro.', cycle: 4, hits: [0.5, 1.5, 2.5, 3.5] },
  { id: 'otto', name: 'Passi a 8', hint: 'Passo, passo, triple step, due volte: 1 2 3e4 5 6 7e8.', cycle: 8, hits: [0, 1, 2, 2.5, 3, 4, 5, 6, 6.5, 7] },
  { id: 'sei', name: 'Passi a 6', hint: 'Passo, passo, triple step, triple step: 1 2 3e4 5e6.', cycle: 6, hits: [0, 1, 2, 2.5, 3, 4, 4.5, 5] },
]

export const exerciseById = (id: string) => EXERCISES.find((e) => e.id === id) ?? EXERCISES[0]
export const exerciseName = (id: string) => (id === 'eco' ? 'Eco' : exerciseById(id).name)

/** Sposta il levare: swing 0.5 = ottavi dritti, 0.667 = terzinato. */
export const swung = (pos: number, swing: number) => Math.floor(pos) + (pos % 1 ? swing : 0)

export interface Slot {
  /** posizione originale nel ciclo, es. 2.5 */
  pos: number
  /** posizione reale in battiti, con lo swing */
  at: number
  /** finestre di ascolto prima e dopo, in battiti */
  before: number
  after: number
}

/** Oltre questa distanza un colpo non "appartiene" più al bersaglio: è un colpo in più. */
const MAX_BEATS = 0.6

export function slots(hits: number[], cycle: number, swing: number): Slot[] {
  const at = hits.map((h) => swung(h, swing))
  return at.map((a, i) => {
    const prev = i ? at[i - 1] : at[at.length - 1] - cycle
    const next = i < at.length - 1 ? at[i + 1] : at[0] + cycle
    return {
      pos: hits[i],
      at: a,
      before: Math.min((a - prev) / 2, MAX_BEATS),
      after: Math.min((next - a) / 2, MAX_BEATS),
    }
  })
}

export const minGap = (s: Slot[], cycle: number) =>
  Math.min(...s.map((x, i) => (i < s.length - 1 ? s[i + 1].at : s[0].at + cycle) - x.at))

/** Il blocco (in battiti) è muto? Alterna n blocchi col click e n senza. */
export function isSilent(beat: number, cycle: number, ghost: number) {
  if (!ghost) return false
  const unit = cycle === 6 ? 6 : 4
  return Math.floor(beat / unit) % (ghost * 2) >= ghost
}
