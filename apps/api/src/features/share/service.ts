import { createHmac, timingSafeEqual } from 'node:crypto'
import { schema, type Db } from '@bms/db'
import { hashToken, open, randomToken, seal } from '@bms/shared'
import type { Env, Share } from '@bms/shared/dashboard'
import { and, eq } from 'drizzle-orm'
import type { AppsConfig } from '../../core/config'
import { refuse, type Member } from '../../core/http'
import type { AppService } from '../apps/service'
import { findApp } from '../briefs/service'

/**
 * Who can open an app's Test version. It is private: the edge asks the platform before it
 * serves any request to a preview address. Two things open it. The team's own browsers carry
 * a pass the studio gives them, signed and good for half a day. Anyone else needs the app's
 * test link, which the owner switches on in Share and can switch off again.
 *
 * Also here: which of Test and Live each person last looked at.
 */

const PASS_HOURS = 12
const LINK_DAYS = 30
const HOUR = 60 * 60

export function createShareService(deps: { db: Db; config: AppsConfig; apps: AppService }) {
  const { db, config, apps } = deps
  const key = Buffer.from(config.SECRETS_KEY, 'hex')
  const sign = (slug: string, expires: number) => createHmac('sha256', key).update(`preview:${slug}:${expires}`).digest('base64url')

  async function linkOf(app: { id: string; slug: string | null }) {
    const [link] = await db.select().from(schema.testLinks).where(eq(schema.testLinks.appId, app.id)).limit(1)
    return link && app.slug ? `${apps.previewUrl(app.slug)}/?t=${open(link.token, config.SECRETS_KEY)}` : null
  }

  async function switchLink(app: { id: string; slug: string | null }, on: boolean, userId: string | null = null) {
    await db.delete(schema.testLinks).where(eq(schema.testLinks.appId, app.id))
    if (on) {
      const token = randomToken(16)
      await db.insert(schema.testLinks).values({ appId: app.id, tokenHash: hashToken(token), token: seal(token, config.SECRETS_KEY), createdBy: userId })
    }
    return linkOf(app)
  }

  return {
    /** A pass for one app's Test version, for a member of its team. */
    pass(slug: string) {
      const expires = Math.floor(Date.now() / 1000) + PASS_HOURS * HOUR
      return `p.${expires}.${sign(slug, expires)}`
    },

    /**
     * Whether a token opens an app's Test version, and for how many seconds a browser may keep it.
     * Zero means it does not.
     */
    async opens(slug: string, token: string): Promise<number> {
      if (token.startsWith('p.')) {
        const [, expires, signature] = token.split('.')
        const left = Number(expires) - Math.floor(Date.now() / 1000)
        const expected = Buffer.from(sign(slug, Number(expires)))
        const given = Buffer.from(signature ?? '')
        return left > 0 && given.length === expected.length && timingSafeEqual(given, expected) ? left : 0
      }
      const [link] = await db
        .select({ appId: schema.testLinks.appId })
        .from(schema.testLinks)
        .innerJoin(schema.apps, eq(schema.apps.id, schema.testLinks.appId))
        .where(and(eq(schema.testLinks.tokenHash, hashToken(token)), eq(schema.apps.slug, slug)))
        .limit(1)
      return link ? LINK_DAYS * 24 * HOUR : 0
    },

    /** What the Share popup shows: the test link, and who works on the app. */
    async share(viewer: Member, appId: string): Promise<Share> {
      const app = await findApp(db, viewer, appId)
      const people = await db
        .select({ id: schema.users.id, name: schema.users.name, email: schema.users.email, role: schema.memberships.role })
        .from(schema.memberships)
        .innerJoin(schema.users, eq(schema.users.id, schema.memberships.userId))
        .where(eq(schema.memberships.workspaceId, viewer.workspace.id))
        .orderBy(schema.memberships.createdAt)
      return {
        testLink: await linkOf(app),
        canManage: viewer.role === 'owner',
        people: people.map((p) => ({ name: p.name, email: p.email, role: p.role, you: p.id === viewer.user.id })),
      }
    },

    /** Switch the test link on, which makes a new one, or off, which stops the old one working. */
    async setTestLink(viewer: Member, appId: string, on: boolean) {
      const app = await findApp(db, viewer, appId)
      if (!app.slug) throw refuse(409, 'not_built', 'There is no test version to share yet.')
      return { testLink: await switchLink(app, on, viewer.user.id) }
    },

    /** The same, for an operator command. */
    switchLink,

    /** Whether this person last looked at an app's Test or Live side. */
    async envOf(userId: string, appId: string): Promise<Env> {
      const [view] = await db
        .select({ env: schema.appViews.env })
        .from(schema.appViews)
        .where(and(eq(schema.appViews.userId, userId), eq(schema.appViews.appId, appId)))
        .limit(1)
      return view?.env ?? 'test'
    },

    async setEnv(viewer: Member, appId: string, env: Env) {
      const app = await findApp(db, viewer, appId)
      await db
        .insert(schema.appViews)
        .values({ userId: viewer.user.id, appId: app.id, env })
        .onConflictDoUpdate({ target: [schema.appViews.userId, schema.appViews.appId], set: { env } })
    },
  }
}

export type ShareService = ReturnType<typeof createShareService>
