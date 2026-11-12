import { schema, type Db } from '@bms/db'
import { and, eq } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'

/**
 * Privacy, as an app sees it: the notice its owner saved, to show its users, and a way to
 * pass on a user's request for a copy of their data or for its deletion. The request waits
 * on the platform for the owner; the app only says who is asking.
 */

const requestBody = z.object({
  kind: z.enum(['copy', 'delete']),
  personId: z.string().min(1).max(200),
  name: z.string().trim().max(200).nullish(),
  contact: z.string().trim().min(3).max(320),
})

export function privacyRoutes(app: FastifyInstance, db: Db) {
  app.get('/v1/privacy', async (req) => {
    const [row] = await db
      .select({ notice: schema.apps.privacyNotice, savedAt: schema.apps.privacyNoticeAt })
      .from(schema.apps)
      .where(eq(schema.apps.id, req.tenant.appId))
      .limit(1)
    return { business: req.tenant.name, notice: row?.savedAt ? row.notice : null }
  })

  app.post('/v1/privacy/requests', async (req, reply) => {
    const body = requestBody.safeParse(req.body)
    if (!body.success) return reply.code(400).send({ code: 'invalid', message: 'Say who is asking and what for.' })
    const { appId, env } = req.tenant
    const { kind, personId } = body.data
    // Asking twice changes nothing: one request of each kind waits per person.
    const [waiting] = await db
      .select({ id: schema.dataRequests.id })
      .from(schema.dataRequests)
      .where(and(eq(schema.dataRequests.appId, appId), eq(schema.dataRequests.env, env), eq(schema.dataRequests.personId, personId), eq(schema.dataRequests.kind, kind), eq(schema.dataRequests.status, 'open')))
      .limit(1)
    if (waiting) return { id: waiting.id }
    const [made] = await db
      .insert(schema.dataRequests)
      .values({ appId, env, kind, personId, name: body.data.name || null, contact: body.data.contact.toLowerCase() })
      .returning({ id: schema.dataRequests.id })
    return { id: made!.id }
  })
}
