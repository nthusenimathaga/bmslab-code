import { schema } from '@bms/db'
import { REPORT_MAX, type AdminCounts } from '@bms/shared/admin'
import { eq, sql } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { operator, teamMember, type Context } from '../../core/http'
import type { Audit } from '../audit/service'
import type { Safety } from '../safety/service'
import type { AdminAccessService } from './access'
import type { Admin } from './service'

/**
 * What the admin console calls. Every route but the three that open the console needs one of
 * the BMS team whose browser has given its second factor; to anyone else they do not exist.
 */
export function adminRoutes(app: FastifyInstance, { db }: Context, deps: { access: AdminAccessService; admin: Admin; safety: Safety; audit: Audit }) {
  const { access, admin, safety, audit } = deps
  type IdRoute = { Params: { id: string } }
  const id = (req: { params: { id: string } }) => z.uuid().parse(req.params.id)
  const reason = z.object({ reason: z.string().trim().min(3, 'Give a reason; it goes in the audit log').max(300) })
  const text = z.object({ text: z.string().trim().min(1, 'Write a message').max(5000) })

  // The second factor.
  app.get('/api/admin/access', async (req) => access.state(teamMember(req)))
  app.post('/api/admin/access', async (req) => {
    const viewer = teamMember(req)
    const { code } = z.object({ code: z.string().trim().regex(/^\d{6}$/, 'Enter the six digits from your authenticator app') }).parse(req.body)
    const { firstTime } = await access.enter(viewer, code)
    await audit.team(req, firstTime ? 'Set up their second factor and opened the admin console' : 'Opened the admin console')
    return { state: 'ok' }
  })
  app.post('/api/admin/access/leave', async (req) => {
    await access.leave(teamMember(req))
    return { ok: true }
  })

  // The numbers beside the menu.
  app.get('/api/admin/counts', async (req): Promise<AdminCounts> => {
    operator(req)
    const [reviews] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.releases).where(eq(schema.releases.status, 'review'))
    return { reviews: reviews?.n ?? 0, flags: await safety.openCount(), help: await admin.helpWaiting() }
  })

  app.get('/api/admin/overview', async (req) => {
    operator(req)
    return admin.overview()
  })

  // Workspaces.
  app.get<{ Querystring: { q?: string } }>('/api/admin/workspaces', async (req) => {
    operator(req)
    return admin.workspaces((req.query.q ?? '').slice(0, 100))
  })
  app.post<IdRoute>('/api/admin/workspaces/:id/building', async (req) => {
    operator(req)
    const body = reason.extend({ rand: z.number().int().min(1, 'Enter how many rand of build usage to give').max(2000) }).parse(req.body)
    await admin.giveBuilding(req, id(req), body.rand, body.reason)
    return { ok: true }
  })
  app.post<IdRoute>('/api/admin/workspaces/:id/trial', async (req) => {
    operator(req)
    await admin.extendTrial(req, id(req), z.object({ days: z.number().int().min(1).max(60) }).parse(req.body).days)
    return { ok: true }
  })
  app.post<IdRoute>('/api/admin/workspaces/:id/message', async (req) => {
    operator(req)
    await admin.messageOwner(req, id(req), text.parse(req.body).text)
    return { ok: true }
  })
  app.post<IdRoute>('/api/admin/workspaces/:id/suspend', async (req) => {
    operator(req)
    await admin.suspend(req, id(req), reason.parse(req.body).reason)
    return { ok: true }
  })
  app.post<IdRoute>('/api/admin/workspaces/:id/resume', async (req) => {
    operator(req)
    await admin.suspend(req, id(req), null)
    return { ok: true }
  })

  // Invites.
  app.get('/api/admin/invites', async (req) => {
    operator(req)
    return admin.invites()
  })
  app.post('/api/admin/invites', async (req) => {
    operator(req)
    const body = z
      .object({
        email: z.string().trim().toLowerCase().pipe(z.email()).optional(),
        business: z.string().trim().min(1).max(120).optional(),
        days: z.union([z.literal(14), z.literal(30)]),
      })
      .parse(req.body)
    return admin.createInvite(req, body)
  })
  app.post<{ Params: { code: string } }>('/api/admin/invites/:code/revoke', async (req) => {
    operator(req)
    await admin.revokeInvite(req, req.params.code.toUpperCase())
    return { ok: true }
  })

  // Builds.
  app.get('/api/admin/builds', async (req) => {
    operator(req)
    return admin.builds()
  })
  app.get<IdRoute>('/api/admin/builds/:id', async (req) => {
    operator(req)
    return admin.build(id(req))
  })
  app.post<IdRoute>('/api/admin/builds/:id/cancel', async (req) => {
    operator(req)
    await admin.cancelBuild(req, id(req))
    return { ok: true }
  })
  app.post<IdRoute>('/api/admin/builds/:id/retry', async (req) => {
    operator(req)
    return admin.retryBuild(req, id(req))
  })
  app.post<{ Params: { appId: string } }>('/api/admin/apps/:appId/open-test', async (req) => {
    operator(req)
    const why = z.object({ runId: z.uuid().optional(), ticketId: z.uuid().optional() }).parse(req.body ?? {})
    return admin.openTest(req, req.params.appId, why)
  })

  // Help.
  app.get('/api/admin/help', async (req) => {
    operator(req)
    return admin.helpRequests()
  })
  app.post<IdRoute>('/api/admin/help/:id/reply', async (req) => {
    operator(req)
    const body = text.extend({ close: z.boolean().default(false) }).parse(req.body)
    await admin.answerHelp(req, id(req), body.text, body.close)
    return { ok: true }
  })

  // Safety.
  app.get('/api/admin/flags', async (req) => {
    operator(req)
    return safety.list()
  })
  app.post<IdRoute>('/api/admin/flags/:id/dismiss', async (req) => {
    operator(req)
    await safety.dismiss(req, id(req))
    return { ok: true }
  })
  app.post<IdRoute>('/api/admin/flags/:id/proof', async (req) => {
    operator(req)
    await safety.askForProof(req, id(req), text.parse(req.body).text)
    return { ok: true }
  })
  app.post<IdRoute>('/api/admin/flags/:id/offline', async (req) => {
    operator(req)
    await safety.takeOffline(req, id(req), reason.parse(req.body).reason)
    return { ok: true }
  })
  app.post<{ Params: { appId: string } }>('/api/admin/apps/:appId/online', async (req) => {
    operator(req)
    await safety.putBack(req, req.params.appId)
    return { ok: true }
  })

  // The audit log.
  const auditFilter = (query: { who?: string; q?: string }) => ({
    actor: z.enum(schema.auditActors).optional().catch(undefined).parse(query.who),
    search: (query.q ?? '').slice(0, 100),
  })
  app.get<{ Querystring: { who?: string; q?: string } }>('/api/admin/audit', async (req) => {
    operator(req)
    return audit.list(auditFilter(req.query))
  })
  app.get<{ Querystring: { who?: string; q?: string } }>('/api/admin/audit.csv', async (req, reply) => {
    operator(req)
    const csv = await audit.csv(auditFilter(req.query))
    await audit.team(req, 'Downloaded the audit log as CSV')
    return reply.type('text/csv; charset=utf-8').header('content-disposition', `attachment; filename="audit-log-${new Date().toISOString().slice(0, 10)}.csv"`).send(csv)
  })

  // "Report a problem", for anyone: no sign-in.
  app.post('/api/report', async (req) => {
    const body = z
      .object({
        address: z.string().trim().min(3, 'Give the address of the app').max(300),
        what: z.string().trim().min(10, 'Say what is wrong, in a sentence or two').max(REPORT_MAX),
        contact: z.string().trim().max(200).optional(),
      })
      .parse(req.body)
    await safety.report(req, body)
    return { ok: true }
  })
}
