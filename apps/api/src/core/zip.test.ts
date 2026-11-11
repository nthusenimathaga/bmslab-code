import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { zipWriter } from './zip'

test('a zip it writes is one the unzip command accepts and reads back whole', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zip-'))
  try {
    const path = join(dir, 'export.zip')
    const zip = zipWriter(path)
    const big = Buffer.alloc(300_000, 'bookings,')
    await zip.add('data/services.csv', 'name,price\nKnotless braids,650\n')
    await zip.add('files/menus/tea menu.txt', 'Rooibos R25')
    await zip.add('data/bookings.csv', big)
    const bytes = await zip.close()
    expect(bytes).toBe(readFileSync(path).length)

    execFileSync('unzip', ['-tq', path])
    execFileSync('unzip', ['-q', path, '-d', join(dir, 'out')])
    expect(readFileSync(join(dir, 'out/data/services.csv'), 'utf8')).toBe('name,price\nKnotless braids,650\n')
    expect(readFileSync(join(dir, 'out/files/menus/tea menu.txt'), 'utf8')).toBe('Rooibos R25')
    expect(readFileSync(join(dir, 'out/data/bookings.csv')).equals(big)).toBe(true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('an empty zip is still a zip', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zip-'))
  try {
    const path = join(dir, 'empty.zip')
    expect(await zipWriter(path).close()).toBe(22)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
