import { boolean, index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'

/**
 * The sign-in tables. They live in the app's own database and belong to the SDK:
 * an app's schema re-exports them and never changes them.
 */

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow()

/** Everyone who can sign in to the app: customers, staff and the owner. */
export const authUsers = pgTable('auth_users', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** E.164, for people who sign in with a code sent by SMS. */
  phone: text('phone').unique(),
  /** Lowercase, for people who sign in with email and password. */
  email: text('email').unique(),
  passwordHash: text('password_hash'),
  name: text('name'),
  role: text('role').notNull().default('customer'),
  blocked: boolean('blocked').notNull().default(false),
  createdAt: createdAt(),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
})

/** One-time codes: sign-in codes sent by SMS and password-reset codes sent by email. */
export const authCodes = pgTable(
  'auth_codes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** The phone number or email address the code was sent to. */
    destination: text('destination').notNull(),
    purpose: text('purpose', { enum: ['sign_in', 'reset'] }).notNull(),
    codeHash: text('code_hash').notNull(),
    attempts: integer('attempts').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('auth_codes_destination_idx').on(t.destination, t.purpose)],
)

export const authSessions = pgTable(
  'auth_sessions',
  {
    /** SHA-256 of the session token. The token itself exists only in the person's cookie. */
    id: text('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => authUsers.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('auth_sessions_user_idx').on(t.userId)],
)
