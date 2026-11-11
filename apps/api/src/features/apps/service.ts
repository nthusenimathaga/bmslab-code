import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3'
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
  namespaceOf,
  removeAppSandboxes,
  runWorkload,
  settingsSecret,
  workloadResources,
  type Env,
} from '@bms/orchestrator'
import { hashToken, newId, open, randomToken, seal } from '@bms/shared'
import { validateManifest } from '@bmslab/sdk/manifest'
import { and, desc, eq, sql } from 'drizzle-orm'
import type { AppsConfig } from '../../core/config'
import { slugProblem } from './slugs'
import { createStorage } from '../../core/storage'

/**
 * Client apps: creating one, putting a version in its Test environment, showing an old version, deleting it.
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

  async function byId(appId: string) {
    const [app] = await db.select().from(schema.apps).where(eq(schema.apps.id, appId)).limit(1)
    if (!app?.slug) throw new Error(`App ${appId} has no address yet`)
    return { ...app, slug: app.slug }
  }

  /** Give an app its address: its name as a slug, with a number added when that is taken or not allowed. */
  async function chooseSlug(appId: string, name: string): Promise<string> {
    const base =
      name
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^[^a-z]+|-+$/g, '')
        .slice(0, 32)
        .replace(/-+$/, '') || 'app'
    for (let n = 1; n < 500; n++) {
      const slug = n === 1 ? base : `${base}-${n}`
      if (slugProblem(slug)) continue
      const taken = await db
        .update(schema.apps)
        .set({ slug })
        .where(and(eq(schema.apps.id, appId), sql`not exists (select 1 from ${schema.apps} other where other.slug = ${slug})`))
        .returning({ id: schema.apps.id })
        .catch(() => [])
      if (taken.length) return slug
    }
    throw new Error(`Could not find a free address for "${name}"`)
  }

  const bundleKey = (appId: string, version: number) => `apps/${appId}/bundles/${version}.tgz`
  const schemaKey = (appId: string, version: number) => `apps/${appId}/bundles/${version}.schema.sql`

  /**
   * Put a bundle in an app's Test environment as the given version: check and apply the schema
   * change, store the bundle, then start the pod on it.
   *
   * keepExtra is for bringing an old version back: tables and columns added since then stay,
   * because dropping them would lose the owner's test records and the old code runs without them.
   */
  async function deployBundle(app: { id: string; slug: string }, version: number, bundle: Buffer, { keepExtra = false } = {}) {
    const env: Env = 'test'
    const dir = await mkdtemp(join(tmpdir(), 'bundle-'))
    let plan
    let schemaSql
    try {
      await writeFile(join(dir, 'bundle.tgz'), bundle)
      await promisify(execFile)('tar', ['-xzf', join(dir, 'bundle.tgz'), '-C', dir])
      const manifest = validateManifest(JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8')))
      if (!manifest.ok) throw new Error(`The bundle's manifest is not valid:\n${manifest.errors.join('\n')}`)

      const database = withDatabase(config.POSTGRES_ADMIN_URL, names(app.id, env).database)
      schemaSql = await readFile(join(dir, 'schema.sql'), 'utf8')
      plan = classifyPlan(await planMigration({ fromUrl: database, schemaSql }), await currentColumnTypes(database))
      if (keepExtra) plan = plan.filter((statement) => statement.class !== 'destructive')
      if (refused(plan).length) {
        throw new Error(`This version's schema change is not allowed:\n${describePlan(refused(plan))}`)
      }
      await applyMigration(config.POSTGRES_ADMIN_URL, names(app.id, env).database, plan)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }

    const put = (Key: string, Body: Buffer | string, ContentType: string) =>
      platformStorage.send(new PutObjectCommand({ Bucket: config.S3_PLATFORM_BUCKET, Key, Body, ContentType }))
    await put(bundleKey(app.id, version), bundle, 'application/gzip')
    await put(schemaKey(app.id, version), schemaSql, 'application/sql')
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
    return { version, url: previewUrl(app.slug), migration: plan.map((s) => ({ class: s.class, ddl: s.ddl })) }
  }

  const previewUrl = (slug: string) => `https://${slug}.preview.${config.APPS_DOMAIN}`

  // An old version on show beside the Test version: its own pod, found by the edge as <name>--v.
  const HISTORY = 'history'
  const historyResources = (app: { id: string; slug: string }, version: number) => {
    const [deployment, service] = workloadResources({
      appId: app.id,
      slug: app.slug,
      env: 'test',
      version,
      image: config.APP_RUNNER_IMAGE,
      platformNamespace: config.PLATFORM_NAMESPACE,
    })
    const labels = { app: HISTORY }
    const named = (resource: typeof deployment) => ({ ...resource!, metadata: { ...resource!.metadata, name: HISTORY, labels } })
    const d = named(deployment) as ReturnType<typeof named> & { spec: { selector: unknown; template: { metadata: unknown } } }
    d.spec = { ...d.spec, selector: { matchLabels: labels }, template: { ...d.spec.template, metadata: { labels } } }
    const svc = named(service) as ReturnType<typeof named> & { spec: { selector: unknown } }
    svc.spec = { ...svc.spec, selector: labels }
    const alias = {
      apiVersion: 'v1',
      kind: 'Service',
      metadata: { name: `preview-${app.slug}--v`, namespace: config.PLATFORM_NAMESPACE, labels: { 'bmslab.co.za/app': app.id } },
      spec: { type: 'ExternalName', externalName: `${HISTORY}.${namespaceOf(app.id)}.svc.cluster.local` },
    }
    return [d, svc, alias]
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
        STUDIO_URL: config.STUDIO_URL,
        DATABASE_URL: `postgres://${readWrite.user}:${readWrite.password}@${config.TENANT_PGBOUNCER}/${n.database}`,
        GATEWAY_URL: config.TENANT_GATEWAY_URL,
        GATEWAY_TOKEN: token,
        AUTH_SECRET: await secret(app.id, env, 'auth_secret', () => randomToken()),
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

    /** Put a bundle in the app's Test environment as its next version. Used by the operator command. */
    async deploy(slug: string, bundle: Buffer) {
      const app = await findApp(slug)
      const [current] = await db
        .select()
        .from(schema.appEnvs)
        .where(and(eq(schema.appEnvs.appId, app.id), eq(schema.appEnvs.env, 'test')))
        .limit(1)
      if (!current) throw new Error(`App "${slug}" has no test environment`)
      return deployBundle(app, (current.version ?? 0) + 1, bundle)
    },

    /**
     * Get an app the studio made ready to be built: an address, a namespace and a Test environment.
     * Safe to repeat; an app that has an address keeps it.
     */
    async prepare(appId: string, owners: string[]) {
      const [app] = await db.select().from(schema.apps).where(eq(schema.apps.id, appId)).limit(1)
      if (!app) throw new Error(`There is no app ${appId}`)
      const slug = app.slug ?? (await chooseSlug(app.id, app.name))
      for (const resource of namespaceResources(app.id, config.PLATFORM_NAMESPACE)) await kube.apply(resource)
      await ensureEnvironment({ id: app.id, slug, name: app.name }, 'test', owners)
      return { slug, previewUrl: previewUrl(slug) }
    },

    previewUrl,

    /** Put a run's bundle in Test as the given version. */
    async deployVersion(appId: string, version: number, bundle: Buffer, options?: { keepExtra?: boolean }) {
      return deployBundle(await byId(appId), version, bundle, options)
    },

    /** The database schema a version was built for, as SQL. Null when there is no such version. */
    async schemaOf(appId: string, version: number): Promise<string | null> {
      const object = await platformStorage
        .send(new GetObjectCommand({ Bucket: config.S3_PLATFORM_BUCKET, Key: schemaKey(appId, version) }))
        .catch((err: Error) => {
          if (err.name === 'NoSuchKey') return null
          throw err
        })
      return object?.Body ? object.Body.transformToString() : null
    },

    /** The Test database through its SELECT-only role, for Plan mode. */
    async readOnlyDatabaseUrl(appId: string) {
      const n = names(appId, 'test')
      const password = await secret(appId, 'test', 'db_ro_password', () => randomToken(24))
      return `postgres://${n.readOnly}:${password}@${config.TENANT_PGBOUNCER}/${n.database}`
    },

    /** Start an old version beside the Test version, so the owner can look at it before restoring. */
    async view(appId: string, version: number) {
      const app = await byId(appId)
      const resources = historyResources(app, version)
      for (const resource of resources) await kube.apply(resource)
      type Status = { metadata: { generation: number }; status?: { observedGeneration?: number; updatedReplicas?: number; availableReplicas?: number } }
      for (let i = 0; i < 120; i++) {
        const now = await kube.get<Status>(resources[0]!)
        const st = now?.status
        if (now && st && (st.observedGeneration ?? 0) >= now.metadata.generation && st.updatedReplicas === 1 && st.availableReplicas === 1) break
        await new Promise((r) => setTimeout(r, 1000))
      }
      return { url: `https://${app.slug}--v.preview.${config.APPS_DOMAIN}` }
    },

    /** Stop showing an old version. Does nothing when none is on show. */
    async unview(appId: string) {
      const [app] = await db.select().from(schema.apps).where(eq(schema.apps.id, appId)).limit(1)
      if (!app?.slug) return
      for (const resource of historyResources({ id: app.id, slug: app.slug }, 0)) await kube.delete(resource)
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

      for (const resource of historyResources({ id: app.id, slug }, 0)) await kube.delete(resource)
      // A build that is still going stops with the app.
      await removeAppSandboxes(kube, app.id)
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

export type AppService = ReturnType<typeof createAppService>
