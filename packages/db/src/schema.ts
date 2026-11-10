import { pgTable, text, timestamp } from 'drizzle-orm/pg-core'

/** Small facts about this installation, such as when it was first set up. */
export const platformMeta = pgTable('platform_meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})
