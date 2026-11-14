import { schema, type Db } from '@bms/db'
import { hashToken, open } from '@bms/shared'
import { S3Client } from '@aws-sdk/client-s3'
import { validateManifest, type Manifest } from '@bmslab/sdk/manifest'
import { and, eq, isNull, type SQL } from 'drizzle-orm'
import type { GatewayConfig } from './config'

/** The app environment a request belongs to, worked out from its token. */
export type Tenant = {
  appId: string
  env: schema.Environment
  slug: string
  /** The business as customers see it. */
  name: string
  bucket: string
  workspaceId: string | null
  /** SHA-256 of the app's token, which also signs what the gateway tells the app. */
  tokenHash: string
  /** What the version this environment runs declared. Null before its first version. */
  manifest: Manifest | null
  /** Why the app may send nothing, when BMS or the gateway has stopped it. */
  stopped: string | null
  /**
   * How many texts and emails the plan lets all the workspace's apps send in a month, and the
   * day its months are counted from.
   */
  allowance: { sms: number; email: number }
  anchorAt: Date
}

const tenantColumns = {
  appId: schema.apps.id,
  env: schema.appEnvs.env,
  slug: schema.apps.slug,
  name: schema.apps.name,
  businessName: schema.apps.businessName,
  bucket: schema.appEnvs.bucket,
  workspaceId: schema.apps.workspaceId,
  tokenHash: schema.appEnvs.tokenHash,
  manifest: schema.appEnvs.manifest,
  stoppedAt: schema.apps.stoppedAt,
  stoppedReason: schema.apps.stoppedReason,
  monthlySms: schema.plansCatalog.monthlySms,
  monthlyEmails: schema.plansCatalog.monthlyEmails,
  anchorAt: schema.workspaces.anchorAt,
}

async function loadTenant(db: Db, where: SQL | undefined): Promise<Tenant | null> {
  const [row] = await db
    .select(tenantColumns)
    .from(schema.appEnvs)
    .innerJoin(schema.apps, eq(schema.apps.id, schema.appEnvs.appId))
    .leftJoin(schema.workspaces, eq(schema.workspaces.id, schema.apps.workspaceId))
    .leftJoin(schema.plansCatalog, eq(schema.plansCatalog.key, schema.workspaces.plan))
    .where(and(where, isNull(schema.apps.deletedAt)))
    .limit(1)
  // An app has environments only once it has an address.
  if (!row?.slug) return null
  const manifest = validateManifest(row.manifest)
  return {
    appId: row.appId,
    env: row.env,
    slug: row.slug,
    name: row.businessName ?? row.name,
    bucket: row.bucket,
    workspaceId: row.workspaceId,
    tokenHash: row.tokenHash,
    manifest: manifest.ok ? manifest.manifest : null,
    stopped: row.stoppedAt ? (row.stoppedReason ?? 'BMS has stopped this app from sending.') : null,
    // An app an operator made has no workspace: it gets the plan's usual allowance, by calendar month.
    allowance: { sms: row.monthlySms ?? 100, email: row.monthlyEmails ?? 2000 },
    anchorAt: row.anchorAt ?? new Date(0),
  }
}

export const findTenant = (db: Db, token: string) => loadTenant(db, eq(schema.appEnvs.tokenHash, hashToken(token)))

/** An app's environment by name, for a webhook, which carries no app token. */
export const tenantOf = (db: Db, appId: string, env: schema.Environment) => loadTenant(db, and(eq(schema.appEnvs.appId, appId), eq(schema.appEnvs.env, env)))

/** One of the app's stored secrets, decrypted, or null. */
export async function readSecret(db: Db, config: Pick<GatewayConfig, 'SECRETS_KEY'>, tenant: Pick<Tenant, 'appId' | 'env'>, name: string): Promise<string | null> {
  const [row] = await db
    .select({ value: schema.secrets.value })
    .from(schema.secrets)
    .where(and(eq(schema.secrets.appId, tenant.appId), eq(schema.secrets.env, tenant.env), eq(schema.secrets.name, name)))
    .limit(1)
  return row ? open(row.value, config.SECRETS_KEY) : null
}

/**
 * Whether a Test message may really be sent: only to the workspace's own team and to the
 * testers the owner added. Anyone else could be a stranger whose details were typed in to try the app.
 */
export async function mayReceiveTest(db: Db, tenant: Tenant, recipient: string): Promise<boolean> {
  const contact = recipient.toLowerCase()
  const [tester] = await db
    .select({ contact: schema.testers.contact })
    .from(schema.testers)
    .where(and(eq(schema.testers.appId, tenant.appId), eq(schema.testers.contact, contact)))
    .limit(1)
  if (tester) return true
  if (!tenant.workspaceId) return false
  const [workspace] = await db.select({ phone: schema.workspaces.phone }).from(schema.workspaces).where(eq(schema.workspaces.id, tenant.workspaceId)).limit(1)
  const team = await db
    .select({ email: schema.users.email, phone: schema.users.phone })
    .from(schema.memberships)
    .innerJoin(schema.users, eq(schema.users.id, schema.memberships.userId))
    .where(eq(schema.memberships.workspaceId, tenant.workspaceId))
  return [workspace?.phone, ...team.flatMap((m) => [m.email, m.phone])].includes(contact)
}

export function s3Client(config: GatewayConfig, credentials: { accessKeyId: string; secretAccessKey: string }) {
  return new S3Client({
    endpoint: config.S3_ENDPOINT,
    region: config.S3_REGION,
    forcePathStyle: true,
    credentials,
  })
}

const clients = new Map<string, S3Client>()

/**
 * A storage client that signs with the tenant's own bucket key, so a mistake here
 * could never reach another app's files.
 */
export async function tenantStorage(db: Db, config: GatewayConfig, tenant: Tenant): Promise<S3Client> {
  const cacheKey = `${tenant.appId}:${tenant.env}`
  const cached = clients.get(cacheKey)
  if (cached) return cached

  const key = await readSecret(db, config, tenant, 'bucket_key')
  if (!key) throw new Error(`No bucket key stored for app ${tenant.appId} (${tenant.env})`)
  const client = s3Client(config, JSON.parse(key))
  clients.set(cacheKey, client)
  return client
}
