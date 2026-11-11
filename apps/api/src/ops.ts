import { buffer } from 'node:stream/consumers'
import { parseArgs } from 'node:util'
import { createDb, schema } from '@bms/db'
import { newInviteCode } from '@bms/shared'
import { desc, eq } from 'drizzle-orm'
import { appsConfig } from './core/config'
import { createAppService } from './features/apps/service'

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
  app:create <name> --name "<business name>" [--owner <phone or email>]...
  app:deploy <name>            reads the bundle (.tgz) from standard input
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
    },
  })
  const [command, arg] = positionals
  if (!command) throw new Error(usage)
  /** The command's one argument: an app's name, an email address or an id. */
  const need = () => {
    if (!arg) throw new Error(usage)
    return arg
  }

  const config = appsConfig()
  const { db, pool } = createDb(config.DATABASE_URL, { max: 2 })
  const apps = createAppService(db, config)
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
      'app:create': () => apps.create({ slug: need(), name: values.name ?? need(), owners: values.owner }),
      'app:deploy': async () => apps.deploy(need(), await buffer(process.stdin)),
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
