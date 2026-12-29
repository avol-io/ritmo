import { calOf, gateOf, patch, patchCal, settings, toleranceOf } from '../store'
import { Choice, Slider } from './controls'

/** La stessa soglia in dB, mostrata al contrario: più alta è, più piano si può battere. */
export function Sensitivity({ disabled }: { disabled: boolean }) {
  const s = settings.use()
  const v = Math.round((-gateOf(s) - 10) / 0.55)
  return (
    <Slider label="Sensibilità microfono" value={v} min={0} max={100} show={`${v}%`} disabled={disabled}
      onChange={(x) => patchCal({ [s.input === 'voce' ? 'voce' : 'mani']: -10 - x * 0.55 })}
      note={<>Alzala se salta dei colpi, abbassala se conta il click o i rumori. <a href="#microfono">La calibrazione</a> la sceglie da sola.</>} />
  )
}

/** Come si batte e quanto si è severi: comune ad "A tempo" ed "Eco". */
export function InputSettings({ disabled }: { disabled: boolean }) {
  const s = settings.use()
  return (
    <>
      <Choice label="Batti con" value={s.input} disabled={disabled} onChange={(input) => patch({ input })}
        options={[{ v: 'mani', name: 'Mani' }, { v: 'voce', name: 'Voce' }, { v: 'tocco', name: 'Tocco' }]}
        note={s.input === 'tocco' ? 'Tocca il palco o premi la barra spaziatrice.' : s.input === 'voce' ? 'Conta ad alta voce: ascolto quando parli, non che cosa dici.' : undefined} />
      {s.input === 'mani' && (
        <Choice label="Ascolti il click da" value={s.headphones ? 1 : 0} disabled={disabled} onChange={(v) => patch({ headphones: !!v })}
          options={[{ v: 1, name: 'Cuffie' }, { v: 0, name: 'Altoparlante' }]}
          note={s.headphones ? undefined : 'Uso un click grave, che il microfono riesce a ignorare. Se cambi molto il volume, ricalibra.'} />
      )}
      {s.input === 'voce' && <p className="note">Con la voce servono le cuffie, altrimenti il microfono sente anche il click.</p>}
      <Choice label="Tolleranza" value={s.tolerance} disabled={disabled} onChange={(tolerance) => patch({ tolerance })}
        options={[{ v: 80, name: 'Facile' }, { v: 50, name: 'Media' }, { v: 30, name: 'Difficile' }]}
        note={`Vale entro ±${toleranceOf(s)} ms${s.input === 'voce' ? ', 30 in più perché la voce attacca più piano' : ''}.`} />
      {s.input !== 'tocco' && (
        <Sensitivity disabled={disabled} />
      )}
      <Slider label="Volume" value={s.volume} min={0} max={1} step={0.05} show={`${Math.round(s.volume * 100)}%`} onChange={(volume) => patch({ volume })} />
    </>
  )
}

export function CalibrationNudge() {
  const s = settings.use()
  if (s.input === 'tocco' || (calOf(s).latency !== null && calOf(s)[s.input] !== null)) return null
  return <p className="nudge">Il microfono non è ancora calibrato {s.input === 'voce' ? 'per la voce' : s.headphones ? 'per le cuffie' : "per l'altoparlante"}: potrei contare il click o sbagliare i ritardi. <a href="#microfono">Calibra ora</a></p>
}
