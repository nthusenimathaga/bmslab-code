import { record } from './activity'
import { gateway } from './gateway'

export type Email = {
  to: string
  subject: string
  /** The plain-text body. Always required, so every mail reads without HTML. */
  text: string
  html?: string
  /** Where replies go. Defaults to the business's own address. */
  replyTo?: string
  /**
   * Marketing mail needs the recipient's recorded consent (see consent.record). The platform
   * adds the unsubscribe link. A receipt or a reminder is not marketing.
   */
  marketing?: boolean
}

export const email = {
  /** Send one email. It goes out from the app's own address on the platform's mail domain. */
  async send(message: Email): Promise<{ id: string }> {
    const res = await gateway('POST', '/v1/email', { json: message })
    record('message', `Email sent to ${message.to}: ${message.subject}`)
    return (await res.json()) as { id: string }
  },
}
