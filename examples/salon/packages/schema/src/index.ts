// The salon's database schema. The platform works out and checks every migration from this file.
import { authUsers } from '@bmslab/sdk/schema'
import { sql } from 'drizzle-orm'
import { boolean, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'

// Sign-in tables, owned by the SDK.
export * from '@bmslab/sdk/schema'

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow()

/** What the salon offers. Reference data: it may be copied to Live at publish. */
export const services = pgTable('services', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull().unique(),
  description: text('description'),
  minutes: integer('minutes').notNull(),
  /** Price in cents, VAT included. */
  priceCents: integer('price_cents').notNull(),
  active: boolean('active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: createdAt(),
})

export const stylists = pgTable('stylists', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull().unique(),
  active: boolean('active').notNull().default(true),
  createdAt: createdAt(),
})

export const bookingStatuses = ['booked', 'cancelled', 'completed', 'no_show'] as const

export const bookings = pgTable(
  'bookings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => authUsers.id),
    serviceId: uuid('service_id')
      .notNull()
      .references(() => services.id),
    stylistId: uuid('stylist_id')
      .notNull()
      .references(() => stylists.id),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    status: text('status', { enum: bookingStatuses }).notNull().default('booked'),
    /** The price when the booking was made, so later price changes leave it alone. */
    priceCents: integer('price_cents').notNull(),
    /** The deposit asked for when the booking was made, in cents. */
    depositCents: integer('deposit_cents').notNull().default(0),
    /** When the payment provider confirmed the deposit. Empty until then. */
    depositPaidAt: timestamp('deposit_paid_at', { withTimezone: true }),
    note: text('note'),
    createdAt: createdAt(),
  },
  (t) => [
    index('bookings_customer_idx').on(t.customerId),
    index('bookings_starts_idx').on(t.startsAt),
    // The database itself refuses two live bookings for one stylist at one time.
    uniqueIndex('bookings_slot_unique')
      .on(t.stylistId, t.startsAt)
      .where(sql`${t.status} = 'booked'`),
  ],
)
