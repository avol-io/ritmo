import { useEffect, useState } from 'react'
import { Calibrate } from './screens/Calibrate'
import { Echo } from './screens/Echo'
import { Metronome } from './screens/Metronome'
import { Practice } from './screens/Practice'
import { Trends } from './screens/Trends'

const TABS = [
  { id: 'metronomo', name: 'Metronomo', View: Metronome },
  { id: 'a-tempo', name: 'A tempo', View: Practice },
  { id: 'eco', name: 'Eco', View: Echo },
  { id: 'tendenze', name: 'Tendenze', View: Trends },
  { id: 'microfono', name: 'Microfono', View: Calibrate },
]
const current = () => TABS.find((t) => `#${t.id}` === location.hash) ?? TABS[1]

export function App() {
  const [tab, setTab] = useState(current)
  useEffect(() => {
    const go = () => setTab(current())
    addEventListener('hashchange', go)
    return () => removeEventListener('hashchange', go)
  }, [])
  return (
    <>
      <header>
        <strong>Battimani</strong>
        <nav aria-label="Sezioni">
          {TABS.map((t) => <a key={t.id} href={`#${t.id}`} aria-current={t.id === tab.id ? 'page' : undefined}>{t.name}</a>)}
        </nav>
      </header>
      <main><tab.View key={tab.id} /></main>
    </>
  )
}
