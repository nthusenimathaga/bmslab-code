import { describe, expect, it } from 'vitest'
import { contrastWithWhite, isReadOnlySelect, validateManifest } from './manifest'

const valid = {
  name: "Lerato's Hair Studio",
  theme: { accent: '#C2255C', radius: 8, font: 'Inter' },
  layout: 'sidebar',
  capabilities: ['auth', 'sms'],
}

describe('validateManifest', () => {
  it('accepts a small manifest and fills in the optional parts', () => {
    const result = validateManifest(valid)
    expect(result).toMatchObject({
      ok: true,
      manifest: { signIn: [], connectors: [], keySlots: [], metrics: { kpis: [] }, referenceTables: [] },
    })
  })

  it('says where the problem is', () => {
    const result = validateManifest({ ...valid, theme: { ...valid.theme, accent: '#FDE68A' } })
    expect(result).toEqual({ ok: false, errors: ['theme.accent: The accent colour must be dark enough for white text'] })
  })

  it('refuses unknown fields, layouts and capabilities', () => {
    expect(validateManifest({ ...valid, extra: true }).ok).toBe(false)
    expect(validateManifest({ ...valid, layout: 'carousel' }).ok).toBe(false)
    expect(validateManifest({ ...valid, capabilities: ['auth', 'fax'] }).ok).toBe(false)
    expect(validateManifest({ ...valid, capabilities: ['auth', 'auth'] }).ok).toBe(false)
  })

  it('lists the sign-in methods that are on, each one once', () => {
    expect(validateManifest({ ...valid, signIn: ['sms', 'email', 'google', 'facebook'] }).ok).toBe(true)
    expect(validateManifest({ ...valid, signIn: ['sms', 'sms'] }).ok).toBe(false)
    expect(validateManifest({ ...valid, signIn: ['fax'] }).ok).toBe(false)
  })

  it('allows at most four KPIs', () => {
    const kpi = (name: string) => ({ name, label: 'Bookings', sql: 'select count(*) from bookings' })
    expect(validateManifest({ ...valid, metrics: { kpis: ['a', 'b', 'c', 'd'].map(kpi) } }).ok).toBe(true)
    expect(validateManifest({ ...valid, metrics: { kpis: ['a', 'b', 'c', 'd', 'e'].map(kpi) } }).ok).toBe(false)
  })

  it('refuses a metric that is not a plain SELECT', () => {
    const metrics = { kpis: [{ name: 'x', label: 'X', sql: 'delete from bookings' }] }
    expect(validateManifest({ ...valid, metrics }).ok).toBe(false)
  })

  it('checks connectors and key slots', () => {
    expect(
      validateManifest({
        ...valid,
        connectors: [{ name: 'maps', hosts: ['maps.googleapis.com'] }],
        keySlots: [{ name: 'MAPS_KEY', kind: 'browser', usedFor: 'Map on the contact page' }],
      }).ok,
    ).toBe(true)
    expect(validateManifest({ ...valid, connectors: [{ name: 'maps', hosts: ['https://maps.googleapis.com/x'] }] }).ok).toBe(false)
    expect(validateManifest({ ...valid, keySlots: [{ name: 'maps key', kind: 'browser', usedFor: 'Map' }] }).ok).toBe(false)
  })
})

describe('isReadOnlySelect', () => {
  it('accepts SELECT and WITH queries', () => {
    expect(isReadOnlySelect('select count(*) from bookings where created_at > now() - interval \'7 days\'')).toBe(true)
    expect(isReadOnlySelect('WITH d AS (SELECT 1) SELECT * FROM d;')).toBe(true)
  })

  it('refuses anything that writes or runs a second statement', () => {
    expect(isReadOnlySelect('update bookings set status = 1')).toBe(false)
    expect(isReadOnlySelect('select 1; drop table bookings')).toBe(false)
    expect(isReadOnlySelect('with x as (delete from bookings returning *) select * from x')).toBe(false)
    expect(isReadOnlySelect('select * into copy_of from bookings')).toBe(false)
  })
})

describe('contrastWithWhite', () => {
  it('matches the known extremes', () => {
    expect(contrastWithWhite('#000000')).toBeCloseTo(21, 1)
    expect(contrastWithWhite('#FFFFFF')).toBeCloseTo(1, 1)
  })

  it('passes every accent on the design boards', () => {
    for (const accent of ['#18181B', '#1D4ED8', '#0F766E', '#C2255C']) {
      expect(contrastWithWhite(accent)).toBeGreaterThanOrEqual(4.5)
    }
  })
})
