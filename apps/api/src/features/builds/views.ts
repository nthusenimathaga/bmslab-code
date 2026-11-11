import { schema, type Db } from '@bms/db'
import type {
  Attachment,
  ChatMessage,
  ChatSummary,
  ChatView,
  PlanProgress,
  RunDetails,
  RunView,
  Selection,
  VersionSummary,
  WorkspaceView,
} from '@bms/shared/workspace'
import { and, asc, desc, eq, inArray } from 'drizzle-orm'
import type { Member } from '../../core/http'
import type { AppService } from '../apps/service'
import { findApp, latestPlan } from '../briefs/service'
import { balance } from '../credits/service'
import { appStatus, openRun, unfinished, type RunService } from './service'

/**
 * What the workspace screen shows: the app and how far its plan is, its chats and what was
 * said in them, its runs and its versions.
 */

type Run = typeof schema.runs.$inferSelect

/** What a chat message row keeps beside its text. Which fields are set depends on its kind. */
type MessageData = {
  mode?: schema.RunMode
  attachment?: Attachment
  selection?: Selection
  workedMs?: number
  readOnly?: boolean
  version: number
  checks: number
  questionId: string
  title: string
  open: boolean
  planned: number
  used: number
  needs: number
  choice: 'approve' | 'simple' | 'stop' | null
}

/** The people an app treats as its owners: the workspace's owners, by email and phone. */
export async function appOwners(db: Db, workspace: { id: string; phone: string | null }): Promise<string[]> {
  const owners = await db
    .select({ email: schema.users.email, phone: schema.users.phone })
    .from(schema.memberships)
    .innerJoin(schema.users, eq(schema.users.id, schema.memberships.userId))
    .where(and(eq(schema.memberships.workspaceId, workspace.id), eq(schema.memberships.role, 'owner')))
  return [...new Set([workspace.phone, ...owners.flatMap((o) => [o.email, o.phone])].filter((v): v is string => Boolean(v)))]
}

export function createWorkspaceViews(deps: { db: Db; runs: RunService; apps: AppService }) {
  const { db, runs, apps } = deps

  async function runView(run: Run): Promise<RunView> {
    const [activity] = await db
      .select({ data: schema.runEvents.data })
      .from(schema.runEvents)
      .where(and(eq(schema.runEvents.runId, run.id), eq(schema.runEvents.type, 'activity')))
      .orderBy(desc(schema.runEvents.id))
      .limit(1)
    const earlier = await db
      .select({ id: schema.runs.id, createdAt: schema.runs.createdAt })
      .from(schema.runs)
      .where(and(eq(schema.runs.appId, run.appId), inArray(schema.runs.status, [...unfinished])))
    return {
      id: run.id,
      chatId: run.chatId,
      mode: run.mode,
      status: run.status,
      title: runs.titleOf(run),
      ahead: earlier.filter((other) => other.createdAt < run.createdAt).length,
      activity: run.status === 'running' ? ((activity?.data as { text?: string } | undefined)?.text ?? null) : null,
      startedAt: run.startedAt?.toISOString() ?? null,
    }
  }

  async function planProgress(appId: string): Promise<PlanProgress | null> {
    const plan = await latestPlan(db, appId)
    if (plan?.status !== 'approved') return null
    const steps = await db
      .select()
      .from(schema.planSteps)
      .where(and(eq(schema.planSteps.planId, plan.id), eq(schema.planSteps.removed, false)))
      .orderBy(asc(schema.planSteps.position))
    const stopped = steps.find((s) => s.status === 'failed')
    const current = steps.find((s) => s.status === 'building') ?? stopped ?? steps.find((s) => s.status === 'pending') ?? null
    return {
      done: steps.filter((s) => s.status === 'done').length,
      total: steps.length,
      current: current && { key: current.key, title: current.title },
      stopped: Boolean(stopped) && current === stopped,
      steps: steps.map((s) => ({ key: s.key, title: s.title, status: s.status })),
    }
  }

  async function chatSummaries(appId: string): Promise<ChatSummary[]> {
    const chats = await db.select().from(schema.chats).where(eq(schema.chats.appId, appId)).orderBy(desc(schema.chats.updatedAt))
    const open = await db
      .select({ chatId: schema.runs.chatId, status: schema.runs.status })
      .from(schema.runs)
      .where(and(eq(schema.runs.appId, appId), inArray(schema.runs.status, [...unfinished])))
      .orderBy(desc(schema.runs.createdAt))
    return chats.map((c) => ({
      id: c.id,
      title: c.title,
      updatedAt: c.updatedAt.toISOString(),
      state: open.find((r) => r.chatId === c.id)?.status ?? 'idle',
    }))
  }

  async function workspaceView(viewer: Member, appId: string): Promise<WorkspaceView> {
    const found = await findApp(db, viewer, appId)
    const [env] = await db
      .select({ version: schema.appEnvs.version })
      .from(schema.appEnvs)
      .where(and(eq(schema.appEnvs.appId, appId), eq(schema.appEnvs.env, 'test')))
      .limit(1)
    const run = await openRun(db, appId)
    return {
      app: {
        id: found.id,
        name: found.name,
        slug: found.slug ?? '',
        canEdit: viewer.role !== 'viewer',
        status: await appStatus(db, appId, await latestPlan(db, appId)),
      },
      previewUrl: found.slug ? apps.previewUrl(found.slug) : '',
      version: env?.version ?? null,
      plan: await planProgress(appId),
      chats: await chatSummaries(appId),
      run: run && (await runView(run)),
      balance: await balance(db, viewer.workspace.id),
    }
  }

  async function chatView(chat: typeof schema.chats.$inferSelect): Promise<ChatView> {
    const rows = await db.select().from(schema.chatMessages).where(eq(schema.chatMessages.chatId, chat.id)).orderBy(asc(schema.chatMessages.createdAt))
    const [newest] = await db.select({ n: schema.versions.n }).from(schema.versions).where(eq(schema.versions.appId, chat.appId)).orderBy(desc(schema.versions.n)).limit(1)
    const asked = await db
      .select({ question: schema.questions })
      .from(schema.questions)
      .innerJoin(schema.runs, eq(schema.runs.id, schema.questions.runId))
      .where(eq(schema.runs.chatId, chat.id))
    const chatRuns = await db.select({ id: schema.runs.id, prompt: schema.runs.prompt, restores: schema.runs.restores }).from(schema.runs).where(eq(schema.runs.chatId, chat.id))

    const messages = rows.flatMap((row): ChatMessage[] => {
      const base = { id: row.id, at: row.createdAt.toISOString() }
      const data = row.data as MessageData
      if (row.role === 'user') return [{ ...base, role: 'user', kind: 'text', text: row.text, mode: data.mode ?? 'build', attachment: data.attachment, selection: data.selection }]
      switch (row.kind) {
        case 'text':
          return [{ ...base, role: 'assistant', kind: 'text', text: row.text, workedMs: data.workedMs, readOnly: data.readOnly }]
        case 'version':
          return [{ ...base, role: 'assistant', kind: 'version', version: data.version, label: row.text, checks: data.checks, latest: data.version === newest?.n }]
        case 'question': {
          const question = asked.find((q) => q.question.id === data.questionId)?.question
          return question ? [{ ...base, role: 'assistant', kind: 'question', questionId: question.id, asked: question.asked, answers: question.answers }] : []
        }
        case 'failed':
          return [{ ...base, role: 'assistant', kind: 'failed', runId: row.runId ?? '', title: data.title, text: row.text, open: data.open }]
        case 'overrun': {
          const run = chatRuns.find((r) => r.id === row.runId)
          return [
            {
              ...base,
              role: 'assistant',
              kind: 'overrun',
              runId: row.runId ?? '',
              title: `${run ? runs.titleOf(run) : 'This step'} needs more credits`,
              text: row.text,
              planned: data.planned,
              used: data.used,
              needs: data.needs,
              choice: data.choice,
            },
          ]
        }
      }
    })
    return { id: chat.id, title: chat.title, messages }
  }

  return {
    workspace: workspaceView,
    chat: chatView,

    /** The chat a run belongs to. */
    chatOf: async (run: Run) => chatView((await db.select().from(schema.chats).where(eq(schema.chats.id, run.chatId)).limit(1))[0]!),

    runDetails: (run: Run): RunDetails => ({ id: run.id, title: runs.titleOf(run), status: run.status, summary: run.summary, gates: run.gates ?? [] }),

    async versions(viewer: Member, appId: string): Promise<VersionSummary[]> {
      const found = await findApp(db, viewer, appId)
      const versions = await db.select().from(schema.versions).where(eq(schema.versions.appId, found.id)).orderBy(desc(schema.versions.n))
      return versions.map((v, i) => ({ n: v.n, label: v.label, madeBy: v.madeBy, checks: v.checks, at: v.createdAt.toISOString(), current: i === 0 }))
    },
  }
}

export type WorkspaceViews = ReturnType<typeof createWorkspaceViews>
