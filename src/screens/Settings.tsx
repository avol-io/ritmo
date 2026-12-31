import { calOf, outputOf, settings } from '../store'
import { InputSettings } from '../ui/InputSettings'
import { SoundNudge, SoundSettings } from '../ui/SoundSettings'

export function Settings() {
  const s = settings.use()
  const cal = calOf(s)
  const done = cal.latency !== null && cal[s.input === 'voce' ? 'voce' : 'mani'] !== null
  return (
    <>
      <section className="stage">
        <h1>Impostazioni</h1>
        <p className="aside">
          {s.input === 'tocco' ? 'Stai usando il tocco: il microfono serve solo per mani e voce.'
            : `Microfono ${done ? 'calibrato' : 'da calibrare'} per ${s.input === 'voce' ? 'la voce' : 'le mani'}, ${outputOf(s) === 'cuffie' ? 'in cuffia' : "con l'altoparlante"}.`}
        </p>
        <a className="go" href="#microfono">{done ? 'Ricalibra' : 'Calibra'}</a>
      </section>
      <SoundNudge />
      <section className="panel">
        <h2>I suoni</h2>
        <SoundSettings />
        <h2>Come suoni</h2>
        <div className="grid"><InputSettings disabled={false} /></div>
        <p className="note">Valgono per tutti gli esercizi.</p>
      </section>
    </>
  )
}
