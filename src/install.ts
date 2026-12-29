import { useSyncExternalStore } from 'react'

interface InstallPrompt extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const standalone = matchMedia('(display-mode: standalone)')
/** Chrome e simili avvisano quando l'app si può installare; se tacciono, di solito c'è già. */
const announces = 'onbeforeinstallprompt' in window
let prompt: InstallPrompt | null = null
let offered = !announces
let installed = false

const subs = new Set<() => void>()
const tell = () => subs.forEach((f) => f())

// L'avviso può arrivare prima che React sia pronto: si ascolta da subito.
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  prompt = e as InstallPrompt
  offered = true
  installed = false
  tell()
})
addEventListener('appinstalled', () => { installed = true; prompt = null; tell() })
standalone.addEventListener('change', tell)

const canInstall = () =>
  offered && !installed && !standalone.matches && !(navigator as { standalone?: boolean }).standalone

export const useCanInstall = () =>
  useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, canInstall)

/** Apre la richiesta del browser. Restituisce false se non c'è: allora bisogna spiegare come fare a mano. */
export async function askInstall(): Promise<boolean> {
  const p = prompt
  if (!p) return false
  prompt = null // ogni avviso vale una volta sola
  await p.prompt()
  if ((await p.userChoice).outcome === 'accepted') { installed = true; tell() }
  return true
}

export const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

export function registerWorker() {
  if (import.meta.env.PROD && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => { /* senza, l'app funziona lo stesso ma solo in rete */ })
  }
}
