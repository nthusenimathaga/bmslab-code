import { describe, expect, it } from 'vitest'
import { initials } from './initials'

describe('initials', () => {
  it('takes the first letter of the first and last name', () => {
    expect(initials('Naledi Khumalo')).toBe('NK')
    expect(initials('Anna Maria Ndlovu')).toBe('AN')
  })

  it('gives one letter for one name', () => {
    expect(initials('thabo')).toBe('T')
  })

  it('ignores extra spaces', () => {
    expect(initials('  zanele   mokoena ')).toBe('ZM')
  })

  it('is empty for an empty name', () => {
    expect(initials('')).toBe('')
    expect(initials('   ')).toBe('')
  })
})
