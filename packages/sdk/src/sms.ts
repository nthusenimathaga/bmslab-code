import { maskPhone, record } from './activity'
import { gateway } from './gateway'

export type Sms = {
  /** The number in E.164 form: +27821234567. */
  to: string
  /**
   * The message. South African networks carry no sender names, so the gateway starts every
   * message with the business name; do not add it here.
   */
  text: string
  /** Marketing texts need the recipient's opt-in and only go out during permitted hours. */
  marketing?: boolean
}

export const sms = {
  async send(message: Sms): Promise<{ id: string }> {
    const res = await gateway('POST', '/v1/sms', { json: message })
    record('message', `SMS sent to ${maskPhone(message.to)}`)
    return (await res.json()) as { id: string }
  },
}
