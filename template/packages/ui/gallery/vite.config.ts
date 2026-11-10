import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The kit's gallery: every component on one page, for checking it against the design boards.
export default defineConfig({
  plugins: [react()],
  server: { port: 5199 },
})
