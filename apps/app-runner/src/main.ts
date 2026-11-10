import { execFile } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { ReadableStream } from 'node:stream/web'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { loadEnv } from '@bms/shared'
import fastifyStatic from '@fastify/static'
import Fastify, { type FastifyPluginAsync } from 'fastify'
import { z } from 'zod'

/**
 * The one program every app runs on. It loads a version's bundle, serves the app's API
 * from the bundle's server code and the web app from its static files.
 *
 * bundle/
 *   server/index.cjs   default export: a Fastify plugin holding the app's /api routes
 *   web/               the built web app
 */

const config = loadEnv({
  PORT: z.coerce.number().default(8080),
  // A bundle already on disk, as the build gates use. A pod leaves this out and fetches its version.
  BUNDLE_DIR: z.string().optional(),
  BUNDLE_VERSION: z.string().optional(),
  // The app's SDK reads these three; checking them here makes a bad start fail at once.
  GATEWAY_URL: z.string().url(),
  GATEWAY_TOKEN: z.string().min(1),
  DATABASE_URL: z.string().url(),
})

/** Download this version's bundle from the gateway and unpack it. /tmp is the pod's only writable folder. */
async function fetchBundle(version: string): Promise<string> {
  const dir = '/tmp/bundle'
  const archive = '/tmp/bundle.tgz'
  await mkdir(dir, { recursive: true })
  const res = await fetch(`${config.GATEWAY_URL}/v1/bundle/${version}`, {
    headers: { authorization: `Bearer ${config.GATEWAY_TOKEN}` },
  })
  if (!res.ok || !res.body) throw new Error(`Could not fetch bundle ${version}: gateway answered ${res.status}`)
  await pipeline(Readable.fromWeb(res.body as ReadableStream), createWriteStream(archive))
  await promisify(execFile)('tar', ['-xzf', archive, '-C', dir])
  return dir
}

async function main() {
  if (!config.BUNDLE_DIR && !config.BUNDLE_VERSION) throw new Error('Set BUNDLE_VERSION or BUNDLE_DIR')
  const dir = config.BUNDLE_DIR ?? (await fetchBundle(config.BUNDLE_VERSION!))

  const loaded = (await import(pathToFileURL(join(dir, 'server/index.cjs')).href)) as {
    default: FastifyPluginAsync | { default: FastifyPluginAsync }
  }
  const routes = 'default' in loaded.default ? loaded.default.default : loaded.default

  const app = Fastify({ logger: true, trustProxy: true, bodyLimit: 10 * 1024 * 1024 })
  app.addHook('onSend', async (_req, reply) => {
    reply.header('x-content-type-options', 'nosniff')
  })

  // Kubernetes asks this to see that the process is up and the bundle loaded.
  app.get('/healthz', { logLevel: 'warn' }, async () => ({ ok: true }))

  await app.register(routes)

  await app.register(fastifyStatic, {
    root: join(dir, 'web'),
    setHeaders(res, path) {
      // Built assets carry a hash in their name, so they can be cached for good; pages cannot.
      const forever = path.includes('/assets/')
      res.header('cache-control', forever ? 'public, max-age=31536000, immutable' : 'no-cache')
    },
  })

  // The web app routes in the browser, so any page address gets index.html.
  app.setNotFoundHandler((req, reply) => {
    if (req.method === 'GET' && !req.url.startsWith('/api/')) return reply.sendFile('index.html')
    return reply.code(404).send({ statusCode: 404, error: 'Not Found', message: 'No such route.' })
  })

  const stop = async () => {
    await app.close()
    process.exit(0)
  }
  process.on('SIGTERM', stop)
  process.on('SIGINT', stop)

  await app.listen({ host: '0.0.0.0', port: config.PORT })
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
