import { index, integer, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core'

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow()

/** Small facts about this installation, such as when it was first set up. */
export const platformMeta = pgTable('platform_meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

/** One row per client app. The id names its namespace, databases and buckets; the slug is its address. */
export const apps = pgTable('apps', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  createdAt: createdAt(),
})

export const environments = ['test', 'live'] as const
export type Environment = (typeof environments)[number]

/** An app's Test or Live environment: what the gateway needs to recognise it and what it runs. */
export const appEnvs = pgTable(
  'app_envs',
  {
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    env: text('env', { enum: environments }).notNull(),
    /** SHA-256 of the app-scoped gateway token. The token itself exists only in the app's pod. */
    tokenHash: text('token_hash').notNull().unique(),
    bucket: text('bucket').notNull(),
    /** The bundle version this environment runs. Empty until the first deploy. */
    version: integer('version'),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.appId, t.env] })],
)

/** Secrets the platform holds for an app, encrypted with a key kept outside the database. */
export const secrets = pgTable(
  'secrets',
  {
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    env: text('env', { enum: environments }).notNull(),
    name: text('name').notNull(),
    value: text('value').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.appId, t.env, t.name] })],
)

/** Every email and SMS an app asked the gateway to send, whatever happened to it. */
export const messageLog = pgTable(
  'message_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    env: text('env', { enum: environments }).notNull(),
    channel: text('channel', { enum: ['email', 'sms'] }).notNull(),
    recipient: text('recipient').notNull(),
    subject: text('subject'),
    body: text('body').notNull(),
    /** The driver that handled it, such as fake, resend or bulksms. */
    driver: text('driver').notNull(),
    status: text('status', { enum: ['sent', 'failed'] }).notNull(),
    providerId: text('provider_id'),
    createdAt: createdAt(),
  },
  (t) => [index('message_log_app_idx').on(t.appId, t.env, t.createdAt)],
)
