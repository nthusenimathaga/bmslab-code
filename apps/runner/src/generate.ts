import { execFile } from 'node:child_process'
import { access, mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'

/**
 * The first generator: the owner's list, add, edit and delete for one table that is already in
 * the app's schema. It writes the code that is the same for every such table, in the shape the
 * rest of an app is written in, and leaves the wiring and anything unusual to the build agent.
 */

/** The exported Drizzle table's variable name in packages/schema/src/index.ts, such as "services". */
export type ResourceSpec = { table: string }

/** One column of a Drizzle table, as far as the generator needs to know it. */
export type Column = {
  /** The property name on the table object: priceCents. */
  key: string
  /** Drizzle's own name for the type: PgText, PgInteger, PgBoolean, PgTimestamp, PgDateString, PgUUID. */
  columnType: string
  notNull: boolean
  hasDefault: boolean
  primary: boolean
  /** The choices of a text column declared with `enum`. */
  enumValues?: string[]
  /** The default, when it is a plain value rather than SQL such as now(). */
  default?: string | number | boolean
}

/** What a column is edited with. Each is one kit input, except a timestamp, which is a date and a time. */
export type FieldKind = 'text' | 'select' | 'integer' | 'rand' | 'boolean' | 'timestamp' | 'date'

export const kitInputs: Record<FieldKind, string[]> = {
  text: ['Input'],
  select: ['Select'],
  integer: ['Input'],
  rand: ['CurrencyInput'],
  boolean: ['Checkbox'],
  timestamp: ['DateInput', 'TimeInput'],
  date: ['DateInput'],
}

/** The input for a column, or null when the generator has none for its type. */
export function inputFor(column: Pick<Column, 'key' | 'columnType' | 'enumValues'>): FieldKind | null {
  switch (column.columnType) {
    case 'PgText':
    case 'PgVarchar':
      return column.enumValues?.length ? 'select' : 'text'
    case 'PgInteger':
      // Money is whole cents in a column named for it: priceCents, depositCents.
      return /Cents$/.test(column.key) ? 'rand' : 'integer'
    case 'PgBoolean':
      return 'boolean'
    case 'PgTimestamp':
      return 'timestamp'
    case 'PgDateString':
      return 'date'
    default:
      return null
  }
}

/**
 * The columns of a table, read by importing the schema rather than parsing its text: Drizzle's
 * table objects are the one complete account of a column, whatever helpers or files the schema
 * is written with. The import runs in a child process under tsx, so the app's TypeScript loads
 * as it is, with the app's own packages, and a schema that changed since the last call is read afresh.
 */
export async function readColumns(appDir: string, table: string): Promise<Column[]> {
  const schema = pathToFileURL(join(appDir, 'packages/schema/src/index.ts')).href
  const script = `
    const table = (await import(${JSON.stringify(schema)}))[${JSON.stringify(table)}]
    const columns = Object.entries(table ?? {})
      .filter(([, column]) => typeof column?.columnType === 'string')
      .map(([key, c]) => ({
        key,
        columnType: c.columnType,
        notNull: c.notNull,
        hasDefault: c.hasDefault,
        primary: c.primary,
        enumValues: c.enumValues,
        default: ['string', 'number', 'boolean'].includes(typeof c.default) ? c.default : undefined,
      }))
    process.stdout.write(JSON.stringify(columns))`
  const tsx = createRequire(import.meta.url).resolve('tsx/cli')
  const { stdout } = await promisify(execFile)(process.execPath, [tsx, '--input-type=module', '-e', script], {
    cwd: appDir,
  }).catch((err: Error & { stderr?: string }) => {
    throw new Error(`Could not load packages/schema/src/index.ts:\n${err.stderr || err.message}`)
  })
  const columns = JSON.parse(stdout) as Column[]
  if (columns.length === 0) throw new Error(`"${table}" is not a table exported from packages/schema/src/index.ts.`)
  return columns
}

const exists = (path: string) => access(path).then(() => true, () => false)

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
/** staffMembers -> staff members */
const words = (name: string) => name.replace(/_/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase()
/** staffMembers -> staff-members */
const kebab = (name: string) => words(name).replace(/ /g, '-')
/** suppliers -> supplier, categories -> category, classes -> class */
const singular = (name: string) =>
  name.replace(/ies$/, 'y').replace(/(ss|x|z|ch|sh)es$/, '$1').replace(/([^s])s$/, '$1')
const quote = (text: string) => `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`

type Field = Column & { kind: FieldKind; label: string }

/** priceCents -> Price, startsAt -> Starts, sortOrder -> Sort order */
function labelFor(column: Column, kind: FieldKind): string {
  const name = kind === 'rand' ? column.key.replace(/Cents$/, '') : kind === 'timestamp' ? column.key.replace(/At$/, '') : column.key
  return capital(words(name))
}

/** The names everything is written with, for the table "staffMembers". */
function namesFor(table: string) {
  const one = singular(table)
  return {
    table, // staffMembers
    one, // staffMember
    Row: `${capital(one)}Row`, // StaffMemberRow
    Draft: `${capital(one)}Draft`, // StaffMemberDraft
    Page: capital(table), // StaffMembers
    path: kebab(table), // staff-members
    title: capital(words(table)), // Staff members
    thing: words(one), // staff member
    things: words(table), // staff members
  }
}

type Names = ReturnType<typeof namesFor>

function zodFor(field: Field): string {
  const base: Record<FieldKind, string> = {
    text: 'z.string().trim().min(1).max(500)',
    select: `z.enum([${(field.enumValues ?? []).map(quote).join(', ')}])`,
    integer: 'z.int32()',
    rand: 'z.int32().min(0)',
    boolean: 'z.boolean()',
    timestamp: 'z.iso.datetime().transform((value) => new Date(value))',
    date: 'z.iso.date()',
  }
  return base[field.kind] + (field.notNull ? '' : '.nullable()') + (field.notNull && !field.hasDefault ? '' : '.optional()')
}

function serverFile(n: Names, id: Column, fields: Field[]): string {
  const idSchema = id.columnType === 'PgUUID' ? 'z.uuid()' : 'z.coerce.number().int()'
  return `import { ${n.table} } from '@app/schema'
import { HttpError } from '@bmslab/sdk'
import { asc, eq } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { auth } from './auth'
import { db } from './db'

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input)
  if (!result.success) throw new HttpError(400, 'invalid_input', result.error.issues[0]?.message ?? 'Invalid input')
  return result.data
}

/** What the owner may set on a ${n.thing}. */
const input = z.object({
${fields.map((f) => `  ${f.key}: ${zodFor(f)},`).join('\n')}
})

/** A rule in the database refused the change. Say why in plain words instead of failing. */
function refuse(err: unknown): never {
  const code = (err as { cause?: { code?: string } }).cause?.code
  if (code === '23505') throw new HttpError(409, 'duplicate', 'There is already a ${n.thing} like that.')
  if (code === '23503') throw new HttpError(409, 'in_use', 'This ${n.thing} is used elsewhere, so it cannot be deleted.')
  throw err
}

/** The owner's ${n.things}: list them, add one, change one, delete one. Every route is for the owner only. */
export async function ${n.table}Routes(app: FastifyInstance) {
  app.get('/api/${n.path}', async (req) => {
    await auth.requireRole(req, 'owner')
    return { ${n.table}: await db.select().from(${n.table}).orderBy(asc(${n.table}.${fields[0]!.key})) }
  })

  app.post('/api/${n.path}', async (req, reply) => {
    await auth.requireRole(req, 'owner')
    const body = parse(input, req.body)
    const [row] = await db.insert(${n.table}).values(body).returning().catch(refuse)
    return reply.code(201).send({ ${n.one}: row })
  })

  app.patch<{ Params: { id: string } }>('/api/${n.path}/:id', async (req) => {
    await auth.requireRole(req, 'owner')
    const id = parse(${idSchema}, req.params.id)
    const body = parse(input.partial(), req.body)
    if (Object.keys(body).length === 0) throw new HttpError(400, 'invalid_input', 'Nothing to change.')
    const [row] = await db.update(${n.table}).set(body).where(eq(${n.table}.${id.key}, id)).returning().catch(refuse)
    if (!row) throw new HttpError(404, 'not_found', 'That ${n.thing} could not be found.')
    return { ${n.one}: row }
  })

  app.delete<{ Params: { id: string } }>('/api/${n.path}/:id', async (req) => {
    await auth.requireRole(req, 'owner')
    const id = parse(${idSchema}, req.params.id)
    const [row] = await db.delete(${n.table}).where(eq(${n.table}.${id.key}, id)).returning().catch(refuse)
    if (!row) throw new HttpError(404, 'not_found', 'That ${n.thing} could not be found.')
    return { ok: true }
  })
}
`
}

/** The pieces of the page that differ from one kind of column to the next. */
function pagePieces(f: Field) {
  const k = f.key
  const required = f.notNull
  const lower = f.label.toLowerCase()
  const orNull = required ? '' : ' | null'
  const optional = required ? '' : ' optional'
  const options = `${k}Options`
  switch (f.kind) {
    case 'text':
      return {
        rowType: `${k}: string${orNull}`,
        draftType: [`${k}: string`],
        blank: [`${k}: ${quote(typeof f.default === 'string' ? f.default : '')}`],
        toDraft: [`${k}: row.${k}${required ? '' : " ?? ''"}`],
        body: `${k}: draft.${k}.trim()${required ? '' : ' || null'}`,
        problem: required ? `(!draft.${k}.trim() && 'Enter the ${lower}.')` : null,
        input: `<Input label="${f.label}"${optional} value={draft.${k}} onChange={(event) => set({ ${k}: event.target.value })} />`,
        column: `{ key: '${k}', header: '${f.label}', cell: (row) => row.${k}, sortValue: (row) => row.${k}${required ? '' : " ?? ''"} }`,
      }
    case 'select':
      return {
        rowType: `${k}: ${(f.enumValues ?? []).map(quote).join(' | ')}${orNull}`,
        draftType: [`${k}: string`],
        blank: [`${k}: ${quote(typeof f.default === 'string' ? f.default : '')}`],
        toDraft: [`${k}: row.${k}${required ? '' : " ?? ''"}`],
        body: `${k}: draft.${k}${required ? '' : ' || null'}`,
        problem: required ? `(!draft.${k} && 'Choose the ${lower}.')` : null,
        input: `<Select label="${f.label}"${optional} options={${options}} placeholder="Choose" value={draft.${k}} onChange={(event) => set({ ${k}: event.target.value })} />`,
        column: `{ key: '${k}', header: '${f.label}', cell: (row) => ${options}.find((option) => option.value === row.${k})?.label }`,
        constant: `const ${options} = [\n${(f.enumValues ?? []).map((v) => `  { value: ${quote(v)}, label: ${quote(capital(words(v)))} },`).join('\n')}\n]`,
      }
    case 'integer':
      return {
        rowType: `${k}: number${orNull}`,
        draftType: [`${k}: string`],
        blank: [`${k}: ${quote(typeof f.default === 'number' ? String(f.default) : '')}`],
        toDraft: [`${k}: ${required ? `String(row.${k})` : `row.${k} === null ? '' : String(row.${k})`}`],
        body: `${k}: ${required ? `Number(draft.${k})` : `draft.${k}.trim() === '' ? null : Number(draft.${k})`}`,
        problem: `(${required ? '' : `draft.${k}.trim() !== '' && `}!whole(draft.${k}) && '${f.label} must be a whole number.')`,
        input: `<Input label="${f.label}"${optional} inputMode="numeric" value={draft.${k}} onChange={(event) => set({ ${k}: event.target.value })} />`,
        column: `{ key: '${k}', header: '${f.label}', align: 'end', cell: (row) => row.${k}, sortValue: (row) => row.${k}${required ? '' : ' ?? 0'} }`,
      }
    case 'rand':
      return {
        rowType: `${k}: number${orNull}`,
        draftType: [`${k}: number | null`],
        blank: [`${k}: ${typeof f.default === 'number' ? f.default : 'null'}`],
        toDraft: [`${k}: row.${k}`],
        body: `${k}: draft.${k}`,
        problem: required ? `(draft.${k} === null && 'Enter the ${lower}.')` : null,
        input: `<CurrencyInput label="${f.label}"${optional} value={draft.${k}} onChange={(${k}) => set({ ${k} })} />`,
        column: `{ key: '${k}', header: '${f.label}', align: 'end', cell: (row) => ${required ? '' : `row.${k} === null ? '' : `}formatRand(row.${k}), sortValue: (row) => row.${k}${required ? '' : ' ?? 0'} }`,
        formats: ['formatRand'],
      }
    case 'boolean':
      return {
        rowType: `${k}: boolean${orNull}`,
        draftType: [`${k}: boolean`],
        blank: [`${k}: ${f.default === true}`],
        toDraft: [`${k}: row.${k}${required ? '' : ' ?? false'}`],
        body: `${k}: draft.${k}`,
        problem: null,
        input: `<Checkbox label="${f.label}" checked={draft.${k}} onChange={(event) => set({ ${k}: event.target.checked })} />`,
        column: `{ key: '${k}', header: '${f.label}', cell: (row) => (row.${k} ? 'Yes' : 'No') }`,
      }
    case 'timestamp':
      return {
        rowType: `${k}: string${orNull}`,
        draftType: [`${k}Date: string | null`, `${k}Time: string | null`],
        blank: [`${k}Date: null`, `${k}Time: null`],
        toDraft: required
          ? [`${k}Date: toIsoDate(row.${k})`, `${k}Time: formatTime(row.${k})`]
          : [`${k}Date: row.${k} ? toIsoDate(row.${k}) : null`, `${k}Time: row.${k} ? formatTime(row.${k}) : null`],
        body: `${k}: draft.${k}Date && draft.${k}Time ? sastToDate(draft.${k}Date, draft.${k}Time).toISOString() : null`,
        problem: required
          ? `(!(draft.${k}Date && draft.${k}Time) && 'Enter the date and the time for ${lower}.')`
          : `(Boolean(draft.${k}Date) !== Boolean(draft.${k}Time) && 'Enter both the date and the time for ${lower}.')`,
        input: [
          `<div className="grid grid-cols-2 gap-3">`,
          `  <DateInput label="${f.label} date"${optional} value={draft.${k}Date} onChange={(${k}Date) => set({ ${k}Date })} />`,
          `  <TimeInput label="${f.label} time"${optional} value={draft.${k}Time} onChange={(${k}Time) => set({ ${k}Time })} />`,
          `</div>`,
        ].join('\n'),
        column: `{ key: '${k}', header: '${f.label}', cell: (row) => ${required ? '' : `row.${k} && `}formatDateTime(row.${k}), sortValue: (row) => row.${k}${required ? '' : " ?? ''"} }`,
        formats: ['formatDateTime', 'formatTime', 'sastToDate', 'toIsoDate'],
      }
    case 'date':
      return {
        rowType: `${k}: string${orNull}`,
        draftType: [`${k}: string | null`],
        blank: [`${k}: null`],
        toDraft: [`${k}: row.${k}`],
        body: `${k}: draft.${k}`,
        problem: required ? `(draft.${k} === null && 'Enter the ${lower}.')` : null,
        input: `<DateInput label="${f.label}"${optional} value={draft.${k}} onChange={(${k}) => set({ ${k} })} />`,
        column: `{ key: '${k}', header: '${f.label}', cell: (row) => ${required ? '' : `row.${k} && `}formatDate(row.${k}), sortValue: (row) => row.${k}${required ? '' : " ?? ''"} }`,
        formats: ['formatDate'],
      }
  }
}

const indent = (text: string, spaces: number) => text.replace(/^(?=.)/gm, ' '.repeat(spaces))

function pageFile(n: Names, id: Column, fields: Field[]): string {
  const pieces = fields.map((f) => ({ ...pagePieces(f), kind: f.kind }))
  const kit = [...new Set(['Alert', 'AppShell', 'Button', 'ConfirmDialog', 'DataTable', 'ErrorState', 'PageHeader', 'Sheet', ...pieces.flatMap((p) => kitInputs[p.kind])])].sort()
  const formats = [...new Set(pieces.flatMap((p) => ('formats' in p ? p.formats : [])))].sort()
  const constants = pieces.flatMap((p) => ('constant' in p ? [p.constant] : []))
  const problems = pieces.flatMap((p) => (p.problem ? [p.problem] : []))
  const needsWhole = pieces.some((p) => p.kind === 'integer')
  // The row is named by its first required text column, so "Delete Wash and blow-dry?" reads right.
  const nameKey = fields.find((f) => f.kind === 'text' && f.notNull)?.key
  // The column that names the row is its heading for screen readers.
  const columns = pieces.map((p, i) => (fields[i]!.key === (nameKey ?? fields[0]!.key) ? p.column.replace(/ cell:/, ' rowHeader: true, cell:') : p.column))

  return `import {
${kit.map((name) => `  ${name},`).join('\n')}
} from '@app/ui'
${formats.length ? `import { ${formats.join(', ')} } from '@app/ui/formats'\n` : ''}import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router'
import { api, useApi, type ApiError } from '../../lib/api'
import { useOwnerShell } from '../../lib/ownerShell'
import { useSession } from '../../lib/session'

type ${n.Row} = {
  ${id.key}: ${id.columnType === 'PgUUID' ? 'string' : 'number'}
${fields.map((_, i) => `  ${pieces[i]!.rowType}`).join('\n')}
}

/** What the form holds while a ${n.thing} is added or changed. */
type ${n.Draft} = {
${pieces.flatMap((p) => p.draftType).map((line) => `  ${line}`).join('\n')}
}

const blank: ${n.Draft} = {
${pieces.flatMap((p) => p.blank).map((line) => `  ${line},`).join('\n')}
}

const toDraft = (row: ${n.Row}): ${n.Draft} => ({
${pieces.flatMap((p) => p.toDraft).map((line) => `  ${line},`).join('\n')}
})
${constants.length ? `\n${constants.join('\n\n')}\n` : ''}${needsWhole ? `\nconst whole = (text: string) => /^-?\\d+$/.test(text.trim())\n` : ''}
export default function ${n.Page}() {
  const { user } = useSession()
  const shell = useOwnerShell('${n.path}')
  const owner = user?.role === 'owner'
  const list = useApi<{ ${n.table}: ${n.Row}[] }>(owner ? '/api/${n.path}' : null)
  // Undefined while the form is closed, null while adding, the row while changing it.
  const [editing, setEditing] = useState<${n.Row} | null>()
  const [draft, setDraft] = useState<${n.Draft}>(blank)
  const [deleting, setDeleting] = useState<${n.Row}>()
  const [formError, setFormError] = useState<string>()
  const [pageError, setPageError] = useState<string>()
  const [busy, setBusy] = useState(false)

  if (user === undefined) return null
  if (!user) return <Navigate to="/sign-in?next=/owner/${n.path}" replace />
  if (!owner) return <Navigate to="/" replace />

  const set = (changes: Partial<${n.Draft}>) => setDraft((old) => ({ ...old, ...changes }))

  const open = (row: ${n.Row} | null) => {
    setFormError(undefined)
    setDraft(row ? toDraft(row) : blank)
    setEditing(row)
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
${
  problems.length
    ? `    const problem =\n${problems.map((p) => `      ${p} ||`).join('\n')}\n      undefined\n    if (problem) return setFormError(problem)\n`
    : ''
}    setBusy(true)
    setFormError(undefined)
    try {
      await api(editing ? \`/api/${n.path}/\${editing.${id.key}}\` : '/api/${n.path}', {
        method: editing ? 'PATCH' : 'POST',
        body: {
${pieces.map((p) => `          ${p.body},`).join('\n')}
        },
      })
      setEditing(undefined)
      list.reload()
    } catch (err) {
      setFormError((err as ApiError).message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      await api(\`/api/${n.path}/\${deleting.${id.key}}\`, { method: 'DELETE' })
      list.reload()
    } catch (err) {
      setPageError((err as ApiError).message)
    } finally {
      setBusy(false)
      setDeleting(undefined)
    }
  }

  return (
    <AppShell {...shell}>
      <PageHeader
        title="${n.title}"
        actions={
          <Button icon="plus" onClick={() => open(null)}>
            Add ${n.thing}
          </Button>
        }
      />
      {pageError && (
        <Alert tone="danger" onDismiss={() => setPageError(undefined)}>
          {pageError}
        </Alert>
      )}
      {list.error ? (
        <ErrorState description={list.error.message} onRetry={list.reload} />
      ) : (
        <DataTable
          caption="${n.title}"
          rows={list.data?.${n.table} ?? []}
          rowKey={(row) => row.${id.key}}
${nameKey ? `          rowLabel={(row) => row.${nameKey}}\n` : ''}          loading={list.loading && !list.data}
          empty="No ${n.things} yet."
          columns={[
${columns.map((column) => `            ${column},`).join('\n')}
          ]}
          rowMenu={(row) => [
            { label: 'Edit', icon: 'edit', onSelect: () => open(row) },
            { label: 'Delete', icon: 'trash', danger: true, onSelect: () => setDeleting(row) },
          ]}
        />
      )}
      <Sheet
        open={editing !== undefined}
        onClose={() => setEditing(undefined)}
        title={editing ? 'Edit ${n.thing}' : 'Add ${n.thing}'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(undefined)}>
              Cancel
            </Button>
            <Button type="submit" form="${n.path}-form" loading={busy}>
              Save
            </Button>
          </>
        }
      >
        <form id="${n.path}-form" className="flex flex-col gap-4" noValidate onSubmit={save}>
          {formError && <Alert tone="danger">{formError}</Alert>}
${pieces.map((p) => indent(p.input, 10)).join('\n')}
        </form>
      </Sheet>
      <ConfirmDialog
        open={deleting !== undefined}
        destructive
        loading={busy}
        title=${nameKey ? `{deleting ? \`Delete \${deleting.${nameKey}}?\` : ''}` : `"Delete this ${n.thing}?"`}
        description="This cannot be undone."
        confirmLabel="Delete"
        onConfirm={remove}
        onClose={() => setDeleting(undefined)}
      />
    </AppShell>
  )
}
`
}

/** What the generated code leans on. Sign-in puts all three in place. */
const needed = ['apps/server/src/auth.ts', 'apps/web/src/lib/session.tsx', 'apps/web/src/lib/ownerShell.ts']

export async function generateResource(appDir: string, spec: ResourceSpec): Promise<{ files: string[]; notes: string }> {
  if (!/^[a-z][A-Za-z0-9]*$/.test(spec.table)) {
    throw new Error(`"${spec.table}" is not a table's variable name. Pass the name it is exported under, such as "services".`)
  }
  const n = namesFor(spec.table)
  const serverPath = `apps/server/src/${n.table}.ts`
  const pagePath = `apps/web/src/pages/owner/${n.Page}.tsx`

  for (const path of [serverPath, pagePath]) {
    if (await exists(join(appDir, path))) throw new Error(`${path} already exists. Nothing was written; change that file by hand.`)
  }
  const missing = []
  for (const path of needed) if (!(await exists(join(appDir, path)))) missing.push(path)
  if (missing.length) {
    throw new Error(`Build sign-in first: the generated code imports ${missing.join(', ')}, which ${missing.length > 1 ? 'are' : 'is'} not there yet.`)
  }

  const columns = await readColumns(appDir, n.table)
  const ids = columns.filter((c) => c.primary)
  const id = ids[0]
  if (!id || ids.length > 1 || !['PgUUID', 'PgInteger', 'PgSerial'].includes(id.columnType)) {
    throw new Error(`"${n.table}" needs one primary key column that is a uuid or an integer.`)
  }

  const fields: Field[] = []
  const skipped: Column[] = []
  for (const column of columns) {
    // Set by the database, not by a person: the key, created_at and the like.
    if (column.primary || (column.hasDefault && column.default === undefined)) continue
    const kind = inputFor(column)
    if (kind) fields.push({ ...column, kind, label: labelFor(column, kind) })
    else if (column.notNull && !column.hasDefault) {
      throw new Error(
        `${n.table}.${column.key} is a required ${column.columnType} column, which has no input here. ` +
          'Nothing was written; write this one by hand.',
      )
    } else skipped.push(column)
  }
  if (fields.length === 0) throw new Error(`"${n.table}" has no columns a person fills in.`)

  const files = { [serverPath]: serverFile(n, id, fields), [pagePath]: pageFile(n, id, fields) }
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(appDir, path)), { recursive: true })
    // 'wx' fails if the file appeared since the check above, so nothing is ever overwritten.
    await writeFile(join(appDir, path), content, { flag: 'wx' })
  }

  const notes = [
    `Wrote ${serverPath} and ${pagePath}. Still to do:`,
    `1. apps/server/src/index.ts: import { ${n.table}Routes } from './${n.table}' and add \`await app.register(${n.table}Routes)\`.`,
    `2. apps/web/src/App.tsx: import ${n.Page} from './pages/owner/${n.Page}' and add <Route path="/owner/${n.path}" element={<${n.Page} />} />.`,
    `3. apps/web/src/lib/ownerShell.ts: add the section '${n.path}' with the nav entry { label: '${n.title}', href: '/owner/${n.path}', icon: 'tag', current: current === '${n.path}' }.`,
    `4. Every route under /api/${n.path} is for the owner only, the list too. If customers must read ${n.things}, add a separate public route that returns only what they may see.`,
    `5. Add tests/${n.path}.test.ts: a visitor gets 401 and a customer 403; the owner adds, changes and deletes a ${n.thing}.`,
    ...(skipped.length
      ? [`No input was written for ${skipped.map((c) => `${c.key} (${c.columnType})`).join(', ')}. Add it to the form and to \`input\` by hand if the owner should set it.`]
      : []),
  ].join('\n')
  return { files: Object.keys(files), notes }
}
