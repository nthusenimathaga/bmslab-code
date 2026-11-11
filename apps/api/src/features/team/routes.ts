import { schema } from '@bms/db'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { member } from '../../core/http'
import type { TeamService } from './service'

/** What the studio's team page calls: the members, their roles and the invites. */

const role = z.enum(schema.roles)

export function teamRoutes(app: FastifyInstance, team: TeamService) {
  app.get('/api/team', async (req) => team.list(member(req)))

  app.post('/api/team/invites', async (req) => {
    const viewer = member(req, 'owner')
    const body = z.object({ email: z.string().trim().toLowerCase().pipe(z.email()), role }).parse(req.body)
    await team.invite(viewer, body)
    return { ok: true }
  })

  app.post<{ Params: { code: string } }>('/api/team/invites/:code/resend', async (req) => {
    await team.resendInvite(member(req, 'owner'), req.params.code)
    return { ok: true }
  })

  app.delete<{ Params: { code: string } }>('/api/team/invites/:code', async (req) => {
    await team.cancelInvite(member(req, 'owner'), req.params.code)
    return { ok: true }
  })

  app.patch<{ Params: { userId: string } }>('/api/team/members/:userId', async (req) => {
    const viewer = member(req, 'owner')
    const body = z.object({ role }).parse(req.body)
    await team.changeRole(viewer, z.uuid().parse(req.params.userId), body.role)
    return { ok: true }
  })

  app.delete<{ Params: { userId: string } }>('/api/team/members/:userId', async (req) => {
    await team.remove(member(req, 'owner'), z.uuid().parse(req.params.userId))
    return { ok: true }
  })
}
