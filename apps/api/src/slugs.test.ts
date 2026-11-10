import { describe, expect, it } from 'vitest'
import { slugProblem } from './slugs'

describe('slugProblem', () => {
  it('accepts ordinary names', () => {
    expect(slugProblem('salon')).toBeNull()
    expect(slugProblem('lerato-bookings')).toBeNull()
    expect(slugProblem('shop2go')).toBeNull()
  })

  it('refuses names that are not valid in an address', () => {
    for (const slug of ['ab', 'Salon', '2fast', 'salon_', '-salon', 'salon-', 'my--shop', 'a'.repeat(41)]) {
      expect(slugProblem(slug)).not.toBeNull()
    }
  })

  it('refuses reserved names, with or without dashes', () => {
    for (const slug of ['www', 'admin', 'preview', 'sars', 'capitec', 'standard-bank']) {
      expect(slugProblem(slug)).toBe('That name is reserved.')
    }
  })
})
