import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exec } from './exec'
import { query } from './scratch'

/**
 * The schema guard. pg-schema-diff works out the statements that take a database from its
 * current schema to the one the app declares; the code here then decides, statement by
 * statement, whether the platform will run it.
 */

export type PlannedStatement = {
  ddl: string
  timeoutMs: number
  lockTimeoutMs: number
  /** pg-schema-diff's own warnings, such as DELETES_DATA. */
  hazards: string[]
}

export type ChangeClass =
  /** Applied automatically. */
  | 'safe'
  /** Allowed, but can fail on existing rows, so it is proven against Live data at publish. */
  | 'risky'
  /** Refused. The change has to be made another way. */
  | 'blocked'
  /** Loses data. Needs expand-and-contract and the owner's explicit confirmation. */
  | 'destructive'

export type ClassifiedStatement = PlannedStatement & { class: ChangeClass; reason: string }

/** table.column -> its type now, such as "character varying(50)" or "integer". */
export type ColumnTypes = Map<string, string>

export async function currentColumnTypes(dbUrl: string): Promise<ColumnTypes> {
  const { rows } = await query<{ key: string; type: string }>(
    dbUrl,
    `SELECT c.relname || '.' || a.attname AS key, format_type(a.atttypid, a.atttypmod) AS type
       FROM pg_attribute a
       JOIN pg_class c ON c.oid = a.attrelid
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped`,
  )
  return new Map(rows.map((r) => [r.key, r.type]))
}

/**
 * Ask pg-schema-diff for the statements that bring the database at fromUrl to schemaSql, or to
 * the schema another database has now. It validates the plan on a temporary database it
 * creates on the same server.
 */
export async function planMigration(
  options: {
    fromUrl: string
    /** Path to the pg-schema-diff binary. Defaults to the one on PATH. */
    bin?: string
  } & ({ schemaSql: string } | { toUrl: string }),
): Promise<PlannedStatement[]> {
  const dir = await mkdtemp(join(tmpdir(), 'schema-'))
  try {
    if ('schemaSql' in options) await writeFile(join(dir, 'schema.sql'), options.schemaSql)
    const result = await exec(
      options.bin ?? 'pg-schema-diff',
      ['plan', '--from-dsn', options.fromUrl, ...('schemaSql' in options ? ['--to-dir', dir] : ['--to-dsn', options.toUrl]), '--output-format', 'json'],
      { cwd: dir },
    )
    if (result.code !== 0) throw new Error(`pg-schema-diff could not plan the change:\n${result.output}`)
    // Log lines may come before the JSON document.
    const json = result.output.slice(result.output.indexOf('{'))
    const plan = JSON.parse(json) as {
      statements: { ddl: string; timeout_ms: number; lock_timeout_ms: number; hazards: { type: string }[] | null }[] | null
    }
    return (plan.statements ?? [])
      .filter((s) => !privilegeChange.test(s.ddl))
      .map((s) => ({
        ddl: s.ddl,
        timeoutMs: s.timeout_ms,
        lockTimeoutMs: s.lock_timeout_ms,
        hazards: (s.hazards ?? []).map((h) => h.type),
      }))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

/**
 * Who may read and write a table is set by the platform when it creates the database, never by
 * an app's schema. pg-schema-diff sees those grants as drift and plans to revoke them; such
 * statements are left out, so a migration can neither remove nor add access.
 */
const privilegeChange = /^\s*(GRANT|REVOKE)\b/i

const name = String.raw`"?([A-Za-z_][\w$]*)"?`
const qualified = String.raw`(?:"?public"?\.)?${name}`
const alterTable = new RegExp(String.raw`^ALTER TABLE ${qualified} (.*)$`, 'i')
const createTable = new RegExp(String.raw`^CREATE TABLE ${qualified}`, 'i')
const createIndex = new RegExp(String.raw`^CREATE (UNIQUE )?INDEX (?:CONCURRENTLY )?${name} ON ${qualified}`, 'i')

const integerRank: Record<string, number> = { smallint: 1, integer: 2, bigint: 3 }

/** True when every value of the old type fits the new one unchanged. */
export function widens(from: string, to: string): boolean {
  const text = /^(character varying|character|varchar|char)(\((\d+)\))?$/
  const oldText = text.exec(from)
  const newText = text.exec(to)
  if (oldText && to === 'text') return true
  if (oldText && newText && oldText[1]!.includes('varying') === newText[1]!.includes('varying')) {
    // No length means unlimited.
    const [oldLength, newLength] = [oldText[3], newText[3]]
    return !newLength || (!!oldLength && Number(newLength) >= Number(oldLength))
  }
  const [oldRank, newRank] = [integerRank[from], integerRank[to]]
  return !!oldRank && !!newRank && newRank >= oldRank
}

/**
 * Decide what the platform does with each statement of a plan.
 * Anything it does not recognise is blocked: a change must be known to be safe to be allowed.
 */
export function classifyPlan(statements: PlannedStatement[], columnTypes: ColumnTypes = new Map()): ClassifiedStatement[] {
  // A table made in this same change holds no rows yet, so nothing done to it can fail or lose data.
  const created = new Set<string>()
  for (const s of statements) {
    const table = createTable.exec(flat(s.ddl))?.[1]
    if (table) created.add(table)
  }

  const classify = (s: PlannedStatement): [ChangeClass, string] => {
    const ddl = flat(s.ddl)
    if (s.hazards.includes('DELETES_DATA') || /^DROP TABLE\b/i.test(ddl) || /\bDROP COLUMN\b/i.test(ddl)) {
      return ['destructive', 'Drops a table or column together with its data']
    }
    if (/^CREATE TABLE\b/i.test(ddl)) return ['safe', 'New table']
    if (/^(CREATE|ALTER) SEQUENCE\b/i.test(ddl)) return ['safe', 'Sequence for a new column']
    if (/^ANALYZE\b/i.test(ddl)) return ['safe', 'Refreshes statistics']
    if (/^DROP INDEX\b/i.test(ddl)) return ['safe', 'Drops an index; no data is lost']

    const index = createIndex.exec(ddl)
    if (index) {
      if (created.has(index[3]!)) return ['safe', 'Index on a new table']
      return index[1]
        ? ['risky', 'A unique index fails if existing rows hold duplicates']
        : ['safe', 'Index built without blocking writes']
    }

    const alter = alterTable.exec(ddl)
    if (!alter) return ['blocked', 'Not a change the platform recognises']
    const [, table, action] = alter as unknown as [string, string, string]
    if (created.has(table)) return ['safe', 'Part of creating a new table']

    // pg-schema-diff makes a column required through a temporary check constraint.
    if (/pgschemadiff_tmpnn_/.test(action) || /^ALTER COLUMN .* SET NOT NULL$/i.test(action)) {
      return ['blocked', 'Making an existing column required fails if any row is empty there; it needs a backfill step']
    }
    if (/^ADD COLUMN\b/i.test(action)) {
      // The collation is written as "pg_catalog"."default", which is not a DEFAULT clause.
      const column = action.replace(/ COLLATE \S+/gi, '')
      return /\bNOT NULL\b/i.test(column) && !/\bDEFAULT\b/i.test(column)
        ? ['blocked', 'A new required column needs a default, or existing rows cannot be kept']
        : ['safe', 'New column that existing rows can take']
    }
    const retype = new RegExp(String.raw`^ALTER COLUMN ${name} SET DATA TYPE (.+?)(?: COLLATE \S+)? using `, 'i').exec(action)
    if (retype) {
      const from = columnTypes.get(`${table}.${retype[1]}`)
      return from && widens(from, retype[2]!)
        ? ['safe', `Widens ${from} to ${retype[2]}`]
        : ['blocked', `Changing ${from ?? 'the type'} to ${retype[2]} can lose or reject existing values`]
    }
    if (/^ALTER COLUMN .* (SET DEFAULT|DROP DEFAULT|DROP NOT NULL)\b/i.test(action)) return ['safe', 'Loosens or defaults a column']
    if (/^ADD CONSTRAINT .* (UNIQUE|PRIMARY KEY) USING INDEX\b/i.test(action)) {
      return ['risky', 'A unique constraint fails if existing rows hold duplicates']
    }
    if (/^ADD CONSTRAINT .* NOT VALID$/i.test(action)) return ['risky', 'Added without checking existing rows yet']
    if (/^VALIDATE CONSTRAINT\b/i.test(action)) return ['risky', 'Checks the new constraint against existing rows']
    if (/^DROP CONSTRAINT\b/i.test(action)) return ['safe', 'Drops a constraint; no data is lost']
    return ['blocked', 'Not a change the platform recognises']
  }

  return statements.map((s) => {
    const [cls, reason] = classify(s)
    return { ...s, class: cls, reason }
  })
}

const flat = (ddl: string) => ddl.replace(/\s+/g, ' ').trim()

/** The statements that stop a migration from being applied. */
export function refused(plan: ClassifiedStatement[]): ClassifiedStatement[] {
  return plan.filter((s) => s.class === 'blocked' || s.class === 'destructive')
}

/** One line per statement, for a person to read. */
export function describePlan(plan: ClassifiedStatement[]): string {
  if (plan.length === 0) return 'No schema changes.'
  return plan.map((s) => `${s.class.padEnd(11)} ${flat(s.ddl).slice(0, 110)}\n            ${s.reason}`).join('\n')
}

/** The table a statement changes, where it names one. */
export function tableOf(ddl: string): string | null {
  const text = flat(ddl)
  return (alterTable.exec(text)?.[1] ?? createIndex.exec(text)?.[3] ?? createTable.exec(text)?.[1] ?? /^DROP TABLE (?:"?public"?\.)?"?([A-Za-z_][\w$]*)"?/i.exec(text)?.[1]) || null
}
