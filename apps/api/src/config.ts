import { loadEnv } from '@bms/shared'
import { z } from 'zod'

const storage = {
  S3_ENDPOINT: z.string().url(),
  S3_REGION: z.string().default('garage'),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_PLATFORM_BUCKET: z.string().min(1),
}

/** Settings for the API server. */
export const serverConfig = () =>
  loadEnv({
    PORT: z.coerce.number().default(3001),
    // Through PgBouncer.
    DATABASE_URL: z.string().url(),
    ...storage,
  })

/** Settings for the setup job that runs before every deploy. */
export const setupConfig = () =>
  loadEnv({
    // Superuser, straight to Postgres.
    POSTGRES_ADMIN_URL: z.string().url(),
    PLATFORM_DB_NAME: z.string().min(1),
    PLATFORM_DB_USER: z.string().min(1),
    PLATFORM_DB_PASSWORD: z.string().min(1),
    PGBOUNCER_AUTH_USER: z.string().min(1),
    PGBOUNCER_AUTH_PASSWORD: z.string().min(1),
    MIGRATIONS_DIR: z.string().min(1),
    GARAGE_ADMIN_URL: z.string().url(),
    GARAGE_ADMIN_TOKEN: z.string().min(1),
    GARAGE_CAPACITY_GB: z.coerce.number().positive(),
    ...storage,
  })
