import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { member } from '../../core/http'
import type { BillingService } from './service'

/** What the studio's Billing page calls, and where PayFast reports what was paid. */
export function billingRoutes(app: FastifyInstance, billing: BillingService) {
  app.get('/api/billing', async (req) => billing.view(member(req)))

  // Paying is the owner's alone.
  app.post('/api/billing/topup', async (req) => billing.topUp(member(req, 'owner'), z.object({ credits: z.number().int().positive() }).parse(req.body).credits))

  app.post<{ Params: { id: string } }>('/api/billing/invoices/:id/pay', async (req) => billing.payInvoice(member(req, 'owner'), z.uuid().parse(req.params.id)))

  // The owner's browser is sent here on its way to PayFast; the page posts PayFast's form.
  app.get<{ Params: { id: string } }>('/api/billing/pay/:id', async (req, reply) => {
    const page = await billing.payPage(member(req, 'owner'), z.uuid().parse(req.params.id))
    return reply.type('text/html; charset=utf-8').header('cache-control', 'no-store').send(page)
  })

  // PayFast's notification. Its body is kept as text: the signature covers exactly what was sent.
  app.register(async (hooks) => {
    hooks.removeAllContentTypeParsers()
    hooks.addContentTypeParser('*', { parseAs: 'string' }, (_req, body, done) => done(null, body))
    hooks.post('/api/hooks/payfast', async (req, reply) => {
      const problem = await billing.notification(req.body as string, req.ip)
      if (!problem) return { ok: true }
      req.log.warn(`a PayFast notification was refused: ${problem}`)
      return reply.code(400).send({ code: 'refused', message: 'That notification was not accepted.' })
    })
  })
}
