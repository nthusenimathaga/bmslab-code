import { createHmac, timingSafeEqual } from 'node:crypto'
import type { EmailDriver } from './index'

/** Resend, written from its API reference (resend.com/docs). */

type Fetch = typeof fetch

export function resendDriver(apiKey: string, fetcher: Fetch = fetch): EmailDriver {
  return {
    name: 'resend',
    async send(message) {
      const res = await fetcher('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${apiKey}`,
          'content-type': 'application/json',
          // Resend refuses a request that does not say what is calling.
          'user-agent': 'bmslab/1.0',
          ...(message.idempotencyKey && { 'idempotency-key': message.idempotencyKey }),
        },
        body: JSON.stringify({
          from: `"${message.fromName.replace(/["\\\r\n]/g, '')}" <${message.from}>`,
          to: [message.to],
          subject: message.subject,
          text: message.text,
          html: message.html,
          reply_to: message.replyTo,
          headers: message.headers,
          attachments: message.attachments,
        }),
      })
      const body = (await res.json().catch(() => null)) as { id?: string; message?: string } | null
      if (!res.ok || !body?.id) throw new Error(`Resend answered ${res.status}${body?.message ? `: ${body.message}` : ''}`)
      return { providerId: body.id }
    },
  }
}

export type ResendEvent = {
  /** What happened to the email. Events the platform does nothing with are "other". */
  type: 'delivered' | 'bounced' | 'complained' | 'other'
  /** The id Resend gave when the email was sent. */
  emailId: string
  to: string[]
  /** A bounce that will never go through, as against a full mailbox. */
  permanent: boolean
}

/** How old a webhook may be. A captured one played back later is refused. */
const TOLERANCE_MS = 5 * 60 * 1000

/**
 * Check a Resend webhook and read it. Resend signs with Svix: an HMAC-SHA256 over
 * "<id>.<timestamp>.<raw body>", keyed with the secret after its whsec_ prefix. Null when the
 * signature is not Resend's or the webhook is too old.
 */
export function resendEvent(rawBody: string, headers: { id?: string; timestamp?: string; signature?: string }, secret: string, now = Date.now()): ResendEvent | null {
  if (!headers.id || !headers.timestamp || !headers.signature) return null
  const sentAt = Number(headers.timestamp) * 1000
  if (!Number.isFinite(sentAt) || Math.abs(now - sentAt) > TOLERANCE_MS) return null
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64')
  const expected = createHmac('sha256', key).update(`${headers.id}.${headers.timestamp}.${rawBody}`).digest()
  const matches = headers.signature.split(' ').some((entry) => {
    const [version, value] = entry.split(',')
    const given = Buffer.from(value ?? '', 'base64')
    return version === 'v1' && given.length === expected.length && timingSafeEqual(given, expected)
  })
  if (!matches) return null

  const event = JSON.parse(rawBody) as { type?: string; data?: { email_id?: string; to?: string[]; bounce?: { type?: string } } }
  const types: Record<string, ResendEvent['type']> = { 'email.delivered': 'delivered', 'email.bounced': 'bounced', 'email.complained': 'complained' }
  return {
    type: types[event.type ?? ''] ?? 'other',
    emailId: event.data?.email_id ?? '',
    to: event.data?.to ?? [],
    permanent: event.data?.bounce?.type === 'Permanent',
  }
}
