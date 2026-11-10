import { buffer } from 'node:stream/consumers'
import { parseArgs } from 'node:util'
import { createDb } from '@bms/db'
import { createAppService } from './apps'
import { appsConfig } from './config'

/**
 * Operator commands, run inside the API pod until the studio and admin console drive
 * the same code:
 *
 *   kubectl exec deployment/api -- node api/ops.cjs app:create salon --name "Lerato's Hair Studio"
 *   kubectl exec -i deployment/api -- node api/ops.cjs app:deploy salon < bundle.tgz
 *   kubectl exec deployment/api -- node api/ops.cjs app:messages salon
 *   kubectl exec deployment/api -- node api/ops.cjs app:delete salon
 *
 * Each prints its result as JSON.
 */
const usage = `Usage:
  app:create <name> --name "<business name>" [--owner <phone or email>]...
  app:deploy <name>            reads the bundle (.tgz) from standard input
  app:messages <name> [--limit <n>]
  app:delete <name>`

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      name: { type: 'string' },
      owner: { type: 'string', multiple: true },
      limit: { type: 'string' },
    },
  })
  const [command, slug] = positionals
  if (!command || !slug) throw new Error(usage)

  const config = appsConfig()
  const { db, pool } = createDb(config.DATABASE_URL, { max: 2 })
  const apps = createAppService(db, config)
  try {
    const commands: Record<string, () => Promise<unknown>> = {
      'app:create': () => apps.create({ slug, name: values.name ?? slug, owners: values.owner }),
      'app:deploy': async () => apps.deploy(slug, await buffer(process.stdin)),
      'app:messages': () => apps.messages(slug, Number(values.limit ?? 20)),
      'app:delete': () => apps.delete(slug),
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
