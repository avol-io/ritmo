import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Un unico index.html, font compresi. Da public/ arrivano solo i file per installarla come app.
export default defineConfig({ base: './', plugins: [react(), viteSingleFile()] })
