import { schema, type Db } from '@bms/db'
import { hashToken, open } from '@bms/shared'
import { S3Client } from '@aws-sdk/client-s3'
import { and, eq } from 'drizzle-orm'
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
}

export async function findTenant(db: Db, token: string): Promise<Tenant | null> {
  const [row] = await db
    .select({
      appId: schema.apps.id,
      env: schema.appEnvs.env,
      slug: schema.apps.slug,
      name: schema.apps.name,
      businessName: schema.apps.businessName,
      bucket: schema.appEnvs.bucket,
      workspaceId: schema.apps.workspaceId,
    })
    .from(schema.appEnvs)
    .innerJoin(schema.apps, eq(schema.apps.id, schema.appEnvs.appId))
    .where(eq(schema.appEnvs.tokenHash, hashToken(token)))
    .limit(1)
  // An app has environments only once it has an address.
  if (!row?.slug) return null
  const { businessName, ...tenant } = row
  return { ...tenant, slug: row.slug, name: businessName ?? row.name }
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

  const [row] = await db
    .select({ value: schema.secrets.value })
    .from(schema.secrets)
    .where(
      and(
        eq(schema.secrets.appId, tenant.appId),
        eq(schema.secrets.env, tenant.env),
        eq(schema.secrets.name, 'bucket_key'),
      ),
    )
    .limit(1)
  if (!row) throw new Error(`No bucket key stored for app ${tenant.appId} (${tenant.env})`)
  const client = s3Client(config, JSON.parse(open(row.value, config.SECRETS_KEY)))
  clients.set(cacheKey, client)
  return client
}
