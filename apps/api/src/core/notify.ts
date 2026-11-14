import { schema, type Db } from '@bms/db'
import { notificationEvents } from '@bms/shared/studio'
import { and, eq } from 'drizzle-orm'
import type { FastifyBaseLogger } from 'fastify'
import type { Mailer } from './mail'

export type NotificationEvent = (typeof notificationEvents)[number]['event']

export type Notice = {
  /** One line: the email's subject and the whole of the SMS. */
  subject: string
  /** The email's body. */
  text: string
  /** The studio page that needs the person, as a path such as /billing. */
  path: string
  /** A notice the law requires: it is emailed whatever the owner chose for the event. */
  required?: boolean
}

/**
 * Notices to a workspace's owners about something that needs them. Each owner hears by email,
 * by SMS, both or neither, as they chose for that kind of event on their account page; where
 * they chose nothing the event's default applies. Every notice links to the screen to act on.
 * A notice that cannot be sent is logged and never stops the work that caused it.
 */
export function createNotifier(deps: { db: Db; mail: Mailer; studioUrl: string; log: FastifyBaseLogger }) {
  const { db, mail, log } = deps

  return {
    async tell(workspaceId: string | null, event: NotificationEvent, notice: Notice) {
      if (!workspaceId) return
      const defaults = notificationEvents.find((e) => e.event === event)!
      const link = `${deps.studioUrl}${notice.path}`
      const owners = await db
        .select({ id: schema.users.id, email: schema.users.email, phone: schema.users.phone })
        .from(schema.memberships)
        .innerJoin(schema.users, eq(schema.users.id, schema.memberships.userId))
        .where(and(eq(schema.memberships.workspaceId, workspaceId), eq(schema.memberships.role, 'owner')))
      for (const owner of owners) {
        const [own] = await db
          .select()
          .from(schema.notificationPrefs)
          .where(and(eq(schema.notificationPrefs.userId, owner.id), eq(schema.notificationPrefs.event, event)))
          .limit(1)
        if (notice.required || (own?.email ?? defaults.email)) {
          await mail.send({ to: owner.email, subject: notice.subject, text: `${notice.text}\n\n${link}` }).catch((err: unknown) => log.error(err))
        }
        if ((own?.sms ?? defaults.sms) && owner.phone) {
          await mail.text({ to: owner.phone, text: `${notice.subject}. ${link}` }).catch((err: unknown) => log.error(err))
        }
      }
    },
  }
}

export type Notifier = ReturnType<typeof createNotifier>
