import type { Voice } from './feedback'

export type Timbre = 'click' | 'legno' | 'campana' | 'ronzio' | 'tamburo'

/** Un suono come lo sceglie chi usa l'app. */
export interface SoundSpec {
  type: Timbre
  /** suonato due volte di fila */
  double: boolean
  /** Hz */
  pitch: number
  /** 0–1; 0 = muto */
  volume: number
}

export type Sounds = Record<Voice, SoundSpec>

export const VOICES: Voice[] = ['ok', 'early', 'late', 'weak']
export const VOICE_NAMES: Record<Voice, string> = { ok: 'Click principale', early: 'Anticipo', late: 'Ritardo', weak: 'Saltato o in più' }

/** Il click normale: qui torna ogni suono quando lo si azzera. */
export const STANDARD: SoundSpec = { type: 'click', double: false, pitch: 1175, volume: 0.5 }

export const DEFAULT_SOUNDS: Sounds = {
  ok: STANDARD,
  early: { type: 'click', double: true, pitch: 1900, volume: 0.5 },
  late: { type: 'ronzio', double: false, pitch: 300, volume: 0.9 },
  weak: { ...STANDARD, volume: 0.12 },
}

export const PITCH = { min: 200, max: 3000 }

export interface Note { f: number; v: number; attack: number; decay: number; at: number; soft: boolean; from?: number }

// [rapporto con la nota, quota del volume, coda in secondi]
const PARTIALS: Record<Timbre, [number, number, number][]> = {
  click: [[1, 1, 0.045]],
  legno: [[1, 0.7, 0.07], [2.7, 0.3, 0.03]],
  campana: [[1, 0.5, 0.35], [2.76, 0.3, 0.2], [5.4, 0.2, 0.1]],
  ronzio: [[1, 0.5, 0.28], [1.117, 0.5, 0.28]], // due note vicine battono fra loro: suono ruvido
  tamburo: [[1, 1, 0.16]],
}

const REPEAT = 0.085
/**
 * Senza cuffie: volume massimo di una componente. Il filtro del microfono (24 dB per ottava)
 * lascia passare di più ciò che è acuto, quindi più si sale più va tenuto piano.
 */
export const darkCap = (f: number) => 2 * (640 / f) ** 4

/** Senza cuffie le altezze si schiacciano verso il basso, mantenendo l'ordine. */
export const darkPitch = (f: number) => 300 * (f / 300) ** 0.33

/** Le note da programmare. `dark`: gravi e morbide, così il microfono sente solo chi batte. */
export function notesOf(s: SoundSpec, dark: boolean): Note[] {
  const pitch = dark ? darkPitch(s.pitch) : s.pitch
  const volume = dark ? Math.min(1, s.volume * 1.6) : s.volume
  if (volume <= 0) return []
  const slide = s.type === 'tamburo' ? (dark ? 1.4 : 2) : 1
  const one = PARTIALS[s.type].map(([ratio, share, decay]): Note => ({
    f: pitch * ratio, at: 0,
    v: Math.min(volume * share, dark ? darkCap(pitch * ratio * slide) : 1),
    attack: dark ? 0.006 : 0.001,
    decay: s.double ? Math.min(decay, 0.06) : dark ? Math.max(decay, 0.08) : decay,
    soft: dark || (s.type !== 'click' && s.type !== 'ronzio'),
    ...(slide > 1 && { from: pitch * slide }),
  }))
  return s.double ? [...one, ...one.map((n) => ({ ...n, at: REPEAT }))] : one
}

/** Rispetto a quando è stato provato, il suono può arrivare più forte al microfono? */
export const riskier = (now: SoundSpec, tested: SoundSpec) =>
  now.volume > 0 && (now.type !== tested.type || now.volume > tested.volume || now.pitch > tested.pitch)

export const sameSound = (a: SoundSpec, b: SoundSpec) =>
  a.type === b.type && a.double === b.double && a.pitch === b.pitch && a.volume === b.volume
