import { buffer } from 'node:stream/consumers'
import { parseArgs } from 'node:util'
import { createDb, schema } from '@bms/db'
import { newInviteCode } from '@bms/shared'
import { desc, eq } from 'drizzle-orm'
import { appsConfig, billingConfig, buildConfig, serverConfig } from './core/config'
import { createMailer } from './core/mail'
import { createNotifier } from './core/notify'
import { createAppService } from './features/apps/service'
import { createAudit } from './features/audit/service'
import { createStorage } from './core/storage'
import { createBilling } from './features/billing/service'
import { createHelpService } from './features/help/service'
import { createDomainService } from './features/domains/service'
import { createShareService } from './features/share/service'
import { createRates } from './features/usage/rates'

/**
 * Operator commands, run inside the API pod. The admin console is how the platform is run
 * day to day; these are for setting it up, for the phase checks, and for when the console
 * itself is out of reach. A command that changes something is written to the audit log.
 *
 *
 *   kubectl exec deployment/api -- node api/ops.cjs invite:create --email lerato@example.co.za --business "Lerato's Hair Studio"
 *   kubectl exec deployment/api -- node api/ops.cjs mail:last lerato@example.co.za
 *   kubectl exec deployment/api -- node api/ops.cjs app:create salon --name "Lerato's Hair Studio"
 *
 * Each prints its result as JSON.
 */
const usage = `Usage:
  invite:create [--email <address>] [--business "<name>"] [--days 14|30]
  mail:last <address>          the newest email the platform sent to an address
  flag:list                    open Safety flags
  flag:dismiss <id>
  app:create <name> --name "<business name>" [--owner <phone or email>]... [--workspace <a member's email>]
  app:deploy <name>            reads the bundle (.tgz) from standard input
  app:release <name> [--version <n>]   put a version in Live without a review: the Test version unless one is named
  app:rollback <name>                  put Live back on the version it ran before
  operator:add <email>                 make someone one of the BMS team, who run the admin console
  operator:remove <email>
  operator:reset <email>               forget someone's second factor, so that they set it up again at /admin
  audit:export [--date <YYYY-MM-DD>]   write the audit log's export for every day that has ended, now or as if on a date
  audit:verify                         read every export back and check it against the one before it and the database
  dns:fake <host> <CNAME|A> <value>    with the fake DNS driver: add a record, as an owner would where they bought the domain
  edge:routes                          the address of every app and what the edge does with it
  apps:purge                           remove for good the apps deleted more than 30 days ago
  app:test-link <name> [--off]         switch the test link on and print it, or switch it off
  app:probe-live <name>        try to change Live as the studio's database role; shows each refusal
  app:live-reads <name> [--limit <n>]  who looked at Live data in the studio, newest first
  app:messages <name> [--limit <n>]
  app:delete <name>
  run:events <app id> [--limit <n>]   what an app's builds reported, newest first
  app:stop <name> "<reason>"           the kill switch: stop everything the app sends; the owner is shown the reason
  app:resume <name>                    let a stopped app send again
  app:payments <name> [--limit <n>]    the payments an app asked for, newest first
  help:list                            help requests waiting for the team
  help:reply <request id> "<text>" [--name <your name>] [--close]
  help:open <request id>               a link to the app in Test, while the owner's permission lasts
  billing:run [--date <YYYY-MM-DD>] [--workspace <a member's email>]   run trials, renewals and reminders now or as if on a date, for every workspace or one
  trial:set <a member's email> --days <n>   end the workspace's trial that many days from now; 0 ends it now
  storage:measure                      measure every app's files and database now, and tell owners who are near a limit
  plan:set <key> [--price <cents a month>] [--yearly <cents a month, paid yearly>] [--sms <a month>] [--emails <a month>]
           [--day <cents>] [--week <cents>] [--month <cents>]   change what a plan costs and allows; build usage limits are rand cents of AI cost
  rate:show                            the rand to the dollar AI costs count at now, and where it came from
  rate:refresh                         read the day's rate from the feed now
  rate:set <rand to one dollar>        set the market rate by hand, when the feed is down or wrong; the buffer goes on top`

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      name: { type: 'string' },
      owner: { type: 'string', multiple: true },
      limit: { type: 'string' },
      email: { type: 'string' },
      business: { type: 'string' },
      days: { type: 'string' },
      workspace: { type: 'string' },
      version: { type: 'string' },
      off: { type: 'boolean' },
      close: { type: 'boolean' },
      date: { type: 'string' },
      price: { type: 'string' },
      sms: { type: 'string' },
      emails: { type: 'string' },
      yearly: { type: 'string' },
      day: { type: 'string' },
      week: { type: 'string' },
      month: { type: 'string' },
    },
  })
  const [command, arg, ...rest] = positionals
  if (!command) throw new Error(usage)
  /** The command's one argument: an app's name, an email address or an id. */
  const need = () => {
    if (!arg) throw new Error(usage)
    return arg
  }

  const config = appsConfig()
  const { db, pool } = createDb(config.DATABASE_URL, { max: 2 })
  const apps = createAppService(db, config)
  const share = createShareService({ db, config, apps })
  const appNamed = async (slug: string) => {
    const [app] = await db.select().from(schema.apps).where(eq(schema.apps.slug, slug)).limit(1)
    if (!app) throw new Error(`There is no app called "${slug}"`)
    return app
  }
  const setOperator = async (operator: boolean) => {
    const changed = await db.update(schema.users).set({ operator }).where(eq(schema.users.email, need().toLowerCase())).returning({ email: schema.users.email })
    if (!changed.length) throw new Error(`Nobody has signed in as ${need()} yet`)
    return { email: changed[0]!.email, operator }
  }
  try {
    const log = { warn: console.warn, error: console.error, info: () => undefined } as never
    /** The services that send mail or charge cards, made only for the commands that need them. */
    const platform = () => {
      const server = serverConfig()
      const mail = createMailer(db, server)
      const notify = createNotifier({ db, mail, studioUrl: server.STUDIO_URL, log })
      const paying = billingConfig()
      return {
        help: createHelpService({ db, mail, studioUrl: server.STUDIO_URL, supportEmail: paying.SUPPORT_EMAIL, log }),
        billing: createBilling({ db, config: { ...paying, STUDIO_URL: server.STUDIO_URL, SECRETS_KEY: config.SECRETS_KEY }, apps, notify, log }),
        notify,
      }
    }
    const audit = () => {
      const server = serverConfig()
      return createAudit({ db, storage: createStorage(server), bucket: server.S3_PLATFORM_BUCKET })
    }
    const exchange = () => createRates({ db, floor: buildConfig().USD_ZAR_FLOOR, audit: audit(), log })
    /** Commands that only look. The rest are written to the audit log. */
    const readOnly = ['rate:show', 'mail:last', 'flag:list', 'edge:routes', 'app:probe-live', 'app:live-reads', 'app:messages', 'app:payments', 'run:events', 'help:list', 'audit:verify']
    const commands: Record<string, () => Promise<unknown>> = {
      'rate:show': () => exchange().current(),
      'rate:refresh': async () => (await exchange().refresh(new Date(), true)) ?? 'The feed could not be read. The last rate stays in use.',
      'rate:set': () => exchange().set(Number(need())),
      'app:stop': async () => {
        const [reason] = rest
        if (!reason) throw new Error(usage)
        const app = await appNamed(need())
        await apps.setStopped(app.id, reason)
        return { stopped: app.slug, reason }
      },
      'app:resume': async () => {
        const app = await appNamed(need())
        await apps.setStopped(app.id, null)
        return { resumed: app.slug }
      },
      'app:payments': async () =>
        db
          .select()
          .from(schema.payments)
          .where(eq(schema.payments.appId, (await appNamed(need())).id))
          .orderBy(desc(schema.payments.createdAt))
          .limit(Number(values.limit ?? 20)),
      'help:list': () => platform().help.waiting(),
      'help:reply': async () => {
        const [text] = rest
        if (!text) throw new Error(usage)
        await platform().help.answer(need(), values.name ?? 'The team', text, values.close)
        return { replied: need() }
      },
      'help:open': async () => {
        const request = await platform().help.find(need())
        if (!request) throw new Error(`There is no help request ${need()}`)
        if (!request.appId || !request.accessUntil || request.accessUntil < new Date()) throw new Error('The owner has not let the team open this app, or that permission has run out')
        const [app] = await db.select().from(schema.apps).where(eq(schema.apps.id, request.appId)).limit(1)
        if (!app?.slug) throw new Error('That app has no Test version')
        return { url: `${apps.previewUrl(app.slug)}/?t=${share.pass(app.slug)}`, until: request.accessUntil }
      },
      'billing:run': async () => {
        const now = values.date ? new Date(`${values.date}T10:00:00+02:00`) : new Date()
        const [member] = values.workspace
          ? await db
              .select({ workspaceId: schema.memberships.workspaceId })
              .from(schema.memberships)
              .innerJoin(schema.users, eq(schema.users.id, schema.memberships.userId))
              .where(eq(schema.users.email, values.workspace.toLowerCase()))
              .orderBy(schema.memberships.createdAt)
              .limit(1)
          : []
        if (values.workspace && !member) throw new Error(`${values.workspace} is not in a workspace`)
        await platform().billing.tick(now, member?.workspaceId)
        return { ran: now.toISOString(), workspace: values.workspace ?? 'all' }
      },
      'trial:set': async () => {
        const days = Number(values.days)
        if (!values.days || !Number.isInteger(days) || days < 0) throw new Error(usage)
        const [member] = await db
          .select({ workspaceId: schema.memberships.workspaceId })
          .from(schema.memberships)
          .innerJoin(schema.users, eq(schema.users.id, schema.memberships.userId))
          .where(eq(schema.users.email, need().toLowerCase()))
          .orderBy(schema.memberships.createdAt)
          .limit(1)
        if (!member) throw new Error(`${need()} is not in a workspace`)
        const trialEndsAt = new Date(Date.now() + days * 24 * 60 * 60_000)
        const [workspace] = await db
          .update(schema.workspaces)
          .set({ trialEndsAt, trialTold: null })
          .where(eq(schema.workspaces.id, member.workspaceId))
          .returning({ name: schema.workspaces.name, paidUntil: schema.workspaces.paidUntil })
        // A trial put back in the future gets its Online apps back; one ended now is held by the next billing:run.
        if (days > 0) await platform().billing.setOnlinePaused(member.workspaceId, false)
        return { workspace: workspace!.name, trialEndsAt: trialEndsAt.toISOString(), paid: Boolean(workspace!.paidUntil) }
      },
      'storage:measure': async () => {
        await platform().billing.storageChecked()
        return db.select({ app: schema.appEnvs.appId, env: schema.appEnvs.env, files: schema.appEnvs.filesBytes, database: schema.appEnvs.databaseBytes }).from(schema.appEnvs)
      },
      'plan:set': async () => {
        const set = {
          ...(values.price && { priceCents: Number(values.price) }),
          ...(values.yearly && { yearlyPriceCents: Number(values.yearly) }),
          ...(values.sms && { monthlySms: Number(values.sms) }),
          ...(values.emails && { monthlyEmails: Number(values.emails) }),
          ...(values.day && { buildDayCents: Number(values.day) }),
          ...(values.week && { buildWeekCents: Number(values.week) }),
          ...(values.month && { buildMonthCents: Number(values.month) }),
        }
        if (!Object.keys(set).length) throw new Error(usage)
        const [plan] = await db.update(schema.plansCatalog).set(set).where(eq(schema.plansCatalog.key, need())).returning()
        if (!plan) throw new Error(`There is no plan called "${need()}"`)
        return plan
      },
      'invite:create': async () => {
        const days = Number(values.days ?? 14)
        if (days !== 14 && days !== 30) throw new Error('An invite lasts 14 or 30 days')
        const invite = {
          code: newInviteCode(),
          email: values.email?.trim().toLowerCase(),
          business: values.business,
          expiresAt: new Date(Date.now() + days * 24 * 60 * 60_000),
        }
        await db.insert(schema.invites).values(invite)
        return invite
      },
      'mail:last': async () => {
        const [message] = await db
          .select({
            subject: schema.platformMessages.subject,
            body: schema.platformMessages.body,
            status: schema.platformMessages.status,
            at: schema.platformMessages.createdAt,
          })
          .from(schema.platformMessages)
          .where(eq(schema.platformMessages.recipient, need().toLowerCase()))
          .orderBy(desc(schema.platformMessages.createdAt))
          .limit(1)
        return message ?? null
      },
      'flag:list': () => db.select().from(schema.safetyFlags).where(eq(schema.safetyFlags.status, 'open')),
      'flag:dismiss': async () => {
        const dismissed = await db
          .update(schema.safetyFlags)
          .set({ status: 'dismissed', resolvedAt: new Date() })
          .where(eq(schema.safetyFlags.id, need()))
          .returning({ id: schema.safetyFlags.id })
        return { dismissed: dismissed.length === 1 }
      },
      'app:create': async () => {
        // With --workspace the app belongs to that person's workspace, so it shows in their studio.
        const [member] = values.workspace
          ? await db
              .select({ workspaceId: schema.memberships.workspaceId })
              .from(schema.memberships)
              .innerJoin(schema.users, eq(schema.users.id, schema.memberships.userId))
              .where(eq(schema.users.email, values.workspace.toLowerCase()))
              .orderBy(schema.memberships.createdAt)
              .limit(1)
          : []
        if (values.workspace && !member) throw new Error(`${values.workspace} is not in a workspace`)
        return apps.create({ slug: need(), name: values.name ?? need(), owners: values.owner, workspaceId: member?.workspaceId })
      },
      'app:deploy': async () => apps.deploy(need(), await buffer(process.stdin)),
      'app:release': () => apps.release(need(), values.version ? Number(values.version) : undefined),
      'app:rollback': async () => apps.rollback((await appNamed(need())).id),
      'operator:add': () => setOperator(true),
      'operator:remove': () => setOperator(false),
      'operator:reset': async () => {
        const reset = await db
          .update(schema.users)
          .set({ totpSecret: null, totpConfirmedAt: null, totpLastStep: null })
          .where(eq(schema.users.email, need().toLowerCase()))
          .returning({ id: schema.users.id })
        if (!reset.length) throw new Error(`Nobody has signed in as ${need()} yet`)
        await db.update(schema.sessions).set({ adminUntil: null }).where(eq(schema.sessions.userId, reset[0]!.id))
        return { reset: need().toLowerCase() }
      },
      'audit:export': async () => ({ exported: await audit().exportDue(values.date ? new Date(`${values.date}T10:00:00+02:00`) : new Date()) }),
      'audit:verify': () => audit().verify(),
      'dns:fake': async () => {
        const [type, value] = rest
        if (!value || (type !== 'CNAME' && type !== 'A')) throw new Error(usage)
        if (config.DNS_DRIVER !== 'fake') throw new Error('dns:fake only works with the fake DNS driver')
        await createDomainService({ db, config, apps, log }).fakeRecord(need().toLowerCase(), type, value.toLowerCase())
        return { host: need().toLowerCase(), type, value: value.toLowerCase() }
      },
      'edge:routes': () => apps.edge.routes(),
      'apps:purge': async () => ({ purged: await apps.purge() }),
      'app:test-link': async () => ({ testLink: await share.switchLink(await appNamed(need()), !values.off) }),
      'app:probe-live': () => apps.probeLive(need()),
      'app:live-reads': async () =>
        db
          .select({ email: schema.users.email, section: schema.liveReadLog.section, target: schema.liveReadLog.target, at: schema.liveReadLog.createdAt })
          .from(schema.liveReadLog)
          .leftJoin(schema.users, eq(schema.users.id, schema.liveReadLog.userId))
          .where(eq(schema.liveReadLog.appId, (await appNamed(need())).id))
          .orderBy(desc(schema.liveReadLog.id))
          .limit(Number(values.limit ?? 50)),
      'app:messages': () => apps.messages(need(), Number(values.limit ?? 20)),
      'app:delete': () => apps.delete(need()),
      'run:events': () =>
        db
          .select({ runId: schema.runEvents.runId, type: schema.runEvents.type, data: schema.runEvents.data, at: schema.runEvents.createdAt })
          .from(schema.runEvents)
          .where(eq(schema.runEvents.appId, need()))
          .orderBy(desc(schema.runEvents.id))
          .limit(Number(values.limit ?? 50)),
    }
    const run = commands[command]
    if (!run) throw new Error(usage)
    const result = await run()
    if (!readOnly.includes(command)) await audit().command(`Ran ${[command, arg, ...rest].filter(Boolean).join(' ')}`.slice(0, 300))
    console.log(JSON.stringify(result, null, 2))
  } finally {
    await pool.end()
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
