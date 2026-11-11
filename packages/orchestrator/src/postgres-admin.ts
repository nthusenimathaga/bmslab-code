import pg from 'pg'

const { escapeIdentifier, escapeLiteral } = pg

async function withClient<T>(connectionString: string, fn: (c: pg.Client) => Promise<T>) {
  const client = new pg.Client({ connectionString })
  await client.connect()
  try {
    return await fn(client)
  } finally {
    await client.end()
  }
}

/** Point a connection string at another database on the same server. */
function withDatabase(connectionString: string, database: string) {
  const url = new URL(connectionString)
  url.pathname = `/${database}`
  return url.toString()
}

/** Create a login role, or reset its password if it already exists. */
async function ensureRole(client: pg.Client, name: string, password: string, options = '') {
  const exists = await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [name])
  const verb = exists.rowCount ? 'ALTER' : 'CREATE'
  await client.query(
    `${verb} ROLE ${escapeIdentifier(name)} LOGIN PASSWORD ${escapeLiteral(password)} ${options}`,
  )
}

/**
 * Let PgBouncer look up any role's password hash, so new tenant roles work without
 * touching PgBouncer's configuration. The lookup function is the only thing its role can run.
 */
export async function ensurePgBouncerAuth(adminUrl: string, auth: { user: string; password: string }) {
  await withClient(withDatabase(adminUrl, 'postgres'), async (c) => {
    await ensureRole(c, auth.user, auth.password)
    await c.query('CREATE SCHEMA IF NOT EXISTS pgbouncer')
    await c.query(`
      CREATE OR REPLACE FUNCTION pgbouncer.user_lookup(IN i_username text, OUT uname text, OUT phash text)
      RETURNS record AS $$
        SELECT usename, passwd FROM pg_catalog.pg_shadow WHERE usename = i_username
      $$ LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog`)
    await c.query('REVOKE ALL ON FUNCTION pgbouncer.user_lookup(text) FROM PUBLIC')
    await c.query(`GRANT USAGE ON SCHEMA pgbouncer TO ${escapeIdentifier(auth.user)}`)
    await c.query(`GRANT EXECUTE ON FUNCTION pgbouncer.user_lookup(text) TO ${escapeIdentifier(auth.user)}`)
  })
}

/** Create a database owned by one role that nobody else can connect to. */
export async function ensureDatabase(
  adminUrl: string,
  target: { database: string; owner: string; password: string },
) {
  await withClient(withDatabase(adminUrl, 'postgres'), async (c) => {
    await ensureRole(c, target.owner, target.password)
    const exists = await c.query('SELECT 1 FROM pg_database WHERE datname = $1', [target.database])
    if (!exists.rowCount) {
      await c.query(
        `CREATE DATABASE ${escapeIdentifier(target.database)} OWNER ${escapeIdentifier(target.owner)}`,
      )
    }
    await c.query(`REVOKE CONNECT ON DATABASE ${escapeIdentifier(target.database)} FROM PUBLIC`)
  })
}

export type AppRole = { user: string; password: string }

export type AppDatabase = {
  database: string
  /** The app's own role: reads and writes rows, cannot change the schema. */
  readWrite: AppRole
  /** SELECT only. Used by Plan mode in Test and by the studio in Live. */
  readOnly: AppRole
}

/**
 * Create one environment's database and its two roles. Safe to repeat.
 *
 * The database belongs to the admin role, which is also the only one that changes its schema.
 * Tables created later pick up the grants below, so migrations need no grant statements.
 */
export async function ensureAppDatabase(adminUrl: string, spec: AppDatabase) {
  const db = escapeIdentifier(spec.database)
  const rw = escapeIdentifier(spec.readWrite.user)
  const ro = escapeIdentifier(spec.readOnly.user)

  await withClient(withDatabase(adminUrl, 'postgres'), async (c) => {
    await ensureRole(c, spec.readWrite.user, spec.readWrite.password, 'CONNECTION LIMIT 10')
    await ensureRole(c, spec.readOnly.user, spec.readOnly.password, 'CONNECTION LIMIT 3')
    await c.query(`ALTER ROLE ${rw} SET statement_timeout = '15s'`)
    await c.query(`ALTER ROLE ${ro} SET statement_timeout = '5s'`)
    await c.query(`ALTER ROLE ${ro} SET default_transaction_read_only = on`)
    const exists = await c.query('SELECT 1 FROM pg_database WHERE datname = $1', [spec.database])
    if (!exists.rowCount) await c.query(`CREATE DATABASE ${db}`)
    await c.query(`REVOKE ALL ON DATABASE ${db} FROM PUBLIC`)
    await c.query(`GRANT CONNECT ON DATABASE ${db} TO ${rw}, ${ro}`)
  })

  await withClient(withDatabase(adminUrl, spec.database), async (c) => {
    await c.query('REVOKE ALL ON SCHEMA public FROM PUBLIC')
    await c.query(`GRANT USAGE ON SCHEMA public TO ${rw}, ${ro}`)
    for (const scope of ['ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT', 'GRANT']) {
      const tables = scope === 'GRANT' ? 'ALL TABLES IN SCHEMA public' : 'TABLES'
      const sequences = scope === 'GRANT' ? 'ALL SEQUENCES IN SCHEMA public' : 'SEQUENCES'
      await c.query(`${scope} SELECT, INSERT, UPDATE, DELETE ON ${tables} TO ${rw}`)
      await c.query(`${scope} USAGE, SELECT ON ${sequences} TO ${rw}`)
      await c.query(`${scope} SELECT ON ${tables} TO ${ro}`)
    }
  })
}

/** Drop a database and the roles made for it. Open connections are closed. */
export async function dropAppDatabase(adminUrl: string, spec: { database: string; roles: string[] }) {
  await withClient(withDatabase(adminUrl, 'postgres'), async (c) => {
    await c.query(`DROP DATABASE IF EXISTS ${escapeIdentifier(spec.database)} WITH (FORCE)`)
    for (const role of spec.roles) await c.query(`DROP ROLE IF EXISTS ${escapeIdentifier(role)}`)
  })
}

export type MigrationStatement = { ddl: string; timeoutMs: number; lockTimeoutMs: number }

/**
 * Run a planned migration, one statement at a time (some, like building an index
 * concurrently, cannot run inside a transaction). Each statement gets its own time limits,
 * so a blocked one fails fast instead of holding up the app.
 */
export async function applyMigration(adminUrl: string, database: string, statements: MigrationStatement[]) {
  await withClient(withDatabase(adminUrl, database), async (c) => {
    for (const statement of statements) {
      await c.query(`SET SESSION statement_timeout = ${Math.floor(statement.timeoutMs)}`)
      await c.query(`SET SESSION lock_timeout = ${Math.floor(statement.lockTimeoutMs)}`)
      await c.query(statement.ddl)
    }
  })
}

/** An empty database with no roles of its own, for trying a migration out. Replaces one left behind. */
export async function createEmptyDatabase(adminUrl: string, database: string) {
  await withClient(withDatabase(adminUrl, 'postgres'), async (c) => {
    await c.query(`DROP DATABASE IF EXISTS ${escapeIdentifier(database)} WITH (FORCE)`)
    await c.query(`CREATE DATABASE ${escapeIdentifier(database)}`)
  })
}

/**
 * Try a migration against a database's real rows without keeping it: every statement runs in
 * one transaction that is rolled back. An index is built the ordinary way here, because one
 * built CONCURRENTLY cannot run in a transaction. Gives back the error of the statement that
 * failed, or null when all of them would go through.
 */
export async function tryMigration(adminUrl: string, database: string, statements: MigrationStatement[]) {
  return withClient(withDatabase(adminUrl, database), async (c) => {
    await c.query('BEGIN')
    try {
      // Locks are held until the rollback, so give up quickly rather than hold up the app.
      await c.query(`SET LOCAL lock_timeout = '3s'`)
      await c.query(`SET LOCAL statement_timeout = '20s'`)
      for (const statement of statements) await c.query(statement.ddl.replace(/\bCONCURRENTLY\b/i, ''))
      return null
    } catch (err) {
      return err as Error & { code?: string; table?: string; detail?: string; constraint?: string }
    } finally {
      await c.query('ROLLBACK')
    }
  })
}
