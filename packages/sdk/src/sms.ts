import { maskPhone, record } from './activity'
import { listen, type ReplyEvent } from './events'
import { gateway } from './gateway'

export type Sms = {
  /** The number in E.164 form: +27821234567. */
  to: string
  /**
   * The message. South African networks carry no sender names, so the gateway starts every
   * message with the business name; do not add it here.
   */
  text: string
  /**
   * Marketing texts need the recipient's recorded consent (see consent.record) and only go out
   * during the hours the law allows. A reminder or a code is not marketing.
   */
  marketing?: boolean
}

export const sms = {
  async send(message: Sms): Promise<{ id: string }> {
    const res = await gateway('POST', '/v1/sms', { json: message })
    record('message', `SMS sent to ${maskPhone(message.to)}`)
    return (await res.json()) as { id: string }
  },
  /**
   * Run this when someone replies to one of the app's texts, where their network allows replies.
   * STOP never arrives here: the platform opts that number out itself. Needs events.routes registered.
   */
  onReply(handler: (reply: ReplyEvent) => Promise<void> | void): void {
    listen('sms.reply', handler)
  },
}
