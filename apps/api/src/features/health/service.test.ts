import { describe, expect, it } from 'vitest'
import { certificateLine, uptimeLine } from './service'

const now = Date.parse('2026-11-12T12:00:00Z')
const HOUR = 60 * 60 * 1000
/** A certificate of this many days' life, with this many days left. */
const cert = (life: number, left: number) => ({ validFrom: new Date(now - (life - left) * 24 * HOUR), validTo: new Date(now + left * 24 * HOUR) })

describe('certificateLine', () => {
  it('is fine until well past the point Caddy renews, a third of the way from the end', () => {
    expect(certificateLine(cert(90, 60), now)).toEqual({ text: 'Secure, renews by itself', ok: true })
    expect(certificateLine(cert(90, 16), now).ok).toBe(true)
    // The local authority's certificates live 12 hours.
    expect(certificateLine(cert(0.5, 0.25), now).ok).toBe(true)
  })

  it('warns once renewing has clearly failed, however long the certificate lives', () => {
    expect(certificateLine(cert(90, 13), now)).toEqual({ text: 'Ends in 13 days and has not renewed', ok: false })
    expect(certificateLine(cert(90, 1.5), now).text).toBe('Ends in 1 day and has not renewed')
    expect(certificateLine(cert(0.5, 1 / 24), now).text).toBe('Ends in 1 hour and has not renewed')
    expect(certificateLine(cert(90, -1), now)).toEqual({ text: 'Expired', ok: false })
  })

  it('passes on why there is none', () => {
    expect(certificateLine({ problem: 'No certificate for this address yet' }, now)).toEqual({ text: 'No certificate for this address yet', ok: false })
  })
})

describe('uptimeLine', () => {
  it('says not measured when the monitor has nothing', () => {
    expect(uptimeLine(null)).toEqual({ text: 'Not measured yet', ok: null })
  })

  it('never rounds up to a perfect month', () => {
    expect(uptimeLine({ percent: 100, checks: 8640 }).text).toBe('100% over the last 30 days')
    expect(uptimeLine({ percent: 99.99, checks: 8640 }).text).toBe('99,9% over the last 30 days')
  })

  it('is a problem under 99%', () => {
    expect(uptimeLine({ percent: 99, checks: 100 }).ok).toBe(true)
    expect(uptimeLine({ percent: 98.9, checks: 100 })).toEqual({ text: '98,9% over the last 30 days', ok: false })
  })
})
