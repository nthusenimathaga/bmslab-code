import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import pg from 'pg'

/** Apply pending migrations. Needs a direct Postgres connection, not PgBouncer. */
export async function runMigrations(directUrl: string, migrationsFolder: string) {
  const pool = new pg.Pool({ connectionString: directUrl, max: 1 })
  try {
    await migrate(drizzle(pool), { migrationsFolder })
  } finally {
    await pool.end()
  }
}
