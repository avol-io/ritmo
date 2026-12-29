import { createRoot } from 'react-dom/client'
import '@fontsource/bowlby-one/latin-400.css'
import '@fontsource-variable/figtree/wght.css'
import './styles.css'
import { App } from './App'
import { registerWorker } from './install'

createRoot(document.getElementById('root')!).render(<App />)
registerWorker()
