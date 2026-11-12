import { describe, expect, it } from 'vitest'
import { isReadOnlySelect, styleRules, validateManifest } from './manifest'

const valid = {
  name: "Lerato's Hair Studio",
  theme: { style: 'minimal', primary: '#C2255C', font: 'clean' },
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
    const result = validateManifest({ ...valid, theme: { ...valid.theme, style: 'brutalist', radius: 20 } })
    expect(result).toEqual({ ok: false, errors: ['theme.radius: Corners for Neo Brutalist go from 0 to 12'] })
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

describe('theme', () => {
  const theme = (t: object) => validateManifest({ ...valid, theme: t })

  it('opens in light with a light sidebar unless told otherwise', () => {
    expect(theme(valid.theme)).toMatchObject({ ok: true, manifest: { theme: { mode: 'light', sidebar: 'light' } } })
  })

  it('takes any primary colour, light ones too', () => {
    expect(theme({ ...valid.theme, primary: '#FDE68A' }).ok).toBe(true)
    expect(theme({ ...valid.theme, primary: 'pink' }).ok).toBe(false)
  })

  it("keeps each adjustment within the style's limits", () => {
    expect(theme({ ...valid.theme, style: 'clay', radius: 32, shadow: 3 }).ok).toBe(true)
    expect(theme({ ...valid.theme, style: 'soft', shadow: 0 })).toEqual({
      ok: false,
      errors: ['theme.shadow: Shadows for Soft UI go from 1 to 3'],
    })
    expect(theme({ ...valid.theme, style: 'brutalist', borderColor: 'soft' })).toEqual({
      ok: false,
      errors: ['theme.borderColor: Neo Brutalist borders can be strong or primary'],
    })
  })

  it("starts every style inside its own limits", () => {
    for (const rule of Object.values(styleRules)) {
      const d = rule.defaults
      expect(d.radius).toBeGreaterThanOrEqual(rule.radius[0])
      expect(d.radius).toBeLessThanOrEqual(rule.radius[1])
      expect(d.border).toBeGreaterThanOrEqual(rule.border[0])
      expect(d.border).toBeLessThanOrEqual(rule.border[1])
      expect(d.shadow).toBeGreaterThanOrEqual(rule.shadow[0])
      expect(d.shadow).toBeLessThanOrEqual(rule.shadow[1])
      expect(rule.borderColors).toContain(d.borderColor)
    }
  })

  it('reads the old three-value theme as Minimal Modern', () => {
    expect(theme({ accent: '#C2255C', radius: 12, font: 'Manrope' })).toMatchObject({
      ok: true,
      manifest: { theme: { style: 'minimal', primary: '#C2255C', font: 'smooth', radius: 12, mode: 'light' } },
    })
  })
})
