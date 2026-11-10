import { createDb, schema } from '@bms/db'
import { eq } from 'drizzle-orm'
import Fastify from 'fastify'
import { serverConfig } from './config'
import { createStorage, storageRoundTrip } from './storage'

const config = serverConfig()
const { db, pool } = createDb(config.DATABASE_URL)
const s3 = createStorage(config)
const app = Fastify({ logger: true })

/** Run a check and report whether it passed, with the reason when it did not. */
async function probe(fn: () => Promise<unknown>) {
  try {
    await fn()
    return { ok: true as const }
  } catch (err) {
    app.log.error(err)
    return { ok: false as const, error: (err as Error).message }
  }
}

// Cheap: used by Kubernetes to see that the process is up.
app.get('/api/healthz', { logLevel: 'warn' }, async () => ({ ok: true }))

// Thorough: proves the API can read Postgres through PgBouncer and use object storage.
app.get('/api/health', async (_req, reply) => {
  const [postgres, storage] = await Promise.all([
    probe(async () => {
      const rows = await db.select().from(schema.platformMeta).where(eq(schema.platformMeta.key, 'installed_at'))
      if (rows.length !== 1) throw new Error('platform_meta has no installed_at row')
    }),
    probe(() => storageRoundTrip(s3, config.S3_PLATFORM_BUCKET)),
  ])
  const ok = postgres.ok && storage.ok
  return reply.code(ok ? 200 : 503).send({ ok, postgres, storage })
})

async function shutdown() {
  await app.close()
  await pool.end()
  process.exit(0)
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)

app.listen({ host: '0.0.0.0', port: config.PORT }).catch((err) => {
  app.log.error(err)
  process.exit(1)
})
