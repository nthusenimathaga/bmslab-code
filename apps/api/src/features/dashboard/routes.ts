import { schema } from '@bms/db'
import type { Env } from '@bms/shared/dashboard'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { member, refuse } from '../../core/http'
import { logTypes, type LogType } from './logs'
import type { Audit } from '../audit/service'
import type { Privacy } from '../privacy/service'
import type { Dashboard } from './service'

/**
 * What the studio's dashboard calls. Every section that follows the Test/Live switch takes
 * ?env=test or ?env=live. Nothing here checks that a change is aimed at Test: in Live the
 * database role and the bucket key refuse it themselves.
 */

const MAX_FILE_BYTES = 10 * 1024 * 1024

type AppRoute = { Params: { id: string; table?: string; row?: string; user?: string; name?: string; exportId?: string; requestId?: string }; Querystring: Record<string, string | undefined> }

const envOf = (req: FastifyRequest<AppRoute>): Env => z.enum(schema.environments).parse(req.query.env ?? 'test')
const rowValues = z.record(z.string().max(63), z.string().max(10_000))
const download = (name: string) => `attachment; filename="${name.replace(/[^\w.-]+/g, '_')}"`

export function dashboardRoutes(app: FastifyInstance, dashboard: Dashboard, deps: { privacy: Privacy; audit: Audit }) {
  const { privacy, audit } = deps
  const at = '/api/apps/:id/dashboard'

  app.get<AppRoute>(`${at}/overview`, async (req) => dashboard.overview(member(req), req.params.id, envOf(req)))

  // Data: the app's own tables.
  app.get<AppRoute>(`${at}/data`, async (req) => dashboard.tables(member(req), req.params.id, envOf(req)))
  app.get<AppRoute>(`${at}/data/:table`, async (req) =>
    dashboard.rows(member(req), req.params.id, envOf(req), req.params.table!, (req.query.q ?? '').slice(0, 100), Math.max(0, Number(req.query.offset) || 0)),
  )
  app.post<AppRoute>(`${at}/data/:table`, async (req) => {
    await dashboard.addRow(member(req, 'editor'), req.params.id, envOf(req), req.params.table!, rowValues.parse(req.body))
    return { ok: true }
  })
  app.patch<AppRoute>(`${at}/data/:table/:row`, async (req) => {
    await dashboard.changeRow(member(req, 'editor'), req.params.id, envOf(req), req.params.table!, req.params.row!, rowValues.parse(req.body))
    return { ok: true }
  })
  app.get<AppRoute>(`${at}/data/:table/export`, async (req, reply) => {
    const csv = await dashboard.tableCsv(member(req), req.params.id, envOf(req), req.params.table!)
    return reply.type('text/csv; charset=utf-8').header('content-disposition', download(`${req.params.table}.csv`)).send(csv)
  })

  // Users: the people who sign in to the app.
  app.get<AppRoute>(`${at}/users`, async (req) => dashboard.users(member(req), req.params.id, envOf(req), req.query.role ?? '', (req.query.q ?? '').slice(0, 100)))
  app.patch<AppRoute>(`${at}/users/:user`, async (req) => {
    const change = z.object({ role: z.string().trim().min(1).max(40).optional(), blocked: z.boolean().optional() }).parse(req.body)
    await dashboard.changeUser(member(req, 'editor'), req.params.id, envOf(req), z.uuid().parse(req.params.user), change)
    return { ok: true }
  })

  app.post<AppRoute>(`${at}/users`, async (req) => {
    const person = z.object({ name: z.string().trim().min(1).max(120), contact: z.string().trim().min(3).max(200), role: z.string().trim().min(1).max(40) }).parse(req.body)
    return dashboard.inviteUser(member(req, 'editor'), req.params.id, envOf(req), person)
  })

  // Files: the environment's bucket.
  app.get<AppRoute>(`${at}/files`, async (req) => dashboard.files(member(req), req.params.id, envOf(req)))
  app.get<AppRoute>(`${at}/files/download`, async (req, reply) => {
    const file = await dashboard.file(member(req), req.params.id, envOf(req), req.query.key ?? '')
    return reply.type(file.type).header('content-disposition', download(file.name)).send(file.body)
  })
  app.delete<AppRoute>(`${at}/files`, async (req) => {
    await dashboard.deleteFile(member(req, 'editor'), req.params.id, envOf(req), req.query.key ?? '')
    return { ok: true }
  })
  // An upload is the request's body, whatever its type.
  app.register(async (files) => {
    files.removeAllContentTypeParsers()
    files.addContentTypeParser('*', { parseAs: 'buffer' }, (_req, body, done) => done(null, body))
    files.post<AppRoute>(`${at}/files`, { bodyLimit: MAX_FILE_BYTES }, async (req) => {
      if (!Buffer.isBuffer(req.body) || !req.body.length) throw refuse(400, 'invalid', 'Choose a file of up to 10 MB.')
      const type = (req.headers['content-type'] ?? 'application/octet-stream').split(';')[0]!.trim()
      await dashboard.putFile(member(req, 'editor'), req.params.id, envOf(req), req.query.name ?? '', type, req.body)
      return { ok: true }
    })
  })

  // Messages, and who may receive the ones Test sends.
  app.get<AppRoute>(`${at}/messages`, async (req) => dashboard.messages(member(req), req.params.id, envOf(req)))
  app.post<AppRoute>(`${at}/testers`, async (req) => {
    await dashboard.addTester(member(req, 'editor'), req.params.id, z.object({ contact: z.string().max(200) }).parse(req.body).contact)
    return { ok: true }
  })
  app.delete<AppRoute>(`${at}/testers`, async (req) => {
    await dashboard.removeTester(member(req, 'editor'), req.params.id, req.query.contact ?? '')
    return { ok: true }
  })

  // Payments: the business's own keys, each environment's kept apart.
  app.get<AppRoute>(`${at}/payments`, async (req) => dashboard.payments(member(req), req.params.id, envOf(req)))
  app.put<AppRoute>(`${at}/payments/keys`, async (req) => {
    const keys = z.object({ merchantId: z.string().trim().min(1).max(40), merchantKey: z.string().trim().min(1).max(80), passphrase: z.string().trim().min(1).max(200) }).parse(req.body)
    await dashboard.savePaymentKeys(member(req, 'editor'), req.params.id, envOf(req), keys)
    return { ok: true }
  })
  app.delete<AppRoute>(`${at}/payments/keys`, async (req) => {
    await dashboard.removePaymentKeys(member(req, 'editor'), req.params.id, envOf(req))
    return { ok: true }
  })

  // Connections: the keys the builder asked the owner for.
  app.get<AppRoute>(`${at}/connections`, async (req) => dashboard.connections(member(req), req.params.id, envOf(req)))
  app.put<AppRoute>(`${at}/keys/:name`, async (req) => {
    const { value } = z.object({ value: z.string().trim().min(1).max(4000) }).parse(req.body)
    await dashboard.setKey(member(req, 'editor'), req.params.id, envOf(req), req.params.name!, value)
    return { ok: true }
  })
  app.delete<AppRoute>(`${at}/keys/:name`, async (req) => {
    await dashboard.setKey(member(req, 'editor'), req.params.id, envOf(req), req.params.name!, null)
    return { ok: true }
  })

  // Logs.
  const logQuery = (req: FastifyRequest<AppRoute>, limit: number) => ({
    type: req.query.type && req.query.type in logTypes ? (req.query.type as LogType) : undefined,
    search: (req.query.q ?? '').trim().slice(0, 100) || undefined,
    limit,
  })
  app.get<AppRoute>(`${at}/logs`, async (req) => dashboard.logs(member(req), req.params.id, envOf(req), logQuery(req, 200)))
  app.get<AppRoute>(`${at}/logs/download`, async (req, reply) => {
    const entries = await dashboard.logs(member(req), req.params.id, envOf(req), logQuery(req, 5000))
    const text = entries.map((e) => `${e.at}\t${e.type}\t${e.text.replaceAll(/\s+/g, ' ')}`).join('\n')
    return reply.type('text/plain; charset=utf-8').header('content-disposition', download(`logs-${envOf(req)}.txt`)).send(`${text}\n`)
  })

  // Settings, pause and export.
  app.get<AppRoute>(`${at}/settings`, async (req) => dashboard.settings(member(req), req.params.id))
  app.patch<AppRoute>(`${at}/settings`, async (req) => {
    const change = z.object({ name: z.string().trim().min(1).max(60), businessName: z.string().trim().min(1).max(60) }).parse(req.body)
    await dashboard.saveSettings(member(req, 'editor'), req.params.id, change)
    return dashboard.settings(member(req), req.params.id)
  })
  app.post<AppRoute>(`${at}/pause`, async (req) => {
    const { paused } = z.object({ paused: z.boolean() }).parse(req.body)
    await dashboard.setPaused(member(req, 'owner'), req.params.id, paused)
    await audit.client(req, paused ? 'Paused their app' : 'Resumed their app', { appId: req.params.id })
    return dashboard.settings(member(req), req.params.id)
  })
  // Deleting is the owner's alone, and they type the app's name to mean it.
  app.post<AppRoute>(`${at}/delete`, async (req) => {
    const { name } = z.object({ name: z.string().max(60) }).parse(req.body)
    await dashboard.deleteApp(member(req, 'owner'), req.params.id, name)
    await audit.client(req, `Deleted the app ${name.trim()}`, { appId: req.params.id })
    return { ok: true }
  })
  app.post<AppRoute>(`${at}/export`, async (req) => {
    const started = await dashboard.startExport(member(req, 'editor'), req.params.id, envOf(req))
    await audit.client(req, `Exported all ${envOf(req) === 'live' ? 'Live' : 'Test'} data of an app`, { appId: req.params.id })
    return started
  })

  // The privacy notice the app shows its users, and their requests about their own data.
  app.put<AppRoute>(`${at}/privacy`, async (req) => {
    const { notice } = z.object({ notice: z.string().trim().min(200, 'A privacy notice needs to say more than that').max(20_000) }).parse(req.body)
    const saved = await privacy.saveNotice(member(req, 'editor'), req.params.id, notice)
    await audit.client(req, `Saved the privacy notice of ${saved.name}`, { appId: saved.id })
    return dashboard.settings(member(req), req.params.id)
  })
  app.post<AppRoute>(`${at}/requests/:requestId`, async (req) => {
    const { decision } = z.object({ decision: z.enum(['approve', 'decline', 'reopen']) }).parse(req.body)
    const requestId = z.uuid().parse(req.params.requestId)
    if (decision === 'reopen') await privacy.reopen(member(req, 'owner'), req.params.id, requestId)
    else {
      const { app: found, request } = await privacy.decide(member(req, 'owner'), req.params.id, requestId, decision === 'approve')
      const what = request.kind === 'copy' ? 'a copy of their data' : 'their data to be deleted'
      await audit.client(req, `${decision === 'approve' ? 'Approved' : 'Declined'} a person’s request for ${what} in ${found.name}`, { appId: found.id })
    }
    return dashboard.settings(member(req), req.params.id)
  })
  app.get<AppRoute>(`${at}/requests/:requestId/copy`, async (req, reply) => {
    const file = await privacy.copyFile(member(req, 'owner'), req.params.id, z.uuid().parse(req.params.requestId))
    return reply.type('application/zip').header('content-disposition', download(file.name)).send(file.body)
  })
  app.get<AppRoute>(`${at}/exports/:exportId`, async (req, reply) => {
    const file = await dashboard.exportFile(member(req), req.params.id, req.params.exportId!)
    if (file.bytes) reply.header('content-length', file.bytes)
    return reply.type('application/zip').header('content-disposition', download(file.name)).send(file.body)
  })
}
