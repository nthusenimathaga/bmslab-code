import { createDb, schema } from '@bms/db'
import { eq } from 'drizzle-orm'
import Fastify from 'fastify'
import { appsConfig, billingConfig, buildConfig, serverConfig } from './core/config'
import { guardRequests, handleErrors, type Context } from './core/http'
import { createMailer } from './core/mail'
import { createNotifier } from './core/notify'
import { createStorage, storageRoundTrip } from './core/storage'
import { accountRoutes } from './features/account/routes'
import { createAdminAccess } from './features/admin/access'
import { createMetrics } from './features/admin/metrics'
import { createWatch } from './features/watch/service'
import { healthRoutes } from './features/health/routes'
import { createHealth } from './features/health/service'
import { adminRoutes } from './features/admin/routes'
import { createAdmin } from './features/admin/service'
import { createRates } from './features/usage/rates'
import { createAudit } from './features/audit/service'
import { createAppService } from './features/apps/service'
import { authRoutes } from './features/auth/routes'
import { billingRoutes } from './features/billing/routes'
import { createBilling } from './features/billing/service'
import { createBriefAgent } from './features/briefs/agent'
import { briefRoutes } from './features/briefs/routes'
import { createBriefService } from './features/briefs/service'
import { createEvents } from './features/builds/events'
import { createRouter } from './features/builds/router'
import { workspaceRoutes } from './features/builds/routes'
import { runApiRoutes } from './features/builds/sandbox.routes'
import { createRunService } from './features/builds/service'
import { createWorkspaceViews } from './features/builds/views'
import { createWorkspaceService } from './features/builds/workspace'
import { createLogs } from './features/dashboard/logs'
import { dashboardRoutes } from './features/dashboard/routes'
import { createDashboard } from './features/dashboard/service'
import { domainRoutes } from './features/domains/routes'
import { createDomainService } from './features/domains/service'
import { edgeRoutes } from './features/edge/routes'
import { helpRoutes } from './features/help/routes'
import { createHelpService } from './features/help/service'
import { planRoutes } from './features/plans/routes'
import { createPrivacy } from './features/privacy/service'
import { createSafety } from './features/safety/service'
import { createPlanService } from './features/plans/service'
import { publishRoutes } from './features/publish/routes'
import { createPublishService } from './features/publish/service'
import { shareRoutes } from './features/share/routes'
import { createShareService } from './features/share/service'
import { teamRoutes } from './features/team/routes'
import { voiceRoutes } from './features/voice/routes'
import { createTeamService } from './features/team/service'

const config = serverConfig()
const building = { ...appsConfig(), ...buildConfig() }
const paying = billingConfig()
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
const notify = createNotifier({ db, mail: context.mail, studioUrl: config.STUDIO_URL, log: app.log })
const billing = createBilling({ db, config: { ...paying, STUDIO_URL: config.STUDIO_URL, SECRETS_KEY: building.SECRETS_KEY }, apps, notify, log: app.log })
const audit = createAudit({ db, storage: s3, bucket: config.S3_PLATFORM_BUCKET })
const rates = createRates({ db, floor: building.USD_ZAR_FLOOR, audit, log: app.log })
const runs = createRunService({ db, config: building, apps, events, storage: s3, notify, audit, rates, buildingUsed: billing.buildingUsed, log: app.log })
const help = createHelpService({ db, mail: context.mail, studioUrl: config.STUDIO_URL, supportEmail: paying.SUPPORT_EMAIL, log: app.log })
const safety = createSafety({ db, apps, audit, notify, help, log: app.log })
const team = createTeamService(context)
const briefs = createBriefService({ db, agent, storage: s3, bucket: config.S3_PLATFORM_BUCKET })
const plans = createPlanService({ db, agent, apps, runs, safety, credit: building })
const router = createRouter({ ...config, ...building }, app.log)
const workspace = createWorkspaceService({ db, runs, apps, router, storage: s3, bucket: config.S3_PLATFORM_BUCKET, credit: building })
const share = createShareService({ db, config: building, apps })
const logs = createLogs(building.LOGS_URL, app.log)
const publish = createPublishService({ db, config: building, apps, logs, share, notify, safety, audit, billing, log: app.log })
const domains = createDomainService({ db, config: building, apps, log: app.log, billing, notify })
// A domain is registered, or renewed, when its invoice is paid.
billing.onPaid('domain', domains.registerPaid)
const views = createWorkspaceViews({ db, runs, apps, share, publish })
const privacy = createPrivacy({ db, apps, notify, storage: s3, bucket: config.S3_PLATFORM_BUCKET, log: app.log })
const health = createHealth({
  edge: apps.edge,
  edgeHost: building.EDGE_TLS_HOST ?? building.EDGE_IP,
  uptimeUrl: config.UPTIME_URL,
  uptimeSecret: config.UPTIME_SECRET,
  log: app.log,
})
const dashboard = createDashboard({ db, apps, runs, logs, privacy, health, config: { ...building, PAYFAST_ONLINE: paying.PAYFAST_ONLINE }, storage: s3, log: app.log })
const access = createAdminAccess({ db, secretsKey: building.SECRETS_KEY })
const metrics = createMetrics(building.METRICS_URL, app.log)
const admin = createAdmin({ db, config: { ...building, STUDIO_URL: config.STUDIO_URL }, rates, apps, runs, share, help, mail: context.mail, audit, metrics, billing })
const watch = createWatch({ db, mail: context.mail, metrics, alertPhone: config.ALERT_PHONE, alertEmail: config.ALERT_EMAIL, log: app.log })

handleErrors(app)
guardRequests(app, context)
authRoutes(app, context, audit)
accountRoutes(app, context, audit)
teamRoutes(app, team, audit)
briefRoutes(app, briefs)
planRoutes(app, plans)
workspaceRoutes(app, context, { workspace, views, events })
runApiRoutes(app, { runs, events })
shareRoutes(app, share)
dashboardRoutes(app, dashboard, { privacy, audit })
publishRoutes(app, publish, audit)
domainRoutes(app, domains)
billingRoutes(app, billing)
helpRoutes(app, help)
voiceRoutes(app, config.ASSEMBLYAI_API_KEY)
adminRoutes(app, context, { access, admin, safety, audit })
edgeRoutes(app, { db, config: building, edge: apps.edge, domains })
healthRoutes(app, health, config.UPTIME_SECRET)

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
// owners to tell about a Safety stop, a data request or messages running low, the servers' own
// health, deleted apps whose 30 days are up, trials, renewals and their reminders, the rand's rate, the apps'
// storage, domain renewals, and the audit log's nightly export.
const stopEdge = apps.edge.start(app.log)
const everyMinute = () => {
  for (const job of [() => domains.tick(), () => safety.tick(), () => privacy.tick(), () => watch.tick(), () => billing.messagesUsed()]) void job().catch((err: unknown) => app.log.error(err))
}
const minutely = setInterval(everyMinute, 60_000)
const everyHour = () => {
  for (const job of [() => apps.purge(), () => billing.tick(), () => rates.refresh(), () => billing.storageChecked(), () => domains.renewals(), () => audit.exportDue()]) void job().catch((err: unknown) => app.log.error(err))
}
const hourly = setInterval(everyHour, 60 * 60_000)
// Once soon after starting too, so a restart does not put a renewal off by an hour.
setTimeout(everyHour, 60_000).unref()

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
