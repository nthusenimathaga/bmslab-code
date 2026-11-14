import { schema, type Db } from '@bms/db'
import { completeBrief, missing } from '@bms/shared/brief'
import { and, asc, eq } from 'drizzle-orm'
import type { FastifyBaseLogger } from 'fastify'
import { refuse, type Member } from '../../core/http'
import type { AppService } from '../apps/service'
import type { BriefAgent } from '../briefs/agent'
import { checkBrief, type SafetyHit } from '../briefs/safety'
import { requireActive, type Safety } from '../safety/service'
import { findApp, latestBrief, latestPlan } from '../briefs/service'
import type { RunService } from '../builds/service'
import { requireBuilding } from '../billing/service'
import { building, creditsShare, onPaidPlan, outOfRoom, terms, wontFit, type Credit } from '../usage/service'
import { buildPlan, toggleProblem } from './planner'

/**
 * The build plan: made from a finished brief by code, trimmed by the owner, then approved.
 * Approval locks the brief, gives every step its estimate as its budget, gives the app its
 * address and starts building the first step. The steps follow one another by themselves. On a
 * paid plan they always finish. On the trial, if they reach a build usage limit, the one under
 * way saves its work and pauses until the owner carries on, and the owner is told so up front.
 */

export function createPlanService(deps: { db: Db; agent: BriefAgent; apps: AppService; runs: RunService; safety: Safety; credit: Credit }) {
  const { db } = deps

  async function view(appId: string, workspaceId: string) {
    const plan = await latestPlan(db, appId)
    if (!plan) throw refuse(404, 'no_plan', 'No build steps yet. Finish your summary, then create build steps.')
    const steps = await db.select().from(schema.planSteps).where(eq(schema.planSteps.planId, plan.id)).orderBy(asc(schema.planSteps.position))
    const total = steps.filter((s) => !s.removed).reduce((sum, s) => sum + s.estimate, 0)
    const { plan: terms_ } = await terms(db, workspaceId)
    const used = await building(db, workspaceId)
    return {
      id: plan.id,
      status: plan.status,
      approvedAt: plan.approvedAt,
      steps: steps.map((s) => ({
        key: s.key,
        title: s.title,
        detail: s.detail,
        fixed: s.fixed,
        removed: s.removed,
        estimate: s.estimate,
        budget: s.budget,
      })),
      total,
      // What the steps are expected to use, as a share of a month's building.
      share: creditsShare(total, deps.credit, terms_.buildMonthCents),
      // Why the build cannot start now, when a limit is used up.
      blocked: outOfRoom(used),
      // On the trial, when the steps look bigger than the build usage left, so they may pause part way.
      tight: (await onPaidPlan(db, workspaceId)) ? null : wontFit(used, total * deps.credit.CREDIT_RAND * 100),
    }
  }

  /** The safety pre-check. A hit is recorded for a person to look at and stops the plan. */
  async function safetyCheck(
    app: { id: string; name: string; workspaceId: string | null },
    brief: Awaited<ReturnType<typeof latestBrief>>,
    log: FastifyBaseLogger,
  ) {
    const flags = await db.select().from(schema.safetyFlags).where(eq(schema.safetyFlags.appId, app.id))
    const open = flags.find((f) => f.status === 'open')
    const blocked = (reason: string) =>
      refuse(403, 'safety', `We can’t set up build steps for this app yet. ${reason} Our team will look at it and email you.`)
    if (open) throw blocked(open.reason)

    // A rule a person has already looked at and dismissed for this app does not fire again.
    const dismissed = new Set(flags.map((f) => f.rule))
    let hits: SafetyHit[] = checkBrief(brief.data, brief.messages).filter((hit) => !dismissed.has(hit.rule))
    if (!hits.length && !dismissed.size && deps.agent.classify) {
      // The rules above have already run, so a model that cannot be reached does not hold the plan up.
      const hit = await deps.agent.classify(brief.data, brief.messages).catch((err: unknown) => {
        log.error(err)
        return null
      })
      if (hit) hits = [hit]
    }
    if (!hits.length) return
    await deps.safety.raise(app, 'brief', hits, (hit) => (hit.severity === 'high' ? 'On hold. Our team needs to check your workspace first.' : 'On hold.'))
    throw blocked(hits[0]!.reason)
  }

  return {
    /** "Create plan" on the brief summary. */
    async create(viewer: Member, appId: string, log: FastifyBaseLogger) {
      const found = await findApp(db, viewer, appId)
      const brief = await latestBrief(db, found.id)
      if (brief.lockedAt) throw refuse(409, 'locked', 'Build steps already approved.')

      const todo = missing(brief.data)
      if (todo.length) {
        throw refuse(400, 'brief_incomplete', `Your summary still needs: ${todo.map((item) => item.label).join(', ')}.`)
      }
      await safetyCheck(found, brief, log)

      const data = completeBrief(brief.data)
      const steps = buildPlan(data)
      await db.transaction(async (tx) => {
        await tx.update(schema.briefs).set({ data, updatedAt: new Date() }).where(eq(schema.briefs.id, brief.id))
        await tx.update(schema.apps).set({ name: data.appName!, updatedAt: new Date() }).where(eq(schema.apps.id, found.id))
        await tx.delete(schema.plans).where(and(eq(schema.plans.appId, found.id), eq(schema.plans.status, 'draft')))
        const [plan] = await tx.insert(schema.plans).values({ appId: found.id, briefId: brief.id }).returning({ id: schema.plans.id })
        await tx.insert(schema.planSteps).values(steps.map((step, position) => ({ planId: plan!.id, position, ...step })))
      })
      return view(found.id, viewer.workspace.id)
    },

    async get(viewer: Member, appId: string) {
      const found = await findApp(db, viewer, appId)
      return view(found.id, viewer.workspace.id)
    },

    /** Remove a step, or put it back. */
    async toggleStep(viewer: Member, appId: string, key: string, removed: boolean) {
      const found = await findApp(db, viewer, appId)
      const plan = await latestPlan(db, found.id)
      if (!plan || plan.status !== 'draft') throw refuse(409, 'locked', 'Build steps already approved. Ask for changes in the builder chat instead.')

      const steps = await db.select().from(schema.planSteps).where(eq(schema.planSteps.planId, plan.id)).orderBy(asc(schema.planSteps.position))
      const problem = toggleProblem(steps, key, removed)
      if (problem) throw refuse(409, 'step_needed', problem)
      await db
        .update(schema.planSteps)
        .set({ removed })
        .where(and(eq(schema.planSteps.planId, plan.id), eq(schema.planSteps.key, key)))
      return view(found.id, viewer.workspace.id)
    },

    /** "Approve and build": lock the brief, give each step its budget, and start the first step. */
    async approve(viewer: Member, appId: string) {
      const found = await findApp(db, viewer, appId)
      const plan = await latestPlan(db, found.id)
      if (!plan) throw refuse(404, 'no_plan', 'No build steps yet.')
      if (plan.status === 'approved') return view(found.id, viewer.workspace.id)

      await requireBuilding(db, viewer.workspace.id)
      await requireActive(db, viewer.workspace.id)
      const current = await view(found.id, viewer.workspace.id)
      if (current.blocked) throw refuse(402, 'limit', current.blocked)
      // The app's address and its Test environment come first: with those in place the build can start.
      await deps.apps.prepare(found.id)
      await db.transaction(async (tx) => {
        await tx
          .update(schema.planSteps)
          .set({ budget: schema.planSteps.estimate })
          .where(and(eq(schema.planSteps.planId, plan.id), eq(schema.planSteps.removed, false)))
        await tx
          .update(schema.plans)
          .set({ status: 'approved', approvedAt: new Date(), approvedBy: viewer.user.id })
          .where(eq(schema.plans.id, plan.id))
        await tx.update(schema.briefs).set({ lockedAt: new Date() }).where(eq(schema.briefs.id, plan.briefId))
        await tx.update(schema.apps).set({ updatedAt: new Date() }).where(eq(schema.apps.id, found.id))
      })
      const [chat] = await db.insert(schema.chats).values({ appId: found.id, title: 'First build', createdBy: viewer.user.id }).returning({ id: schema.chats.id })
      await deps.runs.nextStep(found.id, chat!.id, viewer.user.id)
      return view(found.id, viewer.workspace.id)
    },
  }
}

export type PlanService = ReturnType<typeof createPlanService>
