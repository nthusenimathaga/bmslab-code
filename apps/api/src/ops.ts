import { buffer } from 'node:stream/consumers'
import { parseArgs } from 'node:util'
import { createDb, schema } from '@bms/db'
import { newInviteCode } from '@bms/shared'
import { desc, eq } from 'drizzle-orm'
import { appsConfig } from './core/config'
import { createAppService } from './features/apps/service'
import { createDomainService } from './features/domains/service'
import { createShareService } from './features/share/service'

/**
 * Operator commands, run inside the API pod until the admin console drives the same code:
 *
 *   kubectl exec deployment/api -- node api/ops.cjs invite:create --email lerato@example.co.za --business "Lerato's Hair Studio"
 *   kubectl exec deployment/api -- node api/ops.cjs mail:last lerato@example.co.za
 *   kubectl exec deployment/api -- node api/ops.cjs app:create salon --name "Lerato's Hair Studio"
 *
 * Each prints its result as JSON.
 */
const usage = `Usage:
  invite:create [--email <address>] [--business "<name>"] [--credits <n>] [--days 14|30]
  mail:last <address>          the newest email the platform sent to an address
  flag:list                    open Safety flags
  flag:dismiss <id>
  app:create <name> --name "<business name>" [--owner <phone or email>]... [--workspace <a member's email>]
  app:deploy <name>            reads the bundle (.tgz) from standard input
  app:release <name> [--version <n>]   put a version in Live without a review: the Test version unless one is named
  app:rollback <name>                  put Live back on the version it ran before
  operator:add <email>                 make someone one of the BMS Lab team, who review what owners publish
  operator:remove <email>
  dns:fake <host> <CNAME|A> <value>    with the fake DNS driver: add a record, as an owner would where they bought the domain
  edge:routes                          the address of every app and what the edge does with it
  apps:purge                           remove for good the apps deleted more than 30 days ago
  app:test-link <name> [--off]         switch the test link on and print it, or switch it off
  app:probe-live <name>        try to change Live as the studio's database role; shows each refusal
  app:live-reads <name> [--limit <n>]  who looked at Live data in the studio, newest first
  app:messages <name> [--limit <n>]
  app:delete <name>
  run:events <app id> [--limit <n>]   what an app's builds reported, newest first`

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      name: { type: 'string' },
      owner: { type: 'string', multiple: true },
      limit: { type: 'string' },
      email: { type: 'string' },
      business: { type: 'string' },
      credits: { type: 'string' },
      days: { type: 'string' },
      workspace: { type: 'string' },
      version: { type: 'string' },
      off: { type: 'boolean' },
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
    const commands: Record<string, () => Promise<unknown>> = {
      'invite:create': async () => {
        const days = Number(values.days ?? 14)
        if (days !== 14 && days !== 30) throw new Error('An invite lasts 14 or 30 days')
        const invite = {
          code: newInviteCode(),
          email: values.email?.trim().toLowerCase(),
          business: values.business,
          credits: Number(values.credits ?? 0),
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
      'dns:fake': async () => {
        const [type, value] = rest
        if (!value || (type !== 'CNAME' && type !== 'A')) throw new Error(usage)
        if (config.DNS_DRIVER !== 'fake') throw new Error('dns:fake only works with the fake DNS driver')
        const log = { warn: console.warn, error: console.error } as never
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
    console.log(JSON.stringify(result, null, 2))
  } finally {
    await pool.end()
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
