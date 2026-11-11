import { helpTopics } from '@bms/shared/account'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { member } from '../../core/http'
import type { HelpService } from './service'

/** What the studio's Help page calls, and the "Get help" buttons elsewhere. */
export function helpRoutes(app: FastifyInstance, help: HelpService) {
  app.get('/api/help', async (req) => help.list(member(req)))

  app.post('/api/help', async (req) => {
    const body = z
      .object({
        topic: z.enum(helpTopics.map((t) => t.id)),
        appId: z.string().max(40).optional(),
        runId: z.uuid().optional(),
        domain: z.string().max(253).optional(),
        message: z.string().trim().min(1, 'Write a message').max(5000),
        access: z.boolean().default(false),
      })
      .parse(req.body)
    return help.create(member(req), body)
  })

  app.post<{ Params: { id: string } }>('/api/help/:id/reply', async (req) => {
    const { message } = z.object({ message: z.string().trim().min(1).max(5000) }).parse(req.body)
    return help.reply(member(req), z.uuid().parse(req.params.id), message)
  })
}
