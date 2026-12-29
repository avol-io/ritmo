import { useEffect, useRef } from 'react'

/** Chiama `f` a ogni fotogramma finché `on` è vero. */
export function useFrame(on: boolean, f: () => void) {
  const ref = useRef(f)
  ref.current = f
  useEffect(() => {
    if (!on) return
    let id = requestAnimationFrame(function loop() {
      ref.current()
      id = requestAnimationFrame(loop)
    })
    return () => cancelAnimationFrame(id)
  }, [on])
}

/** Tiene acceso lo schermo e ferma tutto se si lascia la pagina. */
export function useRunning(on: boolean, stop: () => void) {
  const ref = useRef(stop)
  ref.current = stop
  useEffect(() => {
    if (!on) return
    let lock: WakeLockSentinel | undefined
    let done = false
    navigator.wakeLock?.request('screen').then((l) => { if (done) void l.release(); else lock = l }, () => {})
    const leave = () => ref.current()
    addEventListener('pagehide', leave)
    return () => {
      done = true
      lock?.release().catch(() => {})
      removeEventListener('pagehide', leave)
    }
  }, [on])
  useEffect(() => () => ref.current(), [])
}
