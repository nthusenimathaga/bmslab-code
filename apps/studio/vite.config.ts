import { request } from 'node:http'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { nitro } from 'nitro/vite'
import { defineConfig, type Plugin } from 'vite'

// For working on the studio's pages without rebuilding its image: `pnpm dev` here, with the
// cluster's API on port 3001 (kubectl -n bmslab port-forward svc/api 3001:3001).
const api = process.env.API_URL ?? 'http://localhost:3001'
// The API only accepts changes from the studio's own address, so the dev server speaks as it.
const studio = process.env.STUDIO_URL ?? 'https://build.bmslab.localhost'

/** In development, pass /api to the API the way Caddy does in the cluster. */
const apiProxy = (): Plugin => ({
  name: 'bms-api-proxy',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (!req.url?.startsWith('/api/')) return next()
      const target = new URL(req.url, api)
      const upstream = request(target, { method: req.method, headers: { ...req.headers, host: target.host, origin: studio } }, (answer) => {
        res.writeHead(answer.statusCode ?? 502, answer.headers)
        answer.pipe(res)
      })
      upstream.on('error', () => {
        res.writeHead(502, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ code: 'offline', message: `The API is not answering on ${api}.` }))
      })
      req.pipe(upstream)
    })
  },
})

export default defineConfig({
  server: { port: 3000 },
  // The proxy goes first so it sees /api before Start does. React's plugin must come after Start's.
  plugins: [apiProxy(), tanstackStart(), nitro(), viteReact()],
})
