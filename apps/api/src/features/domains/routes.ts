import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { member } from '../../core/http'
import type { DomainService } from './service'

/** What the dashboard's Domain page calls. A domain belongs to the app, not to Test or Live. */
export function domainRoutes(app: FastifyInstance, domains: DomainService) {
  type AppRoute = { Params: { id: string }; Querystring: { q?: string; host?: string } }
  const at = '/api/apps/:id/domains'
  const host = z.object({ host: z.string().trim().min(1).max(253) })

  app.get<AppRoute>(at, async (req) => domains.list(member(req), req.params.id))

  app.post<AppRoute>(at, async (req) => {
    await domains.connect(member(req, 'editor'), req.params.id, host.parse(req.body).host)
    return domains.list(member(req), req.params.id)
  })

  app.post<AppRoute>(`${at}/check`, async (req) => {
    await domains.checkNow(member(req, 'editor'), req.params.id, host.parse(req.body).host)
    return domains.list(member(req), req.params.id)
  })

  app.delete<AppRoute>(at, async (req) => {
    await domains.remove(member(req, 'editor'), req.params.id, host.parse(req.query).host)
    return domains.list(member(req), req.params.id)
  })

  app.put<AppRoute>(`${at}/primary`, async (req) => {
    await domains.setPrimary(member(req, 'editor'), req.params.id, host.parse(req.body).host)
    return domains.list(member(req), req.params.id)
  })

  app.get<AppRoute>(`${at}/search`, async (req) => domains.search(member(req), req.params.id, (req.query.q ?? '').slice(0, 80)))

  // Buying costs money, so it is the owner's to do.
  app.post<AppRoute>(`${at}/buy`, async (req) => {
    const { domains: wanted } = z.object({ domains: z.array(z.string().max(253)).min(1).max(5) }).parse(req.body)
    // Paid on the saved card, or the owner is sent to PayFast and the domain follows the payment.
    const paid = await domains.buy(member(req, 'owner'), req.params.id, wanted)
    return { ...paid, ...(await domains.list(member(req), req.params.id)) }
  })
}
