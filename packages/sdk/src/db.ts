import { drizzle } from 'drizzle-orm/node-postgres'
import pg from 'pg'
import { setting } from './env'

/**
 * The client for the app's own database.
 *
 * Connections go through PgBouncer in transaction mode: one transaction may run on a different
 * server connection from the last. So nothing here relies on session state, and app code must not
 * either: no SET, no LISTEN, no advisory locks, no SQL-level PREPARE. Transactions work as usual.
 */
export function createDb<TSchema extends Record<string, unknown>>(schema: TSchema) {
  const pool = new pg.Pool({ connectionString: setting('DATABASE_URL'), max: 5, idleTimeoutMillis: 30_000 })
  return drizzle(pool, { schema })
}
