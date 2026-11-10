import { sql } from 'drizzle-orm'
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

const at = (name: string) => timestamp(name, { withTimezone: true })
const createdAt = () => at('created_at').notNull().defaultNow()

/** Small facts about this installation, such as when it was first set up. */
export const platformMeta = pgTable('platform_meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: at('updated_at').notNull().defaultNow(),
})

// ---------------------------------------------------------------------------------------
// People and access

/** A person who signs in to the studio. They prove who they are with a code sent to this email. */
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** Lowercase. */
  email: text('email').notNull().unique(),
  name: text('name'),
  /** E.164, such as +27825550142. */
  phone: text('phone'),
  createdAt: createdAt(),
})

/** What each plan allows. Upgrading a workspace is a change to its plan, nothing else. */
export const plansCatalog = pgTable('plans_catalog', {
  key: text('key').primaryKey(),
  name: text('name').notNull(),
  monthlyCredits: integer('monthly_credits').notNull(),
})

/** One business. It owns the apps, the credits and the team. */
export const workspaces = pgTable('workspaces', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  // Filled in during first setup.
  businessType: text('business_type'),
  town: text('town'),
  phone: text('phone'),
  plan: text('plan')
    .notNull()
    .references(() => plansCatalog.key),
  createdAt: createdAt(),
})

export const roles = ['owner', 'editor', 'viewer'] as const
export type Role = (typeof roles)[number]

export const memberships = pgTable(
  'memberships',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role', { enum: roles }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.userId] }), index('memberships_user_idx').on(t.userId)],
)

/**
 * An invite code (BMS-XXXX-XXXX). With no workspace it lets someone sign up and start their own,
 * with some starting credits. With a workspace and a role it adds them to that team.
 */
export const invites = pgTable(
  'invites',
  {
    code: text('code').primaryKey(),
    /** Who it is for. Empty means anyone holding the code. */
    email: text('email'),
    business: text('business'),
    credits: integer('credits').notNull().default(0),
    workspaceId: uuid('workspace_id').references(() => workspaces.id, { onDelete: 'cascade' }),
    role: text('role', { enum: roles }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    expiresAt: at('expires_at').notNull(),
    usedAt: at('used_at'),
    usedBy: uuid('used_by').references(() => users.id, { onDelete: 'set null' }),
    revokedAt: at('revoked_at'),
    createdAt: createdAt(),
  },
  (t) => [index('invites_workspace_idx').on(t.workspaceId), index('invites_email_idx').on(t.email)],
)

/** People who asked for access while signup is invite only. */
export const waitlist = pgTable('waitlist', {
  email: text('email').primaryKey(),
  createdAt: createdAt(),
})

/** A six-digit sign-in code that was emailed. Only its hash is kept. */
export const loginCodes = pgTable(
  'login_codes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull(),
    codeHash: text('code_hash').notNull(),
    /** The invite to use up once the code is confirmed. */
    inviteCode: text('invite_code'),
    attempts: integer('attempts').notNull().default(0),
    expiresAt: at('expires_at').notNull(),
    usedAt: at('used_at'),
    createdAt: createdAt(),
  },
  (t) => [index('login_codes_email_idx').on(t.email, t.createdAt)],
)

/** A signed-in browser. The id is the hash of the token in its cookie. */
export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The workspace this browser is looking at. */
    workspaceId: uuid('workspace_id').references(() => workspaces.id, { onDelete: 'set null' }),
    userAgent: text('user_agent').notNull().default(''),
    ip: text('ip').notNull().default(''),
    createdAt: createdAt(),
    lastSeenAt: at('last_seen_at').notNull().defaultNow(),
    revokedAt: at('revoked_at'),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
)

export const termsAcceptances = pgTable(
  'terms_acceptances',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    version: text('version').notNull(),
    ip: text('ip').notNull(),
    acceptedAt: at('accepted_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.version] })],
)

/** How a person wants to hear about each kind of event. A missing row means the default. */
export const notificationPrefs = pgTable(
  'notification_prefs',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    event: text('event').notNull(),
    email: boolean('email').notNull(),
    sms: boolean('sms').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.event] })],
)

/** Every email and SMS the platform itself sent: sign-in codes, invites, notices. */
export const platformMessages = pgTable(
  'platform_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    channel: text('channel', { enum: ['email', 'sms'] }).notNull(),
    recipient: text('recipient').notNull(),
    subject: text('subject'),
    body: text('body').notNull(),
    driver: text('driver').notNull(),
    status: text('status', { enum: ['sent', 'failed'] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('platform_messages_recipient_idx').on(t.recipient, t.createdAt)],
)

// ---------------------------------------------------------------------------------------
// Apps

/**
 * One row per client app. The id names its namespace, databases and buckets; the slug is its
 * address, chosen when the app is first built. Apps made by operator commands have no workspace.
 */
export const apps = pgTable(
  'apps',
  {
    id: text('id').primaryKey(),
    slug: text('slug').unique(),
    name: text('name').notNull(),
    workspaceId: uuid('workspace_id').references(() => workspaces.id, { onDelete: 'cascade' }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: at('updated_at').notNull().defaultNow(),
  },
  (t) => [index('apps_workspace_idx').on(t.workspaceId)],
)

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
    updatedAt: at('updated_at').notNull().defaultNow(),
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

// ---------------------------------------------------------------------------------------
// Brief and plan

/**
 * What an app should be, as structured fields. Chat and the guided questions both fill the
 * same row. Approving a plan locks the version it was made from; later changes start a new one.
 */
export const briefs = pgTable(
  'briefs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    /** The brief itself; its shape is briefSchema in @bms/shared/brief. */
    data: jsonb('data').notNull(),
    /** The briefing conversation, oldest first. */
    messages: jsonb('messages').notNull().default([]),
    lockedAt: at('locked_at'),
    createdAt: createdAt(),
    updatedAt: at('updated_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('briefs_app_version_idx').on(t.appId, t.version)],
)

export const plans = pgTable(
  'plans',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    briefId: uuid('brief_id')
      .notNull()
      .references(() => briefs.id, { onDelete: 'cascade' }),
    status: text('status', { enum: ['draft', 'approved'] })
      .notNull()
      .default('draft'),
    approvedAt: at('approved_at'),
    approvedBy: uuid('approved_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [index('plans_app_idx').on(t.appId, t.createdAt)],
)

export const planSteps = pgTable(
  'plan_steps',
  {
    planId: uuid('plan_id')
      .notNull()
      .references(() => plans.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    position: integer('position').notNull(),
    title: text('title').notNull(),
    detail: text('detail').notNull(),
    /** The prebuilt recipe this step is assembled from, where one exists. */
    recipe: text('recipe'),
    /** Keys of the steps this one cannot be built without. */
    needs: jsonb('needs').$type<string[]>().notNull().default([]),
    /** Every plan has these; the owner cannot remove them. */
    fixed: boolean('fixed').notNull().default(false),
    removed: boolean('removed').notNull().default(false),
    /** Credits. */
    estimate: integer('estimate').notNull(),
    /** Credits the step may use before the owner is asked. Set when the plan is approved. */
    budget: integer('budget'),
    status: text('status', { enum: ['pending', 'building', 'done', 'failed'] })
      .notNull()
      .default('pending'),
  },
  (t) => [primaryKey({ columns: [t.planId, t.key] })],
)

// ---------------------------------------------------------------------------------------
// Money

export const ledgerKinds = ['allowance', 'topup', 'charge', 'adjustment', 'refund'] as const

/**
 * Every change to a workspace's credits. Rows are only ever added.
 * A row with a period (YYYY-MM) belongs to that month's allowance and counts only during it;
 * a row without one never expires. The balance is the sum of the rows that count today.
 */
export const creditLedger = pgTable(
  'credit_ledger',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: ledgerKinds }).notNull(),
    /** Credits added (positive) or used (negative). */
    amount: integer('amount').notNull(),
    period: text('period'),
    reason: text('reason'),
    appId: text('app_id'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    index('credit_ledger_workspace_idx').on(t.workspaceId, t.createdAt),
    // One allowance per workspace per month, however many requests ask for it at once.
    uniqueIndex('credit_ledger_allowance_idx')
      .on(t.workspaceId, t.period)
      .where(sql`${t.kind} = 'allowance'`),
  ],
)

// ---------------------------------------------------------------------------------------
// Trust

/** Something a Safety check found. An open flag on an app blocks its plan until a person looks. */
export const safetyFlags = pgTable(
  'safety_flags',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    appId: text('app_id').references(() => apps.id, { onDelete: 'cascade' }),
    source: text('source', { enum: ['brief'] }).notNull(),
    rule: text('rule').notNull(),
    /** Shown to the owner. */
    reason: text('reason').notNull(),
    /** The words that set it off. */
    evidence: text('evidence').notNull(),
    status: text('status', { enum: ['open', 'dismissed'] })
      .notNull()
      .default('open'),
    createdAt: createdAt(),
    resolvedAt: at('resolved_at'),
  },
  (t) => [index('safety_flags_app_idx').on(t.appId, t.status)],
)
