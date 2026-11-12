import { schema } from '@bms/db'
import type { RunDetails, VersionSummary } from '@bms/shared/workspace'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { member, type Context } from '../../core/http'
import { MAX_ATTACHMENT_BYTES, attachmentTypes, findApp } from '../briefs/service'
import type { Events } from './events'
import type { WorkspaceViews } from './views'
import type { WorkspaceService } from './workspace'

/**
 * What the studio's workspace screen calls: the workspace itself, chats and messages, the
 * owner's answers and decisions, versions, and the stream of events from a run.
 */

export function workspaceRoutes(app: FastifyInstance, { db }: Context, deps: { workspace: WorkspaceService; views: WorkspaceViews; events: Events }) {
  const { workspace, views, events } = deps

  app.get<{ Params: { id: string } }>('/api/apps/:id/workspace', async (req) => views.workspace(member(req), req.params.id))

  app.post<{ Params: { id: string } }>('/api/apps/:id/chats', async (req) => workspace.newChat(member(req, 'editor'), req.params.id))

  app.get<{ Params: { id: string; chatId: string } }>('/api/apps/:id/chats/:chatId', async (req) =>
    views.chat(await workspace.findChat(member(req), req.params.id, req.params.chatId)),
  )

  // The owner says something: a change to build, or a question in Plan mode.
  app.post<{ Params: { id: string; chatId: string } }>('/api/apps/:id/chats/:chatId/messages', async (req) => {
    const viewer = member(req, 'editor')
    const body = z
      .object({
        text: z.string().trim().min(1).max(4000),
        mode: z.enum(schema.runModes),
        attachment: z.object({ key: z.string(), name: z.string().max(200), type: z.enum(attachmentTypes) }).optional(),
        selection: z.object({ component: z.string().max(80), text: z.string().max(200), source: z.string().max(300) }).optional(),
      })
      .parse(req.body)
    const chat = await workspace.findChat(viewer, req.params.id, req.params.chatId)
    await workspace.say(viewer, chat, body)
    return views.chat(chat)
  })

  // A photo or PDF to show the builder, sent as the request body.
  app.post<{ Params: { id: string }; Querystring: { name?: string } }>('/api/apps/:id/attachments', { bodyLimit: MAX_ATTACHMENT_BYTES }, async (req) => {
    const viewer = member(req, 'editor')
    const type = (req.headers['content-type'] ?? '').split(';')[0]!.trim()
    const key = await workspace.attach(viewer, req.params.id, type, req.body)
    return { key, type, name: (req.query.name ?? 'Attachment').slice(0, 200) }
  })

  app.post<{ Params: { id: string; questionId: string } }>('/api/apps/:id/questions/:questionId/answer', async (req) => {
    const viewer = member(req, 'editor')
    const { answers } = z.object({ answers: z.record(z.string(), z.string().trim().min(1).max(1000)) }).parse(req.body)
    return views.chatOf(await workspace.answer(viewer, req.params.id, req.params.questionId, answers))
  })

  app.get<{ Params: { id: string; runId: string } }>('/api/apps/:id/runs/:runId', async (req): Promise<RunDetails> =>
    views.runDetails(await workspace.findRun(member(req), req.params.id, req.params.runId)),
  )

  // "Try again" on a step that failed.
  app.post<{ Params: { id: string; runId: string } }>('/api/apps/:id/runs/:runId/retry', async (req) => {
    const viewer = member(req, 'editor')
    const run = await workspace.findRun(viewer, req.params.id, req.params.runId)
    await workspace.retry(viewer, run)
    return views.chatOf(run)
  })

  // What to do about a step that needs more credits than planned.
  app.post<{ Params: { id: string; runId: string } }>('/api/apps/:id/runs/:runId/budget', async (req) => {
    const viewer = member(req, 'editor')
    const { choice } = z.object({ choice: z.enum(['approve', 'simple', 'stop']) }).parse(req.body)
    const run = await workspace.findRun(viewer, req.params.id, req.params.runId)
    await workspace.decide(viewer, run, choice)
    return views.chatOf(run)
  })

  app.get<{ Params: { id: string } }>('/api/apps/:id/versions', async (req): Promise<VersionSummary[]> => views.versions(member(req), req.params.id))

  // Undo takes back the newest version.
  app.post<{ Params: { id: string } }>('/api/apps/:id/versions/undo', async (req) => workspace.undo(member(req, 'editor'), req.params.id))

  app.post<{ Params: { id: string; n: string } }>('/api/apps/:id/versions/:n/restore', async (req) =>
    workspace.restore(member(req, 'editor'), req.params.id, Number(req.params.n)),
  )

  // The Design screen: the app's style, colour, fonts, mode and adjustments.
  app.put<{ Params: { id: string } }>('/api/apps/:id/design', { bodyLimit: 256 * 1024 }, async (req) =>
    workspace.design(member(req, 'editor'), req.params.id, (req.body as { theme?: unknown } | null)?.theme),
  )

  // Look at an old version before restoring it.
  app.post<{ Params: { id: string; n: string } }>('/api/apps/:id/versions/:n/view', async (req) =>
    workspace.showVersion(member(req), req.params.id, Number(req.params.n) || 0),
  )

  // What the builder is doing, as it happens.
  app.get<{ Params: { id: string } }>('/api/apps/:id/events', async (req, reply) => {
    const found = await findApp(db, member(req), req.params.id)
    const last = Number(req.headers['last-event-id'])
    await events.stream(found.id, reply, Number.isInteger(last) && last > 0 ? last : null)
  })
}
