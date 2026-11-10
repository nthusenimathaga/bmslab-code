import { randomBytes } from 'node:crypto'
import pg from 'pg'

/**
 * Temporary databases on the scratch Postgres. The gates never touch an app's real
 * Test database: they rebuild its schema here and check the change against that.
 */

async function admin<T>(url: string, fn: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: url })
  await client.connect()
  try {
    return await fn(client)
  } finally {
    await client.end()
  }
}

export function withDatabase(url: string, database: string): string {
  const next = new URL(url)
  next.pathname = `/${database}`
  return next.toString()
}

/** Create an empty database and return its connection string. */
export async function createScratchDb(scratchUrl: string): Promise<string> {
  const name = `gates_${randomBytes(6).toString('hex')}`
  await admin(scratchUrl, (c) => c.query(`CREATE DATABASE ${name}`))
  return withDatabase(scratchUrl, name)
}

export async function dropScratchDb(scratchUrl: string, dbUrl: string) {
  const name = new URL(dbUrl).pathname.slice(1)
  await admin(scratchUrl, (c) => c.query(`DROP DATABASE IF EXISTS ${pg.escapeIdentifier(name)} WITH (FORCE)`))
}

/** Run SQL (one statement or many) against a database. */
export async function runSql(dbUrl: string, sqlText: string) {
  await admin(dbUrl, (c) => c.query(sqlText))
}

export async function query<T extends pg.QueryResultRow>(dbUrl: string, sqlText: string): Promise<pg.QueryResult<T>> {
  return admin(dbUrl, (c) => c.query<T>(sqlText))
}
