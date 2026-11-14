import { loadEnv } from '@bms/shared'
import { z } from 'zod'

const storage = {
  S3_ENDPOINT: z.string().url(),
  S3_REGION: z.string().default('garage'),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_PLATFORM_BUCKET: z.string().min(1),
  // Holds every published version's web files. Garage's web endpoint serves it to the edge.
  S3_WEB_BUCKET: z.string().min(1).default('bms-web'),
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
    // The website, such as https://bmslab.co.za. Its "Build" box and "Book a free demo" form may join the waitlist.
    SITE_URL: z.string().url().optional(),
    // Who hears about a problem on the servers (a node down, a disk full, a backup missed): a
    // phone for texts and an address for email. Either may be left out. The address also hears
    // about each demo request from the website.
    ALERT_PHONE: z.string().optional(),
    ALERT_EMAIL: z.string().email().optional(),
    // The uptime monitor outside the hosting provider (deploy/uptime), and the secret it and the
    // platform share. Without them the Health card says uptime is not measured.
    UPTIME_URL: z.string().url().optional(),
    UPTIME_SECRET: z.string().min(32).optional(),
    // Sign-in codes, invites and notices. Kept apart from the mail client apps send.
    PLATFORM_EMAIL_DRIVER: z.string().default('fake'),
    PLATFORM_MAIL_FROM: z.string().email(),
    PLATFORM_SMS_DRIVER: z.string().default('fake'),
    // The platform's own Resend team and BulkSMS route, needed once those drivers are on.
    PLATFORM_RESEND_KEY: z.string().optional(),
    PLATFORM_BULKSMS_TOKEN: z.string().optional(),
    // Who asks the briefing questions and checks a brief: Claude, or the scripted stand-in.
    AI_DRIVER: z.enum(['fake', 'anthropic']).default('fake'),
    ANTHROPIC_API_KEY: z.string().optional(),
    // Voice typing in the studio. Without it the microphone says voice is not set up.
    ASSEMBLYAI_API_KEY: z.string().optional(),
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
    // Set only on the local cluster, where backups go to a bucket in the same storage.
    LOCAL_BACKUP_BUCKET: z.string().optional(),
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
    // The one site allowed to show an app's Test version in a frame.
    STUDIO_URL: z.string().url(),
    // Every app sends its mail from <app-name>@ this domain.
    MAIL_DOMAIN: z.string().min(1),
    // VictoriaLogs, which keeps what apps and the edge log, for the dashboard.
    LOGS_URL: z.string().url().default('http://victoria-logs:9428'),
    // VictoriaMetrics, which keeps what the nodes report about themselves, for the admin overview.
    METRICS_URL: z.string().url().default('http://victoria-metrics:8428'),
    // The edge's own Caddyfile, which the platform fills in with the apps' routes, and the name
    // that finds every Caddy's admin port, where the result is loaded.
    EDGE_CADDYFILE: z.string().default('/etc/caddy/Caddyfile'),
    EDGE_ADMIN: z.string().default('caddy-admin:2019'),
    // Where a bare domain's A record must point: the public address of the edge.
    EDGE_IP: z.string().default('127.0.0.1'),
    // Where the edge answers HTTPS from inside the cluster, to read an app's certificate. Only the
    // edge is asked: another Caddy would try to fetch a certificate it cannot get.
    EDGE_TLS_HOST: z.string().optional(),
    DNS_DRIVER: z.string().default('fake'),
    REGISTRAR_DRIVER: z.string().default('fake'),
  })

export type AppsConfig = ReturnType<typeof appsConfig>

const flag = (fallback: 'true' | 'false') => z.enum(['true', 'false']).default(fallback).transform((v) => v === 'true')

/** Settings for what workspaces pay BMS, and for checking an app's own payment keys. */
export const billingConfig = () =>
  loadEnv({
    // Who charges a saved card: PayFast, or the stand-in that charges nothing.
    BILLING_DRIVER: z.string().default('fake'),
    // BMS's own PayFast account. On the local cluster these are PayFast's published sandbox keys.
    PAYFAST_MERCHANT_ID: z.string().min(1),
    PAYFAST_MERCHANT_KEY: z.string().min(1),
    PAYFAST_PASSPHRASE: z.string().min(1),
    PAYFAST_SANDBOX: flag('true'),
    // false: never call PayFast. A notification is then checked by its signature alone, and
    // an app's keys by their shape. For the local cluster, which PayFast cannot reach.
    PAYFAST_ONLINE: flag('true'),
    // Where a new help request is sent, so someone on the team sees it.
    SUPPORT_EMAIL: z.string().email().default('help@bmslab.co.za'),
  })

export type BillingConfig = ReturnType<typeof billingConfig>

/** Settings for building apps: the sandboxes, the models and what the AI costs in rand. */
export const buildConfig = () =>
  loadEnv({
    // Straight to Postgres: LISTEN does not work through PgBouncer.
    DATABASE_DIRECT_URL: z.string().url(),
    SANDBOX_IMAGE: z.string().min(1),
    // Postgres for the scratch databases the build gates use inside a sandbox.
    SCRATCH_IMAGE: z.string().default('postgres:17'),
    // How many sandboxes the sandbox node holds at once. Further runs wait in the queue.
    MAX_SANDBOXES: z.coerce.number().int().positive().default(1),
    // The longest one sandbox may live.
    SANDBOX_MINUTES: z.coerce.number().positive().default(45),
    // How a sandbox reaches the platform from its own namespace.
    SANDBOX_API_URL: z.string().url(),
    SANDBOX_MODEL_URL: z.string().url(),
    SANDBOX_REGISTRY_URL: z.string().url(),
    BUILD_MODEL: z.string().default('claude-sonnet-5-5'),
    // Questions in Plan mode, and the small changes the request router picks out.
    PLAN_MODEL: z.string().default('claude-haiku-5-5'),
    // The second attempt at a step whose first attempt failed its checks.
    ESCALATION_MODEL: z.string().default('claude-opus-5-5'),
    // What the model costs is metered in US dollars and turned into rand at the day's rate
    // (features/usage/rates.ts), for the build usage limits. The rate is never counted lower than
    // this floor, which is also the rate in use until the first one is read. The builder sizes
    // its steps in credits of CREDIT_RAND each.
    USD_ZAR_FLOOR: z.coerce.number().positive().default(16.8),
    CREDIT_RAND: z.coerce.number().positive().default(0.25),
  })

export type BuildConfig = ReturnType<typeof buildConfig>
