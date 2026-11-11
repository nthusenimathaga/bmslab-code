import { bigint, boolean, index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'

/**
 * The sign-in tables. They live in the app's own database and belong to the SDK:
 * an app's schema re-exports them and never changes them. Better Auth reads and writes
 * them, so the fields are the ones it documents, under its names.
 */

const id = () => uuid('id').primaryKey().defaultRandom()
const at = (name: string) => timestamp(name, { withTimezone: true })
const createdAt = () => at('created_at').notNull().defaultNow()
const updatedAt = () => at('updated_at').notNull().defaultNow()

/** Everyone who can sign in to the app: customers, staff and the owner. */
export const authUsers = pgTable('auth_users', {
  id: id(),
  /** Empty until the person gives it, for people who signed in with a code sent by SMS. */
  name: text('name').notNull(),
  /** Lowercase. Someone who signed in by SMS has a placeholder here, which the SDK hides. */
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  /** E.164, for people who sign in with a code sent by SMS. */
  phoneNumber: text('phone_number').unique(),
  phoneNumberVerified: boolean('phone_number_verified'),
  role: text('role').notNull().default('customer'),
  /** A blocked person is signed out and cannot sign in again until they are unblocked. */
  blocked: boolean('blocked').notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

export const authSessions = pgTable(
  'auth_sessions',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => authUsers.id, { onDelete: 'cascade' }),
    token: text('token').notNull().unique(),
    expiresAt: at('expires_at').notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('auth_sessions_user_idx').on(t.userId)],
)

/** One row for each way a person signs in: a password, Google or Facebook. */
export const authAccounts = pgTable(
  'auth_accounts',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => authUsers.id, { onDelete: 'cascade' }),
    /** "credential" for a password, otherwise the provider's name. */
    providerId: text('provider_id').notNull(),
    accountId: text('account_id').notNull(),
    /** The password's hash. The password itself is never kept. */
    password: text('password'),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: at('access_token_expires_at'),
    refreshTokenExpiresAt: at('refresh_token_expires_at'),
    scope: text('scope'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('auth_accounts_user_idx').on(t.userId)],
)

/** One-time codes and links: sign-in codes sent by SMS, email verification and password reset. */
export const authVerifications = pgTable(
  'auth_verifications',
  {
    id: id(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: at('expires_at').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('auth_verifications_identifier_idx').on(t.identifier)],
)

/** How often each address has called each sign-in route. Kept here so every pod counts together. */
export const authRateLimits = pgTable('auth_rate_limits', {
  id: id(),
  key: text('key').notNull().unique(),
  count: integer('count').notNull(),
  lastRequest: bigint('last_request', { mode: 'number' }).notNull(),
})
