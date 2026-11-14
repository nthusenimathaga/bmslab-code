import { describe, expect, it } from 'vitest'
import { buffered, microZar, RATE_BUFFER, readFeed, SANE_MARKET } from './rates'

describe('the rand to dollar rate', () => {
  it('reads the feed’s answer', () => {
    expect(readFeed({ amount: 1, base: 'USD', date: '2026-11-13', rates: { ZAR: 16.9635 } })).toEqual({ day: '2026-11-13', market: 16.9635 })
  })

  it('refuses an answer that is not a usable rand rate', () => {
    expect(readFeed(null)).toBeNull()
    expect(readFeed('<html>')).toBeNull()
    expect(readFeed({ base: 'EUR', date: '2026-11-13', rates: { ZAR: 19.7 } })).toBeNull()
    expect(readFeed({ base: 'USD', date: '13 Nov', rates: { ZAR: 16.9 } })).toBeNull()
    expect(readFeed({ base: 'USD', date: '2026-11-13', rates: {} })).toBeNull()
    expect(readFeed({ base: 'USD', date: '2026-11-13', rates: { ZAR: '16.9' } })).toBeNull()
    expect(readFeed({ base: 'USD', date: '2026-11-13', rates: { ZAR: Number.NaN } })).toBeNull()
    expect(readFeed({ base: 'USD', date: '2026-11-13', rates: { ZAR: SANE_MARKET.min - 1 } })).toBeNull()
    expect(readFeed({ base: 'USD', date: '2026-11-13', rates: { ZAR: SANE_MARKET.max + 1 } })).toBeNull()
  })

  it('counts AI costs at the market rate with the buffer on top', () => {
    expect(RATE_BUFFER).toBe(0.05)
    expect(buffered(16.9635)).toBeCloseTo(17.8117, 4)
  })

  it('turns a cost in dollars into millionths of a rand at a rate', () => {
    expect(microZar(0.5, 17.8117)).toBe(8_905_850)
    expect(microZar(0, 17.8117)).toBe(0)
  })
})
