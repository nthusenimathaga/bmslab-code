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
