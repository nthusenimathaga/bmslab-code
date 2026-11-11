import { createDb, schema } from '@bms/db'
import { eq } from 'drizzle-orm'
import Fastify from 'fastify'
import { appsConfig, buildConfig, serverConfig } from './core/config'
import { guardRequests, handleErrors, type Context } from './core/http'
import { createMailer } from './core/mail'
import { createStorage, storageRoundTrip } from './core/storage'
import { accountRoutes } from './features/account/routes'
import { createAppService } from './features/apps/service'
import { authRoutes } from './features/auth/routes'
import { createBriefAgent } from './features/briefs/agent'
import { briefRoutes } from './features/briefs/routes'
import { createBriefService } from './features/briefs/service'
import { createEvents } from './features/builds/events'
import { workspaceRoutes } from './features/builds/routes'
import { runApiRoutes } from './features/builds/sandbox.routes'
import { createRunService } from './features/builds/service'
import { createWorkspaceViews } from './features/builds/views'
import { createWorkspaceService } from './features/builds/workspace'
import { creditRoutes } from './features/credits/routes'
import { createLogs } from './features/dashboard/logs'
import { dashboardRoutes } from './features/dashboard/routes'
import { createDashboard } from './features/dashboard/service'
import { domainRoutes } from './features/domains/routes'
import { createDomainService } from './features/domains/service'
import { edgeRoutes } from './features/edge/routes'
import { planRoutes } from './features/plans/routes'
import { createPlanService } from './features/plans/service'
import { publishRoutes } from './features/publish/routes'
import { createPublishService } from './features/publish/service'
import { shareRoutes } from './features/share/routes'
import { createShareService } from './features/share/service'
import { teamRoutes } from './features/team/routes'
import { createTeamService } from './features/team/service'

const config = serverConfig()
const building = { ...appsConfig(), ...buildConfig() }
const { db, pool } = createDb(config.DATABASE_URL)
const s3 = createStorage(config)
// Caddy is in front, so the caller's address is in X-Forwarded-For.
const app = Fastify({ logger: true, trustProxy: true })

/** Run a check and report whether it passed, with the reason when it did not. */
async function probe(fn: () => Promise<unknown>) {
  try {
    await fn()
    return { ok: true as const }
  } catch (err) {
    app.log.error(err)
    return { ok: false as const, error: (err as Error).message }
  }
}

// Cheap: used by Kubernetes to see that the process is up.
app.get('/api/healthz', { logLevel: 'warn' }, async () => ({ ok: true }))

// Thorough: proves the API can read Postgres through PgBouncer and use object storage.
app.get('/api/health', async (_req, reply) => {
  const [postgres, storage] = await Promise.all([
    probe(async () => {
      const rows = await db.select().from(schema.platformMeta).where(eq(schema.platformMeta.key, 'installed_at'))
      if (rows.length !== 1) throw new Error('platform_meta has no installed_at row')
    }),
    probe(() => storageRoundTrip(s3, config.S3_PLATFORM_BUCKET)),
  ])
  const ok = postgres.ok && storage.ok
  return reply.code(ok ? 200 : 503).send({ ok, postgres, storage })
})

const context: Context = { db, config, mail: createMailer(db, config) }
const agent = createBriefAgent(config)
app.log.info(`briefing agent: ${config.AI_DRIVER}`)

const apps = createAppService(db, building)
const events = createEvents(db, building.DATABASE_DIRECT_URL, app.log)
const runs = createRunService({ db, config: building, apps, events, storage: s3, mail: context.mail, log: app.log })
const team = createTeamService(context)
const briefs = createBriefService({ db, agent, storage: s3, bucket: config.S3_PLATFORM_BUCKET })
const plans = createPlanService({ db, agent, apps, runs })
const workspace = createWorkspaceService({ db, runs, apps, storage: s3, bucket: config.S3_PLATFORM_BUCKET })
const share = createShareService({ db, config: building, apps })
const logs = createLogs(building.LOGS_URL, app.log)
const publish = createPublishService({ db, config: building, apps, logs, share, mail: context.mail, log: app.log })
const domains = createDomainService({ db, config: building, apps, log: app.log })
const views = createWorkspaceViews({ db, runs, apps, share, publish })
const dashboard = createDashboard({ db, apps, logs, config: building, storage: s3, log: app.log })

handleErrors(app)
guardRequests(app, context)
authRoutes(app, context)
accountRoutes(app, context)
creditRoutes(app, context)
teamRoutes(app, team)
briefRoutes(app, briefs)
planRoutes(app, plans)
workspaceRoutes(app, context, { workspace, views, events })
runApiRoutes(app, { runs, events })
shareRoutes(app, share)
dashboardRoutes(app, dashboard)
publishRoutes(app, publish)
domainRoutes(app, domains)
edgeRoutes(app, { db, config: building, edge: apps.edge, domains })

let stopQueue = () => {}
dashboard
  .start()
  .then(() => publish.start())
  .then(() => runs.start())
  .then((stop) => (stopQueue = stop))
  .catch((err) => {
    app.log.error(err)
    process.exit(1)
  })

// Housekeeping that follows the clock: the edge's routes, domains waiting for their DNS record,
// and deleted apps whose 30 days are up.
const stopEdge = apps.edge.start(app.log)
const minutely = setInterval(() => void domains.tick().catch((err: unknown) => app.log.error(err)), 60_000)
const hourly = setInterval(() => void apps.purge().catch((err: unknown) => app.log.error(err)), 60 * 60_000)

async function shutdown() {
  stopQueue()
  stopEdge()
  clearInterval(minutely)
  clearInterval(hourly)
  await events.close()
  await app.close()
  await pool.end()
  process.exit(0)
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)

app.listen({ host: '0.0.0.0', port: config.PORT }).catch((err) => {
  app.log.error(err)
  process.exit(1)
})
