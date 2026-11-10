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
  name: string
  bucket: string
}

export async function findTenant(db: Db, token: string): Promise<Tenant | null> {
  const [row] = await db
    .select({
      appId: schema.apps.id,
      env: schema.appEnvs.env,
      slug: schema.apps.slug,
      name: schema.apps.name,
      bucket: schema.appEnvs.bucket,
    })
    .from(schema.appEnvs)
    .innerJoin(schema.apps, eq(schema.apps.id, schema.appEnvs.appId))
    .where(eq(schema.appEnvs.tokenHash, hashToken(token)))
    .limit(1)
  // An app has environments only once it has an address.
  return row?.slug ? { ...row, slug: row.slug } : null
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
