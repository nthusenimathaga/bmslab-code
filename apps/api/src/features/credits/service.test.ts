import { describe, expect, it } from 'vitest'
import { creditsFor, nextReset, period, usdFor } from './service'

describe('the allowance month', () => {
  it('follows South African time, not UTC', () => {
    // 23:30 UTC on 31 October is already 01:30 on 1 November in Johannesburg.
    expect(period(new Date('2026-10-31T23:30:00Z'))).toBe('2026-11')
    expect(period(new Date('2026-10-31T21:30:00Z'))).toBe('2026-10')
  })

  it('resets on the 1st, across the year end too', () => {
    expect(nextReset(new Date('2026-11-10T08:00:00Z'))).toBe('2026-12-01')
    expect(nextReset(new Date('2026-12-10T08:00:00Z'))).toBe('2027-01-01')
  })
})

describe('what a build costs in credits', () => {
  const rates = { USD_ZAR: 16.8, CREDIT_RAND: 0.25 }

  it('turns the model’s cost into rand, then credits, rounding up', () => {
    expect(creditsFor(1, rates)).toBe(68)
    expect(creditsFor(0.035, rates)).toBe(3)
  })

  it('charges at least one credit for any use, and nothing for none', () => {
    expect(creditsFor(0.0001, rates)).toBe(1)
    expect(creditsFor(0, rates)).toBe(0)
  })

  it('gives a step’s budget back as what it may spend at the model', () => {
    expect(usdFor(70, rates)).toBeCloseTo(1.0417, 4)
    expect(creditsFor(usdFor(70, rates), rates)).toBe(70)
  })
})
