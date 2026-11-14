import { sql } from 'drizzle-orm'
import {
  bigint,
  boolean,
  doublePrecision,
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

/** How a workspace pays for its plan: a month at a time, or a year at a time. */
export const cycles = ['monthly', 'yearly'] as const

/**
 * Rand to the US dollar, one row each time it changes: what the market said, and what BMS
 * counts, which is the market rate with a buffer on top. The newest row is the rate in use.
 */
export const exchangeRates = pgTable(
  'exchange_rates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** The day the source dates the rate, such as 2026-11-13. */
    day: text('day').notNull(),
    /** Rand to one US dollar, as the source gave it. */
    market: doublePrecision('market').notNull(),
    /** Rand to one US dollar that BMS counts AI costs at. */
    rate: doublePrecision('rate').notNull(),
    /** Where it came from: the daily feed, or an operator who set it by hand. */
    source: text('source').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('exchange_rates_created_idx').on(t.createdAt)],
)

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
  /** One of the BMS team: may review what owners publish. Set by an operator command. */
  operator: boolean('operator').notNull().default(false),
  /**
   * The team's second factor: the secret their authenticator app holds, encrypted. It counts
   * once a first code proved the app has it. The last time step used is kept so that a code
   * works once.
   */
  totpSecret: text('totp_secret'),
  totpConfirmedAt: at('totp_confirmed_at'),
  totpLastStep: integer('totp_last_step'),
  createdAt: createdAt(),
})

/** What each plan allows. Upgrading a workspace is a change to its plan, nothing else. */
export const plansCatalog = pgTable('plans_catalog', {
  key: text('key').primaryKey(),
  name: text('name').notNull(),
  /** What the plan costs each month, in cents. */
  priceCents: integer('price_cents').notNull().default(0),
  /** A month's price when paid twelve months at a time, in cents. The year is charged at once. */
  yearlyPriceCents: integer('yearly_price_cents').notNull().default(0),
  /** How long a new workspace builds for free before it pays. */
  trialDays: integer('trial_days').notNull().default(14),
  /**
   * What building may cost BMS in AI each day, each week (from Monday) and each month (from the
   * renewal day), in rand cents. Owners see only how much of each is used, as a percent.
   */
  buildDayCents: integer('build_day_cents').notNull().default(4500),
  buildWeekCents: integer('build_week_cents').notNull().default(8000),
  buildMonthCents: integer('build_month_cents').notNull().default(12000),
  /** Texts and emails all the workspace's apps may send each month, Test and Online together. */
  monthlySms: integer('monthly_sms').notNull().default(100),
  monthlyEmails: integer('monthly_emails').notNull().default(2000),
  /** Online apps the price includes, and what each one more costs a month, in cents. */
  onlineApps: integer('online_apps').notNull().default(3),
  extraAppCents: integer('extra_app_cents').notNull().default(19900),
  /** Apps a workspace may have that are not online. */
  testApps: integer('test_apps').notNull().default(50),
})

/** One business. It owns the apps, the plan and the team. */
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
  /** Set while BMS has suspended the workspace: nothing is built or published until it is lifted. */
  suspendedAt: at('suspended_at'),
  /** Why, in words the owner is shown. */
  suspendedReason: text('suspended_reason'),
  /** When the free trial ends. Building pauses then until the plan is paid. */
  trialEndsAt: at('trial_ends_at'),
  /** Which trial notices were sent: 'soon' three days before it ends, 'ended' when it did. */
  trialTold: text('trial_told'),
  /**
   * The day the workspace's months are counted from: the day it first paid, or the day it was
   * made while it is on its trial. The month's building limit and message allowances reset then.
   */
  anchorAt: at('anchor_at').notNull().defaultNow(),
  cycle: text('cycle', { enum: cycles }).notNull().default('monthly'),
  /** The cycle the owner chose for the next renewal, when it differs. */
  nextCycle: text('next_cycle', { enum: cycles }),
  /** What the plan is paid up to. Empty until the first payment. */
  paidUntil: at('paid_until'),
  /** On a yearly plan: what the extra Online apps are paid up to. They are charged month by month. */
  appsPaidUntil: at('apps_paid_until'),
  /**
   * On a yearly plan: the renewal day the owners were last reminded of. The Consumer Protection
   * Act asks for a reminder 40 to 80 business days before a fixed-term agreement ends.
   */
  renewalTold: at('renewal_told'),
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
 * on a free trial. With a workspace and a role it adds them to that team.
 */
export const invites = pgTable(
  'invites',
  {
    code: text('code').primaryKey(),
    /** Who it is for. Empty means anyone holding the code. */
    email: text('email'),
    business: text('business'),
    /** What the person typed on the website's "Build" box. Their first app starts from it. */
    prompt: text('prompt'),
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
  /** The app they described on the website, when they came through its "Build" box. */
  prompt: text('prompt'),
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
    /** Until when this browser may use the admin console: set when its second factor was given. */
    adminUntil: at('admin_until'),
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
// Help

export const ticketTopics = ['build', 'payments', 'domain', 'billing', 'other'] as const
export type TicketTopic = (typeof ticketTopics)[number]

/** A request for help from a person at BMS. Replies are kept with it and emailed. */
export const tickets = pgTable(
  'tickets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    topic: text('topic', { enum: ticketTopics }).notNull(),
    /** What it is about, where the owner said: an app, a failed build, a domain. */
    appId: text('app_id'),
    runId: uuid('run_id'),
    domain: text('domain'),
    /** open: waiting for the team. answered: the team replied. closed: over. */
    status: text('status', { enum: ['open', 'answered', 'closed'] })
      .notNull()
      .default('open'),
    /** Until when the owner lets the team open the app in Test to look. Empty when they did not. */
    accessUntil: at('access_until'),
    createdAt: createdAt(),
    updatedAt: at('updated_at').notNull().defaultNow(),
  },
  (t) => [index('tickets_workspace_idx').on(t.workspaceId, t.createdAt), index('tickets_status_idx').on(t.status, t.updatedAt)],
)

export const ticketMessages = pgTable(
  'ticket_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ticketId: uuid('ticket_id')
      .notNull()
      .references(() => tickets.id, { onDelete: 'cascade' }),
    from: text('from', { enum: ['owner', 'team'] }).notNull(),
    name: text('name').notNull(),
    text: text('text').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('ticket_messages_ticket_idx').on(t.ticketId, t.createdAt)],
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
    /** The business as customers see it, on messages and receipts. Empty means the app's name. */
    businessName: text('business_name'),
    /** Set while the Live app is paused. Its data is kept and its pod is stopped. */
    pausedAt: at('paused_at'),
    /** Who paused it: the owner, or billing when the trial ended unpaid. Paying resumes only billing's. */
    pausedBy: text('paused_by', { enum: ['owner', 'billing'] }),
    /** The address customers are sent to: one of the app's verified domains. Empty means its own bmslab address. */
    primaryHost: text('primary_host'),
    /** Set when the owner deleted the app. It is offline from then on, and purged 30 days later. */
    deletedAt: at('deleted_at'),
    /**
     * The kill switch. Set when BMS, or the gateway itself after too many bounces or
     * complaints, stopped what the app sends: no email, no SMS, no payments, no outside calls.
     */
    stoppedAt: at('stopped_at'),
    /** Why, in words the owner is shown. */
    stoppedReason: text('stopped_reason'),
    /** Set when BMS took the app offline: it is stopped as above, and visitors get a neutral "unavailable" page. */
    offlineAt: at('offline_at'),
    /** The privacy notice the app shows its users, and when the owner last saved it. Empty until they have. */
    privacyNotice: text('privacy_notice'),
    privacyNoticeAt: at('privacy_notice_at'),
    /**
     * The run that is building this app now. Claimed in one update that only succeeds while it
     * is empty, so two runs can never work on the same app at once.
     */
    activeRunId: uuid('active_run_id'),
    /**
     * The look the owner chose on the Design screen: the manifest's theme. Empty until they choose,
     * and kept equal to the latest version's theme after that.
     */
    theme: jsonb('theme').$type<Record<string, unknown>>(),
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
    /** That version's manifest.json, which the dashboard reads its figures and key slots from. */
    manifest: jsonb('manifest'),
    /** Live only: the version it ran before this one, which Roll back returns to. Empty when there is none to go back to. */
    previous: integer('previous'),
    /** What the bucket and the database held when last measured, in bytes, and when that was. */
    filesBytes: bigint('files_bytes', { mode: 'number' }),
    databaseBytes: bigint('database_bytes', { mode: 'number' }),
    measuredAt: at('measured_at'),
    /** The storage notice the owner was last sent: 'warn' near the limit, 'full' at it. */
    storageTold: text('storage_told'),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.appId, t.env] })],
)

/**
 * review: waiting for someone at BMS. changes: the reviewer asked for changes. rejected, cancelled: over.
 * rolling: being put in Live now. live: it went live. failed: the rollout stopped and Live was left as it was.
 */
export const releaseStates = ['review', 'changes', 'rejected', 'cancelled', 'rolling', 'live', 'failed'] as const
export type ReleaseState = (typeof releaseStates)[number]

/** One line of Publish's checklist. A check that blocks stops the publish; a warning only informs. */
export type ReleaseCheck = { id: string; text: string; state: 'pass' | 'warn' | 'block'; fix?: string }

export type ReviewMessage = { from: 'owner' | 'reviewer'; name: string; text: string; at: string }

/** Every time an owner pressed Publish or Roll back: the version, the review if there was one, and how it ended. */
export const releases = pgTable(
  'releases',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    /** The version that was submitted. A review looks at this one, whatever is built in Test afterwards. */
    version: integer('version').notNull(),
    status: text('status', { enum: releaseStates }).notNull(),
    /** Why a person has to look first. Empty when the release went straight out. */
    reasons: jsonb('reasons').$type<string[]>().notNull().default([]),
    /** The checklist as it stood when the owner pressed Publish. */
    checks: jsonb('checks').$type<ReleaseCheck[]>().notNull().default([]),
    /** True when this is a roll back to the version before. */
    rollback: boolean('rollback').notNull().default(false),
    submittedBy: uuid('submitted_by').references(() => users.id, { onDelete: 'set null' }),
    reviewedBy: uuid('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
    /** What the reviewer wrote, and the things they want changed. */
    note: text('note'),
    items: jsonb('items').$type<string[]>().notNull().default([]),
    /** The owner's replies and the reviewer's answers, oldest first. */
    thread: jsonb('thread').$type<ReviewMessage[]>().notNull().default([]),
    /** Why the rollout stopped, in plain words. */
    error: text('error'),
    createdAt: createdAt(),
    decidedAt: at('decided_at'),
    liveAt: at('live_at'),
  },
  (t) => [index('releases_app_idx').on(t.appId, t.createdAt), index('releases_status_idx').on(t.status, t.createdAt)],
)

/** The DNS record an owner adds where they bought their domain, so that it points at their app. */
export type DnsRecord = { type: 'CNAME' | 'A'; name: string; value: string }

/**
 * A domain connected to an app, beside its own bmslab address. It serves nothing until its
 * DNS record is seen to point at the app; a domain bought here is pointed by the platform.
 */
export const domains = pgTable(
  'domains',
  {
    /** Lowercase, such as book.leratohair.co.za. A host belongs to one app at a time. */
    host: text('host').primaryKey(),
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    record: jsonb('record').$type<DnsRecord>().notNull(),
    verifiedAt: at('verified_at'),
    lastCheckedAt: at('last_checked_at'),
    /** Bought through BMS: what a year costs, in cents, and when the registration runs out. */
    bought: boolean('bought').notNull().default(false),
    priceCents: integer('price_cents'),
    expiresAt: at('expires_at'),
    /** When the owner was last told this domain needs them: its record is still missing, or it is about to run out. */
    nudgedAt: at('nudged_at'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [index('domains_app_idx').on(t.appId)],
)

/**
 * The stand-in for the outside world's DNS and domain registry, used by the fake drivers:
 * records that "exist", whether the fake registrar set them or an operator command did in
 * place of an owner. A row of type REGISTERED marks a name as taken.
 */
export const fakeDns = pgTable(
  'fake_dns',
  {
    host: text('host').notNull(),
    type: text('type').notNull(),
    value: text('value').notNull(),
  },
  (t) => [primaryKey({ columns: [t.host, t.type] })],
)

/**
 * Who may receive what a Test version sends, beside the workspace's own team: an email address
 * or a phone number (E.164). A Test message to anyone else is logged and not sent.
 */
export const testers = pgTable(
  'testers',
  {
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    contact: text('contact').notNull(),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.appId, t.contact] })],
)

/**
 * A link that lets anyone holding it open an app's Test version. There is a row only while the
 * owner has the link switched on; switching it off deletes the row, and the link stops working.
 */
export const testLinks = pgTable('test_links', {
  appId: text('app_id')
    .primaryKey()
    .references(() => apps.id, { onDelete: 'cascade' }),
  /** SHA-256 of the token in the link, for looking a visitor's token up. */
  tokenHash: text('token_hash').notNull().unique(),
  /** The token itself, encrypted, so Share can show the link again. */
  token: text('token').notNull(),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
})

/** Whether each person last looked at an app's Test or Live side. A missing row means Test. */
export const appViews = pgTable(
  'app_views',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    env: text('env', { enum: environments }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.appId] })],
)

/** Every copy of an app's data the owner asked for. The zip is kept in the platform bucket for a day. */
export const exports = pgTable(
  'exports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    env: text('env', { enum: environments }).notNull(),
    status: text('status', { enum: ['running', 'done', 'failed'] })
      .notNull()
      .default('running'),
    bytes: integer('bytes'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    finishedAt: at('finished_at'),
  },
  (t) => [index('exports_app_idx').on(t.appId, t.createdAt)],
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

/**
 * A person who told an app to stop writing to them: STOP by SMS, the unsubscribe link in an
 * email, or the app's own opt-out. A bounced or complained-about address is kept here too.
 * A text to an opted-out number is never sent; an opted-out address gets no marketing mail.
 */
export const optOuts = pgTable(
  'opt_outs',
  {
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    /** A phone number (E.164) or a lowercase email address. */
    contact: text('contact').notNull(),
    source: text('source', { enum: ['stop', 'unsubscribe', 'bounce', 'complaint', 'app'] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.appId, t.contact] })],
)

/** A person's agreement to receive an app's marketing: when they gave it and how. No marketing goes to anyone without one. */
export const consents = pgTable(
  'consents',
  {
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    contact: text('contact').notNull(),
    /** How they agreed, in the app's words, such as "Ticked the box at sign-up". */
    how: text('how').notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.appId, t.contact] })],
)

/**
 * A payment an app asked for, through the business's own provider account. It starts as
 * waiting when the payer is sent to the provider's page, and changes only when the provider's
 * own signed notification says so.
 */
export const payments = pgTable(
  'payments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    env: text('env', { enum: environments }).notNull(),
    provider: text('provider').notNull(),
    /** The app's own name for what is being paid, such as a booking's id. */
    reference: text('reference').notNull(),
    description: text('description').notNull(),
    amountCents: integer('amount_cents').notNull(),
    status: text('status', { enum: ['waiting', 'paid', 'cancelled', 'failed'] })
      .notNull()
      .default('waiting'),
    /** The provider's own id for the payment. Unique, so a notification played twice counts once. */
    providerRef: text('provider_ref').unique(),
    /** Who paid, as the provider reported it. */
    payer: text('payer'),
    createdAt: createdAt(),
    paidAt: at('paid_at'),
    /** When the app was told. Empty while it has not answered; the gateway keeps trying. */
    deliveredAt: at('delivered_at'),
    attempts: integer('attempts').notNull().default(0),
  },
  (t) => [index('payments_app_idx').on(t.appId, t.env, t.createdAt)],
)

/**
 * sent: handed to the provider. delivered, bounced, complained: what the provider reported afterwards.
 * queued: waiting its turn under the hourly email cap. failed: the provider refused it.
 * dropped: a Test message to someone who is neither on the team nor a tester. It was not sent.
 * refused: a limit stopped it (the daily limit, an opt-out, no consent, marketing hours); detail says which.
 */
export const messageStates = ['sent', 'delivered', 'bounced', 'complained', 'queued', 'failed', 'dropped', 'refused'] as const
export type MessageState = (typeof messageStates)[number]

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
    status: text('status', { enum: messageStates }).notNull(),
    /** Why it was refused or failed, in plain words. */
    detail: text('detail'),
    marketing: boolean('marketing').notNull().default(false),
    providerId: text('provider_id'),
    /** A queued email as it will be handed to the driver. Cleared once it is sent. */
    payload: jsonb('payload'),
    createdAt: createdAt(),
  },
  (t) => [
    index('message_log_app_idx').on(t.appId, t.env, t.createdAt),
    index('message_log_provider_idx').on(t.providerId),
    index('message_log_status_idx').on(t.status, t.createdAt),
  ],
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
    /** In builder credits: R0.25 of AI cost each. Owners never see them, only shares of their building limits. */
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
// Building

/**
 * One conversation with the builder about an app. Each chat is its own agent session; all of
 * an app's chats work on the same code.
 */
export const chats = pgTable(
  'chats',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    /** The agent session this chat continues. Empty until its first run has started one. */
    sessionId: uuid('session_id'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: at('updated_at').notNull().defaultNow(),
  },
  (t) => [index('chats_app_idx').on(t.appId, t.updatedAt)],
)

export const runModes = ['build', 'plan'] as const
export type RunMode = (typeof runModes)[number]

/**
 * queued: waiting for a sandbox, or for the app's other run to finish.
 * running: in a sandbox.
 * waiting: the builder asked the owner a question.
 * paused: the step is bigger than its budget, and the owner decides how to go on.
 * done, failed: finished.
 * A run that is waiting or paused holds no sandbox; the owner's answer puts it back in the queue.
 */
export const runStates = ['queued', 'running', 'waiting', 'paused', 'done', 'failed'] as const
export type RunState = (typeof runStates)[number]

/** One piece of work for the builder: a plan step, a change the owner asked for, or a question in Plan mode. */
export const runs = pgTable(
  'runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    chatId: uuid('chat_id')
      .notNull()
      .references(() => chats.id, { onDelete: 'cascade' }),
    mode: text('mode', { enum: runModes }).notNull(),
    /** The plan step this run builds. Empty for a change request or a Plan mode question. */
    stepKey: text('step_key'),
    /** What the owner asked for, or the step's title. */
    prompt: text('prompt').notNull(),
    /** An old version to bring back. Such a run needs no builder: it re-checks that version's code and saves it as a new one. */
    restores: integer('restores'),
    /** A look to give the app. Such a run needs no builder either: the theme goes into manifest.json and the code is re-checked. */
    theme: jsonb('theme').$type<Record<string, unknown>>(),
    /** The agent session this run started or carried on. */
    sessionId: uuid('session_id'),
    /** The model the request router chose for this run. Empty means the default for its mode. */
    model: text('model'),
    /** A file the owner attached, and the part of the preview they pointed at. */
    context: jsonb('context').$type<RunContext>().notNull().default({}),
    status: text('status', { enum: runStates }).notNull().default('queued'),
    /** How many sandboxes this run has had. Each gets its own name and token. */
    launches: integer('launches').notNull().default(0),
    /** SHA-256 of the token the current sandbox holds. Empty while no sandbox is running. */
    tokenHash: text('token_hash').unique(),
    /** Credits this run may use before the owner is asked. */
    budget: integer('budget').notNull(),
    /** What the model has cost so far, in millionths of a US dollar, across every sandbox. */
    costMicroUsd: integer('cost_micro_usd').notNull().default(0),
    /**
     * The same cost in millionths of a rand, each sandbox's part turned into rand at the rate of
     * the moment it reported. Build usage counts this, so a later rate never changes it.
     */
    costMicroZar: bigint('cost_micro_zar', { mode: 'number' }).notNull().default(0),
    /** True while the current sandbox was given less than the run's budget, because of a build usage limit. */
    limited: boolean('limited').notNull().default(false),
    /** Builder credits the run cost when it was charged: it finished, or the owner stopped it. Failures are never charged. */
    charged: integer('charged'),
    /** What to tell the builder when the run goes back into a sandbox. */
    resume: jsonb('resume').$type<RunResume>(),
    /** The version this run made. */
    version: integer('version'),
    /** The builder's own words when it finished: what it did, or the most likely cause of a failure. */
    summary: text('summary'),
    /** The checks of the last attempt. */
    gates: jsonb('gates').$type<{ id: number; name: string; ok: boolean; detail: string; ms: number }[]>(),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    startedAt: at('started_at'),
    /** When the current sandbox was started. */
    launchedAt: at('launched_at'),
    /** Time spent in sandboxes so far, in milliseconds. */
    workedMs: integer('worked_ms').notNull().default(0),
    finishedAt: at('finished_at'),
  },
  (t) => [index('runs_app_idx').on(t.appId, t.createdAt), index('runs_status_idx').on(t.status, t.createdAt)],
)

export type RunContext = {
  attachment?: { key: string; name: string; type: string }
  /** An element the owner picked in the preview. */
  selection?: { component: string; text: string; source: string }
}

export type RunResume =
  /** The owner answered the builder's question. */
  | { kind: 'answer'; toolUseId: string; answers: Record<string, string> }
  /** The owner chose to finish the step in full, or more simply. */
  | { kind: 'budget'; choice: 'approve' | 'simple' }

/** What a run reported while it worked, in order. The studio shows these as they arrive. */
export const runEvents = pgTable(
  'run_events',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    runId: uuid('run_id')
      .notNull()
      .references(() => runs.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    data: jsonb('data').notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index('run_events_app_idx').on(t.appId, t.id)],
)

/** A question the builder asked mid-build. The run waits, without a sandbox, until it is answered. */
export const questions = pgTable(
  'questions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    runId: uuid('run_id')
      .notNull()
      .references(() => runs.id, { onDelete: 'cascade' }),
    /** The agent's own id for the call, needed to hand the answer back. */
    toolUseId: text('tool_use_id').notNull(),
    /** What was asked: one to four questions, each with choices. */
    asked: jsonb('asked').$type<AskedQuestion[]>().notNull(),
    /** Question text to the answer given. */
    answers: jsonb('answers').$type<Record<string, string>>(),
    createdAt: createdAt(),
    answeredAt: at('answered_at'),
  },
  (t) => [index('questions_run_idx').on(t.runId)],
)

export type AskedQuestion = {
  question: string
  header?: string
  options: { label: string; description?: string }[]
  multiSelect?: boolean
}

/**
 * Agent session transcripts, one row per entry. A session's files live on the sandbox that ran
 * it, so they are mirrored here and a later sandbox can carry the conversation on.
 */
export const agentSessions = pgTable(
  'agent_sessions',
  {
    seq: integer('seq').primaryKey().generatedAlwaysAsIdentity(),
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    sessionId: uuid('session_id').notNull(),
    /** Empty for the main transcript; a path for a subagent's. */
    subpath: text('subpath').notNull().default(''),
    /** The entry's own id, where it has one. A batch sent twice is stored once. */
    uuid: text('uuid'),
    entry: jsonb('entry').notNull(),
  },
  (t) => [
    index('agent_sessions_session_idx').on(t.sessionId, t.subpath, t.seq),
    uniqueIndex('agent_sessions_entry_idx').on(t.sessionId, t.subpath, t.uuid),
  ],
)

/** What a chat shows, oldest first: what the owner said and what the builder did about it. */
export const chatMessages = pgTable(
  'chat_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    chatId: uuid('chat_id')
      .notNull()
      .references(() => chats.id, { onDelete: 'cascade' }),
    runId: uuid('run_id').references(() => runs.id, { onDelete: 'set null' }),
    role: text('role', { enum: ['user', 'assistant'] }).notNull(),
    /**
     * text: something said. version: a version was saved. question: the builder asked.
     * failed: a step did not pass its checks. overrun: a step is bigger than planned.
     */
    kind: text('kind', { enum: ['text', 'version', 'question', 'failed', 'overrun'] }).notNull(),
    text: text('text').notNull().default(''),
    data: jsonb('data').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index('chat_messages_chat_idx').on(t.chatId, t.createdAt)],
)

/**
 * Every passing run becomes a version: a commit in the app's repo and a bundle that never changes.
 * Undo and restore make a new version from an old one, so nothing is ever lost.
 */
export const versions = pgTable(
  'versions',
  {
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    n: integer('n').notNull(),
    label: text('label').notNull(),
    /** Who made it: the builder, or the owner by undoing or restoring. */
    madeBy: text('made_by', { enum: ['builder', 'owner'] }).notNull(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    runId: uuid('run_id').references(() => runs.id, { onDelete: 'set null' }),
    /** The version whose code this one brings back, for an undo or a restore. */
    restores: integer('restores'),
    /** Checks passed. */
    checks: integer('checks').notNull(),
    /** The commit in the app's repo. */
    commit: text('commit').notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.appId, t.n] })],
)

// ---------------------------------------------------------------------------------------
// Money

/**
 * How a workspace pays BMS: the saved card, as PayFast's token for it, and where its
 * monthly plan stands. There is a row once the workspace has paid for something.
 */
export const billing = pgTable('billing', {
  workspaceId: uuid('workspace_id')
    .primaryKey()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  /** PayFast's token for the saved card, encrypted. BMS never sees the card's number. */
  cardToken: text('card_token'),
  /** When a monthly charge first failed. Building pauses a week later, until a charge goes through. */
  failedAt: at('failed_at'),
  /** When the owner was last reminded about that failed charge. */
  remindedAt: at('reminded_at'),
  /** The usage notices sent in the current month, so each goes once: such as 'building', 'sms-80', 'email-100'. */
  notices: jsonb('notices').$type<{ month: string; sent: string[] }>(),
  updatedAt: at('updated_at').notNull().defaultNow(),
})

/** plan: the plan for a month or a year. apps: extra Online apps. topup: messages. domain: a web address. */
export const invoiceKinds = ['plan', 'apps', 'topup', 'domain'] as const

/**
 * Everything a workspace was asked to pay BMS for. It is made before the card is charged
 * and marked paid only when PayFast says the money moved; what was bought follows from that.
 */
export const invoices = pgTable(
  'invoices',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** The number printed on the invoice. */
    number: integer('number').notNull().generatedAlwaysAsIdentity({ startWith: 1001 }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: invoiceKinds }).notNull(),
    description: text('description').notNull(),
    amountCents: integer('amount_cents').notNull(),
    /** The day (YYYY-MM-DD) a plan or extra-apps invoice starts, so each is invoiced once. */
    period: text('period'),
    /** What a plan or extra-apps invoice pays up to, and a plan invoice's cycle. */
    until: at('until'),
    cycle: text('cycle', { enum: cycles }),
    /** The texts and emails a top-up adds once it is paid. */
    sms: integer('sms'),
    emails: integer('emails'),
    /** The domain a domain invoice pays for, and the app it belongs to. */
    domain: text('domain'),
    appId: text('app_id'),
    status: text('status', { enum: ['pending', 'paid', 'failed'] })
      .notNull()
      .default('pending'),
    /** PayFast's own id for the payment. */
    providerRef: text('provider_ref'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    paidAt: at('paid_at'),
  },
  (t) => [
    index('invoices_workspace_idx').on(t.workspaceId, t.createdAt),
    // One plan invoice per workspace per month, however often the charge job runs.
    uniqueIndex('invoices_plan_idx')
      .on(t.workspaceId, t.period)
      .where(sql`${t.kind} = 'plan'`),
  ],
)

/**
 * Messages bought on top of the monthly allowance. They are used only once the allowance is
 * gone, oldest first, and lapse twelve months after they were bought.
 */
export const messageTopUps = pgTable(
  'message_top_ups',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    channel: text('channel', { enum: ['email', 'sms'] }).notNull(),
    amount: integer('amount').notNull(),
    used: integer('used').notNull().default(0),
    invoiceId: uuid('invoice_id').references(() => invoices.id, { onDelete: 'set null' }),
    expiresAt: at('expires_at').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('message_top_ups_workspace_idx').on(t.workspaceId, t.channel, t.expiresAt), uniqueIndex('message_top_ups_invoice_idx').on(t.invoiceId)],
)

/** Extra building the BMS team gave a workspace for one month, in rand cents of AI cost. */
export const buildingGrants = pgTable(
  'building_grants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    amountCents: integer('amount_cents').notNull(),
    /** The start of the month it is for. */
    monthStart: at('month_start').notNull(),
    reason: text('reason').notNull(),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [index('building_grants_workspace_idx').on(t.workspaceId, t.monthStart)],
)

// ---------------------------------------------------------------------------------------
// Trust

export const flagSources = ['brief', 'publish', 'sending', 'report'] as const
export const severities = ['high', 'medium', 'low'] as const
export type Severity = (typeof severities)[number]

/**
 * Something a Safety check found, or a member of the public reported. An open flag on an app
 * blocks its plan and sends its next publish to review; an open high-severity flag also stops
 * the whole workspace building and publishing, until a person at BMS has looked.
 */
export const safetyFlags = pgTable(
  'safety_flags',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Empty for a report about an address no app answers. */
    workspaceId: uuid('workspace_id').references(() => workspaces.id, { onDelete: 'cascade' }),
    appId: text('app_id').references(() => apps.id, { onDelete: 'cascade' }),
    source: text('source', { enum: flagSources }).notNull(),
    severity: text('severity', { enum: severities }).notNull().default('medium'),
    rule: text('rule').notNull(),
    /** Shown to the owner. */
    reason: text('reason').notNull(),
    /** The words that set it off, or what the person who reported it wrote. */
    evidence: text('evidence').notNull(),
    /** What the system already did about it. */
    done: text('done').notNull().default(''),
    /** dismissed: a person looked and it was fine. upheld: the app was taken offline over it. */
    status: text('status', { enum: ['open', 'dismissed', 'upheld'] })
      .notNull()
      .default('open'),
    /** When the owner was asked for proof, such as a licence number. */
    askedAt: at('asked_at'),
    /** When the owner was told about something the system did by itself, such as stopping their app's sending. */
    ownerToldAt: at('owner_told_at'),
    createdAt: createdAt(),
    resolvedAt: at('resolved_at'),
    resolvedBy: uuid('resolved_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [index('safety_flags_app_idx').on(t.appId, t.status), index('safety_flags_status_idx').on(t.status, t.createdAt)],
)

export const auditActors = ['team', 'client', 'system'] as const
export type AuditActor = (typeof auditActors)[number]

/**
 * Every action by the BMS team, by clients and by the system itself. Rows are only ever
 * added: a trigger in the database refuses a change or a delete, whoever asks.
 */
export const auditLog = pgTable(
  'audit_log',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    at: at('at').notNull().defaultNow(),
    actor: text('actor', { enum: auditActors }).notNull(),
    /** The person's name, or "System". Kept as text so the row still reads after the account is gone. */
    who: text('who').notNull(),
    /** What they were acting as: "BMS team", "Client owner", or the part of the system. */
    role: text('role').notNull(),
    /** One plain sentence. */
    action: text('action').notNull(),
    /** Where it came from: the person's IP address, or the service that did it. */
    origin: text('origin').notNull().default(''),
    userId: uuid('user_id'),
    workspaceId: uuid('workspace_id'),
    appId: text('app_id'),
  },
  (t) => [index('audit_log_at_idx').on(t.at)],
)

/**
 * A request from one of an app's own users, under POPIA: a copy of what the app holds about
 * them, or its deletion. It waits for the app's owner, who approves or declines it.
 */
export const dataRequests = pgTable(
  'data_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    env: text('env', { enum: environments }).notNull(),
    kind: text('kind', { enum: ['copy', 'delete'] }).notNull(),
    /** The person, as the app knows them: their id in its auth_users table, and how to reach them. */
    personId: text('person_id').notNull(),
    name: text('name'),
    contact: text('contact').notNull(),
    /** open: waiting for the owner. done: carried out. declined: the owner said no. failed: it could not be carried out; detail says why. */
    status: text('status', { enum: ['open', 'done', 'declined', 'failed'] })
      .notNull()
      .default('open'),
    detail: text('detail'),
    /** When the app's owners were told the request is waiting for them. */
    ownerToldAt: at('owner_told_at'),
    createdAt: createdAt(),
    decidedAt: at('decided_at'),
    decidedBy: uuid('decided_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [index('data_requests_app_idx').on(t.appId, t.createdAt)],
)

/** Every time someone in the studio looked at an app's Live data: who, and which part of it. */
export const liveReadLog = pgTable(
  'live_read_log',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    appId: text('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    /** The dashboard section, such as data, users or files. */
    section: text('section').notNull(),
    /** What was read within it: a table, a file, an export. */
    target: text('target').notNull().default(''),
    createdAt: createdAt(),
  },
  (t) => [index('live_read_log_app_idx').on(t.appId, t.createdAt)],
)
