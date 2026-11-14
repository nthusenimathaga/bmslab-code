import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { member, operator } from '../../core/http'
import type { Audit } from '../audit/service'
import type { PublishService } from './service'

/** What the Publish dialog, the page that follows a publish, History's Roll back and the reviewer's page call. */
export function publishRoutes(app: FastifyInstance, publish: PublishService, audit: Audit) {
  type AppRoute = { Params: { id: string } }
  type ReviewRoute = { Params: { id: string } }

  app.get<AppRoute>('/api/apps/:id/publish', async (req) => publish.preflight(member(req), req.params.id))

  app.post<AppRoute>('/api/apps/:id/publish', async (req) => {
    const { understood, extra } = z.object({ understood: z.boolean().default(false), extra: z.boolean().default(false) }).parse(req.body ?? {})
    const release = await publish.publish(member(req, 'editor'), req.params.id, understood, extra)
    await audit.client(req, `${release.status === 'review' ? 'Submitted' : 'Published'} version ${release.version} of ${release.address}${release.status === 'review' ? ' for review' : ''}`, { appId: req.params.id })
    return release
  })

  app.get<AppRoute>('/api/apps/:id/release', async (req) => ({ release: await publish.release(member(req), req.params.id) }))

  app.post<AppRoute>('/api/apps/:id/release/cancel', async (req) => {
    await publish.cancel(member(req, 'editor'), req.params.id)
    await audit.client(req, 'Took a submission back from review', { appId: req.params.id })
    return { ok: true }
  })

  app.post<AppRoute>('/api/apps/:id/release/reply', async (req) => {
    const { text } = z.object({ text: z.string().trim().min(1).max(2000) }).parse(req.body)
    return publish.reply(member(req, 'editor'), req.params.id, text)
  })

  app.post<AppRoute>('/api/apps/:id/rollback', async (req) => {
    const release = await publish.rollback(member(req, 'editor'), req.params.id)
    await audit.client(req, `Rolled ${release.address} back to version ${release.version}`, { appId: req.params.id })
    return release
  })

  // The reviewer: someone on the BMS team.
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
    operator(req)
    await publish.decide(req, z.uuid().parse(req.params.id), body.decision, body.note, body.items)
    return { ok: true }
  })

  app.post<ReviewRoute>('/api/admin/reviews/:id/reply', async (req) => {
    const { text } = z.object({ text: z.string().trim().min(1).max(2000) }).parse(req.body)
    await publish.answer(operator(req), z.uuid().parse(req.params.id), text)
    return { ok: true }
  })

  app.post<ReviewRoute>('/api/admin/reviews/:id/preview', async (req) => {
    operator(req)
    return publish.previewFor(req, z.uuid().parse(req.params.id))
  })
}
