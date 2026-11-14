import { randomUUID } from 'node:crypto'
import { GetObjectCommand, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3'
import { schema, type Db } from '@bms/db'
import { newId } from '@bms/shared'
import { briefSchema, emptyBrief, type Brief, type BriefMessage } from '@bms/shared/brief'
import { themeSchema } from '@bmslab/sdk/manifest'
import { and, desc, eq, isNull, sql } from 'drizzle-orm'
import type { FastifyBaseLogger } from 'fastify'
import { refuse, type Member } from '../../core/http'
import { appStatus } from '../builds/service'
import { terms } from '../usage/service'
import type { BriefAgent } from './agent'

/**
 * Apps and their briefs. An app starts as a draft with an empty brief; the conversation (as a chat
 * or one question at a time) and the summary page's Edit all write to that same brief until a plan is approved.
 */

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024
export const attachmentTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf']

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

/** An app in the person's current workspace, or a 404. */
export async function findApp(db: Db, viewer: Member, appId: string) {
  const [app] = await db
    .select()
    .from(schema.apps)
    .where(and(eq(schema.apps.id, appId), eq(schema.apps.workspaceId, viewer.workspace.id), isNull(schema.apps.deletedAt)))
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

export function createBriefService(deps: { db: Db; agent: BriefAgent; storage: S3Client; bucket: string }) {
  const { db } = deps

  /** The brief as it can still be changed, or a refusal once its plan is approved. */
  async function openBrief(viewer: Member, appId: string) {
    await findApp(db, viewer, appId)
    const brief = await latestBrief(db, appId)
    if (brief.lockedAt) throw refuse(409, 'locked', 'Summary locked because building was approved. Ask for changes in the chat instead.')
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

  return {
    /** The workspace's apps, the one changed last first. */
    async list(viewer: Member) {
      const apps = await db
        .select()
        .from(schema.apps)
        .where(and(eq(schema.apps.workspaceId, viewer.workspace.id), isNull(schema.apps.deletedAt)))
        .orderBy(desc(schema.apps.updatedAt))
      return Promise.all(
        apps.map(async (a) => {
          const plan = await latestPlan(db, a.id)
          return { id: a.id, name: a.name, slug: a.slug, stage: stage(plan), status: await appStatus(db, a.id, plan), updatedAt: a.updatedAt }
        }),
      )
    },

    /** Start an app: a draft with an empty brief. The plan allows so many apps that are not online. */
    async create(viewer: Member) {
      const { workspace, user } = viewer
      const { plan } = await terms(db, workspace.id)
      const [notOnline] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(schema.apps)
        .leftJoin(schema.appEnvs, and(eq(schema.appEnvs.appId, schema.apps.id), eq(schema.appEnvs.env, 'live')))
        .where(and(eq(schema.apps.workspaceId, workspace.id), isNull(schema.apps.deletedAt), sql`${schema.appEnvs.version} is null`))
      if ((notOnline?.n ?? 0) >= plan.testApps) {
        throw refuse(409, 'too_many_apps', `You have ${plan.testApps} apps in Test. Delete one you no longer need to make another.`)
      }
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
    },

    /** An app with its brief and the briefing conversation so far. */
    async get(viewer: Member, appId: string) {
      const found = await findApp(db, viewer, appId)
      const [brief, plan] = await Promise.all([latestBrief(db, found.id), latestPlan(db, found.id)])
      return {
        id: found.id,
        name: found.name,
        stage: stage(plan),
        canEdit: viewer.role !== 'viewer',
        brief: { data: brief.data, messages: brief.messages, locked: brief.lockedAt !== null },
        /** The app's look: the one chosen on the Design screen, else the one its Test version has, else null for the default. */
        theme: lookOf(found.theme ?? (await testTheme(db, found.id))),
        /** Whether the app has been built, so a new look becomes a new version. */
        built: (await db.select({ n: schema.versions.n }).from(schema.versions).where(eq(schema.versions.appId, found.id)).limit(1)).length > 0,
      }
    },

    /** One turn of the briefing chat: the owner says something, the agent updates the brief and answers. */
    async say(
      viewer: Member,
      appId: string,
      said: { text: string; guided?: boolean; attachment?: NonNullable<BriefMessage['attachment']> },
      log: FastifyBaseLogger,
    ) {
      const brief = await openBrief(viewer, appId)
      if (said.attachment && !said.attachment.key.startsWith(`briefs/${brief.appId}/`)) {
        throw refuse(400, 'invalid', 'That file does not belong to this app.')
      }

      const message: BriefMessage = { role: 'user', text: said.text, ...(said.attachment && { attachment: said.attachment }) }
      const turn = await deps.agent
        .turn({
          brief: brief.data,
          history: brief.messages,
          message,
          guided: said.guided,
          loadAttachment: async (key) => {
            const object = await deps.storage.send(new GetObjectCommand({ Bucket: deps.bucket, Key: key }))
            return Buffer.from(await object.Body!.transformToByteArray())
          },
        })
        .catch((err: unknown) => {
          // The model is unreachable, out of quota or misconfigured. Nothing was saved; the owner can send again.
          log.error(err)
          throw refuse(503, 'assistant_down', 'Assistant unavailable right now. Nothing was lost—please try again in a minute.')
        })
      const messages = [...brief.messages, message, turn.reply]
      const data = await saveBrief(brief.appId, brief.id, turn.brief, messages)
      return { data, messages }
    },

    /** Keep a photo of a price list or an old form for the briefing agent, and say where it was put. */
    async attach(viewer: Member, appId: string, type: string, body: unknown) {
      const brief = await openBrief(viewer, appId)
      if (!attachmentTypes.includes(type) || !Buffer.isBuffer(body)) {
        throw refuse(415, 'bad_file', 'Attach an image or a PDF, up to 10 MB.')
      }
      const key = `briefs/${brief.appId}/${randomUUID()}`
      await deps.storage.send(new PutObjectCommand({ Bucket: deps.bucket, Key: key, Body: body, ContentType: type }))
      return key
    },

    /** Edit on the summary page. */
    async edit(viewer: Member, appId: string, data: Brief) {
      const brief = await openBrief(viewer, appId)
      // The business comes from the workspace, not from this form.
      return { data: await saveBrief(brief.appId, brief.id, { ...data, business: brief.data.business }) }
    },
  }
}

export type BriefService = ReturnType<typeof createBriefService>

/** The look in the app's Test manifest, for apps built before the Design screen. */
async function testTheme(db: Db, appId: string) {
  const [test] = await db
    .select({ manifest: schema.appEnvs.manifest })
    .from(schema.appEnvs)
    .where(and(eq(schema.appEnvs.appId, appId), eq(schema.appEnvs.env, 'test')))
    .limit(1)
  return (test?.manifest as { theme?: unknown } | null)?.theme ?? null
}

/** A stored look in today's shape. Versions made before the Design screen keep the older one. */
function lookOf(theme: unknown) {
  const parsed = themeSchema.safeParse(theme)
  return parsed.success ? parsed.data : null
}
