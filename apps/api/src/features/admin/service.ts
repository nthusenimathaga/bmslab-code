import { schema, type Db } from '@bms/db'
import { newInviteCode } from '@bms/shared'
import type { BuildDetail, BuildRow, InviteRow, Invites, Overview, WorkspaceRow } from '@bms/shared/admin'
import { EMAIL_HOURLY_CAP } from '@bms/shared/limits'
import { rand as randCents } from '@bms/shared/numbers'
import { percentOf, WARN_PERCENT } from '@bms/shared/usage'
import { and, asc, desc, eq, gt, gte, ilike, inArray, isNull, or, sql } from 'drizzle-orm'
import type { FastifyRequest } from 'fastify'
import type { BuildConfig } from '../../core/config'
import { refuse } from '../../core/http'
import type { Mailer } from '../../core/mail'
import type { AppService } from '../apps/service'
import { lastBackups } from '../watch/service'
import type { Audit } from '../audit/service'
import type { RunService } from '../builds/service'
import type { BillingService } from '../billing/service'
import { RATE_CHECKED, type ExchangeRates } from '../usage/rates'
import { building, creditsFor, planState, zarCents } from '../usage/service'
import type { HelpService } from '../help/service'
import type { ShareService } from '../share/service'
import { suspension } from '../safety/service'
import type { Metrics } from './metrics'

/**
 * The admin console: how one person at BMS runs the platform. It reads the same tables
 * the studio does, and everything it changes is written to the audit log.
 */

type Run = typeof schema.runs.$inferSelect
const DAY = 24 * 60 * 60 * 1000
const unfinished = ['queued', 'running', 'waiting', 'paused'] as const
const startOfToday = sql`date_trunc('day', now() at time zone 'Africa/Johannesburg') at time zone 'Africa/Johannesburg'`
const count = sql<number>`count(*)::int`
/** The Workspaces page lists the newest of them; the rest are found by searching. */
const WORKSPACES_SHOWN = 50

export function createAdmin(deps: {
  db: Db
  config: Pick<BuildConfig, 'CREDIT_RAND'> & { STUDIO_URL: string }
  /** Rand to the dollar, shown on the overview. */
  rates: Pick<ExchangeRates, 'current'>
  apps: AppService
  runs: RunService
  share: ShareService
  help: HelpService
  mail: Mailer
  audit: Audit
  metrics: Metrics
  billing: Pick<BillingService, 'setOnlinePaused'>
}) {
  const { db, config, apps, runs, share, help, mail, audit, metrics } = deps
  const firstName = (req: FastifyRequest) => req.viewer!.user.name?.split(' ')[0] ?? 'The team'
  /** The rate AI costs count at now, and when the daily feed was last read. */
  const exchange = async (): Promise<Overview['usdZar']> => {
    const now = await deps.rates.current()
    const [checked] = await db.select().from(schema.platformMeta).where(eq(schema.platformMeta.key, RATE_CHECKED)).limit(1)
    return { rate: now.rate, market: now.market, day: now.day, source: now.source, checkedAt: checked?.value ?? null }
  }
  const used = (run: Pick<Run, 'costMicroZar'>) => creditsFor(run.costMicroZar, config)

  async function buildRows(where: ReturnType<typeof and>, limit: number): Promise<{ run: Run; row: BuildRow }[]> {
    const rows = await db
      .select({ run: schema.runs, app: schema.apps.name, workspace: schema.workspaces.name, workspaceId: schema.apps.workspaceId })
      .from(schema.runs)
      .innerJoin(schema.apps, eq(schema.apps.id, schema.runs.appId))
      .leftJoin(schema.workspaces, eq(schema.workspaces.id, schema.apps.workspaceId))
      .where(where)
      .orderBy(sql`${schema.runs.status} in ('queued', 'running', 'waiting', 'paused') desc`, desc(schema.runs.createdAt))
      .limit(limit)
    return rows.map(({ run, app, workspace, workspaceId }) => ({
      run,
      row: { id: run.id, appId: run.appId, app, workspace: workspace ?? 'No workspace', workspaceId, title: runs.titleOf(run), status: run.status, used: used(run), budget: run.budget, at: run.createdAt.toISOString() },
    }))
  }

  /** Builds worth a look now: everything under way, and what failed in the last day. */
  const currentBuilds = async (): Promise<BuildRow[]> =>
    (await buildRows(and(eq(schema.runs.mode, 'build'), or(inArray(schema.runs.status, [...unfinished]), and(eq(schema.runs.status, 'failed'), gte(schema.runs.createdAt, new Date(Date.now() - DAY))))), 30)).map(({ row }) => row)

  async function findRun(id: string) {
    const [row] = await buildRows(eq(schema.runs.id, id), 1)
    if (!row) throw refuse(404, 'not_found', 'We can’t find that build.')
    return row
  }

  async function workspaceNamed(id: string) {
    const [workspace] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, id)).limit(1)
    if (!workspace) throw refuse(404, 'not_found', 'We can’t find that workspace.')
    return workspace
  }

  const inviteStatus = (i: typeof schema.invites.$inferSelect): InviteRow['status'] => (i.revokedAt ? 'revoked' : i.usedAt ? 'used' : i.expiresAt < new Date() ? 'expired' : 'waiting')

  return {
    async overview(): Promise<Overview> {
      const one = async <T>(query: Promise<T[]>) => (await query)[0]!
      const [live, fresh, running, queued, reviews, spent, email, rates, nodes, builds, auditExported, backups] = await Promise.all([
        one(
          db
            .select({ n: count })
            .from(schema.appEnvs)
            .innerJoin(schema.apps, eq(schema.apps.id, schema.appEnvs.appId))
            .where(and(eq(schema.appEnvs.env, 'live'), sql`${schema.appEnvs.version} is not null`, isNull(schema.apps.deletedAt), isNull(schema.apps.offlineAt))),
        ),
        // Apps whose first time live was in the last week.
        one(db.select({ n: sql<number>`count(*) filter (where first > now() - interval '7 days')::int` }).from(sql`(select min(live_at) as first from releases where status = 'live' group by app_id) firsts`)),
        one(db.select({ n: count }).from(schema.runs).where(eq(schema.runs.status, 'running'))),
        one(db.select({ n: count }).from(schema.runs).where(eq(schema.runs.status, 'queued'))),
        one(db.select({ n: count, oldest: sql<Date | null>`min(${schema.releases.createdAt})` }).from(schema.releases).where(eq(schema.releases.status, 'review'))),
        one(
          db
            .select({ micro: sql<string>`coalesce(sum(${schema.runs.costMicroZar}), 0)`, workspaces: sql<number>`count(distinct ${schema.apps.workspaceId})::int` })
            .from(schema.runs)
            .innerJoin(schema.apps, eq(schema.apps.id, schema.runs.appId))
            // What runs were charged today: finished, or stopped part way by the owner.
            .where(and(gt(schema.runs.charged, 0), gte(schema.runs.finishedAt, startOfToday))),
        ),
        one(
          db
            .select({ n: count })
            .from(schema.messageLog)
            .where(and(eq(schema.messageLog.channel, 'email'), inArray(schema.messageLog.status, ['sent', 'delivered', 'bounced', 'complained']), gte(schema.messageLog.createdAt, sql`now() - interval '1 hour'`))),
        ),
        one(
          db
            .select({
              total: count,
              bounced: sql<number>`count(*) filter (where ${schema.messageLog.status} = 'bounced')::int`,
              complained: sql<number>`count(*) filter (where ${schema.messageLog.status} = 'complained')::int`,
            })
            .from(schema.messageLog)
            .where(and(eq(schema.messageLog.channel, 'email'), eq(schema.messageLog.env, 'live'), inArray(schema.messageLog.status, ['sent', 'delivered', 'bounced', 'complained']), gte(schema.messageLog.createdAt, sql`now() - interval '7 days'`))),
        ),
        metrics.nodes(),
        currentBuilds(),
        audit.lastExport(),
        lastBackups(db),
      ])
      return {
        liveApps: live.n,
        liveThisWeek: fresh.n,
        buildsRunning: running.n,
        buildsQueued: queued.n,
        reviewsWaiting: reviews.n,
        oldestReview: reviews.oldest ? new Date(reviews.oldest).toISOString() : null,
        buildingTodayCents: Math.round(zarCents(Number(spent.micro))),
        usdZar: await exchange(),
        workspacesToday: spent.workspaces,
        nodes,
        emailThisHour: email.n,
        emailCap: EMAIL_HOURLY_CAP,
        bounceRate: rates.total ? rates.bounced / rates.total : null,
        complaintRate: rates.total ? rates.complained / rates.total : null,
        auditExported,
        // Everything is copied off-site only as of the older of the two nightly backups.
        lastBackup: backups.database && backups.files ? new Date(Math.min(backups.database.getTime(), backups.files.getTime())).toISOString() : null,
        builds,
      }
    },

    // -------------------------------------------------------------------------------------
    // Workspaces

    async workspaces(search: string): Promise<WorkspaceRow[]> {
      const q = search.trim()
      const found = await db
        .select({ workspace: schema.workspaces, failedAt: schema.billing.failedAt })
        .from(schema.workspaces)
        .leftJoin(schema.billing, eq(schema.billing.workspaceId, schema.workspaces.id))
        .where(
          q
            ? or(
                ilike(schema.workspaces.name, `%${q}%`),
                sql`exists (select 1 from memberships m join users u on u.id = m.user_id where m.workspace_id = ${schema.workspaces.id} and m.role = 'owner' and (u.name ilike ${`%${q}%`} or u.email ilike ${`%${q}%`}))`,
              )
            : undefined,
        )
        .orderBy(desc(schema.workspaces.createdAt))
        .limit(WORKSPACES_SHOWN)
      const out: WorkspaceRow[] = []
      for (const { workspace, failedAt } of found) {
        const members = await db
          .select({ id: schema.users.id, name: schema.users.name, email: schema.users.email, role: schema.memberships.role })
          .from(schema.memberships)
          .innerJoin(schema.users, eq(schema.users.id, schema.memberships.userId))
          .where(eq(schema.memberships.workspaceId, workspace.id))
          .orderBy(schema.memberships.createdAt)
        const owner = members.find((m) => m.role === 'owner')
        const ownApps = await db
          .select({ id: schema.apps.id, name: schema.apps.name, offlineAt: schema.apps.offlineAt, version: schema.appEnvs.version })
          .from(schema.apps)
          .leftJoin(schema.appEnvs, and(eq(schema.appEnvs.appId, schema.apps.id), eq(schema.appEnvs.env, 'live')))
          .where(and(eq(schema.apps.workspaceId, workspace.id), isNull(schema.apps.deletedAt)))
          .orderBy(asc(schema.apps.name))
        // Whoever made the invite the owner signed up with.
        const [invite] = owner
          ? await db
              .select({ by: schema.users.name, byEmail: schema.users.email, email: schema.invites.email })
              .from(schema.invites)
              .leftJoin(schema.users, eq(schema.users.id, schema.invites.createdBy))
              .where(and(eq(schema.invites.usedBy, owner.id), isNull(schema.invites.workspaceId)))
              .limit(1)
          : []
        const used = await building(db, workspace.id)
        const month = percentOf(used.used.month, used.limits.month)
        const held = await suspension(db, workspace.id)
        out.push({
          id: workspace.id,
          name: workspace.name,
          owner: owner?.name ?? owner?.email ?? 'No owner',
          ownerEmail: owner?.email ?? '',
          apps: ownApps.map((a) => ({ id: a.id, name: a.name, live: a.version !== null, offline: Boolean(a.offlineAt) })),
          building: month,
          plan: planState(workspace, failedAt),
          trialEndsAt: workspace.paidUntil ? null : (workspace.trialEndsAt?.toISOString() ?? null),
          status: held ? 'suspended' : month >= WARN_PERCENT ? 'low' : 'active',
          suspended: held,
          joined: workspace.createdAt.toISOString(),
          team: members.length,
          invitedBy: !invite ? 'Unknown' : (invite.by ?? invite.byEmail ?? (invite.email ? 'Operator command' : 'Open invite')),
        })
      }
      return out
    },

    /** Give a workspace extra building for the rest of this month, in rand of AI cost, with the reason. */
    async giveBuilding(req: FastifyRequest, workspaceId: string, rand: number, reason: string) {
      const workspace = await workspaceNamed(workspaceId)
      const { windows } = await building(db, workspace.id)
      await db.insert(schema.buildingGrants).values({ workspaceId: workspace.id, amountCents: rand * 100, monthStart: windows.month.start, reason, createdBy: req.viewer!.user.id })
      await audit.team(req, `Gave ${workspace.name} ${randCents(rand * 100)} more build usage this month · “${reason}”`, { workspaceId: workspace.id })
    },

    /** Make a workspace's free trial longer. One whose trial had ended gets its Online apps back. */
    async extendTrial(req: FastifyRequest, workspaceId: string, days: number) {
      const workspace = await workspaceNamed(workspaceId)
      const [row] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspace.id)).limit(1)
      if (row!.paidUntil) throw refuse(409, 'paid', 'This workspace has already paid, so it has no trial.')
      const from = Math.max(Date.now(), row!.trialEndsAt?.getTime() ?? 0)
      const trialEndsAt = new Date(from + days * DAY)
      await db.update(schema.workspaces).set({ trialEndsAt, trialTold: null }).where(eq(schema.workspaces.id, workspace.id))
      if (row!.trialTold === 'ended') await deps.billing.setOnlinePaused(workspace.id, false)
      await audit.team(req, `Extended the trial of ${workspace.name} by ${days} days`, { workspaceId: workspace.id })
    },

    async messageOwner(req: FastifyRequest, workspaceId: string, text: string) {
      const workspace = await workspaceNamed(workspaceId)
      await help.write(workspace.id, firstName(req), { topic: 'other', text })
      await audit.team(req, `Wrote to the owner of ${workspace.name}`, { workspaceId: workspace.id })
    },

    /** Suspend: nothing is built or published until it is lifted. Published apps stay up; one is taken offline from Safety. */
    async suspend(req: FastifyRequest, workspaceId: string, reason: string | null) {
      const workspace = await workspaceNamed(workspaceId)
      await db
        .update(schema.workspaces)
        .set({ suspendedAt: reason === null ? null : new Date(), suspendedReason: reason })
        .where(eq(schema.workspaces.id, workspace.id))
      await audit.team(req, reason === null ? `Lifted the suspension of ${workspace.name}` : `Suspended workspace ${workspace.name} · “${reason}”`, { workspaceId: workspace.id })
    },

    // -------------------------------------------------------------------------------------
    // Invites

    /** The invites that start a workspace, newest first, and the people who asked for access. */
    async invites(): Promise<Invites> {
      const rows = await db.select().from(schema.invites).where(isNull(schema.invites.workspaceId)).orderBy(desc(schema.invites.createdAt)).limit(200)
      const waitlist = await db.select().from(schema.waitlist).orderBy(desc(schema.waitlist.createdAt)).limit(200)
      return {
        invites: rows.map((i) => ({ code: i.code, business: i.business, email: i.email, status: inviteStatus(i), createdAt: i.createdAt.toISOString() })),
        waitlist: waitlist.map((w) => ({ email: w.email, prompt: w.prompt, at: w.createdAt.toISOString() })),
      }
    },

    /** Make an invite and email it. With no email it is an open invite: anyone holding the code can use it, once. */
    async createInvite(req: FastifyRequest, input: { email?: string; business?: string; days: 14 | 30 }): Promise<InviteRow> {
      // Someone who came through the website's "Build" box keeps what they typed.
      const [asked] = input.email ? await db.select({ prompt: schema.waitlist.prompt }).from(schema.waitlist).where(eq(schema.waitlist.email, input.email)).limit(1) : []
      const invite = {
        code: newInviteCode(),
        prompt: asked?.prompt ?? null,
        email: input.email ?? null,
        business: input.business ?? null,
        createdBy: req.viewer!.user.id,
        expiresAt: new Date(Date.now() + input.days * DAY),
      }
      await db.insert(schema.invites).values(invite)
      if (invite.email) {
        await mail.send({
          to: invite.email,
          subject: 'Your invite to BMS',
          text: [
            `You are invited to build ${invite.business ? `${invite.business}’s` : 'your'} apps with BMS.`,
            `Sign in with this email address and the invite code ${invite.code}:`,
            `${config.STUDIO_URL}/signin?invite=${invite.code}`,
            `The invite works for ${input.days} days.`,
          ].join('\n\n'),
        })
        await db.delete(schema.waitlist).where(eq(schema.waitlist.email, invite.email))
      }
      await audit.team(req, `Created invite ${invite.code} for ${invite.business ?? invite.email ?? 'anyone holding it'}`)
      return { code: invite.code, business: invite.business, email: invite.email, status: 'waiting', createdAt: new Date().toISOString() }
    },

    async revokeInvite(req: FastifyRequest, code: string) {
      const [revoked] = await db
        .update(schema.invites)
        .set({ revokedAt: new Date() })
        .where(and(eq(schema.invites.code, code), isNull(schema.invites.workspaceId), isNull(schema.invites.usedAt), isNull(schema.invites.revokedAt)))
        .returning({ code: schema.invites.code })
      if (!revoked) throw refuse(409, 'not_waiting', 'That invite is no longer waiting.')
      await audit.team(req, `Revoked invite ${code}`)
    },

    // -------------------------------------------------------------------------------------
    // Builds

    builds: currentBuilds,

    async build(id: string): Promise<BuildDetail> {
      const { run, row } = await findRun(id)
      const [plan] = await db.select({ id: schema.plans.id }).from(schema.plans).where(and(eq(schema.plans.appId, run.appId), eq(schema.plans.status, 'approved'))).orderBy(desc(schema.plans.createdAt)).limit(1)
      const steps = plan ? await db.select().from(schema.planSteps).where(and(eq(schema.planSteps.planId, plan.id), eq(schema.planSteps.removed, false))).orderBy(asc(schema.planSteps.position)) : []
      const charged = await db.select({ stepKey: schema.runs.stepKey, charged: schema.runs.charged }).from(schema.runs).where(and(eq(schema.runs.appId, run.appId), eq(schema.runs.status, 'done')))
      const events = await db.select().from(schema.runEvents).where(eq(schema.runEvents.runId, run.id)).orderBy(asc(schema.runEvents.id)).limit(500)
      const [grant] = await db
        .select({ id: schema.tickets.id })
        .from(schema.tickets)
        .where(and(eq(schema.tickets.appId, run.appId), gte(schema.tickets.accessUntil, new Date())))
        .limit(1)
      const failedGates = (run.gates ?? []).filter((g) => !g.ok)
      return {
        ...row,
        startedAt: run.startedAt?.toISOString() ?? null,
        launches: run.launches,
        summary: run.summary,
        steps: steps.map((s) => ({ title: s.title, credits: charged.find((c) => c.stepKey === s.key)?.charged ?? null, status: s.status })),
        log: [
          ...events.map((e) => ({ at: e.createdAt.toISOString(), text: eventText(e.type, e.data as Record<string, unknown>), tone: e.type === 'failed' ? ('bad' as const) : e.type === 'version' || e.type === 'done' ? ('good' as const) : ('plain' as const) })),
          ...failedGates.map((g) => ({ at: (run.finishedAt ?? run.createdAt).toISOString(), text: `✗ ${g.name}: ${g.detail.split('\n')[0]}`, tone: 'bad' as const })),
        ],
        canCancel: unfinished.some((s) => s === run.status),
        canRetry: run.status === 'failed',
        canOpenTest: run.status === 'failed' || Boolean(grant),
      }
    },

    async cancelBuild(req: FastifyRequest, id: string) {
      const { run, row } = await findRun(id)
      if (!(await runs.cancel(run, 'BMS stopped this build. It doesn’t count toward your build usage, and your last working version is safe.'))) {
        throw refuse(409, 'finished', 'That build has already finished.')
      }
      await audit.team(req, `Cancelled the build of ${row.app} · “${row.title}”`, { workspaceId: row.workspaceId, appId: run.appId })
    },

    async retryBuild(req: FastifyRequest, id: string) {
      const { run, row } = await findRun(id)
      const again = await runs.retry(run, run.createdBy ?? req.viewer!.user.id)
      if (!again) throw refuse(409, 'not_failed', 'Only a build that failed can be tried again.')
      await audit.team(req, `Retried the build of ${row.app} · “${row.title}”`, { workspaceId: row.workspaceId, appId: run.appId })
      return { id: again.id }
    },

    /**
     * A link to the app's Test version with a pass for this browser. The team may look only
     * at a build that failed, or while the owner's permission on a help request still runs.
     */
    async openTest(req: FastifyRequest, appId: string, why: { runId?: string; ticketId?: string }) {
      const [app] = await db.select().from(schema.apps).where(and(eq(schema.apps.id, appId), isNull(schema.apps.deletedAt))).limit(1)
      if (!app?.slug || !(await apps.running(app.id, 'test'))) throw refuse(409, 'not_built', 'That app has no Test version.')
      const [failed] = why.runId ? await db.select({ id: schema.runs.id }).from(schema.runs).where(and(eq(schema.runs.id, why.runId), eq(schema.runs.appId, app.id), eq(schema.runs.status, 'failed'))).limit(1) : []
      const [grant] = why.ticketId
        ? await db.select({ id: schema.tickets.id }).from(schema.tickets).where(and(eq(schema.tickets.id, why.ticketId), eq(schema.tickets.appId, app.id), gte(schema.tickets.accessUntil, new Date()))).limit(1)
        : []
      if (!failed && !grant) throw refuse(403, 'not_allowed', 'The team may open a client’s Test version only for a build that failed, or while the owner’s permission on a help request lasts.')
      await audit.team(req, `Opened ${app.name} in Test · ${failed ? 'a failed build' : 'the owner’s permission on a help request'}`, { workspaceId: app.workspaceId, appId: app.id })
      return { url: `${apps.previewUrl(app.slug)}/?t=${share.pass(app.slug)}` }
    },

    // -------------------------------------------------------------------------------------
    // Help

    helpRequests: () => help.forTeam(),
    helpWaiting: async () => (await db.select({ n: count }).from(schema.tickets).where(eq(schema.tickets.status, 'open')))[0]?.n ?? 0,

    async answerHelp(req: FastifyRequest, ticketId: string, text: string, close: boolean) {
      const request = await help.find(ticketId)
      if (!request) throw refuse(404, 'not_found', 'We can’t find that request.')
      await help.answer(ticketId, firstName(req), text, close)
      await audit.team(req, `${close ? 'Answered and closed' : 'Answered'} a help request`, { workspaceId: request.workspaceId, appId: request.appId })
    },
  }
}

/** One line of a build's log, from what the run reported. */
function eventText(type: string, data: Record<string, unknown>): string {
  const said = [data.title, data.text, data.label, data.detail, data.name].find((v) => typeof v === 'string' && v) as string | undefined
  const labels: Record<string, string> = {
    queued: 'Queued',
    started: 'Running in isolated box',
    activity: 'Working',
    question: 'Waiting for Owner’s answer',
    paused: 'Paused (bigger than planned)',
    version: 'Saved version',
    done: 'Finished',
    failed: 'Failed',
  }
  const label = labels[type] ?? type
  return said ? `${label} · ${said}` : label
}

export type Admin = ReturnType<typeof createAdmin>
