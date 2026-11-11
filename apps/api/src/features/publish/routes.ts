import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { member, operator } from '../../core/http'
import type { PublishService } from './service'

/** What the Publish dialog, the page that follows a publish, History's Roll back and the reviewer's page call. */
export function publishRoutes(app: FastifyInstance, publish: PublishService) {
  type AppRoute = { Params: { id: string } }
  type ReviewRoute = { Params: { id: string } }

  app.get<AppRoute>('/api/apps/:id/publish', async (req) => publish.preflight(member(req), req.params.id))

  app.post<AppRoute>('/api/apps/:id/publish', async (req) => {
    const { understood } = z.object({ understood: z.boolean().default(false) }).parse(req.body ?? {})
    return publish.publish(member(req, 'editor'), req.params.id, understood)
  })

  app.get<AppRoute>('/api/apps/:id/release', async (req) => ({ release: await publish.release(member(req), req.params.id) }))

  app.post<AppRoute>('/api/apps/:id/release/cancel', async (req) => {
    await publish.cancel(member(req, 'editor'), req.params.id)
    return { ok: true }
  })

  app.post<AppRoute>('/api/apps/:id/release/reply', async (req) => {
    const { text } = z.object({ text: z.string().trim().min(1).max(2000) }).parse(req.body)
    return publish.reply(member(req, 'editor'), req.params.id, text)
  })

  app.post<AppRoute>('/api/apps/:id/rollback', async (req) => publish.rollback(member(req, 'editor'), req.params.id))

  // The reviewer: someone on the BMS Lab team.
  app.get('/api/admin/reviews', async (req) => {
    operator(req)
    return publish.reviews()
  })

  app.post<ReviewRoute>('/api/admin/reviews/:id/decision', async (req) => {
    const body = z
      .object({
        decision: z.enum(['approve', 'changes', 'reject']),
        note: z.string().trim().max(2000).default(''),
        items: z.array(z.string().trim().min(1).max(200)).max(10).default([]),
      })
      .parse(req.body)
    await publish.decide(operator(req), z.uuid().parse(req.params.id), body.decision, body.note, body.items)
    return { ok: true }
  })

  app.post<ReviewRoute>('/api/admin/reviews/:id/reply', async (req) => {
    const { text } = z.object({ text: z.string().trim().min(1).max(2000) }).parse(req.body)
    await publish.answer(operator(req), z.uuid().parse(req.params.id), text)
    return { ok: true }
  })

  app.post<ReviewRoute>('/api/admin/reviews/:id/preview', async (req) => {
    operator(req)
    return publish.previewFor(z.uuid().parse(req.params.id))
  })
}
