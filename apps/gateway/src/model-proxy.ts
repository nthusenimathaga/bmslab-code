import { Readable } from 'node:stream'
import type { ReadableStream } from 'node:stream/web'
import { schema, type Db } from '@bms/db'
import { hashToken } from '@bms/shared'
import { and, eq } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import type { GatewayConfig } from './config'
import { asEventStream, asMessage, loadFixture, scriptedReply, type MessagesRequest } from './scripted-model'

/**
 * The model proxy. A build sandbox reaches the model only through here, holding nothing but
 * the token of its own run; the real key is added on this side and never enters a sandbox.
 * A token works only while its run is in a sandbox.
 */

const MAX_REQUEST_BYTES = 32 * 1024 * 1024
// What is passed on to Anthropic. Everything else a sandbox sends stays here.
const forwarded = ['content-type', 'accept', 'anthropic-version', 'anthropic-beta', 'user-agent']

export function modelProxy(root: FastifyInstance, db: Db, config: GatewayConfig) {
  if (config.AI_DRIVER === 'anthropic' && !config.ANTHROPIC_API_KEY) {
    throw new Error('Invalid environment:\n  ANTHROPIC_API_KEY: needed when AI_DRIVER is anthropic')
  }
  let fixture: ReturnType<typeof loadFixture> | undefined

  root.register(async (app) => {
    app.removeAllContentTypeParsers()
    app.addContentTypeParser('*', { parseAs: 'buffer', bodyLimit: MAX_REQUEST_BYTES }, (_req, body, done) => done(null, body))

    app.all<{ Params: { '*': string } }>('/anthropic/*', { bodyLimit: MAX_REQUEST_BYTES }, async (req, reply) => {
      const bearer = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1]
      const token = (req.headers['x-api-key'] as string | undefined) ?? bearer
      const [run] = token
        ? await db
            .select({ id: schema.runs.id })
            .from(schema.runs)
            .where(and(eq(schema.runs.tokenHash, hashToken(token)), eq(schema.runs.status, 'running')))
            .limit(1)
        : []
      const refuse = (status: number, type: string, message: string) => reply.code(status).send({ type: 'error', error: { type, message } })
      if (!run) return refuse(401, 'authentication_error', 'Missing or ended run token.')

      const path = `/${req.params['*']}`
      const body = Buffer.isBuffer(req.body) ? req.body : undefined

      if (config.AI_DRIVER === 'fake') {
        if (req.method !== 'POST' || path !== '/v1/messages' || !body) return refuse(404, 'not_found_error', 'The scripted model only answers POST /v1/messages.')
        const request = JSON.parse(body.toString('utf8')) as MessagesRequest
        const message = asMessage(request, scriptedReply(request, await (fixture ??= loadFixture(config.FIXTURE_DIR))))
        return request.stream ? reply.header('content-type', 'text/event-stream').send(asEventStream(message)) : message
      }

      const query = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : ''
      const headers: Record<string, string> = { 'x-api-key': config.ANTHROPIC_API_KEY! }
      for (const name of forwarded) if (typeof req.headers[name] === 'string') headers[name] = req.headers[name]
      const upstream = await fetch(`${config.ANTHROPIC_URL}${path}${query}`, {
        method: req.method,
        headers,
        body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body && new Uint8Array(body),
      })
      reply.code(upstream.status)
      for (const name of ['content-type', 'request-id', 'retry-after']) {
        const value = upstream.headers.get(name)
        if (value) reply.header(name, value)
      }
      // Answers are streamed straight through, so the builder sees each piece as it is written.
      return reply.send(upstream.body ? Readable.fromWeb(upstream.body as ReadableStream) : '')
    })
  })
}
