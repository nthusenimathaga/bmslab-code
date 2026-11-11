import { randomUUID } from 'node:crypto'
import type { AppUser, AppUsers, DataColumn, DataRows, DataTables, RowValues } from '@bms/shared/dashboard'
import { maskPhone } from '@bms/shared/dashboard'
import pg from 'pg'
import { refuse } from '../../core/http'

/**
 * An app's own database, as the dashboard reads it: its tables and rows, and the people who
 * sign in to it. Every call opens one connection as the role it is given and closes it again.
 * In Live that role can only SELECT, so a change is refused by Postgres, not by this code.
 */

const { escapeIdentifier } = pg
const PAGE = 50
/** People who signed in by SMS have a placeholder address, which the SDK hides too. */
const NO_EMAIL = '@phone.invalid'

type Row = Record<string, unknown>
type Cell = string | number | boolean | null

/** Turn what Postgres refused into something the owner can act on. */
function explain(err: unknown): never {
  const { code = '', column, detail, message } = err as { code?: string; column?: string; detail?: string; message?: string }
  if (code === '42501' || code === '25006') throw refuse(403, 'view_only', 'Live is view only. Switch to Test to make changes.')
  if (code === '23502') throw refuse(400, 'invalid', `“${column}” needs a value.`)
  if (code === '23505') throw refuse(400, 'invalid', `Another row already has that value. ${detail ?? ''}`.trim())
  if (code === '23503') throw refuse(400, 'invalid', `That points at a row that does not exist, or one that other rows still use. ${detail ?? ''}`.trim())
  if (code.startsWith('23') || code.startsWith('22')) throw refuse(400, 'invalid', `That value is not allowed: ${message}`)
  throw err
}

export async function withDatabase<T>(url: string, work: (db: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: url })
  await client.connect()
  try {
    return await work(client).catch(explain)
  } finally {
    await client.end()
  }
}

const cell = (value: unknown): Cell => {
  if (value === null || value === undefined) return null
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'object') return JSON.stringify(value)
  if (typeof value === 'bigint') return value.toString()
  return value as Cell
}

/** A table of the app's own, as Postgres names it. The sign-in tables belong to Users, not Data. */
async function tableOf(db: pg.Client, name: string) {
  const found = await db.query<{ oid: number }>(
    `select c.oid from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and c.relname = $1 and c.relname not like 'auth\\_%'`,
    [name],
  )
  if (!found.rows[0]) throw refuse(404, 'not_found', 'We can’t find that table.')
  const columns = await db.query<{ name: string; type: string; notnull: boolean; fills: boolean }>(
    `select a.attname as name, format_type(a.atttypid, a.atttypmod) as type, a.attnotnull as notnull,
            (d.adbin is not null or a.attidentity <> '' or a.attgenerated <> '') as fills
     from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
     where a.attrelid = $1 and a.attnum > 0 and not a.attisdropped order by a.attnum`,
    [found.rows[0].oid],
  )
  const keys = await db.query<{ name: string }>(
    `select a.attname as name from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
     where i.indrelid = $1 and i.indisprimary`,
    [found.rows[0].oid],
  )
  return { sql: escapeIdentifier(name), columns: columns.rows, key: keys.rows.length === 1 ? keys.rows[0]!.name : null }
}

export async function listTables(db: pg.Client): Promise<DataTables> {
  const found = await db.query<{ name: string }>(
    `select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and c.relname not like 'auth\\_%' order by 1`,
  )
  const tables = []
  for (const { name } of found.rows) {
    const count = await db.query<{ n: number }>(`select count(*)::int as n from ${escapeIdentifier(name)}`)
    tables.push({ name, rows: count.rows[0]!.n })
  }
  return { tables }
}

export async function readRows(db: pg.Client, name: string, search: string, offset: number): Promise<DataRows> {
  const table = await tableOf(db, name)
  const newest = table.columns.some((c) => c.name === 'created_at') ? 'created_at desc' : table.key ? escapeIdentifier(table.key) : '1'
  const where = `where ($1 = '' or t::text ilike '%' || $1 || '%')`
  const rows = await db.query<Row>(`select * from ${table.sql} t ${where} order by ${newest} limit ${PAGE} offset $2`, [search, offset])
  const total = await db.query<{ n: number }>(`select count(*)::int as n from ${table.sql} t ${where}`, [search])
  return {
    columns: table.columns.map((c): DataColumn => ({ name: c.name, type: c.type, required: c.notnull && !c.fills })),
    key: table.key,
    rows: rows.rows.map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, cell(v)]))),
    total: total.rows[0]!.n,
  }
}

/** Add a row. A box left empty is left to the column's default. */
export async function addRow(db: pg.Client, name: string, values: RowValues) {
  const table = await tableOf(db, name)
  const given = table.columns.filter((c) => (values[c.name] ?? '') !== '')
  if (!given.length) return void (await db.query(`insert into ${table.sql} default values`))
  await db.query(
    `insert into ${table.sql} (${given.map((c) => escapeIdentifier(c.name)).join(', ')}) values (${given.map((c, i) => `$${i + 1}::${c.type}`).join(', ')})`,
    given.map((c) => values[c.name]),
  )
}

/** Change a row. A box left empty clears the column. */
export async function changeRow(db: pg.Client, name: string, id: string, values: RowValues) {
  const table = await tableOf(db, name)
  const key = table.columns.find((c) => c.name === table.key)
  if (!key) throw refuse(409, 'no_key', 'Rows of this table cannot be told apart, so they cannot be edited here.')
  const given = table.columns.filter((c) => c.name !== key.name && values[c.name] !== undefined)
  if (!given.length) return
  const changed = await db.query(
    `update ${table.sql} set ${given.map((c, i) => `${escapeIdentifier(c.name)} = $${i + 1}::${c.type}`).join(', ')}
     where ${escapeIdentifier(key.name)} = $${given.length + 1}::${key.type}`,
    [...given.map((c) => (values[c.name] === '' ? null : values[c.name])), id],
  )
  if (!changed.rowCount) throw refuse(404, 'not_found', 'We can’t find that row.')
}

const csvCell = (value: Cell) => {
  const text = value === null ? '' : String(value)
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

/** A whole table as CSV, with a header line. */
export async function tableCsv(db: pg.Client, name: string, allowAuth = false): Promise<string> {
  const sql = allowAuth ? escapeIdentifier(name) : (await tableOf(db, name)).sql
  const result = await db.query<Row>(`select * from ${sql}`)
  const header = result.fields.map((f) => f.name)
  return [header, ...result.rows.map((row) => header.map((h) => cell(row[h])))].map((line) => line.map(csvCell).join(',')).join('\n') + '\n'
}

/** The one value a figure's query gives. */
export async function figure(db: pg.Client, sql: string): Promise<number | null> {
  const result = await db.query({ text: sql, rowMode: 'array' }).catch(() => null)
  const value = Number(result?.rows[0]?.[0])
  return result?.rows.length && Number.isFinite(value) ? value : null
}

/** A daily series: each row a day and a number. */
export async function series(db: pg.Client, sql: string): Promise<{ day: string; value: number }[]> {
  const result = await db.query<unknown[]>({ text: sql, rowMode: 'array' }).catch(() => null)
  return (result?.rows ?? []).flatMap(([day, value]) => {
    const date = day instanceof Date ? day : new Date(String(day))
    // A date column comes back as local midnight, so its day is read in local time.
    const iso = Number.isNaN(date.getTime()) ? null : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    return iso && Number.isFinite(Number(value)) ? [{ day: iso, value: Number(value) }] : []
  })
}

const noSuchTable = (err: unknown) => (err as { code?: string }).code === '42P01'

/** The people who sign in to the app. Apps built before blocking existed have nobody blocked. */
export async function listUsers(db: pg.Client, role: string, search: string): Promise<AppUsers> {
  const users = await db
    .query<{ id: string; name: string; email: string; phone_number: string | null; role: string; blocked: boolean; last_seen: Date | null }>(
      `select u.id, u.name, u.email, u.phone_number, u.role, coalesce((to_jsonb(u)->>'blocked')::boolean, false) as blocked,
              (select max(s.updated_at) from auth_sessions s where s.user_id = u.id) as last_seen
       from auth_users u
       where ($1 = '' or u.role = $1)
         and ($2 = '' or u.name ilike '%' || $2 || '%' or u.email ilike '%' || $2 || '%' or u.phone_number ilike '%' || $2 || '%')
       order by last_seen desc nulls last, u.created_at desc limit 200`,
      [role, search],
    )
    .catch((err: unknown) => {
      if (noSuchTable(err)) return { rows: [] }
      throw err
    })
  const roles = await db.query<{ role: string; count: number }>(`select role, count(*)::int as count from auth_users group by role order by count desc, role`).catch((err: unknown) => {
    if (noSuchTable(err)) return { rows: [] }
    throw err
  })
  return {
    roles: roles.rows,
    total: roles.rows.reduce((sum, r) => sum + r.count, 0),
    users: users.rows.map(
      (u): AppUser => ({
        id: u.id,
        name: u.name,
        contact: u.email.endsWith(NO_EMAIL) ? (u.phone_number ? maskPhone(u.phone_number) : '') : u.email,
        role: u.role,
        lastSeen: u.last_seen?.toISOString() ?? null,
        blocked: u.blocked,
      }),
    ),
  }
}

/**
 * Add a person to the app before they have signed in, with the role they will have when they
 * do. Someone invited by phone number has a placeholder for an email address, as the app's own
 * sign-in gives anyone who signs in by SMS.
 */
export async function inviteUser(db: pg.Client, person: { name: string; email: string | null; phone: string | null; role: string }) {
  await db
    .query('insert into auth_users (name, email, phone_number, phone_number_verified, role) values ($1, $2, $3, $4, $5)', [
      person.name,
      person.email ?? `${randomUUID()}${NO_EMAIL}`,
      person.phone,
      person.phone ? false : null,
      person.role,
    ])
    .catch((err: unknown) => {
      if ((err as { code?: string }).code === '23505') throw refuse(409, 'exists', 'Someone with that phone number or email address is already on the list.')
      if (noSuchTable(err)) throw refuse(409, 'no_sign_in', 'This app has no sign-in yet.')
      throw err
    })
}

/** Change a person's role, or block them. Blocking also signs them out everywhere. */
export async function changeUser(db: pg.Client, id: string, change: { role?: string; blocked?: boolean }) {
  if (change.role !== undefined) {
    const changed = await db.query('update auth_users set role = $1, updated_at = now() where id = $2', [change.role, id])
    if (!changed.rowCount) throw refuse(404, 'not_found', 'We can’t find that person.')
  }
  if (change.blocked !== undefined) {
    const changed = await db.query('update auth_users set blocked = $1, updated_at = now() where id = $2', [change.blocked, id]).catch((err: unknown) => {
      if ((err as { code?: string }).code === '42703') throw refuse(409, 'old_version', 'This version of the app cannot block people yet. It can after its next build.')
      throw err
    })
    if (!changed.rowCount) throw refuse(404, 'not_found', 'We can’t find that person.')
    if (change.blocked) await db.query('delete from auth_sessions where user_id = $1', [id])
  }
}
