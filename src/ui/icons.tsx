import type { ReactNode } from 'react'

/** Icone disegnate a mano su una griglia 24×24, a tratto, nel colore del testo. */
const DRAWINGS = {
  metronomo: <><path d="M8.5 3h7L20 21H4z" /><path d="M5.2 16h13.6M12 16l5.5-10.5" /></>,
  bersaglio: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4.5" /><circle cx="12" cy="12" r="1" fill="currentColor" /></>,
  eco: <><circle cx="5" cy="12" r="2" fill="currentColor" /><path d="M10 7.5a7 7 0 0 1 0 9M14 5a11 11 0 0 1 0 14M18 2.5a15.5 15.5 0 0 1 0 19" /></>,
  tendenze: <><path d="M3 3v18h18" /><path d="M7 16l4-5 3.5 3L20 7" /><path d="M15.5 7H20v4.5" /></>,
  impostazioni: <><circle cx="12" cy="12" r="6.5" /><circle cx="12" cy="12" r="2" />
    <path strokeWidth="3.6" strokeLinecap="butt" d="M12 5.5V2M12 18.5V22M5.5 12H2M18.5 12H22M7.4 7.4L4.93 4.93M16.6 16.6l2.47 2.47M7.4 16.6l-2.47 2.47M16.6 7.4l2.47-2.47" /></>,
  installa: <><path d="M12 3v12M7 10.5l5 5 5-5" /><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" /></>,
  condividi: <><path d="M12 15V3M8 6.5L12 2.5l4 4" /><path d="M8 10H6v11h12V10h-2" /></>,
  meno: <path d="M5 12h14" />,
  piu: <path d="M5 12h14M12 5v14" />,
  giusto: <path d="M5 12.5l4.5 4.5L19 7" />,
  saltato: <path d="M6 6l12 12M18 6L6 18" />,
  prima: <path d="M20 12H4M10 6l-6 6 6 6" />,
  dopo: <path d="M4 12h16M14 6l6 6-6 6" />,
} satisfies Record<string, ReactNode>

export type IconName = keyof typeof DRAWINGS

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {DRAWINGS[name]}
    </svg>
  )
}
