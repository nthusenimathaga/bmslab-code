import { schema, type Db } from '@bms/db'
import { notificationEvents } from '@bms/shared/studio'
import { and, desc, eq, isNull, ne } from 'drizzle-orm'
import { refuse, type Context, type Viewer } from '../../core/http'
import { phoneNumber } from '../auth/service'

/** The account page: profile, what to be told about, signed-in browsers. */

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

export async function updateProfile(db: Db, userId: string, profile: { name: string; phone: string | null }) {
  await db
    .update(schema.users)
    .set({ name: profile.name, phone: profile.phone ? phoneNumber(profile.phone) : null })
    .where(eq(schema.users.id, userId))
}

/** The workspace's business details, as on receipts, the privacy notice and messages. */
export async function updateWorkspace(db: Db, workspaceId: string, details: { name: string; businessType: string; town: string; phone: string }) {
  await db
    .update(schema.workspaces)
    .set({ name: details.name, businessType: details.businessType, town: details.town, phone: phoneNumber(details.phone) })
    .where(eq(schema.workspaces.id, workspaceId))
}

/** The browsers the person is signed in on, the one used last first. */
export async function sessions(db: Db, viewer: Viewer) {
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
}

/** "Sign out everywhere" keeps this browser signed in and ends every other session. */
export async function signOutOthers(db: Db, viewer: Viewer) {
  await db
    .update(schema.sessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(schema.sessions.userId, viewer.user.id), ne(schema.sessions.id, viewer.sessionId), isNull(schema.sessions.revokedAt)))
}

/** What the person is told about and how: their own choices, or the defaults where they made none. */
export async function notifications(db: Db, userId: string) {
  const saved = await db.select().from(schema.notificationPrefs).where(eq(schema.notificationPrefs.userId, userId))
  return notificationEvents.map((e) => {
    const own = saved.find((s) => s.event === e.event)
    return { event: e.event, label: e.label, email: own?.email ?? e.email, sms: own?.sms ?? e.sms }
  })
}

export async function setNotification(db: Db, userId: string, pref: { event: string; email: boolean; sms: boolean }) {
  await db
    .insert(schema.notificationPrefs)
    .values({ userId, ...pref })
    .onConflictDoUpdate({
      target: [schema.notificationPrefs.userId, schema.notificationPrefs.event],
      set: { email: pref.email, sms: pref.sms },
    })
}

/** Look at another workspace the person belongs to. */
export async function switchWorkspace(db: Db, viewer: Viewer, workspaceId: string) {
  const [membership] = await db
    .select({ role: schema.memberships.role })
    .from(schema.memberships)
    .where(and(eq(schema.memberships.userId, viewer.user.id), eq(schema.memberships.workspaceId, workspaceId)))
    .limit(1)
  if (!membership) throw refuse(404, 'not_found', 'You are not part of that workspace.')
  await db.update(schema.sessions).set({ workspaceId }).where(eq(schema.sessions.id, viewer.sessionId))
}

/** From the phone notice: a link to open on a computer. */
export async function emailLink({ config, mail }: Pick<Context, 'config' | 'mail'>, to: string) {
  await mail.send({
    to,
    subject: 'Your link to BMS Lab',
    text: `Open this on a laptop or desktop to build and change your apps:\n\n${config.STUDIO_URL}`,
  })
}
