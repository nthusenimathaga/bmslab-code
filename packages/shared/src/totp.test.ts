import { describe, expect, it } from 'vitest'
import { checkTotp, newTotpSecret, totpCode, totpStep, totpUri } from './totp'

// RFC 6238's test secret, "12345678901234567890", in base32.
const RFC = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'

describe('one-time codes', () => {
  it('match the RFC 6238 test values', () => {
    expect(totpCode(RFC, totpStep(59_000))).toBe('287082')
    expect(totpCode(RFC, totpStep(1111111109_000))).toBe('081804')
    expect(totpCode(RFC, totpStep(2000000000_000))).toBe('279037')
  })

  it('take the code for now and for the steps either side, and nothing else', () => {
    const secret = newTotpSecret()
    const now = 1_800_000_000_000
    const step = totpStep(now)
    expect(checkTotp(secret, totpCode(secret, step), null, now)).toBe(step)
    expect(checkTotp(secret, totpCode(secret, step - 1), null, now)).toBe(step - 1)
    expect(checkTotp(secret, totpCode(secret, step + 1), null, now)).toBe(step + 1)
    expect(checkTotp(secret, totpCode(secret, step - 3), null, now)).toBeNull()
  })

  it('take a code once', () => {
    const secret = newTotpSecret()
    const now = 1_800_000_000_000
    const step = checkTotp(secret, totpCode(secret, totpStep(now)), null, now)
    expect(checkTotp(secret, totpCode(secret, totpStep(now)), step, now)).toBeNull()
  })

  it('names the account in what the app scans, while that fits in the QR code', () => {
    const secret = newTotpSecret()
    expect(totpUri(secret, 'sipho@bmslab.co.za')).toBe(`otpauth://totp/sipho%40bmslab.co.za?secret=${secret}&issuer=BMS%20Lab`)
    const long = totpUri(secret, 'a.very.long.name.indeed+with.a.tag@a-long-domain.example.co.za')
    expect(long).toBe(`otpauth://totp/Admin?secret=${secret}&issuer=BMS%20Lab`)
    expect(long.length).toBeLessThanOrEqual(106)
  })

  it('makes secrets of 32 base32 characters', () => {
    expect(newTotpSecret()).toMatch(/^[A-Z2-7]{32}$/)
  })
})
