import { createDb, runMigrations, schema } from '@bms/db'
import { GarageAdmin, ensureDatabase, ensurePgBouncerAuth } from '@bms/orchestrator'
import { retry } from '@bms/shared'
import { setupConfig } from './core/config'

/**
 * Runs as a Job before every deploy. Each step is safe to repeat:
 * prepare Postgres, apply migrations, prepare object storage.
 */
async function main() {
  const cfg = setupConfig()

  const platformUrl = new URL(cfg.POSTGRES_ADMIN_URL)
  platformUrl.username = cfg.PLATFORM_DB_USER
  platformUrl.password = cfg.PLATFORM_DB_PASSWORD
  platformUrl.pathname = `/${cfg.PLATFORM_DB_NAME}`

  await retry('postgres', () =>
    ensurePgBouncerAuth(cfg.POSTGRES_ADMIN_URL, {
      user: cfg.PGBOUNCER_AUTH_USER,
      password: cfg.PGBOUNCER_AUTH_PASSWORD,
    }),
  )
  await ensureDatabase(cfg.POSTGRES_ADMIN_URL, {
    database: cfg.PLATFORM_DB_NAME,
    owner: cfg.PLATFORM_DB_USER,
    password: cfg.PLATFORM_DB_PASSWORD,
  })
  console.log('postgres: platform database and PgBouncer lookup ready')

  await runMigrations(platformUrl.toString(), cfg.MIGRATIONS_DIR)
  const { db, pool } = createDb(platformUrl.toString(), { max: 1 })
  await db
    .insert(schema.platformMeta)
    .values({ key: 'installed_at', value: new Date().toISOString() })
    .onConflictDoNothing()
  // The plans people can be on: what each costs a month and allows. The price is a placeholder
  // until it is set, and a change to this row is all it takes to set it.
  await db
    .insert(schema.plansCatalog)
    .values({ key: 'starter', name: 'Starter', monthlyCredits: 2000, priceCents: 49_900, dailySms: 100, dailyEmails: 200 })
    .onConflictDoNothing()
  await pool.end()
  console.log('postgres: migrations applied')

  const garage = new GarageAdmin(cfg.GARAGE_ADMIN_URL, cfg.GARAGE_ADMIN_TOKEN)
  await retry('garage', () => garage.ensureLayout(cfg.GARAGE_CAPACITY_GB * 1_000_000_000))
  await garage.ensureKey({
    accessKeyId: cfg.S3_ACCESS_KEY_ID,
    secretAccessKey: cfg.S3_SECRET_ACCESS_KEY,
    name: 'platform',
  })
  const bucketId = await retry('garage bucket', () => garage.ensureBucket(cfg.S3_PLATFORM_BUCKET), {
    attempts: 10,
  })
  await garage.allow(bucketId, cfg.S3_ACCESS_KEY_ID, { read: true, write: true, owner: true })
  // Published apps' web files. The edge reads them through Garage's web endpoint.
  const webId = await garage.ensureBucket(cfg.S3_WEB_BUCKET)
  await garage.allow(webId, cfg.S3_ACCESS_KEY_ID, { read: true, write: true, owner: true })
  await garage.serveAsWebsite(webId)
  // Locally, backups go to a bucket in this same storage instead of off-site.
  if (cfg.LOCAL_BACKUP_BUCKET) {
    const backupId = await garage.ensureBucket(cfg.LOCAL_BACKUP_BUCKET)
    await garage.allow(backupId, cfg.S3_ACCESS_KEY_ID, { read: true, write: true })
  }
  // The nightly file backup reads every bucket, client apps' included, with the platform's key.
  for (const id of await garage.listBuckets()) await garage.allow(id, cfg.S3_ACCESS_KEY_ID, { read: true })
  console.log('garage: layout, platform and web buckets and key ready')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
