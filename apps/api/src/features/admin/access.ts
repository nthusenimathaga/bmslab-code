import { schema, type Db } from '@bms/db'
import { checkTotp, newTotpSecret, open, seal, totpUri } from '@bms/shared'
import { ADMIN_HOURS, type AdminAccess } from '@bms/shared/admin'
import { eq } from 'drizzle-orm'
import { refuse, type Viewer } from '../../core/http'

/**
 * The team's second factor. The admin console opens only for someone on the team whose
 * browser has also given a code from their authenticator app in the last twelve hours.
 * The first time, they are shown the secret to put in that app; it counts from the first
 * code that proves the app has it.
 */

const MAX_WRONG = 5
const WINDOW_MS = 15 * 60_000

export function createAdminAccess(deps: { db: Db; secretsKey: string }) {
  const { db } = deps
  // Wrong codes per person, so six digits cannot be guessed by trying them all. One API process holds this.
  const wrong = new Map<string, number[]>()

  return {
    async state(viewer: Viewer): Promise<AdminAccess> {
      if (viewer.adminUntil && viewer.adminUntil > new Date()) return { state: 'ok' }
      const { user } = viewer
      if (user.totpConfirmedAt && user.totpSecret) return { state: 'code' }
      // Not set up yet: the same secret is shown until a code confirms it.
      let secret = user.totpSecret ? open(user.totpSecret, deps.secretsKey) : null
      if (!secret) {
        secret = newTotpSecret()
        await db.update(schema.users).set({ totpSecret: seal(secret, deps.secretsKey) }).where(eq(schema.users.id, user.id))
      }
      return { state: 'setup', secret, uri: totpUri(secret, user.email) }
    },

    /** Take a code. Gives back whether this was the code that set the second factor up. */
    async enter(viewer: Viewer, code: string): Promise<{ firstTime: boolean }> {
      const { user } = viewer
      if (!user.totpSecret) throw refuse(409, 'not_set_up', 'Set up your authenticator app first.')
      const recent = (wrong.get(user.id) ?? []).filter((at) => at > Date.now() - WINDOW_MS)
      if (recent.length >= MAX_WRONG) throw refuse(429, 'too_many', 'Too many wrong codes. Wait a few minutes, then try again.')
      const step = checkTotp(open(user.totpSecret, deps.secretsKey), code, user.totpLastStep)
      if (step === null) {
        wrong.set(user.id, [...recent, Date.now()])
        throw refuse(400, 'bad_code', 'That code is not right. Use the newest one in your authenticator app.')
      }
      wrong.delete(user.id)
      const firstTime = !user.totpConfirmedAt
      await db
        .update(schema.users)
        .set({ totpLastStep: step, ...(firstTime && { totpConfirmedAt: new Date() }) })
        .where(eq(schema.users.id, user.id))
      await db
        .update(schema.sessions)
        .set({ adminUntil: new Date(Date.now() + ADMIN_HOURS * 60 * 60_000) })
        .where(eq(schema.sessions.id, viewer.sessionId))
      return { firstTime }
    },

    /** Close the console in this browser. The studio session stays. */
    async leave(viewer: Viewer) {
      await db.update(schema.sessions).set({ adminUntil: null }).where(eq(schema.sessions.id, viewer.sessionId))
    },
  }
}

export type AdminAccessService = ReturnType<typeof createAdminAccess>
