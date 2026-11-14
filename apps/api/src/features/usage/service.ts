import { schema, type Db } from '@bms/db'
import type { AppUsage, MessageUsage, PlanState } from '@bms/shared/account'
import { channels, OVER_LIMIT_SHARE, percentOf, windows, type BuildUsage, type Channel, type Windows } from '@bms/shared/usage'
import { and, eq, gt, gte, inArray, isNull, ne, or, sql } from 'drizzle-orm'
import { refuse } from '../../core/http'

/**
 * Building and messages, measured against the plan.
 *
 * Build usage is what the AI cost BMS, in rand at the rate of the day it was spent (see rates.ts): runs that finished or that the owner stopped, and
 * what runs still under way have cost so far. It counts in three windows at once: today, this
 * week (from Monday) and this month (from the workspace's renewal day). When any of them is used
 * up, nothing new starts until it resets. A build under way may go OVER_LIMIT_SHARE past a limit
 * to save its work, then it pauses. Owners only ever see how much of each is used, as a percent.
 *
 * Messages are counted from the message log against the month's allowance, then against
 * top-ups. Nothing rolls over.
 *
 * Inside, the builder still sizes its work in credits of R0.25 of AI cost: a step's estimate,
 * its budget and what it cost. Owners never see them.
 */

type Reader = Pick<Db, 'select'>
type Workspace = typeof schema.workspaces.$inferSelect
type Plan = typeof schema.plansCatalog.$inferSelect

/** What one builder credit is, in rand of AI cost. */
export type Credit = { CREDIT_RAND: number }

/** Rand cents for millionths of a rand. */
export const zarCents = (microZar: number) => microZar / 10_000

/** Builder credits for what the model cost, in millionths of a rand. Any use at all is at least one credit. */
export function creditsFor(microZar: number, credit: Credit): number {
  return microZar > 0 ? Math.max(1, Math.ceil(microZar / (credit.CREDIT_RAND * 1_000_000))) : 0
}

/** Builder credits as a share of a month's build usage limit, as a whole percent. */
export const creditsShare = (credits: number, credit: Credit, monthCents: number) => percentOf(credits * credit.CREDIT_RAND * 100, monthCents)

/** A workspace with its plan. */
export async function terms(db: Reader, workspaceId: string): Promise<{ workspace: Workspace; plan: Plan }> {
  const [row] = await db
    .select({ workspace: schema.workspaces, plan: schema.plansCatalog })
    .from(schema.workspaces)
    .innerJoin(schema.plansCatalog, eq(schema.plansCatalog.key, schema.workspaces.plan))
    .where(eq(schema.workspaces.id, workspaceId))
    .limit(1)
  if (!row) throw refuse(404, 'not_found', 'That workspace no longer exists.')
  return row
}

/**
 * Where the plan stands. Until the first payment the workspace is on its trial, and once the
 * trial is over it is held until it pays. A renewal that failed leaves it unpaid.
 */
export function planState(workspace: Pick<Workspace, 'paidUntil' | 'trialEndsAt'>, failedAt: Date | null, now = new Date()): PlanState['state'] {
  if (!workspace.paidUntil) return workspace.trialEndsAt && workspace.trialEndsAt <= now ? 'ended' : 'trial'
  return failedAt ? 'unpaid' : 'paid'
}

/** Whether a workspace is on a paid plan with nothing owed: then an app's first build always finishes. */
export async function onPaidPlan(db: Reader, workspaceId: string, now = new Date()) {
  const [row] = await db
    .select({ paidUntil: schema.workspaces.paidUntil, trialEndsAt: schema.workspaces.trialEndsAt, failedAt: schema.billing.failedAt })
    .from(schema.workspaces)
    .leftJoin(schema.billing, eq(schema.billing.workspaceId, schema.workspaces.id))
    .where(eq(schema.workspaces.id, workspaceId))
    .limit(1)
  return row ? planState(row, row.failedAt, now) === 'paid' : false
}

/** Runs with work still to do. What they have cost so far counts already, in every window. */
const underWay = ['queued', 'running', 'waiting', 'paused'] as const

/** A run's cost counts from when it was charged: it finished, or the owner stopped it part way. A failure is never charged. */
const charged = gt(schema.runs.charged, 0)

/** What building cost in each window, in rand cents, and each window's limit. */
export async function building(db: Reader, workspaceId: string, now = new Date()) {
  const { workspace, plan } = await terms(db, workspaceId)
  const w = windows(now, workspace.anchorAt)
  const since = w.week.start < w.month.start ? w.week.start : w.month.start
  const open = inArray(schema.runs.status, [...underWay])
  const cost = (from: Date) =>
    sql<string>`coalesce(sum(${schema.runs.costMicroZar}) filter (where ${open} or ${schema.runs.finishedAt} >= ${from.toISOString()}), 0)`
  const [spent] = await db
    .select({ day: cost(w.day.start), week: cost(w.week.start), month: cost(w.month.start) })
    .from(schema.runs)
    .innerJoin(schema.apps, eq(schema.apps.id, schema.runs.appId))
    .where(and(eq(schema.apps.workspaceId, workspaceId), or(open, and(charged, gte(schema.runs.finishedAt, since)))))
  const [granted] = await db
    .select({ cents: sql<string>`coalesce(sum(${schema.buildingGrants.amountCents}), 0)` })
    .from(schema.buildingGrants)
    .where(and(eq(schema.buildingGrants.workspaceId, workspaceId), eq(schema.buildingGrants.monthStart, w.month.start)))
  const cents = (micro: string | undefined) => zarCents(Number(micro ?? 0))
  return {
    windows: w,
    used: { day: cents(spent?.day), week: cents(spent?.week), month: cents(spent?.month) },
    limits: { day: plan.buildDayCents, week: plan.buildWeekCents, month: plan.buildMonthCents + Number(granted?.cents ?? 0) },
  }
}

export type Building = Awaited<ReturnType<typeof building>>

/** The three bars the studio shows. */
export function buildBars({ windows: w, used, limits }: Building): BuildUsage {
  const bar = (key: keyof Windows) => ({ percent: percentOf(used[key], limits[key]), resetsAt: w[key].end.toISOString() })
  return { day: bar('day'), week: bar('week'), month: bar('month') }
}

const back = (at: Date) => at.toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', timeZone: 'Africa/Johannesburg' })

const keys = ['day', 'week', 'month'] as const

/** Rand cents left before the tightest limit; with `over`, before that share past it. Below zero once passed. */
export const roomCents = ({ used, limits }: Building, over = 0) => Math.min(...keys.map((k) => limits[k] * (1 + over) - used[k]))

/** Rand cents a run may still spend at the model on its budget: what is left of it in builder credits. */
export const budgetLeftCents = (run: { budget: number; costMicroZar: number }, credit: Credit) =>
  Math.max(0, run.budget * credit.CREDIT_RAND * 100 - zarCents(run.costMicroZar))

/**
 * What the workspace's other runs in a sandbox right now may still spend, in rand cents. Their
 * cost only lands when they report, so until then each holds what is left of its budget.
 */
export async function heldCents(db: Reader, workspaceId: string, credit: Credit, exceptRunId?: string) {
  const running = await db
    .select({ budget: schema.runs.budget, costMicroZar: schema.runs.costMicroZar })
    .from(schema.runs)
    .innerJoin(schema.apps, eq(schema.apps.id, schema.runs.appId))
    .where(and(eq(schema.apps.workspaceId, workspaceId), eq(schema.runs.status, 'running'), exceptRunId ? ne(schema.runs.id, exceptRunId) : undefined))
  return running.reduce((sum, run) => sum + budgetLeftCents(run, credit), 0)
}

/**
 * What to tell the owner up front about work this size, or null when it fits: work that may pass
 * a limit by more than OVER_LIMIT_SHARE, where it would pause before it is done.
 */
export function wontFit(b: Building, cents: number): string | null {
  const left = (k: (typeof keys)[number]) => b.limits[k] * (1 + OVER_LIMIT_SHARE) - b.used[k]
  const tight = keys.filter((k) => cents > left(k)).sort((x, y) => left(x) - left(y))[0]
  if (!tight) return null
  const when = { day: 'today', week: 'this week', month: 'this month' }[tight]
  const until = { day: 'midnight', week: 'Monday', month: back(b.windows.month.end) }[tight]
  return `This may not finish with the build usage you have left ${when}. It will start, and if it reaches the limit it saves its work and pauses until ${until}.`
}

/** Why nothing new may be built now, in the owner's words, or null when it may. The longest wait is named first. */
export function outOfRoom({ windows: w, used, limits }: Building): string | null {
  if (used.month >= limits.month) return `You’ve used this month’s build usage. It’s back on ${back(w.month.end)}.`
  if (used.week >= limits.week) return 'You’ve used this week’s build usage. It’s back on Monday.'
  if (used.day >= limits.day) return 'You’ve used today’s build usage. It’s back at midnight.'
  return null
}

/** Refuse to start anything new while a limit is used up. */
export async function requireRoom(db: Reader, workspaceId: string) {
  const full = outOfRoom(await building(db, workspaceId))
  if (full) throw refuse(402, 'limit', full)
}

/** Statuses that mean a message went out, or will: the ones that count against the allowance. */
export const countedMessages = ['sent', 'delivered', 'bounced', 'complained', 'queued'] as const

/** This month's texts and emails against the allowance, and the top-ups left after it. */
export async function messages(db: Reader, workspaceId: string, now = new Date()): Promise<Record<Channel, MessageUsage>> {
  const { workspace, plan } = await terms(db, workspaceId)
  const month = windows(now, workspace.anchorAt).month
  const sent = await db
    .select({ channel: schema.messageLog.channel, n: sql<number>`count(*)::int` })
    .from(schema.messageLog)
    .innerJoin(schema.apps, eq(schema.apps.id, schema.messageLog.appId))
    .where(and(eq(schema.apps.workspaceId, workspaceId), inArray(schema.messageLog.status, [...countedMessages]), gte(schema.messageLog.createdAt, month.start)))
    .groupBy(schema.messageLog.channel)
  const left = await db
    .select({ channel: schema.messageTopUps.channel, n: sql<number>`coalesce(sum(${schema.messageTopUps.amount} - ${schema.messageTopUps.used}), 0)::int` })
    .from(schema.messageTopUps)
    .where(and(eq(schema.messageTopUps.workspaceId, workspaceId), gt(schema.messageTopUps.expiresAt, now)))
    .groupBy(schema.messageTopUps.channel)
  const allowance: Record<Channel, number> = { sms: plan.monthlySms, email: plan.monthlyEmails }
  return Object.fromEntries(
    channels.map((channel) => [
      channel,
      { used: sent.find((s) => s.channel === channel)?.n ?? 0, allowance: allowance[channel], topUps: left.find((l) => l.channel === channel)?.n ?? 0, resetsAt: month.end.toISOString() },
    ]),
  ) as Record<Channel, MessageUsage>
}

/** Apps that are online: published, and not deleted. A paused app still holds its place. */
export async function onlineApps(db: Reader, workspaceId: string) {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.apps)
    .innerJoin(schema.appEnvs, and(eq(schema.appEnvs.appId, schema.apps.id), eq(schema.appEnvs.env, 'live')))
    .where(and(eq(schema.apps.workspaceId, workspaceId), isNull(schema.apps.deletedAt), sql`${schema.appEnvs.version} is not null`))
  return row?.n ?? 0
}

/** Each app's share of this month's building, and what it stores. */
export async function appUsage(db: Reader, workspaceId: string, now = new Date()): Promise<AppUsage[]> {
  const { workspace, plan } = await terms(db, workspaceId)
  const month = windows(now, workspace.anchorAt).month
  const apps = await db
    .select({ id: schema.apps.id, name: schema.apps.name })
    .from(schema.apps)
    .where(and(eq(schema.apps.workspaceId, workspaceId), isNull(schema.apps.deletedAt)))
    .orderBy(schema.apps.createdAt)
  if (!apps.length) return []
  const ids = apps.map((a) => a.id)
  const spent = await db
    .select({ appId: schema.runs.appId, micro: sql<string>`coalesce(sum(${schema.runs.costMicroZar}), 0)` })
    .from(schema.runs)
    .where(and(inArray(schema.runs.appId, ids), or(inArray(schema.runs.status, [...underWay]), and(charged, gte(schema.runs.finishedAt, month.start)))))
    .groupBy(schema.runs.appId)
  const envs = await db.select().from(schema.appEnvs).where(inArray(schema.appEnvs.appId, ids))
  const stored = (appId: string, env: schema.Environment) => {
    const row = envs.find((e) => e.appId === appId && e.env === env)
    return row?.measuredAt ? { files: row.filesBytes ?? 0, database: row.databaseBytes ?? 0 } : null
  }
  return apps.map((app) => ({
    id: app.id,
    name: app.name,
    online: envs.some((e) => e.appId === app.id && e.env === 'live' && e.version !== null),
    building: percentOf(zarCents(Number(spent.find((s) => s.appId === app.id)?.micro ?? 0)), plan.buildMonthCents),
    test: stored(app.id, 'test'),
    live: stored(app.id, 'live'),
  }))
}
