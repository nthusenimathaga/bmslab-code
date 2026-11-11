import { briefSchema } from '@bms/shared/brief'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { member } from '../../core/http'
import { MAX_ATTACHMENT_BYTES, attachmentTypes, type BriefService } from './service'

/** What the studio calls for the apps list, a new app, and the brief: its chat, its files and its summary page. */

export function briefRoutes(app: FastifyInstance, briefs: BriefService) {
  app.get('/api/apps', async (req) => briefs.list(member(req)))

  app.post('/api/apps', async (req) => briefs.create(member(req, 'editor')))

  app.get<{ Params: { id: string } }>('/api/apps/:id', async (req) => briefs.get(member(req), req.params.id))

  // One turn of the briefing chat: the owner says something, the agent updates the brief and answers.
  app.post<{ Params: { id: string } }>('/api/apps/:id/brief/messages', async (req) => {
    const viewer = member(req, 'editor')
    const body = z
      .object({
        text: z.string().trim().min(1).max(2000),
        guided: z.boolean().optional(),
        attachment: z.object({ key: z.string(), name: z.string().max(200), type: z.enum(attachmentTypes) }).optional(),
      })
      .parse(req.body)
    return briefs.say(viewer, req.params.id, body, req.log)
  })

  // A photo of a price list or an old form, sent as the request body.
  app.addContentTypeParser(attachmentTypes, { parseAs: 'buffer', bodyLimit: MAX_ATTACHMENT_BYTES }, (_req, body, done) => done(null, body))
  app.post<{ Params: { id: string }; Querystring: { name?: string } }>(
    '/api/apps/:id/brief/attachments',
    { bodyLimit: MAX_ATTACHMENT_BYTES },
    async (req) => {
      const viewer = member(req, 'editor')
      const type = (req.headers['content-type'] ?? '').split(';')[0]!.trim()
      const key = await briefs.attach(viewer, req.params.id, type, req.body)
      return { key, type, name: (req.query.name ?? 'Attachment').slice(0, 200) }
    },
  )

  // Edit on the summary page.
  app.put<{ Params: { id: string } }>('/api/apps/:id/brief', async (req) => {
    const viewer = member(req, 'editor')
    const { data } = z.object({ data: briefSchema }).parse(req.body)
    return briefs.edit(viewer, req.params.id, data)
  })
}
