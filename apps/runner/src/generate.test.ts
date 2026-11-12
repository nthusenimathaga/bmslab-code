import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { generateResource, inputFor, kitInputs, readColumns } from './generate'

describe('inputFor', () => {
  it('maps each column type to its input', () => {
    expect(inputFor({ key: 'name', columnType: 'PgText' })).toBe('text')
    expect(inputFor({ key: 'minutes', columnType: 'PgInteger' })).toBe('integer')
    expect(inputFor({ key: 'active', columnType: 'PgBoolean' })).toBe('boolean')
    expect(inputFor({ key: 'startsAt', columnType: 'PgTimestamp' })).toBe('timestamp')
    expect(inputFor({ key: 'expiresOn', columnType: 'PgDateString' })).toBe('date')
  })

  it('takes an integer column named for cents as a rand amount', () => {
    expect(inputFor({ key: 'priceCents', columnType: 'PgInteger' })).toBe('rand')
    expect(inputFor({ key: 'depositCents', columnType: 'PgInteger' })).toBe('rand')
    expect(inputFor({ key: 'percent', columnType: 'PgInteger' })).toBe('integer')
    expect(kitInputs.rand).toEqual(['CurrencyInput'])
  })

  it('offers the choices of a text column that has them', () => {
    expect(inputFor({ key: 'status', columnType: 'PgText', enumValues: ['open', 'closed'] })).toBe('select')
    expect(inputFor({ key: 'status', columnType: 'PgText', enumValues: [] })).toBe('text')
  })

  it('has no input for a reference to another table or a type it does not know', () => {
    expect(inputFor({ key: 'customerId', columnType: 'PgUUID' })).toBeNull()
    expect(inputFor({ key: 'details', columnType: 'PgJsonb' })).toBeNull()
  })

  it('edits a timestamp as a date and a time', () => {
    expect(kitInputs.timestamp).toEqual(['DateInput', 'TimeInput'])
  })
})

// Each read starts its own tsx process, which takes well over five seconds on a busy machine.
describe('readColumns', { timeout: 30_000 }, () => {
  // The template is a real app in this workspace, so its schema loads without a database.
  const template = fileURLToPath(new URL('../../../template', import.meta.url))

  it('reads a table from the schema as Drizzle declares it', async () => {
    const columns = await readColumns(template, 'authUsers')
    expect(columns.find((c) => c.key === 'id')).toMatchObject({ columnType: 'PgUUID', primary: true, hasDefault: true })
    expect(columns.find((c) => c.key === 'role')).toMatchObject({ columnType: 'PgText', notNull: true, default: 'customer' })
    expect(columns.find((c) => c.key === 'image')).toMatchObject({ columnType: 'PgText', notNull: false })
    // now() is SQL, not a plain value, so it is not passed on as a default.
    expect(columns.find((c) => c.key === 'createdAt')).toMatchObject({ columnType: 'PgTimestamp', hasDefault: true })
    expect(columns.find((c) => c.key === 'createdAt')).not.toHaveProperty('default')
  })

  it('says so when the schema exports no such table', async () => {
    await expect(readColumns(template, 'unicorns')).rejects.toThrow('"unicorns" is not a table exported')
  })
})

describe('generateResource', () => {
  const made: string[] = []
  afterEach(async () => {
    for (const dir of made.splice(0)) await rm(dir, { recursive: true, force: true })
  })

  async function appWith(files: string[]) {
    const dir = await mkdtemp(join(tmpdir(), 'generate-'))
    made.push(dir)
    for (const file of files) {
      await mkdir(dirname(join(dir, file)), { recursive: true })
      await writeFile(join(dir, file), '// written by hand\n')
    }
    return dir
  }

  it('refuses to overwrite the server file', async () => {
    const dir = await appWith(['apps/server/src/services.ts'])
    await expect(generateResource(dir, { table: 'services' })).rejects.toThrow('apps/server/src/services.ts already exists')
    expect(await readFile(join(dir, 'apps/server/src/services.ts'), 'utf8')).toBe('// written by hand\n')
  })

  it('refuses to overwrite the page, and then writes neither file', async () => {
    const dir = await appWith(['apps/web/src/pages/owner/StaffMembers.tsx'])
    await expect(generateResource(dir, { table: 'staffMembers' })).rejects.toThrow(
      'apps/web/src/pages/owner/StaffMembers.tsx already exists',
    )
    await expect(readFile(join(dir, 'apps/server/src/staffMembers.ts'), 'utf8')).rejects.toThrow()
  })

  it('asks for sign-in to be built first', async () => {
    const dir = await appWith(['apps/server/src/auth.ts'])
    await expect(generateResource(dir, { table: 'services' })).rejects.toThrow(
      'Build sign-in first: the generated code imports apps/web/src/lib/session.tsx, apps/web/src/lib/ownerShell.ts',
    )
  })

  it('takes only a variable name as the table', async () => {
    await expect(generateResource('/nowhere', { table: '../secrets' })).rejects.toThrow("is not a table's variable name")
  })
})
