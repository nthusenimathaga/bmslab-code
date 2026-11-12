import { schema } from '@bms/db'
import { newInviteCode } from '@bms/shared'
import { and, eq, gt, isNull, max } from 'drizzle-orm'
import { refuse, type Context, type Member } from '../../core/http'

/**
 * The team: who can work on a workspace's apps, and as what. Only owners change it.
 * Inviting someone sends them an invite code; they join when they first sign in with it.
 */

const INVITE_DAYS = 14

export function createTeamService({ db, config, mail }: Context) {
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

  /** A person as the audit log names them. */
  const nameOf = async (userId: string) => {
    const [user] = await db.select({ name: schema.users.name, email: schema.users.email }).from(schema.users).where(eq(schema.users.id, userId)).limit(1)
    return user?.name ?? user?.email ?? 'someone'
  }

  // Owners cannot change or remove themselves, so a workspace always keeps an owner.
  const other = (viewer: Member, userId: string) => {
    if (userId === viewer.user.id) throw refuse(409, 'yourself', 'Ask another owner to change your own place on the team.')
    return and(eq(schema.memberships.workspaceId, viewer.workspace.id), eq(schema.memberships.userId, userId))
  }

  return {
    /** The workspace's members and the invites still waiting. */
    async list(viewer: Member) {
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
    },

    async invite(viewer: Member, to: { email: string; role: schema.Role }) {
      const [already] = await db
        .select({ userId: schema.users.id })
        .from(schema.memberships)
        .innerJoin(schema.users, eq(schema.users.id, schema.memberships.userId))
        .where(and(eq(schema.memberships.workspaceId, viewer.workspace.id), eq(schema.users.email, to.email)))
        .limit(1)
      if (already) throw refuse(409, 'already_member', 'That person is already on the team.')

      // One waiting invite per person: asking again replaces the earlier one.
      await db
        .update(schema.invites)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(schema.invites.workspaceId, viewer.workspace.id),
            eq(schema.invites.email, to.email),
            isNull(schema.invites.usedAt),
            isNull(schema.invites.revokedAt),
          ),
        )
      const invite = {
        code: newInviteCode(),
        email: to.email,
        role: to.role,
        workspaceId: viewer.workspace.id,
        createdBy: viewer.user.id,
        expiresAt: new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60_000),
      }
      await db.insert(schema.invites).values(invite)
      await sendInvite(viewer, invite)
    },

    async resendInvite(viewer: Member, code: string) {
      const invite = await pendingInvite(viewer, code)
      await db
        .update(schema.invites)
        .set({ expiresAt: new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60_000) })
        .where(eq(schema.invites.code, invite.code))
      await sendInvite(viewer, invite)
    },

    async cancelInvite(viewer: Member, code: string) {
      const invite = await pendingInvite(viewer, code)
      await db.update(schema.invites).set({ revokedAt: new Date() }).where(eq(schema.invites.code, invite.code))
    },

    async changeRole(viewer: Member, userId: string, role: schema.Role) {
      const changed = await db
        .update(schema.memberships)
        .set({ role })
        .where(other(viewer, userId))
        .returning({ userId: schema.memberships.userId })
      if (!changed.length) throw refuse(404, 'not_found', 'That person is not on the team.')
      return nameOf(userId)
    },

    async remove(viewer: Member, userId: string) {
      const removed = await db
        .delete(schema.memberships)
        .where(other(viewer, userId))
        .returning({ userId: schema.memberships.userId })
      if (!removed.length) throw refuse(404, 'not_found', 'That person is not on the team.')
      return nameOf(userId)
    },
  }
}

export type TeamService = ReturnType<typeof createTeamService>
