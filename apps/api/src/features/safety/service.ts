import { schema, type Db } from '@bms/db'
import { REPORT_MAX, type Flag } from '@bms/shared/admin'
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import type { FastifyBaseLogger, FastifyRequest } from 'fastify'
import { refuse } from '../../core/http'
import type { Notifier } from '../../core/notify'
import type { AppService } from '../apps/service'
import type { Audit } from '../audit/service'
import type { SafetyHit } from '../briefs/safety'
import type { HelpService } from '../help/service'
import { checkVersion } from './checks'

/**
 * Safety: what the automatic checks found and what the public reported, as flags a person at
 * BMS Lab looks at, and the three things that person can do about one: dismiss it, ask the
 * client for proof, or take the app offline.
 *
 * An open flag holds its app back: no plan is made for it and its next publish is reviewed.
 * An open flag of high severity holds the whole workspace back, as a suspension does, until
 * someone has looked. Dismissing the flag lifts that by itself.
 */

type FlagRow = typeof schema.safetyFlags.$inferSelect

/**
 * Why a workspace may not build or publish now, or null when it may: BMS Lab suspended it,
 * or one of its apps has an open high-severity flag.
 */
export async function suspension(db: Pick<Db, 'select'>, workspaceId: string): Promise<{ reason: string; byFlag: boolean } | null> {
  const [workspace] = await db
    .select({ at: schema.workspaces.suspendedAt, reason: schema.workspaces.suspendedReason })
    .from(schema.workspaces)
    .where(eq(schema.workspaces.id, workspaceId))
    .limit(1)
  if (workspace?.at) return { reason: workspace.reason ?? 'BMS Lab has suspended this workspace.', byFlag: false }
  const [flag] = await db
    .select({ reason: schema.safetyFlags.reason })
    .from(schema.safetyFlags)
    .where(and(eq(schema.safetyFlags.workspaceId, workspaceId), eq(schema.safetyFlags.status, 'open'), eq(schema.safetyFlags.severity, 'high')))
    .limit(1)
  return flag ? { reason: flag.reason, byFlag: true } : null
}

/** Refuse building and publishing while the workspace is suspended. */
export async function requireActive(db: Pick<Db, 'select'>, workspaceId: string) {
  const held = await suspension(db, workspaceId)
  if (held) throw refuse(403, 'suspended', `Building and publishing are on hold for this workspace until our team has looked. ${held.reason} Write to us from the Help page.`)
}

export function createSafety(deps: { db: Db; apps: AppService; audit: Audit; notify: Notifier; help: HelpService; log: FastifyBaseLogger }) {
  const { db, apps, audit, notify, help } = deps
  // Reports per address in the last hour, so one visitor cannot fill the queue. One API process holds this.
  const reported = new Map<string, number[]>()

  async function flagWithApp(id: string) {
    const [row] = await db
      .select({ flag: schema.safetyFlags, app: schema.apps })
      .from(schema.safetyFlags)
      .leftJoin(schema.apps, eq(schema.apps.id, schema.safetyFlags.appId))
      .where(eq(schema.safetyFlags.id, id))
      .limit(1)
    if (!row) throw refuse(404, 'not_found', 'We can’t find that flag.')
    return row
  }

  const refs = (flag: Pick<FlagRow, 'workspaceId' | 'appId'>) => ({ workspaceId: flag.workspaceId, appId: flag.appId })

  /**
   * Record what a check found about an app. A rule that already has a flag on the app, open
   * or looked at, is not raised again. Gives back the hits that became flags.
   */
  async function raise(app: { id: string; name: string; workspaceId: string | null }, source: FlagRow['source'], hits: SafetyHit[], done: (hit: SafetyHit) => string): Promise<SafetyHit[]> {
    if (!hits.length) return []
    const known = new Set((await db.select({ rule: schema.safetyFlags.rule }).from(schema.safetyFlags).where(eq(schema.safetyFlags.appId, app.id))).map((f) => f.rule))
    const fresh = hits.filter((hit) => !known.has(hit.rule))
    for (const hit of fresh) {
      await db.insert(schema.safetyFlags).values({ workspaceId: app.workspaceId, appId: app.id, source, ...hit, done: done(hit) })
      await audit.system('Safety', `Flagged ${app.name}: ${hit.reason}`, { workspaceId: app.workspaceId, appId: app.id })
    }
    return fresh
  }

  return {
    raise,

    /**
     * The check at publish. Looks at the version's names and the words on its pages, raises a
     * flag for anything found, and says whether the publish may go on: a high-severity find
     * stops it, a lesser one sends it to review.
     */
    async checkPublish(app: typeof schema.apps.$inferSelect, version: number, addresses: string[]): Promise<{ blocked: string | null; flagged: boolean }> {
      const pages = await apps.webText(app.id, version)
      const hits = checkVersion([app.name, app.businessName ?? '', ...addresses].filter(Boolean), pages)
      await raise(app, 'publish', hits, (hit) => (hit.severity === 'high' ? 'Publishing blocked. Workspace on hold until a person has looked.' : 'Publish sent to review.'))
      const open = await db
        .select({ severity: schema.safetyFlags.severity, reason: schema.safetyFlags.reason })
        .from(schema.safetyFlags)
        .where(and(eq(schema.safetyFlags.appId, app.id), eq(schema.safetyFlags.status, 'open')))
      return { blocked: open.find((f) => f.severity === 'high')?.reason ?? null, flagged: open.length > 0 }
    },

    /**
     * "Report a problem": anyone may tell BMS Lab about an address. It arrives as a flag, on
     * the app that answers that address when there is one.
     */
    async report(req: FastifyRequest, input: { address: string; what: string; contact?: string }) {
      const recent = (reported.get(req.ip) ?? []).filter((at) => at > Date.now() - 60 * 60_000)
      if (recent.length >= 5) throw refuse(429, 'too_many', 'You have sent several reports already. Please try again in an hour.')
      reported.set(req.ip, [...recent, Date.now()])

      const host = input.address.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[/?#].*$/, '').replace(/:\d+$/, '')
      const route = (await apps.edge.routes()).find((r) => r.host === host)
      const [app] = route ? await db.select().from(schema.apps).where(eq(schema.apps.id, route.appId)).limit(1) : []
      const evidence = [`Address: ${host || input.address.trim()}`, `They wrote: ${input.what.trim().slice(0, REPORT_MAX)}`, ...(input.contact ? [`Contact: ${input.contact.trim()}`] : [])].join('\n')
      await db.insert(schema.safetyFlags).values({
        workspaceId: app?.workspaceId,
        appId: app?.id,
        source: 'report',
        severity: 'low',
        rule: 'report',
        reason: 'Someone reported a problem with this address.',
        evidence,
        done: 'Nothing yet.',
      })
      await audit.system('Safety', `Took a report from the public about ${host || 'an address'}`, { workspaceId: app?.workspaceId, appId: app?.id })
    },

    // -------------------------------------------------------------------------------------
    // The team, from the admin console

    /** Open flags first, then the ones already dealt with. */
    async list(): Promise<Flag[]> {
      const rows = await db
        .select({ flag: schema.safetyFlags, app: schema.apps, workspace: schema.workspaces.name })
        .from(schema.safetyFlags)
        .leftJoin(schema.apps, eq(schema.apps.id, schema.safetyFlags.appId))
        .leftJoin(schema.workspaces, eq(schema.workspaces.id, schema.safetyFlags.workspaceId))
        .orderBy(sql`${schema.safetyFlags.status} = 'open' desc`, desc(schema.safetyFlags.createdAt))
        .limit(200)
      return rows.map(({ flag, app, workspace }) => ({
        id: flag.id,
        appId: flag.appId,
        app: app?.name ?? 'No app at this address',
        workspace: workspace ?? 'No workspace',
        source: flag.source,
        severity: flag.severity,
        reason: flag.reason,
        evidence: flag.evidence.split('\n').filter(Boolean),
        done: flag.done,
        status: flag.status,
        askedAt: flag.askedAt?.toISOString() ?? null,
        at: flag.createdAt.toISOString(),
        offline: Boolean(app?.offlineAt),
      }))
    },

    openCount: async () => (await db.select({ n: sql<number>`count(*)::int` }).from(schema.safetyFlags).where(eq(schema.safetyFlags.status, 'open')))[0]?.n ?? 0,

    /** A person looked and it is fine. The app, and its workspace if the flag held it, carry on. */
    async dismiss(req: FastifyRequest, id: string) {
      const { flag, app } = await flagWithApp(id)
      const [done] = await db
        .update(schema.safetyFlags)
        .set({ status: 'dismissed', resolvedAt: new Date(), resolvedBy: req.viewer!.user.id })
        .where(and(eq(schema.safetyFlags.id, id), eq(schema.safetyFlags.status, 'open')))
        .returning({ id: schema.safetyFlags.id })
      if (!done) throw refuse(409, 'not_open', 'That flag has already been dealt with.')
      await audit.team(req, `Dismissed the Safety flag on ${app?.name ?? 'an address with no app'} · “${flag.reason}”`, refs(flag))
    },

    /** Ask the client to show they may do this: a licence number, how people agreed to be messaged. */
    async askForProof(req: FastifyRequest, id: string, text: string) {
      const { flag, app } = await flagWithApp(id)
      if (!flag.workspaceId) throw refuse(409, 'no_client', 'This flag is not about a client’s app, so there is nobody to ask.')
      await help.write(flag.workspaceId, req.viewer!.user.name?.split(' ')[0] ?? 'The team', { topic: 'other', appId: flag.appId, text })
      await db.update(schema.safetyFlags).set({ askedAt: new Date() }).where(eq(schema.safetyFlags.id, id))
      await audit.team(req, `Asked the client for proof about ${app?.name ?? 'their app'} · “${flag.reason}”`, refs(flag))
    },

    /**
     * Take the app offline: its addresses show the neutral "unavailable" page, it sends
     * nothing, and its owners are told why.
     */
    async takeOffline(req: FastifyRequest, id: string, reason: string) {
      const { flag, app } = await flagWithApp(id)
      if (!app || app.deletedAt) throw refuse(409, 'no_app', 'This flag is not about an app that can be taken offline.')
      if (!app.slug) throw refuse(409, 'not_built', 'This app has no address yet, so there is nothing to take offline.')
      await apps.setOffline(app.id, reason)
      await db
        .update(schema.safetyFlags)
        .set({ status: 'upheld', resolvedAt: new Date(), resolvedBy: req.viewer!.user.id, done: `${flag.done} App taken offline.`.trim() })
        .where(eq(schema.safetyFlags.id, id))
      await audit.team(req, `Took ${app.name} offline · “${reason}”`, refs(flag))
      await notify.tell(app.workspaceId, 'attention', {
        subject: `${app.name} has been taken offline`,
        text: `BMS Lab has taken ${app.name} offline. Visitors see a page that says it is unavailable, and it sends no messages.\n\nWhy: ${reason}\n\nWrite to us from the Help page and we will sort it out with you.`,
        path: '/help',
      })
    },

    /** Put an app BMS Lab took offline back as it was. */
    async putBack(req: FastifyRequest, appId: string) {
      const [app] = await db.select().from(schema.apps).where(and(eq(schema.apps.id, appId), isNull(schema.apps.deletedAt))).limit(1)
      if (!app?.offlineAt) throw refuse(409, 'not_offline', 'That app is not offline.')
      await apps.setOffline(app.id, null)
      await audit.team(req, `Put ${app.name} back online`, { workspaceId: app.workspaceId, appId: app.id })
      await notify.tell(app.workspaceId, 'attention', { subject: `${app.name} is back online`, text: `BMS Lab has put ${app.name} back online. It works as it did before.`, path: `/apps/${app.id}` })
    },

    /**
     * The gateway stops an app's sending by itself when too much of its mail bounces. It leaves
     * a flag; this tells the owners, once.
     */
    async tick() {
      const untold = await db
        .select({ flag: schema.safetyFlags, app: schema.apps })
        .from(schema.safetyFlags)
        .innerJoin(schema.apps, eq(schema.apps.id, schema.safetyFlags.appId))
        .where(and(eq(schema.safetyFlags.source, 'sending'), inArray(schema.safetyFlags.rule, ['bounces']), isNull(schema.safetyFlags.ownerToldAt)))
      for (const { flag, app } of untold) {
        const [mine] = await db
          .update(schema.safetyFlags)
          .set({ ownerToldAt: new Date() })
          .where(and(eq(schema.safetyFlags.id, flag.id), isNull(schema.safetyFlags.ownerToldAt)))
          .returning({ id: schema.safetyFlags.id })
        if (!mine) continue
        await notify.tell(app.workspaceId, 'attention', {
          subject: `${app.name} has stopped sending`,
          text: `${flag.reason} We stopped ${app.name} sending email and SMS so that the mail service every app shares stays safe. The app itself still works.\n\nWrite to us from the Help page and we will look at it with you.`,
          path: '/help',
        })
      }
    },
  }
}

export type Safety = ReturnType<typeof createSafety>
