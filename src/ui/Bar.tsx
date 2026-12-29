import { useRef } from 'react'
import { askInstall, isIOS, useCanInstall } from '../install'
import { Icon, type IconName } from './icons'

export interface BarItem { id: string; name: string; icon: IconName }

/** La barra delle sezioni: in basso sul telefono, di lato sugli schermi larghi. */
export function Bar({ items, current }: { items: BarItem[]; current: string }) {
  const canInstall = useCanInstall()
  const help = useRef<HTMLDialogElement>(null)
  const install = async () => {
    if (!(await askInstall())) help.current?.showModal()
  }
  return (
    <>
      <nav className="bar" aria-label="Sezioni">
        {items.map((t) => (
          <a key={t.id} href={`#${t.id}`} aria-current={t.id === current ? 'page' : undefined}><Icon name={t.icon} />{t.name}</a>
        ))}
        {canInstall && <button className="install" onClick={install}><Icon name="installa" />Installa</button>}
      </nav>
      <dialog ref={help} className="help" aria-labelledby="help-title">
        <h2 id="help-title">Installa Battimani</h2>
        {isIOS
          ? <p>Tocca Condividi <Icon name="condividi" /> nel browser, poi "Aggiungi alla schermata Home".</p>
          : <p>Apri il menu del browser e scegli "Installa app", "Aggiungi a schermata Home" o, su Safari per Mac, "Aggiungi al Dock". Se la voce non c'è, questo browser non installa app: prova con Chrome o Edge.</p>}
        <form method="dialog"><button className="ghost">Ho capito</button></form>
      </dialog>
    </>
  )
}
