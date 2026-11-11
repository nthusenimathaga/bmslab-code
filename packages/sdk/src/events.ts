import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { setting } from './env'

/**
 * What the platform tells the app: a payment its provider confirmed, a reply to one of its
 * texts. The platform posts each event to the route below, signed so that only the platform
 * could have sent it. An app registers the route once and listens with payments.onPayment
 * and sms.onReply.
 */

export type PaymentEvent = {
  /** The id createCheckout gave. */
  id: string
  /** The app's own reference, as it was given to createCheckout. */
  reference: string
  amountCents: number
  /** paid: the provider confirmed the money moved. */
  status: 'paid' | 'cancelled' | 'failed'
  /** Who paid, as the provider reported it. */
  payer: string | null
}

export type ReplyEvent = {
  /** The number that replied, in E.164 form. */
  from: string
  text: string
}

type Handlers = { payment: ((event: PaymentEvent) => Promise<void> | void)[]; 'sms.reply': ((event: ReplyEvent) => Promise<void> | void)[] }
const handlers: Handlers = { payment: [], 'sms.reply': [] }

export const listen = <K extends keyof Handlers>(type: K, handler: Handlers[K][number]) => {
  ;(handlers[type] as Handlers[K][number][]).push(handler)
}

/** How long after it was signed an event is still taken. */
const FRESH_MS = 5 * 60 * 1000

/** The signature the platform puts on an event: an HMAC keyed with the hash of the app's own token. */
export const signEvent = (body: string) => createHmac('sha256', createHash('sha256').update(setting('GATEWAY_TOKEN')).digest('hex')).update(body).digest('hex')

export const events = {
  /**
   * The route the platform posts events to. Register it once, beside the app's other routes:
   * `await app.register(events.routes)`. A handler that throws makes the platform try again later.
   */
  async routes(app: FastifyInstance) {
    app.register(async (scope) => {
      // The signature covers the body exactly as it was sent.
      scope.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => done(null, body))
      scope.post('/api/_platform/events', async (req, reply) => {
        const body = typeof req.body === 'string' ? req.body : ''
        const given = Buffer.from(String(req.headers['x-bms-signature'] ?? ''))
        const expected = Buffer.from(signEvent(body))
        if (given.length !== expected.length || !timingSafeEqual(given, expected)) return reply.code(401).send({ code: 'bad_signature', message: 'Not signed by the platform.' })
        const event = JSON.parse(body) as { type: keyof Handlers; at: string } & Record<string, unknown>
        if (Math.abs(Date.now() - new Date(event.at).getTime()) > FRESH_MS) return reply.code(401).send({ code: 'stale', message: 'That event is too old.' })
        for (const handler of handlers[event.type] ?? []) await (handler as (e: unknown) => Promise<void> | void)(event)
        return { ok: true }
      })
    })
  },
}
