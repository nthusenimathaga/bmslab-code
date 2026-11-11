import type { SmsDriver } from './index'

/** BulkSMS, written from its JSON API reference (bulksms.com/developer/json/v1). */

type Fetch = typeof fetch

/** token is the API token as "id:secret". */
export function bulksmsDriver(token: string, fetcher: Fetch = fetch): SmsDriver {
  return {
    name: 'bulksms',
    async send(message) {
      // auto-unicode keeps characters outside the basic SMS alphabet instead of turning them into "?".
      const res = await fetcher('https://api.bulksms.com/v1/messages?auto-unicode=true', {
        method: 'POST',
        headers: { authorization: `Basic ${Buffer.from(token).toString('base64')}`, 'content-type': 'application/json' },
        // Repliable, so STOP and other replies come back to the platform.
        body: JSON.stringify({ to: message.to, body: message.text, from: { type: 'REPLIABLE' } }),
      })
      const body = (await res.json().catch(() => null)) as { id?: string }[] | { detail?: string; title?: string } | null
      const sent = Array.isArray(body) ? body[0] : null
      if (res.status !== 201 || !sent?.id) {
        const problem = body && !Array.isArray(body) ? (body.detail ?? body.title) : null
        throw new Error(`BulkSMS answered ${res.status}${problem ? `: ${problem}` : ''}`)
      }
      return { providerId: sent.id }
    },
  }
}

export type SmsEvent =
  /** Someone replied to a text. sentId is the text they replied to. */
  | { kind: 'reply'; from: string; text: string; sentId: string | null }
  /** A text reached the phone, or never will. */
  | { kind: 'status'; id: string; status: 'delivered' | 'failed'; detail: string | null }

const plus = (number: string) => (number.startsWith('+') ? number : `+${number}`)

/**
 * Read what BulkSMS posts to a webhook: a list of messages, received ones for replies and sent
 * ones for delivery reports. BulkSMS does not sign webhooks; the caller checks the secret in
 * the webhook's address before trusting any of this.
 */
export function bulksmsEvents(rawBody: string): SmsEvent[] {
  const messages = JSON.parse(rawBody) as { id?: string; type?: string; from?: string; body?: string; relatedSentMessageId?: string; status?: { type?: string; subtype?: string } }[]
  if (!Array.isArray(messages)) return []
  const events: SmsEvent[] = []
  for (const message of messages) {
    if (message.type === 'RECEIVED' && message.from) {
      events.push({ kind: 'reply', from: plus(message.from), text: message.body ?? '', sentId: message.relatedSentMessageId ?? null })
    } else if (message.type === 'SENT' && message.id && (message.status?.type === 'DELIVERED' || message.status?.type === 'FAILED')) {
      const failed = message.status.type === 'FAILED'
      events.push({ kind: 'status', id: message.id, status: failed ? 'failed' : 'delivered', detail: failed ? (message.status.subtype ?? null) : null })
    }
  }
  return events
}
