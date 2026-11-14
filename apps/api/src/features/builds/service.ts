import { GetObjectCommand, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3'
import { schema, type Db } from '@bms/db'
import { Kube, removeSandbox, sandboxJob, sandboxNamespaceResources, sandboxState } from '@bms/orchestrator'
import { hashToken, randomToken } from '@bms/shared'
import { briefSchema } from '@bms/shared/brief'
import type { AppStatus } from '@bms/shared/workspace'
import { and, asc, desc, eq, inArray, isNull, lt, sql } from 'drizzle-orm'
import type { FastifyBaseLogger } from 'fastify'
import type { AppsConfig, BuildConfig } from '../../core/config'
import type { Notifier } from '../../core/notify'
import type { AppService } from '../apps/service'
import type { Audit } from '../audit/service'
import { OVER_LIMIT_SHARE } from '@bms/shared/usage'
import { microZar, type ExchangeRates } from '../usage/rates'
import { budgetLeftCents, building, creditsFor, heldCents, onPaidPlan, outOfRoom, roomCents } from '../usage/service'
import type { Events } from './events'

/**
 * The run service. A run is one piece of work for the builder: a plan step, a change the owner
 * asked for, a question in Plan mode, or bringing an old version back. Runs wait in a queue,
 * one at a time per app, and each gets a sandbox of its own. Whatever a sandbox reports
 * (a question, a pause for a bigger step, a finished version, a failure) is decided here, by code.
 *
 * Build usage limits: a run gets no further than OVER_LIMIT_SHARE past the workspace's tightest
 * limit, then saves its work and pauses for the owner. Runs of different apps share what is left,
 * so together they cannot pass it either. On a paid plan an app's first build, its plan steps,
 * always finishes; on the trial it pauses like any other run.
 */

/** Credits a change the owner asks for in chat may use before they are asked. */
export const CHANGE_BUDGET = 60
/** The same for a question in Plan mode. */
export const QUESTION_BUDGET = 10

type Run = typeof schema.runs.$inferSelect
export type Gate = NonNullable<Run['gates']>[number]

/** What a sandbox says when it stops. */
export type Outcome = { sessionId: string | null; costUsd: number } & (
  | { kind: 'asked'; toolUseId: string; asked: schema.AskedQuestion[] }
  | { kind: 'overran' }
  | {
      kind: 'finished'
      /** What the builder said it did. */
      summary: string
      /** A short name for the version. */
      label: string
      gates: Gate[]
      /** The commit holding the new code; null when nothing changed. */
      commit: string | null
    }
  | { kind: 'failed'; summary: string; gates: Gate[] }
)

const unfinished = ['queued', 'running', 'waiting', 'paused'] as const

/** The app's run that is not finished yet, if it has one. The oldest is the one being worked on. */
export async function openRun(db: Db, appId: string): Promise<Run | null> {
  const [run] = await db
    .select()
    .from(schema.runs)
    .where(and(eq(schema.runs.appId, appId), inArray(schema.runs.status, [...unfinished])))
    .orderBy(asc(schema.runs.createdAt))
    .limit(1)
  return run ?? null
}

const runStatus = { queued: 'queued', running: 'building', waiting: 'waiting', paused: 'paused' } as const

/** Where an app is, for the apps list. */
export async function appStatus(db: Db, appId: string, plan: { id: string; status: 'draft' | 'approved' } | null): Promise<AppStatus> {
  if (plan?.status !== 'approved') return 'draft'
  const run = await openRun(db, appId)
  if (run) return runStatus[run.status as keyof typeof runStatus]
  const [failed] = await db
    .select({ key: schema.planSteps.key })
    .from(schema.planSteps)
    .where(and(eq(schema.planSteps.planId, plan.id), eq(schema.planSteps.status, 'failed'), eq(schema.planSteps.removed, false)))
    .limit(1)
  if (failed) return 'attention'
  // Steps are left and nothing is running: the build is waiting for a service code from the owner.
  const [pending] = await db
    .select({ key: schema.planSteps.key })
    .from(schema.planSteps)
    .where(and(eq(schema.planSteps.planId, plan.id), eq(schema.planSteps.status, 'pending'), eq(schema.planSteps.removed, false)))
    .limit(1)
  const [built] = pending ? await db.select({ n: schema.versions.n }).from(schema.versions).where(eq(schema.versions.appId, appId)).limit(1) : []
  if (pending && built) return 'waiting'
  const [release] = await db.select({ status: schema.releases.status }).from(schema.releases).where(eq(schema.releases.appId, appId)).orderBy(desc(schema.releases.createdAt)).limit(1)
  if (release?.status === 'review') return 'review'
  const [live] = await db
    .select({ version: schema.appEnvs.version })
    .from(schema.appEnvs)
    .where(and(eq(schema.appEnvs.appId, appId), eq(schema.appEnvs.env, 'live')))
    .limit(1)
  return live?.version ? 'live' : 'ready'
}

export const codeKeys = {
  /** The app's repo: every version's code as one git bundle. */
  repo: (appId: string) => `apps/${appId}/repo.bundle`,
  /** What a sandbox uploads before it reports: the repo with its new commit, and the built app. */
  runRepo: (runId: string) => `runs/${runId}/repo.bundle`,
  runBundle: (runId: string) => `runs/${runId}/bundle.tgz`,
}

export function createRunService(deps: {
  db: Db
  config: BuildConfig & AppsConfig
  apps: AppService
  events: Events
  storage: S3Client
  notify: Notifier
  audit: Audit
  /** Rand to the dollar: what each cost is counted at when a sandbox reports it, and what budgets are given to the builder at. */
  rates: ExchangeRates
  /** Told after a step finished, so the owner hears when the month's build usage runs low. */
  buildingUsed: (workspaceId: string) => Promise<void>
  log: FastifyBaseLogger
}) {
  const { db, config, apps, events, storage, notify, log } = deps
  const kube = new Kube()
  const jobName = (run: Pick<Run, 'id' | 'launches'>) => `run-${run.id.slice(0, 8)}-${run.launches}`

  const getObject = async (key: string): Promise<Buffer | null> => {
    const object = await storage.send(new GetObjectCommand({ Bucket: config.S3_PLATFORM_BUCKET, Key: key })).catch((err: Error) => {
      if (err.name === 'NoSuchKey') return null
      throw err
    })
    return object?.Body ? Buffer.from(await object.Body.transformToByteArray()) : null
  }
  const putObject = (key: string, body: Buffer) =>
    storage.send(new PutObjectCommand({ Bucket: config.S3_PLATFORM_BUCKET, Key: key, Body: body }))

  const say = (run: Pick<Run, 'id' | 'chatId'>, kind: 'text' | 'version' | 'question' | 'failed' | 'overrun', text: string, data: Record<string, unknown> = {}) =>
    db.insert(schema.chatMessages).values({ chatId: run.chatId, runId: run.id, role: 'assistant', kind, text, data })

  async function approvedPlan(appId: string) {
    const [plan] = await db
      .select()
      .from(schema.plans)
      .where(and(eq(schema.plans.appId, appId), eq(schema.plans.status, 'approved')))
      .orderBy(desc(schema.plans.createdAt))
      .limit(1)
    if (!plan) return null
    const steps = await db
      .select()
      .from(schema.planSteps)
      .where(and(eq(schema.planSteps.planId, plan.id), eq(schema.planSteps.removed, false)))
      .orderBy(asc(schema.planSteps.position))
    return { ...plan, steps }
  }

  const setStep = async (run: Pick<Run, 'appId' | 'stepKey'>, status: 'pending' | 'building' | 'done' | 'failed') => {
    if (!run.stepKey) return
    const plan = await approvedPlan(run.appId)
    if (plan) await db.update(schema.planSteps).set({ status }).where(and(eq(schema.planSteps.planId, plan.id), eq(schema.planSteps.key, run.stepKey)))
  }

  /** The run's title: its step's name, or the start of what the owner asked. */
  const titleOf = (run: { prompt: string; restores: number | null; theme: unknown }) =>
    run.restores ? `Restoring version ${run.restores}` : run.theme ? 'New look' : run.prompt.length > 60 ? `${run.prompt.slice(0, 57).trimEnd()}…` : run.prompt

  // ---------------------------------------------------------------------------------------
  // The queue

  async function enqueue(input: {
    appId: string
    chatId: string
    mode: schema.RunMode
    prompt: string
    budget: number
    stepKey?: string
    restores?: number
    /** A look to apply, from the Design screen. */
    theme?: Record<string, unknown>
    context?: schema.RunContext
    sessionId?: string | null
    /** The model the request router chose. Left out, the run uses the default for its mode. */
    model?: string
    userId: string | null
  }) {
    const [run] = await db
      .insert(schema.runs)
      .values({
        appId: input.appId,
        chatId: input.chatId,
        mode: input.mode,
        prompt: input.prompt,
        budget: input.budget,
        stepKey: input.stepKey,
        restores: input.restores,
        theme: input.theme,
        context: input.context ?? {},
        sessionId: input.sessionId,
        model: input.model,
        createdBy: input.userId,
      })
      .returning()
    await db.update(schema.chats).set({ updatedAt: new Date() }).where(eq(schema.chats.id, input.chatId))
    await events.emit(run!.appId, run!.id, 'queued', { ahead: await ahead(run!) })
    kick()
    return run!
  }

  /** Unfinished runs of the same app that were asked for first. */
  async function ahead(run: Pick<Run, 'appId' | 'createdAt' | 'id'>) {
    const [row] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.runs)
      .where(and(eq(schema.runs.appId, run.appId), inArray(schema.runs.status, [...unfinished]), lt(schema.runs.createdAt, run.createdAt)))
    return row?.n ?? 0
  }

  /** The keys the Test version's builder asked the owner for that have no value yet. */
  async function missingKeys(appId: string): Promise<string[]> {
    const slots = (await apps.running(appId, 'test'))?.manifest?.keySlots ?? []
    const missing = []
    for (const slot of slots) if (!(await apps.ownerKey(appId, 'test', slot.name))) missing.push(slot.name)
    return missing
  }

  /** Start the next plan step, if the plan has one left. A build that needs a key from the owner waits for it. */
  async function nextStep(appId: string, chatId: string, userId: string | null) {
    const plan = await approvedPlan(appId)
    const step = plan?.steps.find((s) => s.status === 'pending')
    if (!step) return null
    if ((await missingKeys(appId)).length) return null
    return enqueue({ appId, chatId, mode: 'build', prompt: step.title, stepKey: step.key, budget: step.budget ?? step.estimate, userId })
  }

  /**
   * Whether a queued run may start, given its workspace's building. Restoring a version or a new
   * look needs no builder, so it always may. Otherwise a run waits while others in the workspace
   * hold what is left of the room, and is held for the owner once a limit is used up.
   */
  async function fits(run: Run): Promise<'go' | 'wait' | 'hold'> {
    if (run.budget <= 0) return 'go'
    const app = await workspaceOf(run.appId)
    if (!app?.workspaceId || (await unlimited(run, app.workspaceId))) return 'go'
    const free = roomCents(await building(db, app.workspaceId))
    if (free <= 0) return 'hold'
    const others = await heldCents(db, app.workspaceId, config, run.id)
    return others > 0 && free - others < budgetLeftCents(run, config) ? 'wait' : 'go'
  }

  /** A plan step of a workspace on a paid plan: the first build, which finishes past any limit. */
  const unlimited = async (run: Pick<Run, 'stepKey'>, workspaceId: string) => Boolean(run.stepKey) && (await onPaidPlan(db, workspaceId))

  /**
   * What a run may spend at the model, in US dollars at today's rate: what is left of its budget,
   * but no further than a little past the tightest limit. `limited` says the limit was the smaller.
   */
  async function spendable(run: Run): Promise<{ usd: number; limited: boolean }> {
    const usdZar = await deps.rates.usdZar()
    const budget = budgetLeftCents(run, config)
    const app = await workspaceOf(run.appId)
    if (run.budget <= 0 || !app?.workspaceId || (await unlimited(run, app.workspaceId))) return { usd: budget / 100 / usdZar, limited: false }
    const room = roomCents(await building(db, app.workspaceId), OVER_LIMIT_SHARE) - (await heldCents(db, app.workspaceId, config, run.id))
    return { usd: Math.min(budget, room) / 100 / usdZar, limited: room < budget }
  }

  /** A run that may not start because a limit is used up waits paused, holding its app, until the owner carries on. */
  async function hold(run: Run) {
    const [held] = await db
      .update(schema.runs)
      .set({ status: 'paused' })
      .where(and(eq(schema.runs.id, run.id), eq(schema.runs.status, 'queued')))
      .returning()
    if (held) await pauseAtLimit(held, `${titleOf(held)} is waiting for build usage.`, true)
  }

  /** Tell the owner a run is paused at a building limit, and how to carry on. */
  async function pauseAtLimit(run: Run, lead: string, held: boolean) {
    const app = await workspaceOf(run.appId)
    const full = app?.workspaceId ? outOfRoom(await building(db, app.workspaceId)) : null
    // A first build on the trial finishes at once when the plan is paid.
    const pay = run.stepKey ? ' Or pay for your plan on the Billing page to finish it now.' : ''
    const text = `${lead} ${full ? `${full} Press Carry on once it’s back.` : 'Press Carry on when you’re ready.'}${pay}`
    await say(run, 'overrun', text, { limit: true, held, planned: run.budget, used: creditsFor(run.costMicroZar, config), needs: 0, choice: null })
    await events.emit(run.appId, run.id, 'paused')
    await tell(run, 'question', 'build usage limit reached', text)
  }

  /** Give queued runs a sandbox, oldest first, while there is room and their app is free. */
  async function dispatch() {
    const [busy] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.runs).where(eq(schema.runs.status, 'running'))
    let room = config.MAX_SANDBOXES - (busy?.n ?? 0)
    if (room <= 0) return
    const queued = await db.select().from(schema.runs).where(eq(schema.runs.status, 'queued')).orderBy(asc(schema.runs.createdAt)).limit(50)
    for (const run of queued) {
      if (room <= 0) return
      const fit = await fits(run)
      if (fit === 'wait') continue
      // One update decides who has the app. A run that paused for the owner still holds it.
      const claimed = await db
        .update(schema.apps)
        .set({ activeRunId: run.id })
        .where(and(eq(schema.apps.id, run.appId), sql`(${schema.apps.activeRunId} is null or ${schema.apps.activeRunId} = ${run.id})`))
        .returning({ id: schema.apps.id })
      if (!claimed.length) continue
      if (fit === 'hold') {
        await hold(run)
        continue
      }
      await launch(run).catch(async (err: Error) => {
        log.error(err)
        await fail({ ...run, status: 'running' }, 'Builder couldn’t start. Nothing changed—please try again.', [])
      })
      room--
    }
  }

  async function launch(queued: Run) {
    const token = randomToken()
    const now = new Date()
    const [run] = await db
      .update(schema.runs)
      .set({
        status: 'running',
        tokenHash: hashToken(token),
        launches: queued.launches + 1,
        startedAt: queued.startedAt ?? now,
        launchedAt: now,
      })
      .where(and(eq(schema.runs.id, queued.id), eq(schema.runs.status, 'queued')))
      .returning()
    if (!run) return
    await setStep(run, 'building')
    // An old version on show would be using the pod's share of the namespace.
    await apps.unview(run.appId).catch((err: unknown) => log.error(err))
    await kube.apply(
      sandboxJob({
        name: jobName(run),
        appId: run.appId,
        image: config.SANDBOX_IMAGE,
        scratchImage: config.SCRATCH_IMAGE,
        deadlineSeconds: config.SANDBOX_MINUTES * 60,
        env: {
          RUN_API_URL: config.SANDBOX_API_URL,
          RUN_TOKEN: token,
          MODEL_URL: config.SANDBOX_MODEL_URL,
          REGISTRY_URL: config.SANDBOX_REGISTRY_URL,
        },
      }),
    )
    await events.emit(run.appId, run.id, 'started', { title: titleOf(run) })
  }

  /** A sandbox that ended without reporting has crashed or run out of time: its run has failed. */
  async function reap() {
    const running = await db
      .select()
      .from(schema.runs)
      .where(and(eq(schema.runs.status, 'running'), lt(schema.runs.launchedAt, new Date(Date.now() - 30_000))))
    for (const run of running) {
      if ((await sandboxState(kube, jobName(run))) === 'running') continue
      // Give a report that is on its way a moment to land.
      await new Promise((r) => setTimeout(r, 5000))
      await fail(run, 'Builder stopped early. This try doesn’t count toward your build usage, and your last working version is safe.', [])
    }
  }

  let turning = false
  let again = false
  /** Run the queue now. Calls made while it is running are folded into one more pass. */
  function kick() {
    if (turning) {
      again = true
      return
    }
    turning = true
    void (async () => {
      try {
        do {
          again = false
          await dispatch()
        } while (again)
      } catch (err) {
        log.error(err)
      } finally {
        turning = false
      }
    })()
  }

  // ---------------------------------------------------------------------------------------
  // What a sandbox reported

  /** Take the run out of its sandbox: only the first report for a launch gets through. */
  async function leave(run: Run, outcome: { sessionId: string | null; costUsd: number }, status: schema.RunState, more: Partial<Run> = {}) {
    // What this sandbox cost is turned into rand once, now, at the rate in use, and kept that way.
    const costMicroZar = run.costMicroZar + microZar(outcome.costUsd, await deps.rates.usdZar())
    const [left] = await db
      .update(schema.runs)
      .set({
        status,
        tokenHash: null,
        sessionId: outcome.sessionId ?? run.sessionId,
        costMicroUsd: run.costMicroUsd + Math.round(outcome.costUsd * 1_000_000),
        costMicroZar,
        // A finished run is charged what it cost in all; any other outcome says for itself.
        ...(status === 'done' && { charged: creditsFor(costMicroZar, config) }),
        workedMs: run.workedMs + (run.launchedAt ? Date.now() - run.launchedAt.getTime() : 0),
        finishedAt: status === 'done' || status === 'failed' ? new Date() : null,
        ...more,
      })
      .where(and(eq(schema.runs.id, run.id), eq(schema.runs.status, 'running')))
      .returning()
    if (left) await removeSandbox(kube, jobName(run)).catch((err: unknown) => log.error(err))
    return left ?? null
  }

  /** Let go of the app, and carry a chat's session on to its next message. */
  async function release(run: Run) {
    await db.update(schema.apps).set({ activeRunId: null, updatedAt: new Date() }).where(and(eq(schema.apps.id, run.appId), eq(schema.apps.activeRunId, run.id)))
    if (!run.stepKey && !run.restores && !run.theme && run.sessionId) await db.update(schema.chats).set({ sessionId: run.sessionId }).where(eq(schema.chats.id, run.chatId))
    await db.update(schema.chats).set({ updatedAt: new Date() }).where(eq(schema.chats.id, run.chatId))
    kick()
  }

  async function workspaceOf(appId: string) {
    const [row] = await db.select({ workspaceId: schema.apps.workspaceId, name: schema.apps.name }).from(schema.apps).where(eq(schema.apps.id, appId)).limit(1)
    return row ?? null
  }

  /** Tell the workspace's owners about something that needs them, by email and SMS as each chose. */
  async function tell(run: Run, event: 'question' | 'step', subject: string, text: string) {
    const app = await workspaceOf(run.appId)
    if (app) await notify.tell(app.workspaceId, event, { subject: `${app.name}: ${subject}`, text, path: `/apps/${run.appId}?chat=${run.chatId}` })
  }

  async function fail(run: Run, summary: string, gates: Gate[], outcome = { sessionId: run.sessionId, costUsd: 0 }) {
    const failed = await leave(run, outcome, 'failed', { summary, gates, charged: 0 })
    if (!failed) return
    await setStep(failed, 'failed')
    const title = failed.mode === 'plan' ? 'That question couldn’t be answered' : `${titleOf(failed)} didn’t pass its checks`
    await say(failed, 'failed', summary, { title, open: true })
    await events.emit(failed.appId, failed.id, 'failed')
    await release(failed)
    if (failed.stepKey) {
      await tell(failed, 'step', `${failed.prompt} needs attention`, summary)
      const app = await workspaceOf(failed.appId)
      await deps.audit.system('Build runner', `Stopped the build of ${app?.name ?? failed.appId} · “${titleOf(failed)}” did not pass`, { workspaceId: app?.workspaceId, appId: failed.appId })
    }
  }

  async function report(run: Run, outcome: Outcome) {
    if (outcome.kind === 'failed') return fail(run, outcome.summary, outcome.gates, outcome)

    if (outcome.kind === 'asked') {
      const waiting = await leave(run, outcome, 'waiting')
      if (!waiting) return
      const [question] = await db.insert(schema.questions).values({ runId: run.id, toolUseId: outcome.toolUseId, asked: outcome.asked }).returning({ id: schema.questions.id })
      await say(waiting, 'question', outcome.asked.map((q) => q.question).join('\n'), { questionId: question!.id })
      await events.emit(run.appId, run.id, 'question')
      await tell(waiting, 'question', 'the builder has a question', outcome.asked.map((q) => q.question).join('\n'))
      return
    }

    if (outcome.kind === 'overran') {
      const paused = await leave(run, outcome, 'paused')
      if (!paused) return
      // This sandbox was given less than the budget because of a limit, so the limit is what stopped it.
      if (paused.limited) {
        return pauseAtLimit(paused, `${titleOf(paused)} reached your build usage limit, so I saved the work so far and paused.`, false)
      }
      const used = creditsFor(paused.costMicroZar, config)
      // Nobody knows how much more a step needs. Half of what was planned is a fair first ask.
      const needs = Math.max(5, Math.ceil(paused.budget / 2 / 5) * 5)
      await say(paused, 'overrun', `${titleOf(paused)} is turning out bigger than planned. I’ve paused until you decide.`, { planned: paused.budget, used, needs, choice: null })
      await events.emit(run.appId, run.id, 'paused')
      await tell(paused, 'question', 'a step is bigger than planned', `${titleOf(paused)} is bigger than planned. The builder waits until you decide how to finish it.`)
      return
    }

    // Finished. A version only counts once it is running in Test, so a deploy that fails is a failed run.
    let version: number | null = null
    if (outcome.commit && run.mode === 'build') {
      try {
        version = await saveVersion(run, outcome)
      } catch (err) {
        log.error(err)
        return fail(run, `The checks passed, but the new version would not start in Test: ${(err as Error).message}`, outcome.gates, outcome)
      }
    }
    const done = await leave(run, outcome, 'done', { summary: outcome.summary, gates: outcome.gates, version })
    if (!done) return
    const app = await workspaceOf(run.appId)
    // What it cost counts toward the workspace's building from here, as a finished run.
    if (app?.workspaceId) await deps.buildingUsed(app.workspaceId).catch((err: unknown) => log.error(err))
    await setStep(done, 'done')
    await say(done, 'text', outcome.summary, { workedMs: done.workedMs, ...(done.mode === 'plan' && { readOnly: true }) })
    if (version) {
      await say(done, 'version', outcome.label, { version, checks: outcome.gates.filter((g) => g.ok).length })
      await events.emit(run.appId, run.id, 'version', { version, label: outcome.label })
    }
    await events.emit(run.appId, run.id, 'done')
    await release(done)
    // The first build carries on by itself, one step after another, unless it now needs a key
    // only the owner has. Then it waits, and adding the key on the dashboard starts it again.
    if (!done.stepKey) return
    const keys = await missingKeys(done.appId)
    const plan = await approvedPlan(done.appId)
    if (keys.length && plan?.steps.some((s) => s.status === 'pending')) {
      const names = keys.join(', ')
      await say(done, 'text', `The next build step needs a service code from you: ${names}. Add it under Linked Services on the dashboard and I’ll carry on from here.`, { keys })
      // Any event makes the studio read the chat again, where the request for the key now is.
      await events.emit(run.appId, run.id, 'question')
      await tell(done, 'question', 'the build is waiting for a service code', `The builder needs a service code only you have (${names}) before it can carry on. Add it under Linked Services on the dashboard.`)
      return
    }
    await nextStep(done.appId, done.chatId, done.createdBy)
  }

  /** Make the code a sandbox uploaded the app's next version and start it in Test. */
  async function saveVersion(run: Run, outcome: Extract<Outcome, { kind: 'finished' }>) {
    const [repo, bundle] = await Promise.all([getObject(codeKeys.runRepo(run.id)), getObject(codeKeys.runBundle(run.id))])
    if (!repo || !bundle) throw new Error('the sandbox did not upload its code')
    const [last] = await db.select({ n: schema.versions.n }).from(schema.versions).where(eq(schema.versions.appId, run.appId)).orderBy(desc(schema.versions.n)).limit(1)
    const n = (last?.n ?? 0) + 1
    await apps.deployVersion(run.appId, n, bundle)
    await putObject(codeKeys.repo(run.appId), repo)
    await db.insert(schema.versions).values({
      appId: run.appId,
      n,
      label: outcome.label,
      madeBy: run.restores || run.theme ? 'owner' : 'builder',
      userId: run.createdBy,
      runId: run.id,
      restores: run.restores,
      checks: outcome.gates.filter((g) => g.ok).length,
      commit: outcome.commit!,
    })
    // The app's look follows its latest version, so the Design screen opens on what the app has.
    const [test] = await db
      .select({ manifest: schema.appEnvs.manifest })
      .from(schema.appEnvs)
      .where(and(eq(schema.appEnvs.appId, run.appId), eq(schema.appEnvs.env, 'test')))
      .limit(1)
    const theme = (test?.manifest as { theme?: Record<string, unknown> } | null)?.theme
    if (theme) await db.update(schema.apps).set({ theme }).where(eq(schema.apps.id, run.appId))
    return n
  }

  // ---------------------------------------------------------------------------------------
  // What the owner decided

  /** Put a run that was waiting on the owner back in the queue. */
  async function requeue(run: Run, from: 'waiting' | 'paused', resume: schema.RunResume | null, more: Partial<Run> = {}) {
    const [queued] = await db
      .update(schema.runs)
      .set({ status: 'queued', resume, ...more })
      .where(and(eq(schema.runs.id, run.id), eq(schema.runs.status, from)))
      .returning()
    if (!queued) return false
    await events.emit(run.appId, run.id, 'queued', { ahead: 0 })
    kick()
    return true
  }

  return {
    enqueue,
    nextStep,
    report,
    titleOf,
    kick,

    /** The run a sandbox's token belongs to, while that sandbox is running. */
    async byToken(token: string) {
      const [run] = await db
        .select()
        .from(schema.runs)
        .where(and(eq(schema.runs.tokenHash, hashToken(token)), eq(schema.runs.status, 'running')))
        .limit(1)
      return run ?? null
    },

    /** Everything a sandbox needs to know to do its run. */
    async spec(run: Run) {
      // What this sandbox may spend, and whether a build usage limit made it less than the budget.
      const spend = await spendable(run)
      await db.update(schema.runs).set({ limited: spend.limited }).where(eq(schema.runs.id, run.id))
      const [app] = await db.select().from(schema.apps).where(eq(schema.apps.id, run.appId)).limit(1)
      const plan = await approvedPlan(run.appId)
      const [brief] = await db.select().from(schema.briefs).where(eq(schema.briefs.appId, run.appId)).orderBy(desc(schema.briefs.version)).limit(1)
      const versions = await db.select().from(schema.versions).where(eq(schema.versions.appId, run.appId)).orderBy(asc(schema.versions.n))
      const current = versions.at(-1) ?? null
      const step = plan?.steps.find((s) => s.key === run.stepKey) ?? null
      const restored = run.restores ? versions.find((v) => v.n === run.restores) : null
      const [session] = run.sessionId
        ? await db.select({ micro: sql<number>`coalesce(sum(${schema.runs.costMicroUsd}), 0)::int` }).from(schema.runs).where(eq(schema.runs.sessionId, run.sessionId))
        : []
      return {
        runId: run.id,
        mode: run.mode,
        model: run.model ?? (run.mode === 'plan' ? config.PLAN_MODEL : config.BUILD_MODEL),
        /** A stronger model for the second attempt, after a first that failed its checks. */
        escalationModel: config.ESCALATION_MODEL,
        app: { id: run.appId, name: app!.name },
        /** The look the app should have: manifest.json's theme is set to it before any work starts. */
        theme: run.theme ?? app!.theme ?? null,
        task: restored
          ? ({ kind: 'restore', version: restored.n, commit: restored.commit, label: `Version ${restored.n} restored` } as const)
          : run.theme
            ? ({ kind: 'design', label: 'New look' } as const)
            : step
            ? ({ kind: 'step', key: step.key, title: step.title, detail: step.detail, recipe: step.recipe, n: plan!.steps.indexOf(step) + 1, of: plan!.steps.length } as const)
            : ({ kind: run.mode === 'plan' ? 'question' : 'change', text: run.prompt } as const),
        context: run.context,
        sessionId: run.sessionId,
        resume: run.resume,
        /** What the run may still spend at the model, in US dollars. Past it the run saves its work and pauses. */
        budgetUsd: Math.max(0.01, spend.usd),
        /** What the run's session has cost so far, over every run that used it. */
        sessionSpentUsd: (session?.micro ?? 0) / 1_000_000,
        brief: brief ? briefSchema.parse(brief.data) : null,
        plan: plan?.steps.map((s) => ({ title: s.title, detail: s.detail, status: s.status })) ?? [],
        versions: versions.map((v) => ({ n: v.n, label: v.label })),
        /** Whether there is code to start from: the app's repo, or this run's own work in progress. */
        hasCode: current !== null || run.launches > 1,
        currentSchemaSql: current ? await apps.schemaOf(run.appId, current.n) : null,
        /** The Test database, read only, for answering questions about data. */
        databaseUrl: run.mode === 'plan' && current ? await apps.readOnlyDatabaseUrl(run.appId) : null,
      }
    },

    /** The code a sandbox starts from: its own work in progress if it was paused, else the app's repo. */
    async code(run: Run) {
      return (run.launches > 1 ? await getObject(codeKeys.runRepo(run.id)) : null) ?? (await getObject(codeKeys.repo(run.appId)))
    },

    putObject,
    getObject,

    /** Keep the entries a sandbox sends from a session's transcript. An entry sent twice is stored once. */
    async saveTranscript(run: Run, transcript: { sessionId: string; subpath: string; entries: Record<string, unknown>[] }) {
      if (!transcript.entries.length) return
      await db
        .insert(schema.agentSessions)
        .values(
          transcript.entries.map((entry) => ({
            appId: run.appId,
            sessionId: transcript.sessionId,
            subpath: transcript.subpath,
            uuid: typeof entry.uuid === 'string' ? entry.uuid : null,
            entry,
          })),
        )
        .onConflictDoNothing()
    },

    /** A session's entries in the order they were written. Empty when there is no such session. */
    async transcript(run: Run, sessionId: string, subpath: string) {
      const rows = await db
        .select({ entry: schema.agentSessions.entry })
        .from(schema.agentSessions)
        .where(and(eq(schema.agentSessions.appId, run.appId), eq(schema.agentSessions.sessionId, sessionId), eq(schema.agentSessions.subpath, subpath)))
        .orderBy(asc(schema.agentSessions.seq))
      return rows.map((r) => r.entry)
    },

    /** The file the owner attached to this request. Null when the run has none. */
    async attachment(run: Run) {
      const attachment = run.context.attachment
      if (!attachment) return null
      const object = await storage.send(new GetObjectCommand({ Bucket: config.S3_PLATFORM_BUCKET, Key: attachment.key }))
      return { type: attachment.type, body: Buffer.from(await object.Body!.transformToByteArray()) }
    },

    /** The owner answered the builder's question. */
    async answer(questionId: string, appId: string, answers: Record<string, string>) {
      const [row] = await db
        .select({ question: schema.questions, run: schema.runs })
        .from(schema.questions)
        .innerJoin(schema.runs, eq(schema.runs.id, schema.questions.runId))
        .where(and(eq(schema.questions.id, questionId), eq(schema.runs.appId, appId)))
        .limit(1)
      if (!row) return 'missing' as const
      const answered = await db
        .update(schema.questions)
        .set({ answers, answeredAt: new Date() })
        .where(and(eq(schema.questions.id, questionId), isNull(schema.questions.answeredAt)))
        .returning({ id: schema.questions.id })
      if (!answered.length) return 'answered' as const
      await requeue(row.run, 'waiting', { kind: 'answer', toolUseId: row.question.toolUseId, answers })
      return 'ok' as const
    },

    /** The owner chose what to do about a step that is bigger than planned. */
    async decide(run: Run, message: { id: string; data: Record<string, unknown> }, choice: 'approve' | 'simple' | 'stop') {
      if (run.status !== 'paused') return false
      await db.update(schema.chatMessages).set({ data: { ...message.data, choice } }).where(eq(schema.chatMessages.id, message.id))
      if (choice === 'stop') {
        // What the builder did before it was stopped was work done, so it counts toward building.
        const charged = creditsFor(run.costMicroZar, config)
        const [stopped] = await db
          .update(schema.runs)
          .set({ status: 'failed', summary: 'Stopped early.', charged, finishedAt: new Date() })
          .where(and(eq(schema.runs.id, run.id), eq(schema.runs.status, 'paused')))
          .returning()
        if (!stopped) return false
        await setStep(stopped, 'failed')
        await say(stopped, 'failed', 'You stopped this step before it finished. Try again when you are ready; it starts from your last working version.', { title: `${titleOf(stopped)} is stopped`, open: true, counted: charged > 0 })
        await events.emit(run.appId, run.id, 'failed')
        await release(stopped)
        return true
      }
      // At a building limit there is budget left: the run picks up where it stopped, or starts if it never did.
      if (message.data.limit) return choice === 'approve' && requeue(run, 'paused', message.data.held ? run.resume : { kind: 'budget', choice: 'approve' })
      // "Keep it simple" still needs a little room to wrap up what is half done.
      const extra = choice === 'approve' ? Number(message.data.needs) : Math.max(5, Math.ceil(run.budget * 0.15))
      return requeue(run, 'paused', { kind: 'budget', choice }, { budget: run.budget + extra })
    },

    /**
     * Stop a run that is not finished, whatever it is doing: its sandbox is removed, nothing is
     * charged, and the chat says why. For the BMS team, from the admin console.
     */
    async cancel(run: Run, why: string): Promise<boolean> {
      if (run.status === 'running') {
        await fail(run, why, [])
        return true
      }
      const [stopped] = await db
        .update(schema.runs)
        .set({ status: 'failed', summary: why, charged: 0, finishedAt: new Date() })
        .where(and(eq(schema.runs.id, run.id), inArray(schema.runs.status, ['queued', 'waiting', 'paused'])))
        .returning()
      if (!stopped) return false
      await setStep(stopped, 'failed')
      await say(stopped, 'failed', why, { title: `${titleOf(stopped)} was stopped`, open: true })
      await events.emit(run.appId, run.id, 'failed')
      await release(stopped)
      return true
    },

    /** Start a failed run's work again from the last working version. */
    async retry(run: Run, userId: string) {
      if (run.status !== 'failed') return null
      await db
        .update(schema.chatMessages)
        .set({ data: sql`${schema.chatMessages.data} || '{"open": false}'::jsonb` })
        .where(and(eq(schema.chatMessages.runId, run.id), inArray(schema.chatMessages.kind, ['failed', 'overrun'])))
      await setStep(run, 'pending')
      const plan = run.stepKey ? await approvedPlan(run.appId) : null
      const step = plan?.steps.find((s) => s.key === run.stepKey)
      return enqueue({
        appId: run.appId,
        chatId: run.chatId,
        mode: run.mode,
        prompt: run.prompt,
        stepKey: run.stepKey ?? undefined,
        restores: run.restores ?? undefined,
        theme: run.theme ?? undefined,
        context: run.context,
        budget: step?.budget ?? run.budget,
        userId,
      })
    },

    /**
     * The owner added a key. If the first build was waiting for it, and nothing else is
     * missing, the build carries on in the chat it was running in.
     */
    async keysAdded(appId: string) {
      if (await openRun(db, appId)) return
      const [last] = await db
        .select({ chatId: schema.runs.chatId, createdBy: schema.runs.createdBy })
        .from(schema.runs)
        .where(and(eq(schema.runs.appId, appId), sql`${schema.runs.stepKey} is not null`))
        .orderBy(desc(schema.runs.createdAt))
        .limit(1)
      if (last) await nextStep(appId, last.chatId, last.createdBy)
    },

    /** Make sure the sandboxes' namespace exists, then keep the queue turning. */
    async start() {
      for (const resource of sandboxNamespaceResources(config.PLATFORM_NAMESPACE)) await kube.apply(resource)
      const timer = setInterval(() => {
        kick()
        reap().catch((err: unknown) => log.error(err))
      }, 5000)
      kick()
      return () => clearInterval(timer)
    },
  }
}

export type RunService = ReturnType<typeof createRunService>
export { unfinished }
