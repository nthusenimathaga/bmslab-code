import { schema, type Db } from '@bms/db'
import { briefSchema } from '@bms/shared/brief'
import { storageLimits } from '@bms/shared/limits'
import type { Check, Preflight, Release, Review } from '@bms/shared/publish'
import { TERMS_VERSION } from '@bms/shared/studio'
import type { Manifest } from '@bmslab/sdk/manifest'
import { and, asc, desc, eq, inArray, isNotNull, isNull } from 'drizzle-orm'
import type { FastifyBaseLogger, FastifyRequest } from 'fastify'
import type { AppsConfig } from '../../core/config'
import type { Audit } from '../audit/service'
import type { BillingService } from '../billing/service'
import { Refusal, refuse, type Member, type Viewer } from '../../core/http'
import type { Notifier } from '../../core/notify'
import { NotPublished, type AppService } from '../apps/service'
import { findApp } from '../briefs/service'
import { openRun } from '../builds/service'
import type { Logs } from '../dashboard/logs'
import { requireActive, suspension, type Safety } from '../safety/service'
import type { ShareService } from '../share/service'

/**
 * Publishing: the checklist, the release, its review and its rollout.
 *
 * Pressing Publish makes a release of the Test version as it is then. When a person at BMS
 * has to look first, the release waits in review and the owner keeps building in Test; when
 * nobody does, or once it is approved, the rollout puts that version in Live. A release that
 * cannot go live says why in plain words and leaves Live as it was.
 */

type ReleaseRow = typeof schema.releases.$inferSelect
type App = typeof schema.apps.$inferSelect

const underWay = ['review', 'rolling'] as const

/** What an app uses, read from its manifest, for the reviewer. */
function usesOf(manifest: Manifest | null, domains: string[]): string[] {
  if (!manifest) return []
  const has = (capability: string) => manifest.capabilities.some((c) => c === capability)
  return [
    ...(has('auth') ? [`Sign-in · ${manifest.signIn.join(', ') || 'none switched on'}`] : []),
    ...(has('sms') ? ['SMS'] : []),
    ...(has('email') ? ['Email'] : []),
    ...(has('storage') ? ['File uploads'] : []),
    ...(has('payments') ? ['Payments'] : []),
    ...(has('marketing') ? ['Marketing messages to people who agreed to them'] : []),
    ...manifest.connectors.map((c) => `Calls ${c.hosts.join(', ')}`),
    ...manifest.keySlots.map((k) => `Owner’s service code · ${k.usedFor}`),
    ...domains.map((host) => `Own web address · ${host}`),
  ]
}

export function createPublishService(deps: {
  db: Db
  config: AppsConfig
  apps: AppService
  logs: Logs
  share: ShareService
  notify: Notifier
  safety: Safety
  audit: Audit
  billing: Pick<BillingService, 'extraApp' | 'chargeExtraApp'>
  log: FastifyBaseLogger
}) {
  const { db, apps, logs, share, notify, safety, log } = deps

  async function latest(appId: string): Promise<ReleaseRow | null> {
    const [row] = await db.select().from(schema.releases).where(eq(schema.releases.appId, appId)).orderBy(desc(schema.releases.createdAt)).limit(1)
    return row ?? null
  }

  const verifiedDomains = (appId: string) =>
    db.select().from(schema.domains).where(and(eq(schema.domains.appId, appId), isNotNull(schema.domains.verifiedAt)))

  /** Tell the workspace's owners how a release went, by email and SMS as each chose. */
  const tell = (app: App, subject: string, text: string) =>
    notify.tell(app.workspaceId, 'review', { subject: `${app.name}: ${subject}`, text, path: `/apps/${app.id}/release` })

  /** Why a person at BMS has to look before this version goes live. Empty when nobody does. */
  async function reviewReasons(app: App, manifest: Manifest | null, live: { manifest: Manifest | null } | null): Promise<string[]> {
    const adds = (capability: string) => manifest?.capabilities.some((c) => c === capability) && !live?.manifest?.capabilities.some((c) => c === capability)
    const [lastLive] = await db
      .select({ at: schema.releases.liveAt })
      .from(schema.releases)
      .where(and(eq(schema.releases.appId, app.id), eq(schema.releases.status, 'live')))
      .orderBy(desc(schema.releases.createdAt))
      .limit(1)
    const newDomain = (await verifiedDomains(app.id)).some((d) => !lastLive?.at || d.verifiedAt! > lastLive.at)
    const [flag] = await db
      .select({ id: schema.safetyFlags.id })
      .from(schema.safetyFlags)
      .where(and(eq(schema.safetyFlags.appId, app.id), eq(schema.safetyFlags.status, 'open')))
      .limit(1)
    return [
      ...(live ? [] : ['First time online']),
      ...(live && adds('storage') ? ['Adds file uploads'] : []),
      ...(live && adds('payments') ? ['Adds payments'] : []),
      ...(live && adds('marketing') ? ['Adds promo messages'] : []),
      ...(live && newDomain ? ['Own web address'] : []),
      ...(flag ? ['Open safety warning'] : []),
    ]
  }

  /** The checklist for publishing the Test version as it is now. */
  async function preflight(app: App): Promise<Preflight & { reasons: string[] }> {
    const address = app.slug ? new URL(await apps.primaryUrl({ ...app, slug: app.slug })).host : ''
    const test = app.slug ? await apps.running(app.id, 'test') : null
    const live = app.slug ? await apps.running(app.id, 'live') : null
    if (!test) {
      const checks: Check[] = [{ id: 'built', text: 'Nothing built yet', state: 'block', fix: 'builder' }]
      return { version: null, address, first: !live, review: false, reasons: [], checks, canPublish: false, extra: null }
    }

    const checks: Check[] = []
    const open = await latest(app.id)
    if (open && underWay.some((s) => s === open.status)) {
      checks.push({ id: 'open', text: open.status === 'review' ? `Version ${open.version} is being checked` : `Version ${open.version} is going online now`, state: 'block' })
    }
    if (live?.version === test.version) checks.push({ id: 'same', text: `Version ${test.version} is already online`, state: 'block' })
    if (app.offlineAt) checks.push({ id: 'offline', text: `BMS has taken this app offline. ${app.stoppedReason ?? ''}`.trim(), state: 'block' })
    const held = app.workspaceId ? await suspension(db, app.workspaceId) : null
    if (held) checks.push({ id: 'held', text: `Publishing is on hold until our team checks it. ${held.reason}`, state: 'block' })

    // The nine gates, on the exact version being published.
    const [version] = await db
      .select({ checks: schema.versions.checks, gates: schema.runs.gates })
      .from(schema.versions)
      .leftJoin(schema.runs, eq(schema.runs.id, schema.versions.runId))
      .where(and(eq(schema.versions.appId, app.id), eq(schema.versions.n, test.version)))
      .limit(1)
    if (version) {
      const total = version.gates?.length || version.checks
      checks.push({ id: 'gates', text: `${version.checks} of ${total} safety checks pass`, state: version.checks >= total ? 'pass' : 'block', fix: 'builder' })
    } else {
      checks.push({ id: 'gates', text: 'Put in Test by an operator, so its checks are not on record', state: 'warn' })
    }

    const errors = await logs.errors(app.id, 'test')
    checks.push(
      errors === null
        ? { id: 'errors', text: 'The Test activity history could not be read', state: 'warn', fix: 'logs' }
        : errors === 0
          ? { id: 'errors', text: 'Safety checks passed', state: 'pass' }
          : { id: 'errors', text: `${errors} ${errors === 1 ? 'error' : 'errors'} in testing this week`, state: 'warn', fix: 'logs' },
    )

    checks.push(
      app.privacyNoticeAt
        ? { id: 'privacy', text: 'Privacy notice saved', state: 'pass' }
        : { id: 'privacy', text: 'Read and save your Privacy notice under Settings first.', state: 'block', fix: 'settings' },
    )

    const slots = test.manifest?.keySlots ?? []
    const missing = []
    for (const slot of slots) if (!(await apps.ownerKey(app.id, 'live', slot.name))) missing.push(slot.name)
    if (missing.length) checks.push({ id: 'keys', text: `No Online code yet for ${missing.join(', ')}`, state: 'block', fix: 'connections' })
    else if (slots.length) checks.push({ id: 'keys', text: 'All Online service codes added', state: 'pass' })

    if (test.manifest?.capabilities.some((c) => c === 'payments')) {
      checks.push(
        (await apps.paymentKeys(app.id, 'live', 'payfast'))
          ? { id: 'payments', text: 'Online PayFast codes verified', state: 'pass' }
          : { id: 'payments', text: 'Add your Online PayFast codes under Payments so customers can pay.', state: 'block', fix: 'payments' },
      )
    }

    // A database at its size limit has to shrink first. A full bucket already refuses new files by itself.
    for (const env of ['test', 'live'] as const) {
      const [row] = await db.select().from(schema.appEnvs).where(and(eq(schema.appEnvs.appId, app.id), eq(schema.appEnvs.env, env))).limit(1)
      if ((row?.databaseBytes ?? 0) >= storageLimits[env].database) {
        const where = env === 'live' ? 'Online' : 'Test'
        checks.push({ id: `storage-${env}`, text: `The ${where} database is over its ${storageLimits[env].database / 1_000_000} MB. Delete data it no longer needs.`, state: 'block', fix: 'data' })
      }
    }

    // One more Online app than the plan includes costs extra, charged as it goes online.
    const extra = !live && app.workspaceId ? await deps.billing.extraApp(app.workspaceId) : null
    if (extra?.problem) checks.push({ id: 'extra', text: extra.problem, state: 'block', fix: 'billing' })

    // Only worth asking when nothing else already stops the publish: it is the slow check.
    if (!checks.some((c) => c.state === 'block')) {
      const problems = await apps.liveCheck(app.id, test.version).catch((err: Error) => {
        log.error(err)
        return ['We could not check this version against your Online data. Try again in a minute.']
      })
      if (problems.length) for (const [i, text] of problems.entries()) checks.push({ id: `data-${i}`, text, state: 'block', fix: 'builder' })
      else checks.push({ id: 'data', text: live ? 'Safe for your Online data' : 'Online storage ready', state: 'pass' })
    }

    const domains = await db.select().from(schema.domains).where(eq(schema.domains.appId, app.id))
    for (const domain of domains) {
      if (domain.host === address) checks.push({ id: 'domain', text: `${domain.host} is linked`, state: 'pass' })
      else if (!domain.verifiedAt) checks.push({ id: `domain-${domain.host}`, text: `${domain.host} is still waiting for domain setup`, state: 'warn', fix: 'domain' })
    }

    if (await openRun(db, app.id)) {
      checks.push({ id: 'building', text: `The builder is still working. This puts version ${test.version}, online, not what it is building now`, state: 'warn' })
    }

    const reasons = await reviewReasons(app, test.manifest, live)
    return {
      version: test.version,
      address,
      first: !live,
      review: reasons.length > 0,
      reasons,
      checks,
      canPublish: !checks.some((c) => c.state === 'block'),
      extra: extra && !extra.problem ? { monthlyCents: extra.monthlyCents, todayCents: extra.todayCents, included: extra.included } : null,
    }
  }

  /** Put a release in Live and record how it went. Never throws: the release row carries the outcome. */
  async function go(release: ReleaseRow, app: App) {
    const end = (set: Partial<ReleaseRow>) => db.update(schema.releases).set(set).where(eq(schema.releases.id, release.id))
    try {
      // One more Online app than the plan includes is paid for as it goes online.
      if (app.workspaceId && !(await apps.running(app.id, 'live')) && (await deps.billing.extraApp(app.workspaceId))) {
        await deps.billing.chargeExtraApp(app.workspaceId, app, release.submittedBy)
      }
      await apps.rollout(app.id, release.version)
      await end({ status: 'live', liveAt: new Date() })
      await tell(app, 'is online', `Version ${release.version} of ${app.name} is online. You can restore an earlier version at any time from History.`)
    } catch (err) {
      if (!(err instanceof NotPublished) && !(err instanceof Refusal)) log.error(err)
      const error =
        err instanceof NotPublished
          ? err.problems.join(' ')
          : err instanceof Refusal
            ? err.message
            : 'Interrupted on our side—please try again. Your Online app was not changed.'
      await end({ status: 'failed', error })
      await tell(app, 'could not go online', `Version ${release.version} of ${app.name} did not go online. ${error}`)
    }
  }

  const reviewerName = async (userId: string | null) => {
    if (!userId) return null
    const [user] = await db.select({ name: schema.users.name }).from(schema.users).where(eq(schema.users.id, userId)).limit(1)
    return `${user?.name?.split(' ')[0] ?? 'Someone'} · BMS team`
  }

  async function releaseView(app: App, row: ReleaseRow, canEdit: boolean): Promise<Release> {
    const url = app.slug ? await apps.primaryUrl({ ...app, slug: app.slug }) : ''
    return {
      id: row.id,
      version: row.version,
      status: row.status,
      rollback: row.rollback,
      reviewed: row.reasons.length > 0,
      address: url && new URL(url).host,
      url,
      checks: row.checks as Check[],
      submittedAt: row.createdAt.toISOString(),
      decidedAt: row.decidedAt?.toISOString() ?? null,
      liveAt: row.liveAt?.toISOString() ?? null,
      reviewer: await reviewerName(row.reviewedBy),
      note: row.note,
      items: row.items,
      thread: row.thread,
      error: row.error,
      canEdit,
    }
  }

  /** The release a reviewer is acting on, with its app. */
  async function reviewed(id: string, statuses: readonly ReleaseRow['status'][]) {
    const [row] = await db
      .select({ release: schema.releases, app: schema.apps })
      .from(schema.releases)
      .innerJoin(schema.apps, eq(schema.apps.id, schema.releases.appId))
      .where(and(eq(schema.releases.id, id), inArray(schema.releases.status, [...statuses]), isNull(schema.apps.deletedAt)))
      .limit(1)
    if (!row) throw refuse(404, 'not_found', 'That review is no longer waiting.')
    return row
  }

  const said = (from: 'owner' | 'reviewer', viewer: Viewer, text: string) => ({ from, name: viewer.user.name ?? viewer.user.email, text, at: new Date().toISOString() })

  return {
    async preflight(viewer: Member, appId: string): Promise<Preflight> {
      const pre = await preflight(await findApp(db, viewer, appId))
      return { version: pre.version, address: pre.address, first: pre.first, review: pre.review, checks: pre.checks, canPublish: pre.canPublish, extra: pre.extra }
    },

    /** Publish the Test version as it is now: into review when a person has to look, else straight out. */
    async publish(viewer: Member, appId: string, understood: boolean, extraAgreed = false): Promise<Release> {
      const app = await findApp(db, viewer, appId)
      const pre = await preflight(app)
      if (!pre.canPublish || pre.version === null) {
        throw refuse(409, 'blocked', pre.checks.find((c) => c.state === 'block')?.text ?? 'This version can’t go online yet.')
      }
      if (pre.first && !understood) throw refuse(400, 'invalid', 'Tick the box to say you understand that Online data starts empty.')
      if (pre.extra && !extraAgreed) throw refuse(400, 'invalid', 'Tick the box to agree to the monthly price of one more published app.')
      await requireActive(db, viewer.workspace.id)
      const [terms] = await db
        .select({ version: schema.termsAcceptances.version })
        .from(schema.termsAcceptances)
        .where(and(eq(schema.termsAcceptances.userId, viewer.user.id), eq(schema.termsAcceptances.version, TERMS_VERSION)))
        .limit(1)
      if (!terms) throw refuse(403, 'terms', 'Accept our updated rules before publishing your app.')

      // The Safety check on what this version shows the public. A serious find stops the
      // publish; a lesser one means a person looks first.
      const found = await safety.checkPublish(app, pre.version, [pre.address])
      if (found.blocked) throw refuse(403, 'safety', `We can’t publish this version yet. ${found.blocked} Our team will look at it and email you.`)
      const reasons = found.flagged && !pre.reasons.includes('Open safety warning') ? [...pre.reasons, 'Open safety warning'] : pre.reasons
      const [release] = await db
        .insert(schema.releases)
        .values({ appId: app.id, version: pre.version, status: reasons.length ? 'review' : 'rolling', reasons, checks: pre.checks, submittedBy: viewer.user.id })
        .returning()
      if (!reasons.length) void go(release!, app)
      return releaseView(app, release!, true)
    },

    /** The app's newest release, for the page that follows a publish. Null when it has never been published. */
    async release(viewer: Member, appId: string): Promise<Release | null> {
      const app = await findApp(db, viewer, appId)
      const row = await latest(app.id)
      return row && releaseView(app, row, viewer.role !== 'viewer')
    },

    /** The owner takes a submission back before anyone has decided. */
    async cancel(viewer: Member, appId: string) {
      const app = await findApp(db, viewer, appId)
      const cancelled = await db
        .update(schema.releases)
        .set({ status: 'cancelled', decidedAt: new Date() })
        .where(and(eq(schema.releases.appId, app.id), eq(schema.releases.status, 'review')))
        .returning({ id: schema.releases.id })
      if (!cancelled.length) throw refuse(409, 'not_waiting', 'There is nothing waiting for a check.')
    },

    /** The owner answers the reviewer, on the release the reviewer asked changes of. */
    async reply(viewer: Member, appId: string, text: string): Promise<Release> {
      const app = await findApp(db, viewer, appId)
      const row = await latest(app.id)
      if (!row || (row.status !== 'changes' && row.status !== 'review')) throw refuse(409, 'not_waiting', 'There is no check to reply to.')
      const [next] = await db
        .update(schema.releases)
        .set({ thread: [...row.thread, said('owner', viewer, text)] })
        .where(eq(schema.releases.id, row.id))
        .returning()
      return releaseView(app, next!, true)
    },

    /** Roll back: Live goes back to the version it ran before, in one step. */
    async rollback(viewer: Member, appId: string): Promise<Release> {
      const app = await findApp(db, viewer, appId)
      const open = await latest(app.id)
      if (open?.status === 'rolling') throw refuse(409, 'busy', 'A version is going online right now—wait a minute.')
      const back = await apps.rollback(app.id).catch((err: unknown) => {
        if (err instanceof NotPublished) throw refuse(409, 'no_previous', err.message)
        throw err
      })
      const [release] = await db
        .insert(schema.releases)
        .values({ appId: app.id, version: back.version, status: 'live', rollback: true, submittedBy: viewer.user.id, liveAt: new Date() })
        .returning()
      return releaseView(app, release!, true)
    },

    /** For the workspace's top bar: a release that is waiting for its review or going out, which Publish gives way to. */
    async pending(appId: string): Promise<'review' | 'rolling' | null> {
      const row = await latest(appId)
      return row && (row.status === 'review' || row.status === 'rolling') ? row.status : null
    },

    // -------------------------------------------------------------------------------------
    // The reviewer

    /** The queue: what is waiting for a decision, oldest first, then what is waiting on its owner. */
    async reviews(): Promise<Review[]> {
      const rows = await db
        .select({ release: schema.releases, app: schema.apps, workspace: schema.workspaces.name })
        .from(schema.releases)
        .innerJoin(schema.apps, eq(schema.apps.id, schema.releases.appId))
        .leftJoin(schema.workspaces, eq(schema.workspaces.id, schema.apps.workspaceId))
        .where(and(inArray(schema.releases.status, ['review', 'changes']), isNull(schema.apps.deletedAt)))
        .orderBy(desc(schema.releases.status), asc(schema.releases.createdAt))
      const out: Review[] = []
      for (const { release, app, workspace } of rows) {
        // A release that asked for changes stops mattering once a newer one exists.
        if (release.status === 'changes' && (await latest(app.id))?.id !== release.id) continue
        const [brief] = await db.select({ data: schema.briefs.data }).from(schema.briefs).where(eq(schema.briefs.appId, app.id)).orderBy(desc(schema.briefs.version)).limit(1)
        const parsed = brief ? briefSchema.safeParse(brief.data) : null
        const manifest = await apps.manifestOf(app.id, release.version).catch(() => null)
        const domains = (await verifiedDomains(app.id)).map((d) => d.host)
        out.push({
          id: release.id,
          status: release.status as 'review' | 'changes',
          app: app.name,
          workspace: workspace ?? 'No workspace',
          address: app.slug ? new URL(await apps.primaryUrl({ ...app, slug: app.slug })).host : '',
          version: release.version,
          reasons: release.reasons,
          submittedAt: release.createdAt.toISOString(),
          summary: (parsed?.success && (parsed.data.summary ?? parsed.data.goal)) || 'No summary was written for this app.',
          uses: usesOf(manifest, domains),
          checks: release.checks as Check[],
          note: release.note,
          items: release.items,
          thread: release.thread,
        })
      }
      return out
    },

    /** Approve starts the rollout. Changes and reject send the owner the reviewer's words. */
    async decide(req: FastifyRequest, id: string, decision: 'approve' | 'changes' | 'reject', note: string, items: string[]) {
      const viewer = req.viewer!
      const { release, app } = await reviewed(id, ['review'])
      if (decision !== 'approve' && !note) throw refuse(400, 'invalid', 'Say what the owner needs to know.')
      const status = decision === 'approve' ? 'rolling' : decision === 'changes' ? 'changes' : 'rejected'
      const [decided] = await db
        .update(schema.releases)
        .set({ status, reviewedBy: viewer.user.id, note: note || null, items, decidedAt: new Date() })
        .where(and(eq(schema.releases.id, release.id), eq(schema.releases.status, 'review')))
        .returning()
      if (!decided) throw refuse(409, 'not_waiting', 'That review is no longer waiting.')
      await deps.audit.team(req, `${decision === 'approve' ? 'Approved' : decision === 'changes' ? 'Requested changes on' : 'Rejected'} ${app.name} v${release.version}${note ? ` · “${note}”` : ''}`, { workspaceId: app.workspaceId, appId: app.id })
      if (decision === 'approve') void go(decided, app)
      else if (decision === 'changes') await tell(app, 'fixes needed', `Your app isn’t online yet. Our team wrote:\n\n${note}${items.length ? `\n\n${items.map((i) => `- ${i}`).join('\n')}` : ''}`)
      else await tell(app, 'not approved', `Version ${release.version} of ${app.name} was not approved. Our team wrote:\n\n${note}`)
    },

    async answer(viewer: Viewer, id: string, text: string) {
      const { release, app } = await reviewed(id, ['review', 'changes'])
      await db
        .update(schema.releases)
        .set({ thread: [...release.thread, said('reviewer', viewer, text)] })
        .where(eq(schema.releases.id, release.id))
      await tell(app, 'our team replied', text)
    },

    /** Where the reviewer opens the version that was submitted, with a pass for their browser. */
    async previewFor(req: FastifyRequest, id: string) {
      const { release, app } = await reviewed(id, ['review', 'changes'])
      await deps.audit.team(req, `Opened ${app.name} v${release.version} to review it`, { workspaceId: app.workspaceId, appId: app.id })
      if (!app.slug) throw refuse(409, 'not_built', 'App not ready yet.')
      const test = await apps.running(app.id, 'test')
      // Test may have moved on since the submission; then the submitted version is started beside it.
      const url = test?.version === release.version ? apps.previewUrl(app.slug) : (await apps.view(app.id, release.version)).url
      return { url: `${url}/?t=${share.pass(app.slug)}` }
    },

    /**
     * Rollouts run inside the API, so one that is still marked as going out when the API starts
     * was cut short. Say so, and the owner can publish again.
     */
    async start() {
      await db
        .update(schema.releases)
        .set({ status: 'failed', error: 'Interrupted on our side—please try again.' })
        .where(eq(schema.releases.status, 'rolling'))
    },
  }
}

export type PublishService = ReturnType<typeof createPublishService>
