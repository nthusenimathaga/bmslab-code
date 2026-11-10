import { schema } from '@bms/db'
import { newInviteCode } from '@bms/shared'
import { and, eq, gt, isNull, max } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { member, refuse, type Context, type Member } from './http'

/**
 * The team: who can work on a workspace's apps, and as what. Only owners change it.
 * Inviting someone sends them an invite code; they join when they first sign in with it.
 */

const INVITE_DAYS = 14
const role = z.enum(schema.roles)

export function teamRoutes(app: FastifyInstance, { db, config, mail }: Context) {
  const sendInvite = (viewer: Member, invite: { code: string; email: string | null; role: schema.Role | null }) =>
    mail.send({
      to: invite.email!,
      subject: `Join ${viewer.workspace.name} on BMS Lab`,
      text: [
        `${viewer.user.name ?? viewer.user.email} invited you to work on ${viewer.workspace.name}'s apps in BMS Lab as ${invite.role === 'owner' ? 'an' : 'a'} ${invite.role}.`,
        `Sign in with this email address and the invite code ${invite.code}:`,
        `${config.STUDIO_URL}/signin?invite=${invite.code}`,
        `The invite works for ${INVITE_DAYS} days.`,
      ].join('\n\n'),
    })

  const pendingInvite = async (viewer: Member, code: string) => {
    const [invite] = await db
      .select()
      .from(schema.invites)
      .where(
        and(
          eq(schema.invites.code, code),
          eq(schema.invites.workspaceId, viewer.workspace.id),
          isNull(schema.invites.usedAt),
          isNull(schema.invites.revokedAt),
        ),
      )
      .limit(1)
    if (!invite) throw refuse(404, 'not_found', 'That invite is no longer waiting.')
    return invite
  }

  app.get('/api/team', async (req) => {
    const viewer = member(req)
    const members = await db
      .select({
        userId: schema.users.id,
        name: schema.users.name,
        email: schema.users.email,
        role: schema.memberships.role,
        lastActive: max(schema.sessions.lastSeenAt),
      })
      .from(schema.memberships)
      .innerJoin(schema.users, eq(schema.users.id, schema.memberships.userId))
      .leftJoin(schema.sessions, eq(schema.sessions.userId, schema.users.id))
      .where(eq(schema.memberships.workspaceId, viewer.workspace.id))
      .groupBy(schema.users.id, schema.memberships.role, schema.memberships.createdAt)
      .orderBy(schema.memberships.createdAt)
    const invites = await db
      .select({ code: schema.invites.code, email: schema.invites.email, role: schema.invites.role })
      .from(schema.invites)
      .where(
        and(
          eq(schema.invites.workspaceId, viewer.workspace.id),
          isNull(schema.invites.usedAt),
          isNull(schema.invites.revokedAt),
          gt(schema.invites.expiresAt, new Date()),
        ),
      )
      .orderBy(schema.invites.createdAt)
    return {
      canManage: viewer.role === 'owner',
      members: members.map((m) => ({ ...m, you: m.userId === viewer.user.id })),
      // The code is what lets someone in, so only owners are given it.
      invites: invites.map((i) => ({ ...i, code: viewer.role === 'owner' ? i.code : null })),
    }
  })

  app.post('/api/team/invites', async (req) => {
    const viewer = member(req, 'owner')
    const body = z.object({ email: z.string().trim().toLowerCase().pipe(z.email()), role }).parse(req.body)

    const [already] = await db
      .select({ userId: schema.users.id })
      .from(schema.memberships)
      .innerJoin(schema.users, eq(schema.users.id, schema.memberships.userId))
      .where(and(eq(schema.memberships.workspaceId, viewer.workspace.id), eq(schema.users.email, body.email)))
      .limit(1)
    if (already) throw refuse(409, 'already_member', 'That person is already on the team.')

    // One waiting invite per person: asking again replaces the earlier one.
    await db
      .update(schema.invites)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(schema.invites.workspaceId, viewer.workspace.id),
          eq(schema.invites.email, body.email),
          isNull(schema.invites.usedAt),
          isNull(schema.invites.revokedAt),
        ),
      )
    const invite = {
      code: newInviteCode(),
      email: body.email,
      role: body.role,
      workspaceId: viewer.workspace.id,
      createdBy: viewer.user.id,
      expiresAt: new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60_000),
    }
    await db.insert(schema.invites).values(invite)
    await sendInvite(viewer, invite)
    return { ok: true }
  })

  app.post<{ Params: { code: string } }>('/api/team/invites/:code/resend', async (req) => {
    const viewer = member(req, 'owner')
    const invite = await pendingInvite(viewer, req.params.code)
    await db
      .update(schema.invites)
      .set({ expiresAt: new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60_000) })
      .where(eq(schema.invites.code, invite.code))
    await sendInvite(viewer, invite)
    return { ok: true }
  })

  app.delete<{ Params: { code: string } }>('/api/team/invites/:code', async (req) => {
    const viewer = member(req, 'owner')
    const invite = await pendingInvite(viewer, req.params.code)
    await db.update(schema.invites).set({ revokedAt: new Date() }).where(eq(schema.invites.code, invite.code))
    return { ok: true }
  })

  // Owners cannot change or remove themselves, so a workspace always keeps an owner.
  const other = (viewer: Member, userId: string) => {
    if (userId === viewer.user.id) throw refuse(409, 'yourself', 'Ask another owner to change your own place on the team.')
    return and(eq(schema.memberships.workspaceId, viewer.workspace.id), eq(schema.memberships.userId, userId))
  }

  app.patch<{ Params: { userId: string } }>('/api/team/members/:userId', async (req) => {
    const viewer = member(req, 'owner')
    const body = z.object({ role }).parse(req.body)
    const changed = await db
      .update(schema.memberships)
      .set({ role: body.role })
      .where(other(viewer, z.uuid().parse(req.params.userId)))
      .returning({ userId: schema.memberships.userId })
    if (!changed.length) throw refuse(404, 'not_found', 'That person is not on the team.')
    return { ok: true }
  })

  app.delete<{ Params: { userId: string } }>('/api/team/members/:userId', async (req) => {
    const viewer = member(req, 'owner')
    const removed = await db
      .delete(schema.memberships)
      .where(other(viewer, z.uuid().parse(req.params.userId)))
      .returning({ userId: schema.memberships.userId })
    if (!removed.length) throw refuse(404, 'not_found', 'That person is not on the team.')
    return { ok: true }
  })
}
