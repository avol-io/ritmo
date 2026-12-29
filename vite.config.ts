import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Un unico index.html, font compresi: si apre anche senza server e senza rete.
export default defineConfig({ base: './', plugins: [react(), viteSingleFile()] })
