import { randomUUID } from 'node:crypto'
import { PutObjectCommand, type S3Client } from '@aws-sdk/client-s3'
import { schema, type Db } from '@bms/db'
import { and, desc, eq } from 'drizzle-orm'
import { themeSchema } from '@bmslab/sdk/manifest'
import { z } from 'zod'
import { refuse, type Member } from '../../core/http'
import type { AppService } from '../apps/service'
import { attachmentTypes, findApp, latestPlan } from '../briefs/service'
import { requireBuilding } from '../billing/service'
import { requireActive } from '../safety/service'
import { building, heldCents, onPaidPlan, requireRoom, wontFit, type Credit } from '../usage/service'
import type { RequestRouter } from './router'
import { CHANGE_BUDGET, QUESTION_BUDGET, openRun, type RunService } from './service'

/**
 * The workspace screen's side of building: chats and what the owner says in them, the owner's
 * answers and decisions, going back to an old version, and giving the app a new look.
 */

type Run = typeof schema.runs.$inferSelect
type Chat = typeof schema.chats.$inferSelect

export function createWorkspaceService(deps: { db: Db; runs: RunService; apps: AppService; router: RequestRouter; storage: S3Client; bucket: string; credit: Credit }) {
  const { db, runs, apps } = deps

  async function findChat(viewer: Member, appId: string, chatId: string) {
    await findApp(db, viewer, appId)
    const [chat] = z.uuid().safeParse(chatId).success
      ? await db.select().from(schema.chats).where(and(eq(schema.chats.id, chatId), eq(schema.chats.appId, appId))).limit(1)
      : []
    if (!chat) throw refuse(404, 'not_found', 'We can’t find that chat.')
    return chat
  }

  /** A run of this app, or a 404. */
  async function findRun(viewer: Member, appId: string, runId: string) {
    await findApp(db, viewer, appId)
    const [run] = z.uuid().safeParse(runId).success
      ? await db.select().from(schema.runs).where(and(eq(schema.runs.id, runId), eq(schema.runs.appId, appId))).limit(1)
      : []
    if (!run) throw refuse(404, 'not_found', 'We can’t find that build.')
    return run
  }

  /** Bring an old version back as a new one. Its code goes through the checks again, like any version. */
  async function restore(viewer: Member, appId: string, pick: (versions: number[]) => number | undefined) {
    const found = await findApp(db, viewer, appId)
    const versions = (await db.select({ n: schema.versions.n }).from(schema.versions).where(eq(schema.versions.appId, found.id)).orderBy(desc(schema.versions.n))).map((v) => v.n)
    const n = pick(versions)
    if (!n || n === versions[0]) throw refuse(409, 'nothing_to_restore', 'There is no earlier version to go back to.')
    const [chat] = await db.select().from(schema.chats).where(eq(schema.chats.appId, found.id)).orderBy(desc(schema.chats.updatedAt)).limit(1)
    if (!chat) throw refuse(409, 'nothing_to_restore', 'There is no earlier version to go back to.')
    await db.insert(schema.chatMessages).values({ chatId: chat.id, role: 'user', kind: 'text', text: `Restore version ${n}`, data: { mode: 'build' } })
    await runs.enqueue({ appId: found.id, chatId: chat.id, mode: 'build', prompt: `Restore version ${n}`, restores: n, budget: 0, userId: viewer.user.id })
    return { restoring: n, chatId: chat.id }
  }

  /**
   * Save the look the owner chose on the Design screen. Before the first build it is only kept,
   * and the build starts from it. After that it becomes a new version, re-checked like any other.
   */
  async function design(viewer: Member, appId: string, input: unknown) {
    const found = await findApp(db, viewer, appId)
    const parsed = themeSchema.safeParse(input)
    if (!parsed.success) throw refuse(400, 'invalid', parsed.error.issues[0]?.message ?? 'That look can’t be saved.')
    const theme = parsed.data
    await db.update(schema.apps).set({ theme, updatedAt: new Date() }).where(eq(schema.apps.id, found.id))
    const [latest] = await db.select({ n: schema.versions.n }).from(schema.versions).where(eq(schema.versions.appId, found.id)).limit(1)
    const [chat] = latest ? await db.select().from(schema.chats).where(eq(schema.chats.appId, found.id)).orderBy(desc(schema.chats.updatedAt)).limit(1) : []
    if (!chat) return { theme, applying: false as const }
    await db.insert(schema.chatMessages).values({ chatId: chat.id, role: 'user', kind: 'text', text: 'Change the look', data: { mode: 'build' } })
    await runs.enqueue({ appId: found.id, chatId: chat.id, mode: 'build', prompt: 'New look', theme, budget: 0, userId: viewer.user.id })
    return { theme, applying: true as const, chatId: chat.id }
  }

  return {
    findChat,
    findRun,
    design,

    async newChat(viewer: Member, appId: string) {
      const found = await findApp(db, viewer, appId)
      const [chat] = await db.insert(schema.chats).values({ appId: found.id, title: 'New chat', createdBy: viewer.user.id }).returning({ id: schema.chats.id })
      return { id: chat!.id }
    },

    /** The owner says something: a change to build, or a question in Plan mode. */
    async say(viewer: Member, chat: Chat, said: { text: string; mode: schema.RunMode } & schema.RunContext) {
      if (said.attachment && !said.attachment.key.startsWith(`chats/${chat.appId}/`)) throw refuse(400, 'invalid', 'That file does not belong to this app.')

      // While the builder waits on one question in this chat, what the owner types is the answer.
      const [waiting] = await db
        .select({ question: schema.questions })
        .from(schema.questions)
        .innerJoin(schema.runs, eq(schema.runs.id, schema.questions.runId))
        .where(and(eq(schema.runs.chatId, chat.id), eq(schema.runs.status, 'waiting')))
        .limit(1)
      if (waiting) {
        if (waiting.question.asked.length !== 1) throw refuse(409, 'answer_first', 'Please answer the builder’s question above first.')
        await runs.answer(waiting.question.id, chat.appId, { [waiting.question.asked[0]!.question]: said.text })
        return
      }

      const plan = await latestPlan(db, chat.appId)
      if (!plan) throw refuse(409, 'no_plan', 'Finish your summary and create build steps first.')
      if (said.mode === 'build' && plan.status !== 'approved') throw refuse(409, 'not_approved', 'Approve the build steps first (or use Plan mode to ask questions).')
      // A question or a change is something new, so it needs the plan paid or on its trial, and room
      // in today's, this week's and this month's building.
      await requireBuilding(db, viewer.workspace.id)
      await requireRoom(db, viewer.workspace.id)
      if (said.mode === 'build') await requireActive(db, viewer.workspace.id)

      const { text, mode, ...context } = said
      await db.insert(schema.chatMessages).values({ chatId: chat.id, role: 'user', kind: 'text', text, data: { mode, ...context } })
      if (chat.title === 'New chat') {
        await db.update(schema.chats).set({ title: text.length > 48 ? `${text.slice(0, 45).trimEnd()}…` : text }).where(eq(schema.chats.id, chat.id))
      }
      // A question goes to the quick model; a change is sized first and sent to the model that fits.
      const routed = mode === 'build' ? await deps.router.route(text, context, CHANGE_BUDGET) : { model: undefined, budget: QUESTION_BUDGET }
      // Work that may pass a limit still starts; the owner hears first that it may pause part way.
      const size = routed.budget * deps.credit.CREDIT_RAND * 100 + (await heldCents(db, viewer.workspace.id, deps.credit))
      const warning = wontFit(await building(db, viewer.workspace.id), size)
      if (warning) await db.insert(schema.chatMessages).values({ chatId: chat.id, role: 'assistant', kind: 'text', text: warning, data: {} })
      await runs.enqueue({
        appId: chat.appId,
        chatId: chat.id,
        mode,
        prompt: text,
        context,
        model: routed.model,
        budget: routed.budget,
        sessionId: chat.sessionId,
        userId: viewer.user.id,
      })
    },

    /** Keep a photo or PDF to show the builder, and say where it was put. */
    async attach(viewer: Member, appId: string, type: string, body: unknown) {
      const found = await findApp(db, viewer, appId)
      if (!attachmentTypes.includes(type) || !Buffer.isBuffer(body)) throw refuse(415, 'bad_file', 'Attach an image or a PDF, up to 10 MB.')
      const key = `chats/${found.id}/${randomUUID()}`
      await deps.storage.send(new PutObjectCommand({ Bucket: deps.bucket, Key: key, Body: body, ContentType: type }))
      return key
    },

    /** The owner answers the builder's questions. Gives back the run that asked. */
    async answer(viewer: Member, appId: string, questionId: string, answers: Record<string, string>) {
      await findApp(db, viewer, appId)
      const [row] = z.uuid().safeParse(questionId).success
        ? await db
            .select({ question: schema.questions, run: schema.runs })
            .from(schema.questions)
            .innerJoin(schema.runs, eq(schema.runs.id, schema.questions.runId))
            .where(and(eq(schema.questions.id, questionId), eq(schema.runs.appId, appId)))
            .limit(1)
        : []
      if (!row) throw refuse(404, 'not_found', 'We can’t find that question.')
      const unanswered = row.question.asked.filter((q) => !answers[q.question])
      if (unanswered.length) throw refuse(400, 'invalid', 'Please answer every question.')
      await runs.answer(row.question.id, appId, answers)
      return row.run
    },

    /** "Try again" on a step that failed. */
    async retry(viewer: Member, run: Run) {
      await requireBuilding(db, viewer.workspace.id)
      await requireRoom(db, viewer.workspace.id)
      if (!(await runs.retry(run, viewer.user.id))) throw refuse(409, 'not_failed', 'That build is not waiting to be tried again.')
    },

    /**
     * What to do about a step that paused: bigger than planned, or at a building limit. Carrying on
     * from a limit needs room again; any other choice is checked against the limits when it starts.
     */
    async decide(viewer: Member, run: Run, choice: 'approve' | 'simple' | 'stop') {
      const [message] = await db
        .select()
        .from(schema.chatMessages)
        .where(and(eq(schema.chatMessages.runId, run.id), eq(schema.chatMessages.kind, 'overrun')))
        .orderBy(desc(schema.chatMessages.createdAt))
        .limit(1)
      if (!message || run.status !== 'paused') throw refuse(409, 'not_paused', 'That step is not waiting for a decision.')
      if (message.data.limit && choice !== 'stop') {
        await requireBuilding(db, viewer.workspace.id)
        // Once the plan is paid, a first build that paused on the trial carries on whatever is left.
        if (!run.stepKey || !(await onPaidPlan(db, viewer.workspace.id))) await requireRoom(db, viewer.workspace.id)
      }
      await runs.decide(run, message, choice)
    },

    /** Undo takes back the newest version. */
    undo: (viewer: Member, appId: string) => restore(viewer, appId, (versions) => versions[1]),

    restore: (viewer: Member, appId: string, n: number) => restore(viewer, appId, (versions) => versions.find((v) => v === n)),

    /** Look at an old version before restoring it. */
    async showVersion(viewer: Member, appId: string, n: number) {
      const found = await findApp(db, viewer, appId)
      const [version] = await db
        .select()
        .from(schema.versions)
        .where(and(eq(schema.versions.appId, found.id), eq(schema.versions.n, n)))
        .limit(1)
      if (!version) throw refuse(404, 'not_found', 'We can’t find that version.')
      if (await openRun(db, found.id)) throw refuse(409, 'busy', 'Wait for the builder to finish before opening old versions.')
      return apps.view(found.id, version.n)
    },
  }
}

export type WorkspaceService = ReturnType<typeof createWorkspaceService>
