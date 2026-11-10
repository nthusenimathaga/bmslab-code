import { randomUUID } from 'node:crypto'
import { GetObjectCommand, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3'
import { schema, type Db } from '@bms/db'
import { newId } from '@bms/shared'
import { briefSchema, emptyBrief, type Brief, type BriefMessage } from '@bms/shared/brief'
import { and, desc, eq } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { BriefAgent } from './brief-agent'
import { member, refuse, type Context, type Member } from './http'

/**
 * Apps and their briefs. An app starts as a draft with an empty brief; the conversation (as a chat
 * or one question at a time) and the summary page's Edit all write to that same brief until a plan is approved.
 */

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024
const attachmentTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf']

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

/** An app in the person's current workspace, or a 404. */
export async function findApp(db: Db, viewer: Member, appId: string) {
  const [app] = await db
    .select()
    .from(schema.apps)
    .where(and(eq(schema.apps.id, appId), eq(schema.apps.workspaceId, viewer.workspace.id)))
    .limit(1)
  if (!app) throw refuse(404, 'not_found', 'We can’t find that app.')
  return app
}

export async function latestBrief(db: Db | Tx, appId: string) {
  const [brief] = await db.select().from(schema.briefs).where(eq(schema.briefs.appId, appId)).orderBy(desc(schema.briefs.version)).limit(1)
  if (!brief) throw refuse(404, 'not_found', 'That app has no brief.')
  return { ...brief, data: briefSchema.parse(brief.data), messages: brief.messages as BriefMessage[] }
}

export async function latestPlan(db: Db | Tx, appId: string) {
  const [plan] = await db.select().from(schema.plans).where(eq(schema.plans.appId, appId)).orderBy(desc(schema.plans.createdAt)).limit(1)
  return plan ?? null
}

/** Where an app is on the way from brief to build. */
const stage = (plan: { status: 'draft' | 'approved' } | null) => (plan ? (plan.status === 'approved' ? 'approved' : 'plan') : 'brief')

export function briefRoutes(app: FastifyInstance, { db }: Context, deps: { agent: BriefAgent; storage: S3Client; bucket: string }) {
  /** The brief as it can still be changed, or a refusal once its plan is approved. */
  async function openBrief(viewer: Member, appId: string) {
    await findApp(db, viewer, appId)
    const brief = await latestBrief(db, appId)
    if (brief.lockedAt) throw refuse(409, 'locked', 'This brief is locked because its plan was approved.')
    return brief
  }

  /** Save a changed brief. A plan drafted from the old one no longer matches, so it goes. */
  async function saveBrief(appId: string, briefId: string, data: Brief, messages?: BriefMessage[]) {
    const checked = briefSchema.parse(data)
    await db.transaction(async (tx) => {
      await tx
        .update(schema.briefs)
        .set({ data: checked, ...(messages && { messages }), updatedAt: new Date() })
        .where(eq(schema.briefs.id, briefId))
      await tx.delete(schema.plans).where(and(eq(schema.plans.appId, appId), eq(schema.plans.status, 'draft')))
      await tx
        .update(schema.apps)
        .set({ ...(checked.appName && { name: checked.appName }), updatedAt: new Date() })
        .where(eq(schema.apps.id, appId))
    })
    return checked
  }

  app.get('/api/apps', async (req) => {
    const viewer = member(req)
    const apps = await db.select().from(schema.apps).where(eq(schema.apps.workspaceId, viewer.workspace.id)).orderBy(desc(schema.apps.updatedAt))
    return Promise.all(
      apps.map(async (a) => ({
        id: a.id,
        name: a.name,
        slug: a.slug,
        stage: stage(await latestPlan(db, a.id)),
        updatedAt: a.updatedAt,
      })),
    )
  })

  app.post('/api/apps', async (req) => {
    const viewer = member(req, 'editor')
    const { workspace, user } = viewer
    const id = newId()
    await db.transaction(async (tx) => {
      await tx.insert(schema.apps).values({ id, name: 'New app', workspaceId: workspace.id, createdBy: user.id })
      await tx.insert(schema.briefs).values({
        appId: id,
        version: 1,
        data: emptyBrief({ name: workspace.name, type: workspace.businessType, town: workspace.town }),
      })
    })
    return { id }
  })

  app.get<{ Params: { id: string } }>('/api/apps/:id', async (req) => {
    const viewer = member(req)
    const found = await findApp(db, viewer, req.params.id)
    const [brief, plan] = await Promise.all([latestBrief(db, found.id), latestPlan(db, found.id)])
    return {
      id: found.id,
      name: found.name,
      stage: stage(plan),
      canEdit: viewer.role !== 'viewer',
      brief: { data: brief.data, messages: brief.messages, locked: brief.lockedAt !== null },
    }
  })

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
    const brief = await openBrief(viewer, req.params.id)
    if (body.attachment && !body.attachment.key.startsWith(`briefs/${brief.appId}/`)) {
      throw refuse(400, 'invalid', 'That file does not belong to this app.')
    }

    const message: BriefMessage = { role: 'user', text: body.text, ...(body.attachment && { attachment: body.attachment }) }
    const turn = await deps.agent
      .turn({
        brief: brief.data,
        history: brief.messages,
        message,
        guided: body.guided,
        loadAttachment: async (key) => {
          const object = await deps.storage.send(new GetObjectCommand({ Bucket: deps.bucket, Key: key }))
          return Buffer.from(await object.Body!.transformToByteArray())
        },
      })
      .catch((err: unknown) => {
        // The model is unreachable, out of quota or misconfigured. Nothing was saved; the owner can send again.
        req.log.error(err)
        throw refuse(503, 'assistant_down', 'Our assistant can’t answer right now. Nothing was lost: please send that again in a minute.')
      })
    const messages = [...brief.messages, message, turn.reply]
    const data = await saveBrief(brief.appId, brief.id, turn.brief, messages)
    return { data, messages }
  })

  // A photo of a price list or an old form, sent as the request body.
  app.addContentTypeParser(attachmentTypes, { parseAs: 'buffer', bodyLimit: MAX_ATTACHMENT_BYTES }, (_req, body, done) => done(null, body))
  app.post<{ Params: { id: string }; Querystring: { name?: string } }>(
    '/api/apps/:id/brief/attachments',
    { bodyLimit: MAX_ATTACHMENT_BYTES },
    async (req) => {
      const viewer = member(req, 'editor')
      const brief = await openBrief(viewer, req.params.id)
      const type = (req.headers['content-type'] ?? '').split(';')[0]!.trim()
      if (!attachmentTypes.includes(type) || !Buffer.isBuffer(req.body)) {
        throw refuse(415, 'bad_file', 'Attach an image or a PDF, up to 10 MB.')
      }
      const key = `briefs/${brief.appId}/${randomUUID()}`
      await deps.storage.send(new PutObjectCommand({ Bucket: deps.bucket, Key: key, Body: req.body, ContentType: type }))
      return { key, type, name: (req.query.name ?? 'Attachment').slice(0, 200) }
    },
  )

  // Edit on the summary page.
  app.put<{ Params: { id: string } }>('/api/apps/:id/brief', async (req) => {
    const viewer = member(req, 'editor')
    const { data } = z.object({ data: briefSchema }).parse(req.body)
    const brief = await openBrief(viewer, req.params.id)
    // The business comes from the workspace, not from this form.
    return { data: await saveBrief(brief.appId, brief.id, { ...data, business: brief.data.business }) }
  })
}
