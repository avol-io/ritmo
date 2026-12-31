import { describe, expect, it } from 'vitest'
import { OnsetDetector } from '../src/audio/detector'
import { Feedback, type Voice } from '../src/logic/feedback'
import { Judge, MAX_POINT, PROBES, advance, allStreaks, emptyScore } from '../src/logic/judge'
import { disturbing, hearingLag, levelsOf, measureDelay, pickGate, PROBE_HZ } from '../src/logic/calibration'
import { exerciseById, isSilent, minGap, slots } from '../src/logic/patterns'
import { PITCH, STANDARD, darkCap, darkPitch, notesOf, riskier } from '../src/logic/sounds'
import { change, histogram, median, progress, wobble, type Session } from '../src/logic/stats'

const SR = 48000
let seed = 1
const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
const buf = (sec: number, floor = 0.001) => Float32Array.from({ length: SR * sec }, () => noise() * floor)

function clap(b: Float32Array, t: number, amp: number) {
  for (let i = 0; i < SR * 0.25; i++) {
    const s = i / SR
    b[Math.round(t * SR) + i] += noise() * amp * (Math.min(1, s / 0.001) * Math.exp(-s / 0.012) + 0.08 * Math.exp(-s / 0.07))
  }
}
/** Sillaba: attacco di 30 ms, tenuta, coda. */
function syllable(b: Float32Array, t: number, dur: number, amp: number) {
  for (let i = 0; i < SR * dur; i++) {
    const s = i / SR
    const e = Math.min(1, s / 0.03) * Math.min(1, (dur - s) / 0.05)
    b[Math.round(t * SR) + i] += amp * e * (Math.sin(2 * Math.PI * 140 * s) + 0.5 * Math.sin(2 * Math.PI * 420 * s))
  }
}
function run(b: Float32Array, d: OnsetDetector, block = 512) {
  const out: number[] = []
  for (let i = 0; i < b.length; i += block) out.push(...d.process(b.subarray(i, i + block), i / SR).map((o) => o.t))
  return out
}
/** Passa-alto RBJ, come i BiquadFilter usati dall'app senza cuffie. */
function highpass(b: Float32Array, f: number) {
  const w = (2 * Math.PI * f) / SR, a = Math.sin(w) / (2 * Math.SQRT1_2), c = Math.cos(w), a0 = 1 + a
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  return b.map((x) => {
    const y = (((1 + c) / 2) * (x + x2) - (1 + c) * x1 + 2 * c * y1 - (1 - a) * y2) / a0
    x2 = x1; x1 = x; y2 = y1; y1 = y
    return y
  })
}

describe('rilevamento', () => {
  it('trova ogni battito di mani, forte o piano, entro 4 ms', () => {
    const b = buf(6)
    const at = Array.from({ length: 10 }, (_, i) => 0.5 + i * 0.5 + (i % 3) * 0.013)
    at.forEach((t, i) => clap(b, t, i % 2 ? 0.8 : 0.15))
    const got = run(b, new OnsetDetector(SR, { mode: 'mani', threshold: 0.03, refractory: 0.09 }))
    expect(got).toHaveLength(10)
    got.forEach((t, i) => expect(Math.abs(t - at[i])).toBeLessThan(0.004))
  })

  it('separa i colpi ravvicinati di un triple step veloce', () => {
    const b = buf(2)
    const at = [0.5, 0.7, 0.8, 1.1]
    at.forEach((t) => clap(b, t, 0.6))
    expect(run(b, new OnsetDetector(SR, { mode: 'mani', threshold: 0.03, refractory: 0.09 }))).toHaveLength(4)
  })

  it('sente la voce una volta per numero anche con due sillabe', () => {
    const b = buf(5)
    const at = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4]
    at.forEach((t, i) => { syllable(b, t, 0.16, 0.2); if (i % 2) syllable(b, t + 0.18, 0.14, 0.15) })
    const got = run(b, new OnsetDetector(SR, { mode: 'voce', threshold: 0.02, refractory: 0.325 }))
    expect(got).toHaveLength(8)
    got.forEach((t, i) => expect(Math.abs(t - at[i])).toBeLessThan(0.03))
  })

  it('senza cuffie ignora il click grave e sente solo le mani', () => {
    const b = buf(5)
    for (let k = 0; k < 8; k++)
      for (let i = 0; i < SR * 0.1; i++) {
        const s = i / SR
        b[Math.round((0.5 + k * 0.5) * SR) + i] += 0.5 * Math.min(1, s / 0.006) * Math.exp(-s / 0.03) * Math.sin(2 * Math.PI * 480 * s)
      }
    const only = highpass(highpass(b, 2400), 2400)
    expect(run(only, new OnsetDetector(SR, { mode: 'mani', threshold: 0.02, refractory: 0.09 }))).toHaveLength(0)
    ;[1.02, 2.01, 3.5].forEach((t) => clap(b, t, 0.5))
    const both = highpass(highpass(b, 2400), 2400)
    expect(run(both, new OnsetDetector(SR, { mode: 'mani', threshold: 0.02, refractory: 0.09 }))).toHaveLength(3)
  })

  it('tace sul rumore di fondo', () => {
    expect(run(buf(5, 0.02), new OnsetDetector(SR, { mode: 'mani', threshold: 0.005, refractory: 0.09 }))).toHaveLength(0)
  })
})

describe('calibrazione', () => {
  it('sceglie il ritardo delle luci: a mano, browser, calibrazione, minimo', () => {
    expect(hearingLag({ light: 0, reported: 0.1, latency: 225 })).toBe(0)
    expect(hearingLag({ light: null, reported: 0.1, latency: 225 })).toBe(0.1)
    expect(hearingLag({ reported: 0, latency: 225, base: 0.01 })).toBeCloseTo(0.2)
    expect(hearingLag({ latency: 10, base: 0.01 })).toBe(0.01)
    expect(hearingLag({ latency: null })).toBe(0)
  })
  const clicks = Array.from({ length: 8 }, (_, i) => 0.5 + i * 0.5)
  const record = (delay: number, amp: number, floor: number) => {
    const b = buf(5.2, floor)
    for (const c of clicks)
      for (let i = 0; i < SR * 0.05; i++) {
        const s = i / SR
        b[Math.round((c + delay) * SR) + i] += amp * Math.min(1, s / 0.001) * Math.exp(-s / 0.01) * Math.sin(2 * Math.PI * PROBE_HZ * s)
      }
    return Array.from({ length: Math.floor(b.length / 512) }, (_, i) => ({ t: i * 512 / SR, b: b.slice(i * 512, i * 512 + 512) }))
  }
  it('misura il ritardo anche con un suono debolissimo, coperto dal fruscio', () => {
    for (const d of [0.02, 0.106, 0.31]) {
      expect(Math.abs(measureDelay(record(d, 0.3, 0.001), SR, clicks)! - d)).toBeLessThan(0.003)
      expect(Math.abs(measureDelay(record(d, 0.002, 0.003), SR, clicks)! - d)).toBeLessThan(0.004)
    }
  })
  it('non inventa un ritardo dal solo rumore', () => {
    for (let i = 0; i < 5; i++) expect(measureDelay(record(0.1, 0, 0.01), SR, clicks)).toBeNull()
  })
  it('mette la soglia fra click e mani, o ammette che non si può', () => {
    const g = pickGate(0.01, [0.2, 0.1, 0.3, 0.15])!
    expect(g).toBeGreaterThan(0.0135)
    expect(g).toBeLessThanOrEqual(0.05)
    expect(pickGate(0.01, [0.02])!).toBeLessThan(0.02)
    expect(pickGate(0.01, [0.015, 0.2])).toBeNull()
  })
  it('dice quale suono disturba, senza farsi ingannare da un rumore isolato', () => {
    const levels = levelsOf([
      { name: 'click', peak: 0.01 }, { name: 'anticipo', peak: 0.08 }, { name: 'ritardo', peak: 0.5 },
      { name: 'ritardo', peak: 0.004 }, { name: 'anticipo', peak: 0.07 }, { name: 'click', peak: 0.012 },
    ])
    expect(levels).toEqual([{ name: 'anticipo', level: 0.07 }, { name: 'click', level: 0.01 }, { name: 'ritardo', level: 0.004 }])
    expect(disturbing(levels, 0.1, 1.8)).toEqual(['anticipo'])
    expect(disturbing(levels, 0.5, 4)).toEqual([])
  })
})

describe('giudizio', () => {
  const judge = (extras = false) => {
    const j = new Judge({ tolerance: 50, ignoreExtras: extras })
    ;[1, 1.5, 2].forEach((time) => j.expect({ time, before: 0.25, after: 0.25 }))
    return j
  }
  it('distingue a tempo, anticipo, ritardo e salto', () => {
    const j = judge()
    expect(j.hit(1.03)).toMatchObject({ kind: 'ok', delta: 30 })
    expect(j.hit(1.4)).toMatchObject({ kind: 'early', delta: -100 })
    expect(j.sweep(2.1)).toHaveLength(0)
    expect(j.sweep(2.3)).toMatchObject([{ kind: 'miss' }])
  })
  it('un salto viene contato prima del colpo che lo segue', () => {
    expect(judge().take(1.52).map((r) => r.kind)).toEqual(['miss', 'ok'])
  })
  it('il secondo colpo sullo stesso battito è in più', () => {
    const j = judge()
    j.hit(1)
    expect(j.hit(1.12)?.kind).toBe('extra')
    const v = judge(true)
    v.hit(1)
    expect(v.hit(1.12)).toBeNull()
  })
  it('sul 2 e 4 un colpo sull\'1 è in più, non un forte ritardo', () => {
    const beat = 0.5
    const j = new Judge({ tolerance: 50 })
    slots(exerciseById('backbeat').hits, 4, 2 / 3).forEach((s) => j.expect({ time: s.at * beat, before: s.before * beat, after: s.after * beat }))
    expect(j.hit(0)?.kind).toBe('extra')
    expect(j.hit(0.52)?.kind).toBe('ok')
  })
  describe('costanza', () => {
    const steady = (offset: number) => {
      const j = new Judge({ tolerance: 50, steady: true })
      for (let i = 1; i <= 20; i++) j.expect({ time: i, before: 0.25, after: 0.25 })
      const probes = Array.from({ length: PROBES }, (_, i) => j.hit(i + 1 + offset)!)
      return { j, probes }
    }
    it('i primi colpi trovano il punto, poi si giudica da lì', () => {
      const { j, probes } = steady(-0.08)
      expect(probes.map((r) => r.probe)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
      expect(j.point).toBe(-80)
      expect(j.hit(8.91)).toMatchObject({ kind: 'ok', delta: -90, off: -10 })
      expect(j.hit(10)).toMatchObject({ kind: 'late', delta: 0, off: 80 })
      expect(j.hit(10.92)?.probe).toBeUndefined()
    })
    it('il punto non insegue chi scivola', () => {
      const { j } = steady(0)
      expect([9, 10, 11, 12].map((t, i) => j.hit(t + i * 0.02)!.kind)).toEqual(['ok', 'ok', 'ok', 'late'])
      expect(j.point).toBe(0)
    })
    it('il punto ha un limite, e le finestre si spostano con lui', () => {
      const { j } = steady(0.2)
      expect(j.point).toBe(MAX_POINT)
      expect(j.sweep(9.3)).toHaveLength(0)
      expect(j.hit(9.3)).toMatchObject({ kind: 'late', delta: 300 })
      expect(j.sweep(10.4)).toMatchObject([{ kind: 'miss' }])
    })
  })
  it('un errore chiude la serie e si ricomincia', () => {
    const s = [true, true, false, false, true].reduce(advance, emptyScore)
    expect(s).toEqual({ current: 1, streaks: [2] })
    expect(allStreaks(s)).toEqual([2, 1])
  })
})

describe('feedback con click', () => {
  const setup = (times: number[]) => {
    const f = new Feedback(0.5)
    const heard: Voice[] = []
    const add = (t: number, now = 0) => {
      const i = heard.push('ok') - 1
      f.click(t, now, (v) => { heard[i] = v })
    }
    times.forEach((t) => add(t))
    return { f, heard, add }
  }
  it('cambia solo il click successivo, poi torna normale', () => {
    const { f, heard } = setup([1, 1.5, 2, 2.5])
    f.note('late', 1.1)
    f.note('ok', 1.6)
    f.note('early', 2.1)
    expect(heard).toEqual(['ok', 'late', 'ok', 'early'])
  })
  it('un click ormai imminente non si tocca: tocca al seguente', () => {
    const { f, heard } = setup([1, 1.5])
    f.note('early', 0.99)
    expect(heard).toEqual(['ok', 'early'])
  })
  it('un salto si sente anche se il colpo dopo è buono', () => {
    const { f, heard } = setup([1, 1.5])
    f.note('miss', 1.1)
    f.note('ok', 1.1)
    expect(heard).toEqual(['ok', 'weak'])
  })
  it('dopo il silenzio il primo click parla dell\'ultimo colpo', () => {
    const { f, heard, add } = setup([])
    f.note('late', 1)
    add(3, 2.4)
    f.note('ok', 2.6)
    expect(heard).toEqual(['ok'])
    f.note('early', 2.9)
    expect(heard).toEqual(['early'])
  })
})

describe('suoni', () => {
  it('muto non suona, ripetuto suona due volte', () => {
    expect(notesOf({ ...STANDARD, volume: 0 }, false)).toEqual([])
    expect(notesOf({ ...STANDARD, double: true }, false).map((n) => n.at)).toEqual([0, 0.085])
  })
  it('senza cuffie le componenti acute restano piano e le altezze in ordine', () => {
    for (const type of ['click', 'legno', 'campana', 'ronzio', 'tamburo'] as const) {
      for (const pitch of [PITCH.min, PITCH.max, PITCH.max * 1.5]) // l'ultimo è l'accento
        for (const n of notesOf({ type, double: false, pitch, volume: 1 }, true)) expect(n.v).toBeLessThanOrEqual(darkCap(n.from ?? n.f))
    }
    expect(darkPitch(400)).toBeLessThan(darkPitch(1900))
  })
  it('va riprovato solo ciò che può arrivare più forte', () => {
    expect(riskier({ ...STANDARD, volume: 0.3 }, STANDARD)).toBe(false)
    expect(riskier({ ...STANDARD, type: 'campana', volume: 0 }, STANDARD)).toBe(false)
    expect(riskier({ ...STANDARD, pitch: 2000 }, STANDARD)).toBe(true)
    expect(riskier({ ...STANDARD, type: 'campana' }, STANDARD)).toBe(true)
  })
})

describe('schemi', () => {
  it('lo swing sposta solo il levare', () => {
    const s = slots(exerciseById('sei').hits, 6, 2 / 3)
    expect(s.map((x) => +x.at.toFixed(2))).toEqual([0, 1, 2, 2.67, 3, 4, 4.67, 5])
    expect(minGap(s, 6)).toBeCloseTo(1 / 3)
  })
  it('battute mute: due sì, due no', () => {
    expect([0, 7, 8, 15, 16].map((b) => isSilent(b, 4, 2))).toEqual([false, false, true, true, false])
    expect([0, 5, 6, 11, 12].map((b) => isSilent(b, 6, 1))).toEqual([false, false, true, true, false])
  })
})

it('statistiche', () => {
  expect(median([5, -10, 20])).toBe(5)
  const h = histogram([-500, 0, 9, 11, 500])
  expect(h).toHaveLength(15)
  expect([h[0].n, h[7].n, h[8].n, h[14].n]).toEqual([1, 2, 1, 1])
})

describe('progressi', () => {
  const day = (d: number, wide: number, shift = 0, n = 24): Session => ({
    at: new Date(2026, 0, d, 18).getTime(), exercise: 'battere', input: 'mani', bpm: 120, tolerance: 50,
    heard: Array.from({ length: n }, (_, i) => shift + (i % 2 ? wide : -wide)), silent: [], ok: n, total: n, streaks: [],
  })
  it('una calibrazione diversa non conta come irregolarità', () => {
    expect(wobble([day(1, 20), day(1, 20, 90)])).toBe(20)
  })
  it('un punto al giorno, senza i giorni con pochi colpi', () => {
    expect(progress([day(2, 20), day(1, 30), day(2, 20), day(3, 5, 0, 10)]).map((p) => [p.value, p.n])).toEqual([[30, 24], [20, 48]])
  })
  it('oltre 30 giorni passa alle settimane, dal lunedì', () => {
    const ps = progress(Array.from({ length: 40 }, (_, i) => day(i + 1, 20)))
    expect(ps).toHaveLength(7)
    expect(ps.every((p) => p.weekly && new Date(p.at).getDay() === 1)).toBe(true)
  })
  it('dice se migliori solo con abbastanza punti e una differenza vera', () => {
    const run = (xs: number[]) => change(progress(xs.map((x, i) => day(i + 1, x))))
    expect(run([40, 30, 20])).toBeNull()
    expect(run([40, 38, 33, 30, 25, 24])).toEqual({ from: 39, to: 25, dir: -1 })
    expect(run([30, 31, 29, 30, 31, 29])?.dir).toBe(0)
  })
})
