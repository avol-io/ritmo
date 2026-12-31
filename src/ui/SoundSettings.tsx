import { useEffect, useRef, useState } from 'react'
import { audio, play, wake, type Sound } from '../audio/engine'
import type { Voice } from '../logic/feedback'
import { DEFAULT_SOUNDS, PITCH, STANDARD, VOICES, VOICE_NAMES, sameSound, type SoundSpec, type Timbre } from '../logic/sounds'
import { outputOf, patch, settings, untested } from '../store'
import { Choice, Slider } from './controls'

const SOUND_OF: Record<Voice, Sound> = { ok: 'beat', early: 'early', late: 'late', weak: 'weak' }
const TIMBRES: { v: Timbre; name: string }[] = [
  { v: 'click', name: 'Click' }, { v: 'legno', name: 'Legno' }, { v: 'campana', name: 'Campana' }, { v: 'ronzio', name: 'Ronzio' }, { v: 'tamburo', name: 'Tamburo' },
]
const SPAN = Math.log(PITCH.max / PITCH.min)
const toStep = (hz: number) => Math.round((Math.log(hz / PITCH.min) / SPAN) * 100)
const toHz = (step: number) => Math.round(PITCH.min * Math.exp((step / 100) * SPAN))

/** Un avviso se un suono è cambiato dopo che il microfono ha imparato a ignorarlo. */
export function SoundNudge() {
  const names = untested(settings.use()).map((v) => VOICE_NAMES[v])
  if (!names.length) return null
  return <p className="nudge">Hai cambiato dei suoni ({names.join(', ')}): non so ancora se disturbano il microfono. <a href="#microfono">Rifai la sensibilità</a></p>
}

export function SoundSettings() {
  const s = settings.use()
  const [voice, setVoice] = useState<Voice>('ok')
  const timer = useRef(0)
  const spec = s.sounds[voice]
  useEffect(() => () => clearTimeout(timer.current), [])

  const listen = async (v = voice) => {
    await wake('playback')
    const now = settings.get()
    if (!now.sounds[v].volume) return
    play(audio().destination, audio().currentTime + 0.03, SOUND_OF[v], now.volume, now.input !== 'tocco' && outputOf(now) === 'altoparlante')
  }
  /** Trascinando un cursore si sente solo il valore a cui ci si ferma. */
  const change = (p: Partial<SoundSpec>) => {
    patch({ sounds: { ...s.sounds, [voice]: { ...spec, ...p } } })
    clearTimeout(timer.current)
    timer.current = window.setTimeout(listen, 150)
  }
  const twin = voice !== 'ok' && spec.volume > 0 && sameSound(spec, s.sounds.ok)

  return (
    <>
      <Choice label="Quale suono" value={voice} onChange={(v) => { setVoice(v); listen(v) }}
        options={VOICES.map((v) => ({ v, name: VOICE_NAMES[v] }))}
        note={voice === 'ok' ? 'Vale anche per il metronomo e i 4 battiti di avvio, dove non si può azzittire.' : 'Si sente con "Feedback con click" acceso, in "A tempo".'} />
      <div className="grid">
        <Choice label="Tipo" value={spec.type} onChange={(type) => change({ type })} options={TIMBRES} />
        <Choice label="Ripetizione" value={spec.double ? 1 : 0} onChange={(v) => change({ double: !!v })}
          options={[{ v: 0, name: 'Una volta' }, { v: 1, name: 'Due di fila' }]} />
        <Slider label="Acutezza" value={toStep(spec.pitch)} min={0} max={100} show={`${spec.pitch} Hz`} onChange={(x) => change({ pitch: toHz(x) })}
          note={s.input !== 'tocco' && outputOf(s) === 'altoparlante' ? 'Senza cuffie rendo tutti i suoni più gravi, così il microfono li ignora.' : undefined} />
        <Slider label="Volume del suono" value={spec.volume} min={0} max={1} step={0.02} show={spec.volume ? `${Math.round(spec.volume * 100)}%` : 'Muto'} onChange={(volume) => change({ volume })} />
      </div>
      {twin && <p className="note">Ora è uguale al click principale: non lo distinguerai.</p>}
      <div className="presets">
        <button className="ghost" disabled={!spec.volume} onClick={() => listen()}>Ascolta</button>
        <button className="ghost" disabled={sameSound(spec, STANDARD)} onClick={() => change(STANDARD)}>Riporta al click normale</button>
        <button className="ghost" onClick={() => patch({ sounds: DEFAULT_SOUNDS })}>Ripristina tutti i suoni iniziali</button>
      </div>
    </>
  )
}
