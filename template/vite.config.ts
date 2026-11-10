import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The web app lives in apps/web and builds to static files. In development,
// /api goes to the app's server.
export default defineConfig({
  root: 'apps/web',
  plugins: [react(), tailwindcss()],
  server: { port: 5173, proxy: { '/api': 'http://127.0.0.1:8080' } },
  build: { outDir: '../../.bundle/web', emptyOutDir: true },
})
