import type { schema } from '@bms/db'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Events } from './events'
import { codeKeys, type RunService } from './service'

/**
 * The run API: what a build sandbox can reach, and all it can reach besides the model proxy
 * and the package mirror. Every call carries the token made for that one sandbox, so a sandbox
 * can read and write its own run and nothing else. It is not served to the public: the edge
 * only passes /api on.
 */

const MAX_CODE_BYTES = 200 * 1024 * 1024

declare module 'fastify' {
  interface FastifyRequest {
    run: typeof schema.runs.$inferSelect
  }
}

const gate = z.object({ id: z.number(), name: z.string(), ok: z.boolean(), detail: z.string().max(60_000), ms: z.number() })
const base = { sessionId: z.uuid().nullable(), costUsd: z.number().min(0) }
const outcome = z.discriminatedUnion('kind', [
  z.object({
    ...base,
    kind: z.literal('asked'),
    toolUseId: z.string().min(1),
    asked: z
      .array(
        z.object({
          question: z.string().min(1).max(600),
          header: z.string().max(60).optional(),
          options: z.array(z.object({ label: z.string().min(1).max(120), description: z.string().max(400).optional() })).max(6),
          multiSelect: z.boolean().optional(),
        }),
      )
      .min(1)
      .max(4),
  }),
  z.object({ ...base, kind: z.literal('overran') }),
  z.object({
    ...base,
    kind: z.literal('finished'),
    summary: z.string().max(4000),
    label: z.string().min(1).max(60),
    gates: z.array(gate),
    commit: z.string().regex(/^[0-9a-f]{40}$/).nullable(),
  }),
  z.object({ ...base, kind: z.literal('failed'), summary: z.string().max(4000), gates: z.array(gate) }),
])

const progress = z.discriminatedUnion('type', [
  z.object({ type: z.literal('activity'), data: z.object({ text: z.string().min(1).max(160) }) }),
  z.object({ type: z.literal('checks'), data: z.object({ attempt: z.number().int() }) }),
  z.object({ type: z.literal('gate'), data: z.object({ id: z.number(), name: z.string(), ok: z.boolean() }) }),
])

export function runApiRoutes(root: FastifyInstance, deps: { runs: RunService; events: Events }) {
  const { runs, events } = deps

  root.register(async (app) => {
    app.decorateRequest('run')
    app.addHook('onRequest', async (req, reply) => {
      const [scheme, token] = (req.headers.authorization ?? '').split(' ')
      const run = scheme === 'Bearer' && token ? await runs.byToken(token) : null
      if (!run) return reply.code(401).send({ code: 'bad_token', message: 'Missing or ended run token.' })
      req.run = run
    })
    // Code travels as raw bytes.
    app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: MAX_CODE_BYTES }, (_req, body, done) => done(null, body))

    app.get('/run/v1/spec', async (req) => runs.spec(req.run))

    app.get('/run/v1/code', async (req, reply) => {
      const code = await runs.code(req.run)
      return code ? reply.header('content-type', 'application/octet-stream').send(code) : reply.code(204).send()
    })

    // The repo with the run's commit (or its work in progress), then the built app.
    app.put('/run/v1/code', { bodyLimit: MAX_CODE_BYTES }, async (req, reply) => {
      await runs.putObject(codeKeys.runRepo(req.run.id), req.body as Buffer)
      return reply.code(204).send()
    })
    app.put('/run/v1/bundle', { bodyLimit: MAX_CODE_BYTES }, async (req, reply) => {
      await runs.putObject(codeKeys.runBundle(req.run.id), req.body as Buffer)
      return reply.code(204).send()
    })

    app.post('/run/v1/events', async (req, reply) => {
      const event = progress.parse(req.body)
      await events.emit(req.run.appId, req.run.id, event.type, event.data)
      return reply.code(204).send()
    })

    // Session transcripts, mirrored here entry by entry so another sandbox can carry a session on.
    const key = z.object({ sessionId: z.uuid(), subpath: z.string().max(200).default('') })
    app.post('/run/v1/transcript', { bodyLimit: 50 * 1024 * 1024 }, async (req, reply) => {
      await runs.saveTranscript(req.run, key.extend({ entries: z.array(z.record(z.string(), z.unknown())) }).parse(req.body))
      return reply.code(204).send()
    })
    app.get('/run/v1/transcript', async (req, reply) => {
      const { sessionId, subpath } = key.parse(req.query)
      const entries = await runs.transcript(req.run, sessionId, subpath)
      return entries.length ? { entries } : reply.code(404).send({ code: 'no_session', message: 'No such session.' })
    })

    // The file the owner attached to this request.
    app.get('/run/v1/attachment', async (req, reply) => {
      const attachment = await runs.attachment(req.run)
      if (!attachment) return reply.code(404).send({ code: 'no_attachment', message: 'This run has no attachment.' })
      return reply.header('content-type', attachment.type).send(attachment.body)
    })

    app.post('/run/v1/outcome', async (req, reply) => {
      await runs.report(req.run, outcome.parse(req.body))
      return reply.code(204).send()
    })
  })
}
