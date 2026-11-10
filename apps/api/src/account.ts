import { schema } from '@bms/db'
import { notificationEvents } from '@bms/shared/studio'
import { and, desc, eq, isNull, ne } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { phoneNumber } from './auth'
import { ledger } from './credits'
import { member, refuse, signedIn, type Context } from './http'

/** The account page: profile, what to be told about, signed-in browsers. Also the credit ledger. */

/** "Chrome on Windows" from a User-Agent header. Good enough to recognise one's own devices. */
export function describeBrowser(userAgent: string): string {
  const browser =
    [
      [/Edg(?:e|A|iOS)?\//, 'Edge'],
      [/OPR\/|Opera/, 'Opera'],
      [/Firefox\/|FxiOS\//, 'Firefox'],
      [/Chrome\/|CriOS\//, 'Chrome'],
      [/Safari\//, 'Safari'],
    ].find(([pattern]) => (pattern as RegExp).test(userAgent))?.[1] ?? 'A browser'
  const device =
    [
      [/iPhone/, 'iPhone'],
      [/iPad/, 'iPad'],
      [/Android/, 'Android'],
      [/Windows/, 'Windows'],
      [/Mac OS X|Macintosh/, 'Mac'],
      [/Linux|X11/, 'Linux'],
    ].find(([pattern]) => (pattern as RegExp).test(userAgent))?.[1] ?? null
  return device ? `${browser} on ${device}` : (browser as string)
}

export function accountRoutes(app: FastifyInstance, { db, config, mail }: Context) {
  app.patch('/api/me', async (req) => {
    const { user } = signedIn(req)
    const body = z
      .object({ name: z.string().trim().min(1).max(80), phone: z.string().trim().max(30).nullable() })
      .parse(req.body)
    await db
      .update(schema.users)
      .set({ name: body.name, phone: body.phone ? phoneNumber(body.phone) : null })
      .where(eq(schema.users.id, user.id))
    return { ok: true }
  })

  app.get('/api/me/sessions', async (req) => {
    const viewer = signedIn(req)
    const rows = await db
      .select()
      .from(schema.sessions)
      .where(and(eq(schema.sessions.userId, viewer.user.id), isNull(schema.sessions.revokedAt)))
      .orderBy(desc(schema.sessions.lastSeenAt))
    return rows.map((s) => ({
      browser: describeBrowser(s.userAgent),
      current: s.id === viewer.sessionId,
      lastSeenAt: s.lastSeenAt,
    }))
  })

  // "Sign out everywhere" keeps this browser signed in and ends every other session.
  app.post('/api/me/sessions/sign-out-others', async (req) => {
    const viewer = signedIn(req)
    await db
      .update(schema.sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(schema.sessions.userId, viewer.user.id), ne(schema.sessions.id, viewer.sessionId), isNull(schema.sessions.revokedAt)))
    return { ok: true }
  })

  app.get('/api/me/notifications', async (req) => {
    const { user } = signedIn(req)
    const saved = await db.select().from(schema.notificationPrefs).where(eq(schema.notificationPrefs.userId, user.id))
    return notificationEvents.map((e) => {
      const own = saved.find((s) => s.event === e.event)
      return { event: e.event, label: e.label, email: own?.email ?? e.email, sms: own?.sms ?? e.sms }
    })
  })

  app.put('/api/me/notifications', async (req) => {
    const { user } = signedIn(req)
    const body = z
      .object({ event: z.enum(notificationEvents.map((e) => e.event)), email: z.boolean(), sms: z.boolean() })
      .parse(req.body)
    await db
      .insert(schema.notificationPrefs)
      .values({ userId: user.id, ...body })
      .onConflictDoUpdate({
        target: [schema.notificationPrefs.userId, schema.notificationPrefs.event],
        set: { email: body.email, sms: body.sms },
      })
    return { ok: true }
  })

  // Look at another workspace the person belongs to.
  app.post('/api/me/workspace', async (req) => {
    const viewer = signedIn(req)
    const { workspaceId } = z.object({ workspaceId: z.uuid() }).parse(req.body)
    const [membership] = await db
      .select({ role: schema.memberships.role })
      .from(schema.memberships)
      .where(and(eq(schema.memberships.userId, viewer.user.id), eq(schema.memberships.workspaceId, workspaceId)))
      .limit(1)
    if (!membership) throw refuse(404, 'not_found', 'You are not part of that workspace.')
    await db.update(schema.sessions).set({ workspaceId }).where(eq(schema.sessions.id, viewer.sessionId))
    return { ok: true }
  })

  // From the phone notice: a link to open on a computer.
  app.post('/api/me/email-link', async (req) => {
    const { user } = signedIn(req)
    await mail.send({
      to: user.email,
      subject: 'Your link to BMS Lab',
      text: `Open this on a laptop or desktop to build and change your apps:\n\n${config.STUDIO_URL}`,
    })
    return { ok: true }
  })

  app.get('/api/credits', async (req) => ledger(db, member(req).workspace.id))
}
