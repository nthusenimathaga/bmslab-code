import { schema, type Db } from '@bms/db'
import { payfastConfirm, payfastForm, payfastNotification, payfastPage, type PayfastKeys } from '@bms/providers'
import { and, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm'
import type { FastifyBaseLogger, FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { AppEvents } from './app-events'
import type { GatewayConfig } from './config'
import { readSecret, tenantOf, type Tenant } from './tenant'

/**
 * Payments, through the business's own PayFast account. Money goes straight from the payer to
 * the business; the platform holds the keys, never the money, and the app holds neither.
 *
 * The app asks for a checkout and sends the payer to the address it gets back. That address is
 * a page here that posts PayFast's signed form, so the keys stay on this side. PayFast then
 * tells the gateway what happened, and only a notification that passes every check is believed:
 * its signature, the amount, and on real servers its source address and PayFast's own
 * confirmation. The app is told afterwards, and told again until it answers.
 */

/** The name an app's PayFast keys are stored under, in each environment's secrets. */
export const PAYFAST_SECRET = 'pay:payfast'

const checkoutBody = z.object({
  amountCents: z.number().int().min(500, 'The smallest payment is R5.00').max(100_000_000),
  reference: z.string().min(1).max(100),
  description: z.string().min(1).max(100),
  returnUrl: z.url({ protocol: /^https$/ }),
  cancelUrl: z.url({ protocol: /^https$/ }),
})

export function createPayments(deps: { db: Db; config: GatewayConfig; events: AppEvents; log: FastifyBaseLogger }) {
  const { db, config, events, log } = deps

  async function keysOf(tenant: Pick<Tenant, 'appId' | 'env'>): Promise<PayfastKeys | null> {
    const stored = await readSecret(db, config, tenant, PAYFAST_SECRET)
    return stored ? (JSON.parse(stored) as PayfastKeys) : null
  }

  // A Test version uses the business's sandbox keys, so it goes to PayFast's sandbox.
  const sandbox = (env: schema.Environment) => env === 'test'

  /** Tell the app what became of a payment. Marked delivered only when the app answers. */
  async function tellApp(payment: typeof schema.payments.$inferSelect) {
    if (payment.status === 'waiting') return
    const tenant = await tenantOf(db, payment.appId, payment.env)
    await db.update(schema.payments).set({ attempts: sql`${schema.payments.attempts} + 1` }).where(eq(schema.payments.id, payment.id))
    if (!tenant) return
    const took = await events.tell(tenant, { type: 'payment', id: payment.id, reference: payment.reference, amountCents: payment.amountCents, status: payment.status, payer: payment.payer })
    if (took) await db.update(schema.payments).set({ deliveredAt: new Date() }).where(eq(schema.payments.id, payment.id))
  }

  function routes(app: FastifyInstance) {
    app.post('/v1/payments/checkout', async (req, reply) => {
      const { tenant } = req
      const refuse = (status: number, code: string, message: string) => reply.code(status).send({ code, message })
      const body = checkoutBody.safeParse(req.body)
      if (!body.success) return refuse(400, 'invalid_checkout', body.error.issues[0]!.message)
      if (tenant.stopped) return refuse(403, 'stopped', tenant.stopped)
      if (!tenant.manifest?.capabilities.some((c) => c === 'payments')) return refuse(403, 'not_declared', 'This app has not declared that it takes payments.')
      if (!(await keysOf(tenant))) {
        return refuse(409, 'not_connected', `Payments are not connected yet. Add your PayFast ${tenant.env === 'test' ? 'test' : 'live'} keys on the dashboard’s Payments page.`)
      }
      const { returnUrl, cancelUrl, ...rest } = body.data
      const [payment] = await db
        .insert(schema.payments)
        .values({ appId: tenant.appId, env: tenant.env, provider: 'payfast', ...rest })
        .returning({ id: schema.payments.id })
      const url = new URL(`${config.HOOKS_URL}/pay/${payment!.id}`)
      url.searchParams.set('return', returnUrl)
      url.searchParams.set('cancel', cancelUrl)
      return { id: payment!.id, url: url.toString() }
    })

    // What became of a payment, for an app that wants to ask rather than wait to be told.
    app.get<{ Params: { id: string } }>('/v1/payments/:id', async (req, reply) => {
      const [payment] = z.uuid().safeParse(req.params.id).success
        ? await db.select().from(schema.payments).where(and(eq(schema.payments.id, req.params.id), eq(schema.payments.appId, req.tenant.appId), eq(schema.payments.env, req.tenant.env))).limit(1)
        : []
      if (!payment) return reply.code(404).send({ code: 'no_payment', message: 'No payment with that id.' })
      return { id: payment.id, reference: payment.reference, amountCents: payment.amountCents, status: payment.status, payer: payment.payer }
    })
  }

  function hooks(app: FastifyInstance) {
    const waiting = async (id: string) => {
      if (!z.uuid().safeParse(id).success) return null
      const [payment] = await db.select().from(schema.payments).where(eq(schema.payments.id, id)).limit(1)
      return payment ?? null
    }

    // Where the app sends the payer: a page that posts PayFast's form straight on.
    app.get<{ Params: { id: string }; Querystring: { return?: string; cancel?: string } }>('/hooks/pay/:id', async (req, reply) => {
      const payment = await waiting(req.params.id)
      const keys = payment && (await keysOf(payment))
      const urls = z.object({ return: z.url({ protocol: /^https$/ }), cancel: z.url({ protocol: /^https$/ }) }).safeParse(req.query)
      if (!payment || !keys || !urls.success || payment.status !== 'waiting') {
        return reply.code(404).type('text/plain; charset=utf-8').send('This payment link is no longer open. Go back to the app and try again.')
      }
      const form = payfastForm(
        keys,
        { returnUrl: urls.data.return, cancelUrl: urls.data.cancel, notifyUrl: `${config.HOOKS_URL}/payfast/${payment.id}`, reference: payment.id, amountCents: payment.amountCents, itemName: payment.description },
        sandbox(payment.env),
      )
      return reply.type('text/html; charset=utf-8').header('cache-control', 'no-store').send(payfastPage(form))
    })

    // PayFast's notification. A 200 tells PayFast to stop sending it; anything else and it tries again.
    app.post<{ Params: { id: string } }>('/hooks/payfast/:id', async (req, reply) => {
      const raw = req.body as string
      const payment = await waiting(req.params.id)
      const keys = payment && (await keysOf(payment))
      const told = payment && keys ? payfastNotification(raw, keys) : null
      if (!payment || !told || told.reference !== payment.id) {
        log.warn(`a payment notification for ${req.params.id} was refused: its signature is not PayFast's for this business`)
        return reply.code(400).send({ code: 'bad_signature', message: 'That notification is not signed by PayFast for this payment.' })
      }
      if (told.complete && Math.abs(told.amountCents - payment.amountCents) > 1) {
        log.warn(`payment ${payment.id}: PayFast reported ${told.amountCents} cents, ${payment.amountCents} were asked`)
        return reply.code(400).send({ code: 'wrong_amount', message: 'The amount paid is not the amount that was asked.' })
      }
      if (config.PAYFAST_ONLINE) {
        const problem = await payfastConfirm(raw, req.ip, sandbox(payment.env))
        if (problem) {
          log.warn(`payment ${payment.id}: notification refused, ${problem}`)
          return reply.code(400).send({ code: 'not_confirmed', message: 'PayFast did not confirm that notification.' })
        }
      }
      const status = told.complete ? 'paid' : told.status === 'CANCELLED' ? 'cancelled' : null
      if (!status) return { ok: true }
      // A notification PayFast sends twice changes the payment once.
      const [changed] = await db
        .update(schema.payments)
        .set({ status, providerRef: told.paymentId || null, payer: told.payer || null, paidAt: status === 'paid' ? new Date() : null })
        .where(and(eq(schema.payments.id, payment.id), eq(schema.payments.status, 'waiting')))
        .returning()
      if (changed) void tellApp(changed).catch((err: unknown) => log.error(err))
      return { ok: true }
    })
  }

  /** Tell apps again about payments they have not acknowledged: a pod may have been restarting. */
  async function retell() {
    const due = await db
      .select()
      .from(schema.payments)
      .where(and(inArray(schema.payments.status, ['paid', 'cancelled', 'failed']), isNull(schema.payments.deliveredAt), lt(schema.payments.attempts, 30), gte(schema.payments.createdAt, sql`now() - interval '2 days'`)))
      .limit(20)
    for (const payment of due) await tellApp(payment).catch((err: unknown) => log.error(err))
  }

  return { routes, hooks, retell }
}
