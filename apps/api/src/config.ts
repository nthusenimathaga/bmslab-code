import { loadEnv } from '@bms/shared'
import { z } from 'zod'

const storage = {
  S3_ENDPOINT: z.string().url(),
  S3_REGION: z.string().default('garage'),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_PLATFORM_BUCKET: z.string().min(1),
}

const admin = {
  // Superuser, straight to Postgres.
  POSTGRES_ADMIN_URL: z.string().url(),
  GARAGE_ADMIN_URL: z.string().url(),
  GARAGE_ADMIN_TOKEN: z.string().min(1),
}

/** Settings for the API server. */
export const serverConfig = () => {
  const env = loadEnv({
    PORT: z.coerce.number().default(3001),
    // Through PgBouncer.
    DATABASE_URL: z.string().url(),
    ...storage,
    // Where people open the studio, such as https://build.bmslab.co.za. Used in emailed links
    // and to check that a change came from the studio's own pages.
    STUDIO_URL: z.string().url(),
    // Sign-in codes, invites and notices. Kept apart from the mail client apps send.
    PLATFORM_EMAIL_DRIVER: z.string().default('fake'),
    PLATFORM_MAIL_FROM: z.string().email(),
    // Who asks the briefing questions and checks a brief: Claude, or the scripted stand-in.
    AI_DRIVER: z.enum(['fake', 'anthropic']).default('fake'),
    ANTHROPIC_API_KEY: z.string().optional(),
  })
  if (env.AI_DRIVER === 'anthropic' && !env.ANTHROPIC_API_KEY) {
    throw new Error('Invalid environment:\n  ANTHROPIC_API_KEY: needed when AI_DRIVER is anthropic')
  }
  return env
}

export type ServerConfig = ReturnType<typeof serverConfig>

/** Settings for the setup job that runs before every deploy. */
export const setupConfig = () =>
  loadEnv({
    ...admin,
    PLATFORM_DB_NAME: z.string().min(1),
    PLATFORM_DB_USER: z.string().min(1),
    PLATFORM_DB_PASSWORD: z.string().min(1),
    PGBOUNCER_AUTH_USER: z.string().min(1),
    PGBOUNCER_AUTH_PASSWORD: z.string().min(1),
    MIGRATIONS_DIR: z.string().min(1),
    GARAGE_CAPACITY_GB: z.coerce.number().positive(),
    ...storage,
  })

/** Settings for creating, deploying and deleting client apps. */
export const appsConfig = () =>
  loadEnv({
    DATABASE_URL: z.string().url(),
    ...admin,
    ...storage,
    // Encrypts the secrets table. 32 bytes as hex, kept outside the database.
    SECRETS_KEY: z.string().regex(/^[0-9a-f]{64}$/),
    PLATFORM_NAMESPACE: z.string().min(1),
    APP_RUNNER_IMAGE: z.string().min(1),
    // How an app's pod reaches PgBouncer and the gateway from its own namespace.
    TENANT_PGBOUNCER: z.string().min(1),
    TENANT_GATEWAY_URL: z.string().url(),
    // Apps are served at <name>.<APPS_DOMAIN> and <name>.preview.<APPS_DOMAIN>.
    APPS_DOMAIN: z.string().min(1),
  })

export type AppsConfig = ReturnType<typeof appsConfig>
