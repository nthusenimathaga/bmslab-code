import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { member } from '../../core/http'
import type { PlanService } from './service'

/** What the studio's plan page calls: create the plan, read it, trim it, approve it. */

export function planRoutes(app: FastifyInstance, plans: PlanService) {
  // "Create plan" on the brief summary.
  app.post<{ Params: { id: string } }>('/api/apps/:id/plan', async (req) => plans.create(member(req, 'editor'), req.params.id, req.log))

  app.get<{ Params: { id: string } }>('/api/apps/:id/plan', async (req) => plans.get(member(req), req.params.id))

  // Remove a step, or put it back.
  app.post<{ Params: { id: string; key: string } }>('/api/apps/:id/plan/steps/:key', async (req) => {
    const viewer = member(req, 'editor')
    const { removed } = z.object({ removed: z.boolean() }).parse(req.body)
    return plans.toggleStep(viewer, req.params.id, req.params.key, removed)
  })

  // "Approve and build": lock the brief, give each step its budget, and start the first step.
  app.post<{ Params: { id: string } }>('/api/apps/:id/plan/approve', async (req) => plans.approve(member(req, 'editor'), req.params.id))
}
