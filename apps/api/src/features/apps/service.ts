import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, join, relative } from 'node:path'
import { promisify } from 'node:util'
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3'
import { schema, type Db } from '@bms/db'
import { classifyPlan, currentColumnTypes, describePlan, planMigration, refused, tableOf, type ClassifiedStatement } from '@bms/gates/schema-guard'
import {
  GarageAdmin,
  Kube,
  applyMigration,
  createEmptyDatabase,
  deleteTenant,
  dropAppDatabase,
  ensureAppDatabase,
  namespaceResources,
  namespaceOf,
  removeAppSandboxes,
  runWorkload,
  settingsSecret,
  staysUp,
  tryMigration,
  workloadResources,
  workloadState,
  type Env,
} from '@bms/orchestrator'
import { hashToken, newId, open, randomToken, seal } from '@bms/shared'
import { storageLimits } from '@bms/shared/limits'
import { validateManifest, type Manifest } from '@bmslab/sdk/manifest'
import { and, desc, eq, isNotNull, isNull, lt, sql } from 'drizzle-orm'
import pg from 'pg'
import type { AppsConfig } from '../../core/config'
import { createEdge } from '../edge/service'
import { slugProblem } from './slugs'
import { createStorage } from '../../core/storage'

/**
 * Client apps: creating one, putting a version in Test or Live, showing an old version, pausing
 * and deleting it. The platform database says what should exist; the orchestrator makes
 * Kubernetes, Postgres and Garage match. Every step is safe to repeat.
 */

/** A version cannot go to Live, for reasons an owner can read. Live is as it was. */
export class NotPublished extends Error {
  constructor(readonly problems: string[]) {
    super(problems.join(' '))
  }
}

/** How long a version that has just gone live is watched before it counts as settled. */
const WATCH_MS = 20_000
/** How long a deleted app's data is kept before it is purged. */
export const PURGE_DAYS = 30

/** What the edge tells a browser a web file is. */
const contentTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.map': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.pdf': 'application/pdf',
}

/** Why a statement the schema guard refuses cannot go to Live, for the owner. */
const refusal = (s: ClassifiedStatement) => {
  const table = tableOf(s.ddl)
  return `${table ? `The change to “${table}”` : 'A change to your data'} cannot go to Live. ${s.reason}.`
}

/** Why Live's own records stop a change, from what Postgres said when the change was tried on them. */
function dataProblem(err: Error & { code?: string; table?: string; detail?: string }) {
  const table = err.table ? `“${err.table}”` : 'one of your tables'
  const columns = /Key \(([^)]+)\)/.exec(err.detail ?? '')?.[1]
  const fix = 'Fix the clashing records in your Online app, then try again.'
  switch (err.code) {
    case '23505':
      return `Live has records in ${table} that share the same ${columns ?? 'value'}, and this version needs each one to be different. ${fix}`
    case '23503':
      return `Live has records in ${table} that point at something that is not there${columns ? ` (${columns})` : ''}. ${fix}`
    case '23502':
    case '23514':
      return `Live has records in ${table} that this version’s rules do not allow. ${fix}`
    case '55P03':
    case '57014':
      return 'Your Online app was too busy to check this change. Nothing changed—try again in a minute.'
    default:
      return `Live’s records do not fit this version: ${err.message}.`
  }
}

/** How many files each environment's bucket may hold. How many bytes is the plan's storage limit. */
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

/** What starting an app's pod needs to know about the app. */
type Runnable = { id: string; slug: string; pausedAt?: Date | null; offlineAt?: Date | null }

export function createAppService(db: Db, config: AppsConfig) {
  const kube = new Kube()
  const garage = new GarageAdmin(config.GARAGE_ADMIN_URL, config.GARAGE_ADMIN_TOKEN)
  const platformStorage = createStorage(config)
  const edge = createEdge(db, config)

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

  /** Unpack a bundle for as long as fn runs: its files, its manifest and the schema it was built for. */
  async function withBundle<T>(bundle: Buffer, fn: (unpacked: { dir: string; manifest: Manifest; schemaSql: string }) => Promise<T>): Promise<T> {
    const dir = await mkdtemp(join(tmpdir(), 'bundle-'))
    try {
      await writeFile(join(dir, 'bundle.tgz'), bundle)
      await promisify(execFile)('tar', ['-xzf', join(dir, 'bundle.tgz'), '-C', dir])
      const manifest = validateManifest(JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8')))
      if (!manifest.ok) throw new Error(`The bundle's manifest is not valid:\n${manifest.errors.join('\n')}`)
      return await fn({ dir, manifest: manifest.manifest, schemaSql: await readFile(join(dir, 'schema.sql'), 'utf8') })
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }

  async function storedBundle(appId: string, version: number): Promise<Buffer> {
    const object = await platformStorage.send(new GetObjectCommand({ Bucket: config.S3_PLATFORM_BUCKET, Key: bundleKey(appId, version) })).catch((err: Error) => {
      if (err.name === 'NoSuchKey') throw new Error(`Version ${version} of app ${appId} is not in storage`)
      throw err
    })
    return Buffer.from(await object.Body!.transformToByteArray())
  }

  /**
   * Put a bundle in an app's Test environment as the given version: check and apply the
   * schema change, store the bundle, then start the pod on it.
   *
   * keepExtra leaves tables and columns in place that this version no longer declares. A version
   * a run made has already been through the schema guard gate, which compares it with the
   * version before it and refuses one that drops anything; what is still extra in the database
   * then was left by restoring an old version, and dropping it would lose the owner's test
   * records for no gain.
   */
  async function deployBundle(app: Runnable, version: number, bundle: Buffer, { keepExtra = false } = {}) {
    const plan = await withBundle(bundle, async ({ manifest, schemaSql }) => {
      const database = withDatabase(config.POSTGRES_ADMIN_URL, names(app.id, 'test').database)
      let plan = classifyPlan(await planMigration({ fromUrl: database, schemaSql }), await currentColumnTypes(database))
      if (keepExtra) plan = plan.filter((statement) => statement.class !== 'destructive')
      if (refused(plan).length) {
        throw new Error(`This version's schema change is not allowed:\n${describePlan(refused(plan))}`)
      }
      await applyMigration(config.POSTGRES_ADMIN_URL, names(app.id, 'test').database, plan)

      const put = (Key: string, Body: Buffer | string, ContentType: string) =>
        platformStorage.send(new PutObjectCommand({ Bucket: config.S3_PLATFORM_BUCKET, Key, Body, ContentType }))
      await put(bundleKey(app.id, version), bundle, 'application/gzip')
      await put(schemaKey(app.id, version), schemaSql, 'application/sql')
      await db
        .update(schema.appEnvs)
        .set({ version, manifest })
        .where(and(eq(schema.appEnvs.appId, app.id), eq(schema.appEnvs.env, 'test')))
      return plan
    })
    await runWorkload(kube, workload(app, 'test', version))
    return { version, url: previewUrl(app.slug), migration: plan.map((s) => ({ class: s.class, ddl: s.ddl })) }
  }

  /**
   * Put a version's web files where the edge serves them from, under <app>/<version>/. A
   * version never changes, so files that are already there are left alone; index.html goes
   * up last and is the sign that the rest is in place.
   */
  async function publishWeb(appId: string, version: number, dir: string) {
    const prefix = `${appId}/${version}/`
    const there = await platformStorage.send(new HeadObjectCommand({ Bucket: config.S3_WEB_BUCKET, Key: `${prefix}index.html` })).then(
      () => true,
      () => false,
    )
    if (there) return
    const root = join(dir, 'web')
    const files = (await readdir(root, { recursive: true, withFileTypes: true }))
      .filter((entry) => entry.isFile())
      .map((entry) => relative(root, join(entry.parentPath, entry.name)))
      .sort((a, b) => Number(a === 'index.html') - Number(b === 'index.html'))
    for (const file of files) {
      await platformStorage.send(
        new PutObjectCommand({
          Bucket: config.S3_WEB_BUCKET,
          Key: prefix + file,
          Body: await readFile(join(root, file)),
          ContentType: contentTypes[extname(file).toLowerCase()] ?? 'application/octet-stream',
        }),
      )
    }
  }

  /**
   * The schema guard for Live: what a version's schema would change there, and anything that
   * stops it. Nothing is applied.
   *
   * Live never loses data to a publish. A table or column the version no longer declares is
   * left where it is, which is also what keeps the version before it working after a roll back.
   * Every other statement must be one the guard allows, must run on a shadow database built
   * from Live's own schema, and, where it could fail on existing rows, must go through on
   * Live's real rows in a transaction that is rolled back.
   */
  async function liveChange(appId: string, schemaSql: string): Promise<{ plan: ClassifiedStatement[]; problems: string[] }> {
    const name = names(appId, 'live').database
    const database = withDatabase(config.POSTGRES_ADMIN_URL, name)
    const planned = classifyPlan(await planMigration({ fromUrl: database, schemaSql }), await currentColumnTypes(database))
    const plan = planned.filter((statement) => statement.class !== 'destructive')
    if (refused(plan).length) return { plan, problems: refused(plan).map(refusal) }
    if (!plan.length) return { plan, problems: [] }

    const shadow = `shadow_${appId}_${randomBytes(3).toString('hex')}`
    await createEmptyDatabase(config.POSTGRES_ADMIN_URL, shadow)
    try {
      await applyMigration(config.POSTGRES_ADMIN_URL, shadow, await planMigration({ fromUrl: withDatabase(config.POSTGRES_ADMIN_URL, shadow), toUrl: database }))
      await applyMigration(config.POSTGRES_ADMIN_URL, shadow, plan)
    } catch (err) {
      return { plan, problems: [`This version’s change to your data did not work on a copy of your Online data: ${(err as Error).message}.`] }
    } finally {
      await dropAppDatabase(config.POSTGRES_ADMIN_URL, { database: shadow, roles: [] })
    }

    if (plan.some((statement) => statement.class === 'risky')) {
      const failed = await tryMigration(config.POSTGRES_ADMIN_URL, name, plan)
      if (failed) return { plan, problems: [dataProblem(failed)] }
    }
    return { plan, problems: [] }
  }

  /** Point Live at a version that is already in place: its pod, what the platform records, then the edge. */
  async function pointLive(app: Runnable, version: number, manifest: Manifest, previous: number | null) {
    await runWorkload(kube, workload(app, 'live', version))
    await db
      .update(schema.appEnvs)
      .set({ version, manifest, previous })
      .where(and(eq(schema.appEnvs.appId, app.id), eq(schema.appEnvs.env, 'live')))
    await edge.sync()
  }

  /**
   * Put a version in Live.
   *   1. Its web files go where the edge serves them from.
   *   2. Its schema change is checked by the guard and applied, each statement with a lock timeout.
   *   3. A pod of the new version starts beside the current one. Kubernetes moves the app's
   *      Service over only when the new pod answers its health check, and the old pod serves
   *      until then; a pod that never answers is taken away and Live stays as it was.
   *   4. The edge's route moves to the new version's web files.
   *   5. The new pod is watched for a short while. If it stops answering, Live goes back to
   *      the version before, by itself.
   * Anything that stops this is a NotPublished with reasons an owner can read.
   */
  async function rollout(appId: string, version: number) {
    const app = await byId(appId)
    if (!(await envRow(app.id, 'live'))) await ensureEnvironments(app, await ownersOf(app.workspaceId))
    const before = (await envRow(app.id, 'live'))!
    return withBundle(await storedBundle(app.id, version), async ({ dir, manifest, schemaSql }) => {
      await publishWeb(app.id, version, dir)

      const change = await liveChange(app.id, schemaSql)
      if (change.problems.length) throw new NotPublished(change.problems)
      await applyMigration(config.POSTGRES_ADMIN_URL, names(app.id, 'live').database, change.plan).catch((err: Error) => {
        throw new NotPublished([`Your Online data could not be updated for this version, so your Online app was not changed: ${err.message}.`])
      })

      // The version to go back to. Publishing the same version again changes nothing here.
      const previous = before.version === version ? before.previous : before.version
      try {
        await pointLive(app, version, manifest, previous)
      } catch (err) {
        if (before.version && before.version !== version) await runWorkload(kube, workload(app, 'live', before.version)).catch(() => undefined)
        throw new NotPublished([`Version ${version} did not start Online, so your Online app was not changed. (${(err as Error).message})`])
      }

      if (before.version && before.version !== version && !(await staysUp(kube, app.id, 'live', WATCH_MS))) {
        const old = validateManifest(before.manifest)
        await pointLive(app, before.version, old.ok ? old.manifest : manifest, null)
        throw new NotPublished([`Version ${version} stopped working just after it went online, so Online was put back on version ${before.version}.`])
      }
      return { version, url: liveUrl(app.slug), migration: change.plan.map((s) => ({ class: s.class, ddl: s.ddl })) }
    })
  }

  /** An environment's pod. Live has none while the owner has the app paused or BMS has it offline. */
  const workload = (app: Runnable, env: Env, version: number, restart?: string) => ({
    appId: app.id,
    slug: app.slug,
    env,
    version,
    image: config.APP_RUNNER_IMAGE,
    platformNamespace: config.PLATFORM_NAMESPACE,
    stopped: env === 'live' && Boolean(app.pausedAt || app.offlineAt),
    restart,
  })

  const previewUrl = (slug: string) => `https://${slug}.preview.${config.APPS_DOMAIN}`
  /** The app's own bmslab address, which it always has. */
  const liveUrl = (slug: string) => `https://${slug}.${config.APPS_DOMAIN}`

  /** Where customers are sent: the domain the owner made primary, once it is verified, else the app's own address. */
  async function primaryUrl(app: { id: string; slug: string; primaryHost?: string | null }) {
    if (!app.primaryHost) return liveUrl(app.slug)
    const [domain] = await db
      .select({ host: schema.domains.host })
      .from(schema.domains)
      .where(and(eq(schema.domains.host, app.primaryHost), eq(schema.domains.appId, app.id), isNotNull(schema.domains.verifiedAt)))
      .limit(1)
    return domain ? `https://${domain.host}` : liveUrl(app.slug)
  }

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

  /** A stored secret with when it was last changed, or null when there is none. */
  async function stored(appId: string, env: Env, name: string) {
    const [row] = await db
      .select()
      .from(schema.secrets)
      .where(and(eq(schema.secrets.appId, appId), eq(schema.secrets.env, env), eq(schema.secrets.name, name)))
      .limit(1)
    return row ? { value: open(row.value, config.SECRETS_KEY), updatedAt: row.updatedAt } : null
  }

  /** Keep a secret, encrypted, or remove it when the value is null. */
  async function store(appId: string, env: Env, name: string, value: string | null) {
    if (value === null) {
      await db.delete(schema.secrets).where(and(eq(schema.secrets.appId, appId), eq(schema.secrets.env, env), eq(schema.secrets.name, name)))
      return
    }
    const sealed = seal(value, config.SECRETS_KEY)
    await db
      .insert(schema.secrets)
      .values({ appId, env, name, value: sealed })
      .onConflictDoUpdate({ target: [schema.secrets.appId, schema.secrets.env, schema.secrets.name], set: { value: sealed, updatedAt: new Date() } })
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
  async function settingsOf(app: { id: string; slug: string; name: string; businessName?: string | null; primaryHost?: string | null }, env: Env, owners: string[]) {
    const n = names(app.id, env)
    return settingsSecret(app.id, env, {
      APP_ID: app.id,
      APP_ENV: env,
      APP_NAME: app.businessName ?? app.name,
      APP_URL: env === 'test' ? previewUrl(app.slug) : await primaryUrl(app),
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
    await garage.setQuota(bucketId, { maxBytes: storageLimits[env].files, maxObjects: BUCKET_OBJECTS })
    // The nightly file backup reads every bucket with the platform's key.
    await garage.allow(bucketId, config.S3_ACCESS_KEY_ID, { read: true })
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
      return deployBundle(app, (current.version ?? 0) + 1, bundle)
    },

    /**
     * Put a version in Live without a review, as an operator: the Test version unless another
     * is named. The same rollout a publish runs.
     */
    async release(slug: string, version?: number) {
      const app = await findApp(slug)
      const n = version ?? (await envRow(app.id, 'test'))?.version
      if (!n) throw new Error(`App "${slug}" has no Test version to release`)
      return rollout(app.id, n)
    },

    rollout,
    edge,
    primaryUrl,

    /** The manifest a version was built with, read from its bundle. */
    manifestOf: async (appId: string, version: number) => withBundle(await storedBundle(appId, version), async (bundle) => bundle.manifest),

    /** Whether Live can take a version's schema change, and why not when it cannot. */
    async liveCheck(appId: string, version: number): Promise<string[]> {
      const schemaSql = await this.schemaOf(appId, version)
      if (schemaSql === null) return [`Version ${version} is not in storage.`]
      if (!(await envRow(appId, 'live'))) return []
      return (await liveChange(appId, schemaSql)).problems
    },

    /**
     * Roll back: point Live at the version it ran before, in one step. Its web files and its
     * bundle are still in place, and Live's schema is left alone: a publish only ever adds to
     * it, so the older version runs on it as it is.
     */
    async rollback(appId: string) {
      const app = await byId(appId)
      const live = await envRow(app.id, 'live')
      if (!live?.version || !live.previous) throw new NotPublished(['There is no earlier Online version to go back to.'])
      const manifest = await withBundle(await storedBundle(app.id, live.previous), async (bundle) => bundle.manifest)
      await pointLive(app, live.previous, manifest, null)
      return { version: live.previous, from: live.version }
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
    async deployVersion(appId: string, version: number, bundle: Buffer) {
      return deployBundle(await byId(appId), version, bundle, { keepExtra: true })
    },

    /** What an environment runs: its version and that version's manifest. Null until it has one. */
    async running(appId: string, env: Env): Promise<{ version: number; manifest: Manifest | null; previous: number | null } | null> {
      const row = await envRow(appId, env)
      if (!row?.version) return null
      const manifest = validateManifest(row.manifest)
      return { version: row.version, manifest: manifest.ok ? manifest.manifest : null, previous: row.previous }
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

    /**
     * Pause: stop the Live pod and have the edge show the "taking a break" page at the app's
     * addresses. Resume starts the pod and puts the routes back. Data and addresses stay as they are.
     */
    async setPaused(appId: string, paused: boolean) {
      const pausedAt = paused ? new Date() : null
      await db.update(schema.apps).set({ pausedAt }).where(eq(schema.apps.id, appId))
      const live = await envRow(appId, 'live')
      if (live?.version) await runWorkload(kube, workload({ ...(await byId(appId)), pausedAt }, 'live', live.version))
      await edge.sync()
    },

    /** Tell an app's pods its new name. Each picks it up the next time it starts. */
    async renamed(appId: string) {
      const app = await byId(appId)
      const owners = await ownersOf(app.workspaceId)
      for (const env of ['test', 'live'] as const) if (await envRow(appId, env)) await kube.apply(await settingsOf(app, env, owners))
    },

    /**
     * The app's addresses changed: a domain was verified, removed or made primary. The edge
     * gets its new routes, and the Live pod starts afresh so the app knows its own address.
     */
    async addressesChanged(appId: string) {
      const app = await byId(appId)
      const live = await envRow(appId, 'live')
      if (live) await kube.apply(await settingsOf(app, 'live', await ownersOf(app.workspaceId)))
      if (live?.version && !app.pausedAt && !app.offlineAt) await runWorkload(kube, workload(app, 'live', live.version, new Date().toISOString()))
      await edge.sync()
    },

    /**
     * The owner deleted the app: it goes offline at once. Its pods and its routes are removed
     * and its domains are let go; its databases, files and code stay until purge() removes them.
     */
    async takeOffline(appId: string) {
      const app = await byId(appId)
      await db.update(schema.apps).set({ deletedAt: new Date(), activeRunId: null }).where(eq(schema.apps.id, app.id))
      await db.delete(schema.domains).where(eq(schema.domains.appId, app.id))
      await db.delete(schema.testLinks).where(eq(schema.testLinks.appId, app.id))
      await edge.sync()
      for (const resource of historyResources(app, 0)) await kube.delete(resource)
      await removeAppSandboxes(kube, app.id)
      await deleteTenant(kube, { appId: app.id, slug: app.slug, platformNamespace: config.PLATFORM_NAMESPACE })
    },

    /**
     * Measure what every app keeps: the files in each bucket and the size of each database.
     * Each bucket's limit is set again on the way, so a change to the limits reaches old apps too.
     */
    async measureStorage() {
      const envs = await db
        .select({ appId: schema.appEnvs.appId, env: schema.appEnvs.env })
        .from(schema.appEnvs)
        .innerJoin(schema.apps, eq(schema.apps.id, schema.appEnvs.appId))
        .where(isNull(schema.apps.deletedAt))
      if (!envs.length) return
      const client = new pg.Client({ connectionString: config.POSTGRES_ADMIN_URL })
      await client.connect()
      try {
        const { rows } = await client.query<{ name: string; bytes: string }>(`select datname as name, pg_database_size(datname)::text as bytes from pg_database where datname like 'app\\_%'`)
        for (const { appId, env } of envs) {
          const n = names(appId, env)
          await garage.setQuotaByAlias(n.bucket, { maxBytes: storageLimits[env].files, maxObjects: BUCKET_OBJECTS })
          const files = await garage.bucketBytes(n.bucket)
          const database = rows.find((r) => r.name === n.database)
          await db
            .update(schema.appEnvs)
            .set({ filesBytes: files ?? 0, databaseBytes: database ? Number(database.bytes) : 0, measuredAt: new Date() })
            .where(and(eq(schema.appEnvs.appId, appId), eq(schema.appEnvs.env, env)))
        }
      } finally {
        await client.end()
      }
    },

    /** Remove for good every app that was deleted more than 30 days ago. */
    async purge() {
      const due = await db
        .select({ slug: schema.apps.slug })
        .from(schema.apps)
        .where(and(isNotNull(schema.apps.slug), lt(schema.apps.deletedAt, new Date(Date.now() - PURGE_DAYS * 24 * 60 * 60 * 1000))))
      for (const app of due) await this.delete(app.slug!)
      return due.length
    },

    /** Read one of the keys the owner supplied for an app, or null. */
    ownerKey: (appId: string, env: Env, name: string) => stored(appId, env, `slot:${name}`),

    /** Keep a key the owner supplied, encrypted, or remove it when the value is null. */
    setOwnerKey: (appId: string, env: Env, name: string, value: string | null) => store(appId, env, `slot:${name}`, value),

    /** The business's own keys for a payment provider in one environment, as stored, or null. */
    async paymentKeys<T>(appId: string, env: Env, provider: string): Promise<(T & { verifiedAt: string }) | null> {
      const row = await stored(appId, env, `pay:${provider}`)
      return row ? (JSON.parse(row.value) as T & { verifiedAt: string }) : null
    },

    setPaymentKeys: (appId: string, env: Env, provider: string, keys: object | null) => store(appId, env, `pay:${provider}`, keys && JSON.stringify(keys)),

    /** Ask the gateway for something as the app itself, so the app's own limits and log apply. */
    async asApp(appId: string, env: Env, path: string, body: object) {
      const token = await secret(appId, env, 'gateway_token', () => randomToken())
      const res = await fetch(`${config.TENANT_GATEWAY_URL}${path}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      return { ok: res.ok, status: res.status, body: (await res.json().catch(() => null)) as { code?: string; message?: string } | null }
    },

    /**
     * The kill switch: stop everything an app sends (email, SMS, payments, outside calls), or
     * let it send again. The gateway reads this on every request, so it takes effect at once.
     */
    async setStopped(appId: string, reason: string | null) {
      await db.update(schema.apps).set({ stoppedAt: reason === null ? null : new Date(), stoppedReason: reason }).where(eq(schema.apps.id, appId))
    },

    /**
     * Take an app offline, or put it back. Offline, its Live pod is stopped, the edge answers
     * its addresses with a neutral "unavailable" page, and the kill switch above is on.
     */
    async setOffline(appId: string, reason: string | null) {
      const offlineAt = reason === null ? null : new Date()
      await db.update(schema.apps).set({ offlineAt, stoppedAt: offlineAt, stoppedReason: reason }).where(eq(schema.apps.id, appId))
      const app = await byId(appId)
      const live = await envRow(appId, 'live')
      if (live?.version) await runWorkload(kube, workload(app, 'live', live.version))
      await edge.sync()
    },

    /**
     * The words on a version's pages: its built web files as one text, for the Safety check
     * at publish. Wording survives the build as it was written, inside the scripts.
     */
    async webText(appId: string, version: number): Promise<string> {
      return withBundle(await storedBundle(appId, version), async ({ dir }) => {
        const root = join(dir, 'web')
        const entries = await readdir(root, { recursive: true, withFileTypes: true })
        let text = ''
        for (const entry of entries) {
          if (!entry.isFile() || !['.html', '.js', '.json', '.txt'].includes(extname(entry.name).toLowerCase())) continue
          text += `${await readFile(join(entry.parentPath, entry.name), 'utf8')}\n`
          if (text.length > 20_000_000) break
        }
        return text
      })
    },

    /**
     * An environment's database as its administrator. Only for carrying out a person's approved
     * request to delete their data, which is the one change the platform makes to Live rows.
     */
    eraseDatabaseUrl: (appId: string, env: Env) => withDatabase(config.POSTGRES_ADMIN_URL, names(appId, env).database),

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
          providerId: schema.messageLog.providerId,
          detail: schema.messageLog.detail,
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
      await emptyBucket(platformStorage, config.S3_WEB_BUCKET, `${app.id}/`)

      // Its environments, secrets, domains and message log go with it.
      await db.delete(schema.apps).where(eq(schema.apps.id, app.id))
      await edge.sync().catch(() => undefined)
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
