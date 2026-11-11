import { gateway } from './gateway'

/**
 * Who agreed to receive the app's marketing. A message marked `marketing: true` is only sent
 * to someone recorded here, and never to someone who has opted out. Reminders, receipts and
 * sign-in codes are not marketing and need none of this.
 */
export const consent = {
  /** Record that a person agreed, and how: "Ticked the box when booking", for example. */
  async record(contact: string, how: string): Promise<void> {
    await gateway('POST', '/v1/consents', { json: { contact, how } })
  },
  /** A person told the business to stop, by phone or in person. They are not written to again. */
  async withdraw(contact: string): Promise<void> {
    await gateway('DELETE', '/v1/consents', { json: { contact } })
  },
}
