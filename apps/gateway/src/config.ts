import { loadEnv } from '@bms/shared'
import { z } from 'zod'

export const gatewayConfig = () =>
  loadEnv({
    PORT: z.coerce.number().default(3002),
    // Through PgBouncer.
    DATABASE_URL: z.string().url(),
    S3_ENDPOINT: z.string().url(),
    S3_REGION: z.string().default('garage'),
    // The platform's own key: used only to hand an app its bundle.
    S3_ACCESS_KEY_ID: z.string().min(1),
    S3_SECRET_ACCESS_KEY: z.string().min(1),
    S3_PLATFORM_BUCKET: z.string().min(1),
    SECRETS_KEY: z.string().regex(/^[0-9a-f]{64}$/),
    EMAIL_DRIVER: z.string().default('fake'),
    SMS_DRIVER: z.string().default('fake'),
    // Every app sends from <app-name>@ this domain.
    MAIL_DOMAIN: z.string().min(1),
    // Who answers the build agent: Claude, or the scripted stand-in the phase checks use.
    AI_DRIVER: z.enum(['fake', 'anthropic']).default('fake'),
    ANTHROPIC_API_KEY: z.string().optional(),
    ANTHROPIC_URL: z.string().url().default('https://api.anthropic.com'),
    // The example app the scripted stand-in builds.
    FIXTURE_DIR: z.string().default('/app/fixtures/salon'),
  })

export type GatewayConfig = ReturnType<typeof gatewayConfig>
