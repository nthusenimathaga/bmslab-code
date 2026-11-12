import { schema, type Db } from '@bms/db'
import { emailDriver, smsDriver } from '@bms/providers'
import type { ServerConfig } from './config'

/**
 * The platform's own email and SMS: sign-in codes, invites and notices. They go through
 * accounts kept apart from the ones client apps send with, so an app's trouble can never stop
 * people signing in. Every message is recorded in platform_messages whatever the driver did
 * with it, which is also where the local stand-in's messages can be read.
 */
export function createMailer(db: Db, config: Pick<ServerConfig, 'PLATFORM_EMAIL_DRIVER' | 'PLATFORM_MAIL_FROM' | 'PLATFORM_SMS_DRIVER' | 'PLATFORM_RESEND_KEY' | 'PLATFORM_BULKSMS_TOKEN'>) {
  const email = emailDriver(config.PLATFORM_EMAIL_DRIVER, { resendKey: config.PLATFORM_RESEND_KEY })
  const sms = smsDriver(config.PLATFORM_SMS_DRIVER, { bulksmsToken: config.PLATFORM_BULKSMS_TOKEN })

  async function record<T>(sending: Promise<T>, row: { channel: 'email' | 'sms'; recipient: string; subject?: string; body: string; driver: string }) {
    const result = await sending.catch((err: Error) => err)
    const failed = result instanceof Error
    await db.insert(schema.platformMessages).values({ ...row, status: failed ? 'failed' : 'sent' })
    if (failed) throw result
  }

  return {
    send: (message: { to: string; subject: string; text: string; attachments?: { filename: string; content: string }[] }) =>
      record(email.send({ from: config.PLATFORM_MAIL_FROM, fromName: 'BMS Lab', ...message }), {
        channel: 'email',
        recipient: message.to,
        subject: message.subject,
        body: message.text,
        driver: email.name,
      }),

    /** A short notice by SMS. Networks here show a number, not a name, so it says who it is from. */
    text: (message: { to: string; text: string }) =>
      record(sms.send({ to: message.to, text: `BMS Lab: ${message.text}` }), { channel: 'sms', recipient: message.to, body: `BMS Lab: ${message.text}`, driver: sms.name }),
  }
}

export type Mailer = ReturnType<typeof createMailer>
