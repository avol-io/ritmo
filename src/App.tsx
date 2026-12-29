import { useEffect, useState, type ComponentType } from 'react'
import { Calibrate } from './screens/Calibrate'
import { Echo } from './screens/Echo'
import { Metronome } from './screens/Metronome'
import { Practice } from './screens/Practice'
import { Settings } from './screens/Settings'
import { Trends } from './screens/Trends'
import { Bar, type BarItem } from './ui/Bar'

const TABS: (BarItem & { View: ComponentType })[] = [
  { id: 'metronomo', name: 'Metronomo', icon: 'metronomo', View: Metronome },
  { id: 'a-tempo', name: 'A tempo', icon: 'bersaglio', View: Practice },
  { id: 'eco', name: 'Eco', icon: 'eco', View: Echo },
  { id: 'tendenze', name: 'Tendenze', icon: 'tendenze', View: Trends },
  { id: 'impostazioni', name: 'Impostazioni', icon: 'impostazioni', View: Settings },
]
/** La calibrazione non sta nella barra: ci si arriva dalle impostazioni e dagli avvisi. */
const PAGES = [...TABS.map((t) => ({ id: t.id, tab: t.id, View: t.View })), { id: 'microfono', tab: 'impostazioni', View: Calibrate }]
const current = () => PAGES.find((p) => `#${p.id}` === location.hash) ?? PAGES[1]

export function App() {
  const [page, setPage] = useState(current)
  useEffect(() => {
    const go = () => { setPage(current()); scrollTo(0, 0) }
    addEventListener('hashchange', go)
    return () => removeEventListener('hashchange', go)
  }, [])
  return (
    <>
      <header><strong>Battimani</strong></header>
      <Bar items={TABS} current={page.tab} />
      <main><page.View key={page.id} /></main>
    </>
  )
}
