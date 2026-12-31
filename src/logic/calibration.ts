/** Frequenza del suono di prova usato per misurare il ritardo. */
export const PROBE_HZ = 2000

/** Quota tipica del microfono nel ritardo andata e ritorno, in ms. */
export const MIC_MS = 25

/**
 * Quanto passa fra "programmato" e "udito", in secondi: serve alle luci e al tocco.
 * Vince la regolazione a mano, poi il valore del browser, poi la calibrazione senza la quota del microfono.
 */
export function hearingLag(p: { light?: number | null; reported?: number; latency: number | null; base?: number }) {
  if (p.light != null) return p.light / 1000
  if (p.reported) return p.reported
  return Math.max(p.base || 0, p.latency === null ? 0 : (p.latency - MIC_MS) / 1000)
}

export interface Block { t: number; b: Float32Array }

/**
 * Ritardo fra i click programmati e il loro ritorno nel microfono, in secondi.
 * Cerca solo la frequenza del suono di prova e confronta tutti i click fra loro:
 * funziona anche se il suono è molto più debole di quanto serve per un battito di mani.
 */
export function measureDelay(blocks: Block[], sampleRate: number, clicks: number[], span = 0.48): number | null {
  if (!blocks.length || clicks.length < 4) return null
  const hop = Math.round(sampleRate / 1000)
  const win = hop * 4
  const t0 = blocks[0].t
  const end = blocks[blocks.length - 1]
  const x = new Float32Array(Math.round((end.t - t0) * sampleRate) + end.b.length)
  for (const { t, b } of blocks) {
    const at = Math.round((t - t0) * sampleRate)
    if (at >= 0 && at + b.length <= x.length) x.set(b, at)
  }
  const w = (2 * Math.PI * PROBE_HZ) / sampleRate
  const curves = clicks.map((c) => {
    const start = Math.round((c - t0) * sampleRate)
    const out: number[] = []
    for (let k = 0; k * hop < span * sampleRate; k++) {
      let re = 0, im = 0
      for (let i = start + k * hop - win; i < start + k * hop; i++) {
        const v = x[i] ?? 0
        re += v * Math.cos(w * i)
        im += v * Math.sin(w * i)
      }
      out.push(Math.hypot(re, im))
    }
    return out
  })
  const onset = (set: number[][]) => {
    // La mediana fra i click cancella i rumori capitati una volta sola.
    const m = set[0].map((_, k) => mid(set.map((c) => c[k])))
    const peak = Math.max(...m)
    if (peak <= 1e-7 || peak < mid(m) * 4) return null
    return m.findIndex((v) => v >= peak * 0.4) / 1000 - 0.002
  }
  const all = onset(curves)
  const a = onset(curves.filter((_, i) => i % 2 === 0))
  const b = onset(curves.filter((_, i) => i % 2 === 1))
  if (all === null || a === null || b === null || Math.abs(a - b) > 0.006) return null
  return Math.max(0, all)
}

const mid = (xs: number[]) => [...xs].sort((p, q) => p - q)[xs.length >> 1]

/** Il livello del click nel microfono: il secondo più alto, così un rumore isolato non conta. */
export const bleedOf = (peaks: number[]) => [...peaks].sort((a, b) => b - a)[Math.min(1, peaks.length - 1)] ?? 0

/** Soglia fra il click sentito dal microfono e il colpo più debole. null se sono troppo vicini. */
export function pickGate(bleed: number, hits: number[]): number | null {
  const lo = Math.max(bleed, 0.0004)
  const hi = Math.min(...hits)
  if (!hits.length || hi < lo * 1.8) return null
  return Math.max(lo * 1.35, Math.min(Math.sqrt(lo * hi), hi * 0.5))
}
