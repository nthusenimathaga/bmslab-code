import { DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand } from '@aws-sdk/client-s3'
import { createDb } from '@bms/db'
import Fastify, { type FastifyReply } from 'fastify'
import { createAppEvents } from './app-events'
import { gatewayConfig } from './config'
import { egressRoutes } from './egress'
import { createMessages } from './messages'
import { modelProxy } from './model-proxy'
import { createPayments } from './payments'
import { privacyRoutes } from './privacy'
import { findTenant, s3Client, tenantStorage, type Tenant } from './tenant'

declare module 'fastify' {
  interface FastifyRequest {
    tenant: Tenant
  }
}

const MAX_FILE_BYTES = 10 * 1024 * 1024

const config = gatewayConfig()
const { db, pool } = createDb(config.DATABASE_URL)
const platformStorage = s3Client(config, {
  accessKeyId: config.S3_ACCESS_KEY_ID,
  secretAccessKey: config.S3_SECRET_ACCESS_KEY,
})
// Caddy is in front of the webhooks, so the caller's address is in X-Forwarded-For.
const app = Fastify({ logger: true, bodyLimit: MAX_FILE_BYTES, trustProxy: true })

const refuse = (reply: FastifyReply, status: number, code: string, message: string) =>
  reply.code(status).send({ code, message })

// Kubernetes asks every few seconds; those calls stay out of the log.
app.get('/healthz', { logLevel: 'warn' }, async () => ({ ok: true }))

// Everything under /v1 belongs to one app environment, named by its token.
app.addHook('onRequest', async (req, reply) => {
  if (!req.url.startsWith('/v1/')) return
  const [scheme, token] = (req.headers.authorization ?? '').split(' ')
  const tenant = scheme === 'Bearer' && token ? await findTenant(db, token) : null
  if (!tenant) return refuse(reply, 401, 'bad_token', 'Missing or unknown app token.')
  req.tenant = tenant
})

const events = createAppEvents(config, app.log)
const messages = createMessages({ db, config, events, log: app.log })
const payments = createPayments({ db, config, events, log: app.log })

messages.routes(app)
payments.routes(app)
egressRoutes(app, db, config)
privacyRoutes(app, db)

// What providers and people outside call. Their bodies are kept as text: a signature is
// checked against exactly what was sent.
app.register(async (hooks) => {
  hooks.removeAllContentTypeParsers()
  hooks.addContentTypeParser('*', { parseAs: 'string' }, (_req, body, done) => done(null, body))
  messages.hooks(hooks)
  payments.hooks(hooks)
})

// The bundle the app's pod loads when it starts.
app.get<{ Params: { version: string } }>('/v1/bundle/:version', async (req, reply) => {
  if (!/^\d+$/.test(req.params.version)) return refuse(reply, 400, 'bad_version', 'Versions are whole numbers.')
  const key = `apps/${req.tenant.appId}/bundles/${req.params.version}.tgz`
  try {
    const object = await platformStorage.send(new GetObjectCommand({ Bucket: config.S3_PLATFORM_BUCKET, Key: key }))
    return reply.header('content-type', 'application/gzip').send(object.Body)
  } catch (err) {
    if ((err as Error).name === 'NoSuchKey') return refuse(reply, 404, 'no_bundle', 'No bundle with that version.')
    throw err
  }
})

// File storage in the app's own bucket. Bodies pass through as raw bytes whatever their type.
app.register(async (files) => {
  files.removeAllContentTypeParsers()
  files.addContentTypeParser('*', { parseAs: 'buffer' }, (_req, body, done) => done(null, body))

  const keyOf = (path: string) => {
    const key = decodeURIComponent(path)
    const ok = key.length > 0 && key.length <= 512 && !key.split('/').some((part) => part === '' || part === '..')
    return ok ? key : null
  }

  files.put<{ Params: { '*': string } }>('/v1/storage/*', async (req, reply) => {
    const key = keyOf(req.params['*'])
    if (!key) return refuse(reply, 400, 'bad_key', 'That file key is not allowed.')
    const storage = await tenantStorage(db, config, req.tenant)
    await storage.send(
      new PutObjectCommand({
        Bucket: req.tenant.bucket,
        Key: key,
        Body: req.body as Buffer,
        ContentType: req.headers['content-type'] ?? 'application/octet-stream',
      }),
    )
    return reply.code(204).send()
  })

  files.get<{ Params: { '*': string } }>('/v1/storage/*', async (req, reply) => {
    const key = keyOf(req.params['*'])
    if (!key) return refuse(reply, 400, 'bad_key', 'That file key is not allowed.')
    const storage = await tenantStorage(db, config, req.tenant)
    try {
      const object = await storage.send(new GetObjectCommand({ Bucket: req.tenant.bucket, Key: key }))
      return reply.header('content-type', object.ContentType ?? 'application/octet-stream').send(object.Body)
    } catch (err) {
      if ((err as Error).name === 'NoSuchKey') return refuse(reply, 404, 'no_file', 'No file under that key.')
      throw err
    }
  })

  files.delete<{ Params: { '*': string } }>('/v1/storage/*', async (req, reply) => {
    const key = keyOf(req.params['*'])
    if (!key) return refuse(reply, 400, 'bad_key', 'That file key is not allowed.')
    const storage = await tenantStorage(db, config, req.tenant)
    await storage.send(new DeleteObjectCommand({ Bucket: req.tenant.bucket, Key: key }))
    return reply.code(204).send()
  })

  files.get<{ Querystring: { prefix?: string } }>('/v1/storage', async (req) => {
    const storage = await tenantStorage(db, config, req.tenant)
    const listed = await storage.send(
      new ListObjectsV2Command({ Bucket: req.tenant.bucket, Prefix: req.query.prefix ?? '', MaxKeys: 1000 }),
    )
    return {
      objects: (listed.Contents ?? []).map((o) => ({
        key: o.Key,
        size: o.Size,
        lastModified: o.LastModified?.toISOString(),
      })),
    }
  })
})

modelProxy(app, db, config)

// Emails waiting under the hourly cap, and payments an app has not acknowledged yet.
const housekeeping = setInterval(() => {
  messages.drain().catch((err: unknown) => app.log.error(err))
  payments.retell().catch((err: unknown) => app.log.error(err))
}, 30_000)

async function shutdown() {
  clearInterval(housekeeping)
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
