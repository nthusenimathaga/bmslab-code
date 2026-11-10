import { describe, expect, it } from 'vitest'
import { describedBy, fieldIds } from './fieldIds'

describe('fieldIds', () => {
  it('derives every id from the control id', () => {
    expect(fieldIds('email')).toEqual({
      id: 'email',
      labelId: 'email-label',
      helpId: 'email-help',
      errorId: 'email-error',
    })
  })
})

describe('describedBy', () => {
  const ids = fieldIds('email')

  it('is undefined when there is nothing to point at', () => {
    expect(describedBy(ids, {})).toBeUndefined()
    expect(describedBy(ids, { help: '', error: false })).toBeUndefined()
  })

  it('points at the help text', () => {
    expect(describedBy(ids, { help: 'As on your ID' })).toBe('email-help')
  })

  it('points at the error instead of the help, because the error replaces it', () => {
    expect(describedBy(ids, { help: 'As on your ID', error: 'Required' })).toBe('email-error')
  })

  it('keeps ids the caller already set', () => {
    expect(describedBy(ids, { error: 'Required' }, 'hint')).toBe('hint email-error')
    expect(describedBy(ids, {}, 'hint')).toBe('hint')
  })
})
