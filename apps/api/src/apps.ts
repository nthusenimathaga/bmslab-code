import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { DeleteObjectCommand, ListObjectsV2Command, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3'
import { schema, type Db } from '@bms/db'
import { classifyPlan, currentColumnTypes, describePlan, planMigration, refused } from '@bms/gates/schema-guard'
import {
  GarageAdmin,
  Kube,
  applyMigration,
  deleteTenant,
  dropAppDatabase,
  ensureAppDatabase,
  namespaceResources,
  runWorkload,
  settingsSecret,
  type Env,
} from '@bms/orchestrator'
import { hashToken, newId, open, randomToken, seal } from '@bms/shared'
import { validateManifest } from '@platform/sdk/manifest'
import { and, desc, eq } from 'drizzle-orm'
import type { AppsConfig } from './config'
import { slugProblem } from './slugs'
import { createStorage } from './storage'

/**
 * Client apps: creating one, putting a version in its Test environment, deleting it.
 * The platform database says what should exist; the orchestrator makes Kubernetes,
 * Postgres and Garage match. Every step is safe to repeat.
 */

const TEST_BUCKET_BYTES = 1_000_000_000
const TEST_BUCKET_OBJECTS = 10_000

const names = (appId: string, env: Env) => ({
  database: `app_${appId}_${env}`,
  readWrite: `app_${appId}_${env}_rw`,
  readOnly: `app_${appId}_${env}_ro`,
  bucket: `app-${appId}-${env}`,
})

const withDatabase = (url: string, database: string) => {
  const next = new URL(url)
  next.pathname = `/${database}`
  return next.toString()
}

export function createAppService(db: Db, config: AppsConfig) {
  const kube = new Kube()
  const garage = new GarageAdmin(config.GARAGE_ADMIN_URL, config.GARAGE_ADMIN_TOKEN)
  const platformStorage = createStorage(config)

  async function findApp(slug: string) {
    const [app] = await db.select().from(schema.apps).where(eq(schema.apps.slug, slug)).limit(1)
    if (!app) throw new Error(`There is no app called "${slug}"`)
    return { ...app, slug }
  }

  /** Read one of an app's stored secrets, creating it first if it does not exist yet. */
  async function secret(appId: string, env: Env, name: string, create: () => string): Promise<string> {
    const where = and(eq(schema.secrets.appId, appId), eq(schema.secrets.env, env), eq(schema.secrets.name, name))
    const [existing] = await db.select().from(schema.secrets).where(where).limit(1)
    if (existing) return open(existing.value, config.SECRETS_KEY)
    const value = create()
    await db.insert(schema.secrets).values({ appId, env, name, value: seal(value, config.SECRETS_KEY) })
    return value
  }

  const bucketKey = async (appId: string, env: Env) =>
    JSON.parse(
      await secret(appId, env, 'bucket_key', () =>
        JSON.stringify({
          accessKeyId: `GK${randomBytes(12).toString('hex')}`,
          secretAccessKey: randomBytes(32).toString('hex'),
        }),
      ),
    ) as { accessKeyId: string; secretAccessKey: string }

  /** Everything one environment needs before a version can run in it. */
  async function ensureEnvironment(app: { id: string; slug: string; name: string }, env: Env, owners: string[]) {
    const n = names(app.id, env)
    const token = await secret(app.id, env, 'gateway_token', () => randomToken())
    const readWrite = { user: n.readWrite, password: await secret(app.id, env, 'db_rw_password', () => randomToken(24)) }
    const readOnly = { user: n.readOnly, password: await secret(app.id, env, 'db_ro_password', () => randomToken(24)) }
    const key = await bucketKey(app.id, env)

    await db
      .insert(schema.appEnvs)
      .values({ appId: app.id, env, tokenHash: hashToken(token), bucket: n.bucket })
      .onConflictDoNothing()

    await ensureAppDatabase(config.POSTGRES_ADMIN_URL, { database: n.database, readWrite, readOnly })

    await garage.ensureKey({ ...key, name: n.bucket })
    const bucketId = await garage.ensureBucket(n.bucket)
    await garage.allow(bucketId, key.accessKeyId, { read: true, write: true })
    await garage.setQuota(bucketId, { maxBytes: TEST_BUCKET_BYTES, maxObjects: TEST_BUCKET_OBJECTS })

    await kube.apply(
      settingsSecret(app.id, env, {
        APP_ID: app.id,
        APP_ENV: env,
        APP_NAME: app.name,
        APP_URL: `https://${app.slug}${env === 'test' ? '.preview' : ''}.${config.APPS_DOMAIN}`,
        OWNERS: owners.join(','),
        DATABASE_URL: `postgres://${readWrite.user}:${readWrite.password}@${config.TENANT_PGBOUNCER}/${n.database}`,
        GATEWAY_URL: config.TENANT_GATEWAY_URL,
        GATEWAY_TOKEN: token,
      }),
    )
  }

  return {
    /** Create an app with its Test environment, or bring an existing one back in line. */
    async create(input: { slug: string; name: string; owners?: string[] }) {
      const problem = slugProblem(input.slug)
      if (problem) throw new Error(`"${input.slug}" cannot be an app's address: ${problem}`)

      await db
        .insert(schema.apps)
        .values({ id: newId(), slug: input.slug, name: input.name })
        .onConflictDoUpdate({ target: schema.apps.slug, set: { name: input.name } })
      const app = await findApp(input.slug)

      for (const resource of namespaceResources(app.id, config.PLATFORM_NAMESPACE)) await kube.apply(resource)
      await ensureEnvironment(app, 'test', input.owners ?? [])
      return { id: app.id, slug: app.slug, name: app.name }
    },

    /**
     * Put a bundle in the app's Test environment as its next version:
     * check and apply the schema change, store the bundle, then start the pod on it.
     */
    async deploy(slug: string, bundle: Buffer) {
      const app = await findApp(slug)
      const env: Env = 'test'
      const [current] = await db
        .select()
        .from(schema.appEnvs)
        .where(and(eq(schema.appEnvs.appId, app.id), eq(schema.appEnvs.env, env)))
        .limit(1)
      if (!current) throw new Error(`App "${slug}" has no ${env} environment`)
      const version = (current.version ?? 0) + 1

      const dir = await mkdtemp(join(tmpdir(), 'bundle-'))
      let plan
      try {
        await writeFile(join(dir, 'bundle.tgz'), bundle)
        await promisify(execFile)('tar', ['-xzf', join(dir, 'bundle.tgz'), '-C', dir])
        const manifest = validateManifest(JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8')))
        if (!manifest.ok) throw new Error(`The bundle's manifest is not valid:\n${manifest.errors.join('\n')}`)

        const database = withDatabase(config.POSTGRES_ADMIN_URL, names(app.id, env).database)
        const schemaSql = await readFile(join(dir, 'schema.sql'), 'utf8')
        plan = classifyPlan(await planMigration({ fromUrl: database, schemaSql }), await currentColumnTypes(database))
        if (refused(plan).length) {
          throw new Error(`This version's schema change is not allowed:\n${describePlan(refused(plan))}`)
        }
        await applyMigration(config.POSTGRES_ADMIN_URL, names(app.id, env).database, plan)
      } finally {
        await rm(dir, { recursive: true, force: true })
      }

      await platformStorage.send(
        new PutObjectCommand({
          Bucket: config.S3_PLATFORM_BUCKET,
          Key: `apps/${app.id}/bundles/${version}.tgz`,
          Body: bundle,
          ContentType: 'application/gzip',
        }),
      )
      await db
        .update(schema.appEnvs)
        .set({ version })
        .where(and(eq(schema.appEnvs.appId, app.id), eq(schema.appEnvs.env, env)))

      await runWorkload(kube, {
        appId: app.id,
        slug: app.slug,
        env,
        version,
        image: config.APP_RUNNER_IMAGE,
        platformNamespace: config.PLATFORM_NAMESPACE,
      })
      return {
        version,
        url: `https://${app.slug}.preview.${config.APPS_DOMAIN}`,
        migration: plan.map((s) => ({ class: s.class, ddl: s.ddl })),
      }
    },

    /** The newest messages the app asked the gateway to send. */
    async messages(slug: string, limit = 20) {
      const app = await findApp(slug)
      return db
        .select({
          channel: schema.messageLog.channel,
          to: schema.messageLog.recipient,
          subject: schema.messageLog.subject,
          body: schema.messageLog.body,
          status: schema.messageLog.status,
          driver: schema.messageLog.driver,
          env: schema.messageLog.env,
          at: schema.messageLog.createdAt,
        })
        .from(schema.messageLog)
        .where(eq(schema.messageLog.appId, app.id))
        .orderBy(desc(schema.messageLog.createdAt))
        .limit(limit)
    },

    /** Remove an app and everything it owns, at once. Does nothing if there is no such app. */
    async delete(slug: string) {
      const [app] = await db.select().from(schema.apps).where(eq(schema.apps.slug, slug)).limit(1)
      if (!app) return { deleted: false }

      await deleteTenant(kube, { appId: app.id, slug, platformNamespace: config.PLATFORM_NAMESPACE })

      const envs = await db.select().from(schema.appEnvs).where(eq(schema.appEnvs.appId, app.id))
      for (const { env, bucket } of envs) {
        const n = names(app.id, env)
        await dropAppDatabase(config.POSTGRES_ADMIN_URL, { database: n.database, roles: [n.readWrite, n.readOnly] })
        const key = await bucketKey(app.id, env)
        await emptyBucket(createStorage({ ...config, S3_ACCESS_KEY_ID: key.accessKeyId, S3_SECRET_ACCESS_KEY: key.secretAccessKey }), bucket)
        await garage.deleteBucket(bucket)
        await garage.deleteKey(key.accessKeyId)
      }
      await emptyBucket(platformStorage, config.S3_PLATFORM_BUCKET, `apps/${app.id}/`)

      // Its environments, secrets and message log go with it.
      await db.delete(schema.apps).where(eq(schema.apps.id, app.id))
      return { deleted: true }
    },
  }
}

async function emptyBucket(s3: S3Client, bucket: string, prefix = '') {
  for (;;) {
    const page = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix })).catch((err: Error) => {
      if (err.name === 'NoSuchBucket') return null
      throw err
    })
    if (!page?.Contents?.length) return
    for (const object of page.Contents) await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: object.Key }))
  }
}
