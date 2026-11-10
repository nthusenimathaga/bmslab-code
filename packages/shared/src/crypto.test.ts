import { describe, expect, it } from 'vitest'
import { hashToken, newId, open, randomToken, seal } from './crypto'

const key = 'a'.repeat(64)

describe('seal and open', () => {
  it('returns what was sealed', () => {
    expect(open(seal('s3cret value', key), key)).toBe('s3cret value')
  })

  it('never produces the same output twice', () => {
    expect(seal('x', key)).not.toBe(seal('x', key))
  })

  it('refuses a changed value and a wrong key', () => {
    const sealed = seal('x', key)
    expect(() => open(sealed.slice(0, -2) + 'AA', key)).toThrow()
    expect(() => open(sealed, 'b'.repeat(64))).toThrow()
  })

  it('refuses a key of the wrong length', () => {
    expect(() => seal('x', 'abcd')).toThrow(/32 bytes/)
  })
})

describe('tokens and ids', () => {
  it('hashes a token the same way every time', () => {
    const token = randomToken()
    expect(hashToken(token)).toBe(hashToken(token))
    expect(hashToken(token)).toHaveLength(64)
  })

  it('makes ids that start with a letter and use only lowercase letters and digits', () => {
    for (let i = 0; i < 200; i++) expect(newId()).toMatch(/^[a-z][a-z0-9]{9}$/)
  })
})
