import { schema, type Db } from '@bms/db'
import { emailDriver } from '@bms/providers'
import type { ServerConfig } from './config'

/**
 * The platform's own email: sign-in codes, invites and notices. Every message is recorded in
 * platform_messages whatever the driver did with it, which is also where the local stand-in's
 * mail can be read.
 */
export function createMailer(db: Db, config: Pick<ServerConfig, 'PLATFORM_EMAIL_DRIVER' | 'PLATFORM_MAIL_FROM'>) {
  const driver = emailDriver(config.PLATFORM_EMAIL_DRIVER)
  return {
    async send(message: { to: string; subject: string; text: string }) {
      const result = await driver
        .send({ from: config.PLATFORM_MAIL_FROM, fromName: 'BMS Lab', ...message })
        .catch((err: Error) => err)
      const failed = result instanceof Error
      await db.insert(schema.platformMessages).values({
        channel: 'email',
        recipient: message.to,
        subject: message.subject,
        body: message.text,
        driver: driver.name,
        status: failed ? 'failed' : 'sent',
      })
      if (failed) throw result
    },
  }
}

export type Mailer = ReturnType<typeof createMailer>
