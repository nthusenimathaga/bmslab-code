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
  workloadState,
  type Env,
} from '@bms/orchestrator'
import { hashToken, newId, open, randomToken, seal } from '@bms/shared'
import { validateManifest, type Manifest } from '@bmslab/sdk/manifest'
import { and, desc, eq, sql } from 'drizzle-orm'
import pg from 'pg'
import type { AppsConfig } from '../../core/config'
import { slugProblem } from './slugs'
import { createStorage } from '../../core/storage'

/**
 * Client apps: creating one, putting a version in Test or Live, showing an old version, pausing
 * and deleting it. The platform database says what should exist; the orchestrator makes
 * Kubernetes, Postgres and Garage match. Every step is safe to repeat.
 */

/** How much each environment's bucket may hold. */
export const BUCKET_BYTES = 1_000_000_000
const BUCKET_OBJECTS = 10_000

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
   * Put a bundle in one of an app's environments as the given version: check and apply the
   * schema change, store the bundle, then start the pod on it.
   *
   * keepExtra is for bringing an old version back: tables and columns added since then stay,
   * because dropping them would lose the owner's test records and the old code runs without them.
   */
  async function deployBundle(
    app: { id: string; slug: string; pausedAt?: Date | null },
    env: Env,
    version: number,
    bundle: Buffer,
    { keepExtra = false } = {},
  ) {
    const dir = await mkdtemp(join(tmpdir(), 'bundle-'))
    let plan
    let schemaSql
    let manifest
    try {
      await writeFile(join(dir, 'bundle.tgz'), bundle)
      await promisify(execFile)('tar', ['-xzf', join(dir, 'bundle.tgz'), '-C', dir])
      manifest = validateManifest(JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8')))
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
      .set({ version, manifest: manifest.manifest })
      .where(and(eq(schema.appEnvs.appId, app.id), eq(schema.appEnvs.env, env)))

    await runWorkload(kube, workload(app, env, version))
    return { version, url: urlOf(app.slug, env), migration: plan.map((s) => ({ class: s.class, ddl: s.ddl })) }
  }

  /** An environment's pod. Live has none while the owner has the app paused. */
  const workload = (app: { id: string; slug: string; pausedAt?: Date | null }, env: Env, version: number) => ({
    appId: app.id,
    slug: app.slug,
    env,
    version,
    image: config.APP_RUNNER_IMAGE,
    platformNamespace: config.PLATFORM_NAMESPACE,
    stopped: env === 'live' && Boolean(app.pausedAt),
  })

  const previewUrl = (slug: string) => `https://${slug}.preview.${config.APPS_DOMAIN}`
  const liveUrl = (slug: string) => `https://${slug}.${config.APPS_DOMAIN}`
  const urlOf = (slug: string, env: Env) => (env === 'test' ? previewUrl(slug) : liveUrl(slug))

  async function envRow(appId: string, env: Env) {
    const [row] = await db
      .select()
      .from(schema.appEnvs)
      .where(and(eq(schema.appEnvs.appId, appId), eq(schema.appEnvs.env, env)))
      .limit(1)
    return row ?? null
  }

  /** The people an app treats as its owners: its workspace's owners, by email and phone. */
  async function ownersOf(workspaceId: string | null): Promise<string[]> {
    if (!workspaceId) return []
    const [workspace] = await db.select({ phone: schema.workspaces.phone }).from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId)).limit(1)
    const owners = await db
      .select({ email: schema.users.email, phone: schema.users.phone })
      .from(schema.memberships)
      .innerJoin(schema.users, eq(schema.users.id, schema.memberships.userId))
      .where(and(eq(schema.memberships.workspaceId, workspaceId), eq(schema.memberships.role, 'owner')))
    return [...new Set([workspace?.phone, ...owners.flatMap((o) => [o.email, o.phone])].filter((v): v is string => Boolean(v)))]
  }

  // An old version on show beside the Test version: its own pod, found by the edge as <name>--v.
  const HISTORY = 'history'
  const historyResources = (app: { id: string; slug: string }, version: number) => {
    const [deployment, service] = workloadResources(workload(app, 'test', version))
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

  /** One of an environment's two bucket keys: the app's own, or the studio's, which can only read. */
  const bucketKey = async (appId: string, env: Env, name: 'bucket_key' | 'bucket_ro_key' = 'bucket_key') =>
    JSON.parse(
      await secret(appId, env, name, () =>
        JSON.stringify({
          accessKeyId: `GK${randomBytes(12).toString('hex')}`,
          secretAccessKey: randomBytes(32).toString('hex'),
        }),
      ),
    ) as { accessKeyId: string; secretAccessKey: string }

  /** What an environment's pod is told about itself. */
  async function settingsOf(app: { id: string; slug: string; name: string; businessName?: string | null }, env: Env, owners: string[]) {
    const n = names(app.id, env)
    return settingsSecret(app.id, env, {
      APP_ID: app.id,
      APP_ENV: env,
      APP_NAME: app.businessName ?? app.name,
      APP_URL: urlOf(app.slug, env),
      OWNERS: owners.join(','),
      STUDIO_URL: config.STUDIO_URL,
      DATABASE_URL: `postgres://${n.readWrite}:${await secret(app.id, env, 'db_rw_password', () => randomToken(24))}@${config.TENANT_PGBOUNCER}/${n.database}`,
      GATEWAY_URL: config.TENANT_GATEWAY_URL,
      GATEWAY_TOKEN: await secret(app.id, env, 'gateway_token', () => randomToken()),
      AUTH_SECRET: await secret(app.id, env, 'auth_secret', () => randomToken()),
    })
  }

  /** Everything one environment needs before a version can run in it. */
  async function ensureEnvironment(app: { id: string; slug: string; name: string; businessName?: string | null }, env: Env, owners: string[]) {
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
    await garage.setQuota(bucketId, { maxBytes: BUCKET_BYTES, maxObjects: BUCKET_OBJECTS })
    if (env === 'live') {
      // The studio looks at Live files with a key that cannot change them.
      const readKey = await bucketKey(app.id, env, 'bucket_ro_key')
      await garage.ensureKey({ ...readKey, name: `${n.bucket}-ro` })
      await garage.allow(bucketId, readKey.accessKeyId, { read: true })
    }

    await kube.apply(await settingsOf(app, env, owners))
  }

  /**
   * The studio's own way into an environment's database: the app's read-write role in Test,
   * the SELECT-only role in Live, where a change is refused by Postgres itself. Reading with
   * the SELECT-only role can be asked for in Test too.
   */
  async function databaseUrl(appId: string, env: Env, readOnly = false) {
    const n = names(appId, env)
    const [user, name] = readOnly || env === 'live' ? [n.readOnly, 'db_ro_password'] : [n.readWrite, 'db_rw_password']
    return `postgres://${user}:${await secret(appId, env, name, () => randomToken(24))}@${config.TENANT_PGBOUNCER}/${n.database}`
  }

  /** Both environments. Live is made with the app, so publishing has nothing left to set up. */
  async function ensureEnvironments(app: { id: string; slug: string; name: string; businessName?: string | null }, owners: string[]) {
    for (const resource of namespaceResources(app.id, config.PLATFORM_NAMESPACE)) await kube.apply(resource)
    for (const env of ['test', 'live'] as const) await ensureEnvironment(app, env, owners)
  }

  return {
    /** Create an app with its Test environment, or bring an existing one back in line. */
    async create(input: { slug: string; name: string; owners?: string[]; workspaceId?: string }) {
      const problem = slugProblem(input.slug)
      if (problem) throw new Error(`"${input.slug}" cannot be an app's address: ${problem}`)

      await db
        .insert(schema.apps)
        .values({ id: newId(), slug: input.slug, name: input.name, workspaceId: input.workspaceId })
        .onConflictDoUpdate({ target: schema.apps.slug, set: { name: input.name } })
      const app = await findApp(input.slug)
      await ensureEnvironments(app, input.owners ?? (await ownersOf(app.workspaceId)))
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
      return deployBundle(app, 'test', (current.version ?? 0) + 1, bundle)
    },

    /**
     * Put a version in Live, as it is in the platform's storage: the Test version unless another
     * is named. Used by the operator command until publishing does it.
     */
    async release(slug: string, version?: number) {
      const app = await findApp(slug)
      const n = version ?? (await envRow(app.id, 'test'))?.version
      if (!n) throw new Error(`App "${slug}" has no Test version to release`)
      if (!(await envRow(app.id, 'live'))) await ensureEnvironments(app, await ownersOf(app.workspaceId))
      const object = await platformStorage.send(new GetObjectCommand({ Bucket: config.S3_PLATFORM_BUCKET, Key: bundleKey(app.id, n) }))
      return deployBundle(app, 'live', n, Buffer.from(await object.Body!.transformToByteArray()))
    },

    /**
     * Get an app the studio made ready to be built: an address, a namespace and its two environments.
     * Safe to repeat; an app that has an address keeps it.
     */
    async prepare(appId: string) {
      const [app] = await db.select().from(schema.apps).where(eq(schema.apps.id, appId)).limit(1)
      if (!app) throw new Error(`There is no app ${appId}`)
      const slug = app.slug ?? (await chooseSlug(app.id, app.name))
      await ensureEnvironments({ ...app, slug }, await ownersOf(app.workspaceId))
      return { slug, previewUrl: previewUrl(slug) }
    },

    previewUrl,
    liveUrl,

    /** Put a run's bundle in Test as the given version. */
    async deployVersion(appId: string, version: number, bundle: Buffer, options?: { keepExtra?: boolean }) {
      return deployBundle(await byId(appId), 'test', version, bundle, options)
    },

    /** What an environment runs: its version and that version's manifest. Null until it has one. */
    async running(appId: string, env: Env): Promise<{ version: number; manifest: Manifest | null } | null> {
      const row = await envRow(appId, env)
      if (!row?.version) return null
      const manifest = validateManifest(row.manifest)
      return { version: row.version, manifest: manifest.ok ? manifest.manifest : null }
    },

    databaseUrl,

    /** The studio's own way into an environment's files: the app's key in Test, the read-only key in Live. */
    async bucket(appId: string, env: Env) {
      const key = await bucketKey(appId, env, env === 'live' ? 'bucket_ro_key' : 'bucket_key')
      return { name: names(appId, env).bucket, s3: createStorage({ ...config, S3_ACCESS_KEY_ID: key.accessKeyId, S3_SECRET_ACCESS_KEY: key.secretAccessKey }) }
    },

    /**
     * Try to change Live the way the studio would have to: as its own database role, in a
     * transaction that asks to write. Gives back what Postgres said to each attempt.
     */
    async probeLive(slug: string) {
      const app = await findApp(slug)
      const client = new pg.Client({ connectionString: await databaseUrl(app.id, 'live') })
      await client.connect()
      try {
        // Each table with one of its columns, so the UPDATE is one Postgres would otherwise accept.
        const tables = await client.query<{ name: string; col: string }>(
          `select table_name as name, min(column_name) as col from information_schema.columns where table_schema = 'public' group by 1 order by 1`,
        )
        const q = pg.escapeIdentifier
        const attempts = [
          'create table studio_probe (id int)',
          ...tables.rows.flatMap(({ name, col }) => [
            `insert into ${q(name)} default values`,
            `update ${q(name)} set ${q(col)} = ${q(col)}`,
            `delete from ${q(name)}`,
            `truncate ${q(name)}`,
          ]),
        ]
        const results = []
        for (const statement of attempts) {
          await client.query('begin read write')
          const refusal = await client.query(statement).then(
            () => null,
            (err: { code?: string; message: string }) => ({ code: err.code, message: err.message }),
          )
          await client.query('rollback')
          results.push({ statement, refused: refusal !== null, ...refusal })
        }
        return results
      } finally {
        await client.end()
      }
    },

    /** Whether an environment's pod is up. */
    state: (appId: string, env: Env) => workloadState(kube, appId, env),

    /** Stop the Live pod, or start it again. The app's data and address stay as they are. */
    async setPaused(appId: string, paused: boolean) {
      const pausedAt = paused ? new Date() : null
      await db.update(schema.apps).set({ pausedAt }).where(eq(schema.apps.id, appId))
      const live = await envRow(appId, 'live')
      if (live?.version) await runWorkload(kube, workload({ ...(await byId(appId)), pausedAt }, 'live', live.version))
    },

    /** Tell an app's pods its new name. Each picks it up the next time it starts. */
    async renamed(appId: string) {
      const app = await byId(appId)
      const owners = await ownersOf(app.workspaceId)
      for (const env of ['test', 'live'] as const) if (await envRow(appId, env)) await kube.apply(await settingsOf(app, env, owners))
    },

    /** Read one of the keys the owner supplied for an app, or null. */
    async ownerKey(appId: string, env: Env, name: string) {
      const where = and(eq(schema.secrets.appId, appId), eq(schema.secrets.env, env), eq(schema.secrets.name, `slot:${name}`))
      const [row] = await db.select().from(schema.secrets).where(where).limit(1)
      return row ? { value: open(row.value, config.SECRETS_KEY), updatedAt: row.updatedAt } : null
    },

    /** Keep a key the owner supplied, encrypted, or remove it when the value is null. */
    async setOwnerKey(appId: string, env: Env, name: string, value: string | null) {
      const row = { appId, env, name: `slot:${name}` }
      if (value === null) {
        await db.delete(schema.secrets).where(and(eq(schema.secrets.appId, appId), eq(schema.secrets.env, env), eq(schema.secrets.name, row.name)))
        return
      }
      const sealed = seal(value, config.SECRETS_KEY)
      await db
        .insert(schema.secrets)
        .values({ ...row, value: sealed })
        .onConflictDoUpdate({ target: [schema.secrets.appId, schema.secrets.env, schema.secrets.name], set: { value: sealed, updatedAt: new Date() } })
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
    readOnlyDatabaseUrl: (appId: string) => databaseUrl(appId, 'test', true),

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
        if (env === 'live') await garage.deleteKey((await bucketKey(app.id, env, 'bucket_ro_key')).accessKeyId)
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
