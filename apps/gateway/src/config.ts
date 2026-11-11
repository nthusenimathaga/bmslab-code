import { loadEnv } from '@bms/shared'
import { EMAIL_HOURLY_CAP } from '@bms/shared/limits'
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
    // Needed by the resend and bulksms drivers. The BulkSMS token is "id:secret".
    RESEND_KEY: z.string().optional(),
    BULKSMS_TOKEN: z.string().optional(),
    // How a webhook proves where it came from. Resend signs with this secret; BulkSMS does not
    // sign, so its secret is part of the webhook's address. Without one, that webhook is refused.
    RESEND_WEBHOOK_SECRET: z.string().optional(),
    BULKSMS_WEBHOOK_SECRET: z.string().optional(),
    // Emails all apps together may send in an hour. The rest wait their turn.
    EMAIL_HOURLY_CAP: z.coerce.number().int().positive().default(EMAIL_HOURLY_CAP),
    // The public address of this gateway's /hooks routes: where providers post their webhooks,
    // where a payer is sent on to PayFast and where an unsubscribe link leads.
    HOOKS_URL: z.string().url(),
    // false: never call PayFast. A notification is then checked by its signature alone. For
    // the local cluster, which PayFast cannot reach and which is given signed notifications by hand.
    PAYFAST_ONLINE: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
    // Sablier, which wakes a sleeping Live pod before it is told about a payment.
    SABLIER_URL: z.string().url().default('http://sablier:10000'),
    APP_SLEEP_AFTER: z.string().default('30m'),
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
