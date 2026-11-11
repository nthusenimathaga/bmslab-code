import { DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand } from '@aws-sdk/client-s3'
import { createDb, schema } from '@bms/db'
import { emailDriver, smsDriver } from '@bms/providers'
import Fastify, { type FastifyReply } from 'fastify'
import { z } from 'zod'
import { gatewayConfig } from './config'
import { modelProxy } from './model-proxy'
import { findTenant, mayReceiveTest, s3Client, tenantStorage, type Tenant } from './tenant'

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
const emails = emailDriver(config.EMAIL_DRIVER)
const texts = smsDriver(config.SMS_DRIVER)

const app = Fastify({ logger: true, bodyLimit: MAX_FILE_BYTES })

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

/**
 * Hand a message to its driver and record it in the message log, whatever the outcome.
 * A Test message to someone who is not on the team or a tester is recorded and not sent; the
 * app is told nothing different, so it behaves in Test as it will in Live.
 */
async function deliver(
  reply: FastifyReply,
  tenant: Tenant,
  message: { channel: 'email' | 'sms'; recipient: string; subject?: string; body: string },
  driver: { name: string },
  send: () => Promise<{ providerId: string }>,
) {
  const dropped = tenant.env === 'test' && !(await mayReceiveTest(db, tenant, message.recipient))
  const result = dropped ? { providerId: null } : await send().catch((err: Error) => err)
  const failed = result instanceof Error
  const [row] = await db
    .insert(schema.messageLog)
    .values({
      appId: tenant.appId,
      env: tenant.env,
      ...message,
      driver: driver.name,
      status: failed ? 'failed' : dropped ? 'dropped' : 'sent',
      providerId: failed ? null : result.providerId,
    })
    .returning({ id: schema.messageLog.id })
  if (failed) {
    app.log.error(result)
    return refuse(reply, 502, 'send_failed', 'The message could not be sent.')
  }
  return { id: row!.id }
}

const emailBody = z.object({
  to: z.email(),
  subject: z.string().min(1).max(200),
  text: z.string().min(1).max(100_000),
  html: z.string().max(500_000).optional(),
  replyTo: z.email().optional(),
  marketing: z.boolean().optional(),
})

app.post('/v1/email', async (req, reply) => {
  const body = emailBody.safeParse(req.body)
  if (!body.success) return refuse(reply, 400, 'invalid_message', body.error.issues[0]!.message)
  const { tenant } = req
  const { to, subject, text, html, replyTo } = body.data
  return deliver(reply, tenant, { channel: 'email', recipient: to, subject, body: text }, emails, () =>
    emails.send({
      from: `${tenant.slug}@${config.MAIL_DOMAIN}`,
      fromName: tenant.name,
      replyTo,
      to,
      subject,
      text,
      html,
    }),
  )
})

const smsBody = z.object({
  to: z.string().regex(/^\+[1-9]\d{7,14}$/),
  text: z.string().min(1).max(600),
  marketing: z.boolean().optional(),
})

app.post('/v1/sms', async (req, reply) => {
  const body = smsBody.safeParse(req.body)
  if (!body.success) return refuse(reply, 400, 'invalid_message', body.error.issues[0]!.message)
  const { tenant } = req
  // South African networks carry no sender names, so the business name opens every message.
  const text = `${tenant.name}: ${body.data.text}`
  return deliver(reply, tenant, { channel: 'sms', recipient: body.data.to, body: text }, texts, () =>
    texts.send({ to: body.data.to, text }),
  )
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
