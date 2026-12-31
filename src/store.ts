import { useSyncExternalStore } from 'react'
import type { Voice } from './logic/feedback'
import { DEFAULT_SOUNDS, VOICES, riskier, type Sounds } from './logic/sounds'
import type { Input, Session } from './logic/stats'

export type Accent = 0 | 1 | 2 // muto, normale, forte
export type Sub = 'no' | 'ottavi' | 'terzine' | 'sedicesimi'

export type Output = 'cuffie' | 'altoparlante'

export interface Calibration {
  /** ms andata e ritorno; null = mai misurato */
  latency: number | null
  /** ms di attesa delle luci scelti a mano; assente o null = automatico */
  light?: number | null
  /** soglia del microfono in dB; null = mai misurata */
  mani: number | null
  voce: number | null
  /** i suoni con cui è stata misurata la soglia; assente = quelli iniziali */
  tested?: { mani?: Sounds; voce?: Sounds }
}

export interface Settings {
  bpm: number
  swing: number
  volume: number
  accents: Accent[]
  sub: Sub
  exercise: string
  /** battute mute per esercizio, 0 = mai */
  ghost: Record<string, number>
  clicks: 'tutti' | 'backbeat'
  /** il click dopo ogni colpo dice se era in anticipo o in ritardo */
  feedback: boolean
  /** giudica la costanza: conta lo scarto dal proprio punto, non dal click */
  steady: boolean
  /** i suoni scelti per click e correzioni */
  sounds: Sounds
  input: Input
  tolerance: number
  headphones: boolean
  device: string
  /** cuffie e altoparlante hanno ritardi e livelli diversi: si calibrano a parte */
  cal: Record<Output, Calibration>
  echoLevel: number
  echoShow: boolean
}

const DEFAULTS: Settings = {
  bpm: 120, swing: 0.667, volume: 0.8, accents: [2, 1, 1, 1], sub: 'no',
  exercise: 'battere', ghost: { fantasma: 2 }, clicks: 'tutti', feedback: false, steady: false, sounds: DEFAULT_SOUNDS,
  input: 'mani', tolerance: 50, headphones: false, device: '',
  cal: { cuffie: { latency: null, mani: null, voce: null }, altoparlante: { latency: null, mani: null, voce: null } },
  echoLevel: 0, echoShow: false,
}

/** Gli attacchi della voce sono più morbidi: servono 30 ms di margine in più. */
export const toleranceOf = (s: Settings) => s.tolerance + (s.input === 'voce' ? 30 : 0)

function load<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback
  } catch {
    return fallback
  }
}

function store<T>(key: string, initial: T) {
  let value = initial
  const subs = new Set<() => void>()
  const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }
  return {
    get: () => value,
    set(v: T) {
      value = v
      try {
        localStorage.setItem(key, JSON.stringify(v))
      } catch { /* memoria piena o negata: si continua senza salvare */ }
      subs.forEach((f) => f())
    },
    use: () => useSyncExternalStore(subscribe, () => value),
  }
}

function loadSettings(): Settings {
  const { latency, sensitivity: _, ...old } = load<Partial<Settings> & { latency?: number | null; sensitivity?: number }>('battimani.settings', {})
  const s = { ...DEFAULTS, ...old, sounds: { ...DEFAULT_SOUNDS, ...old.sounds } }
  // Prima versione: un solo ritardo per tutto e la sensibilità regolata a mano.
  // "Cuffie" era il valore di partenza, quindi non è detto che sia stata una scelta.
  if (!old.cal) s.headphones = false
  if (!old.cal && latency != null) {
    s.cal = { cuffie: { ...DEFAULTS.cal.cuffie, latency }, altoparlante: { ...DEFAULTS.cal.altoparlante, latency } }
  }
  return s
}

export const settings = store<Settings>('battimani.settings', loadSettings())
export const sessions = store<Session[]>('battimani.sessions', load('battimani.sessions', []))

export const patch = (p: Partial<Settings>) => settings.set({ ...settings.get(), ...p })

/** La voce si usa solo in cuffia, altrimenti il microfono sente anche il click. */
export const outputOf = (s: Settings): Output => (s.headphones || s.input === 'voce' ? 'cuffie' : 'altoparlante')
export const calOf = (s: Settings) => s.cal[outputOf(s)]

export const DEFAULT_GATE = -38
export const gateOf = (s: Settings) => (s.input === 'tocco' ? DEFAULT_GATE : calOf(s)[s.input] ?? DEFAULT_GATE)

export function patchCal(p: Partial<Calibration>) {
  const s = settings.get()
  patch({ cal: { ...s.cal, [outputOf(s)]: { ...calOf(s), ...p } } })
}

/** I suoni che, cambiati dopo la calibrazione, potrebbero disturbare il microfono. */
export function untested(s: Settings): Voice[] {
  if (s.input === 'tocco' || calOf(s)[s.input] === null) return []
  const ref = calOf(s).tested?.[s.input] ?? DEFAULT_SOUNDS
  return VOICES.filter((v) => riskier(s.sounds[v], ref[v]))
}

/** Circa un anno a 4 prove al giorno, ben sotto i 5 MB del localStorage. */
const KEEP = 1000

export function saveSession(s: Session) {
  if (s.total >= 4) sessions.set([...sessions.get(), s].slice(-KEEP))
}
