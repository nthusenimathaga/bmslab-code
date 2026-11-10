import { describe, expect, it } from 'vitest'
import { formatCountdown, isEmail, maskDestination, secondsLeft } from './fields'

describe('isEmail', () => {
  it('accepts a whole address', () => {
    expect(isEmail('thandi.m@mail.co.za')).toBe(true)
    expect(isEmail('  naledi@example.com ')).toBe(true)
  })

  it('rejects an address with a part missing', () => {
    expect(isEmail('')).toBe(false)
    expect(isEmail('naledi')).toBe(false)
    expect(isEmail('naledi@mail')).toBe(false)
    expect(isEmail('@mail.co.za')).toBe(false)
    expect(isEmail('naledi khumalo@mail.co.za')).toBe(false)
  })
})

describe('maskDestination', () => {
  it('hides the middle of a South African number', () => {
    expect(maskDestination('+27821234567')).toBe('082 *** 4567')
    expect(maskDestination('082 123 4567')).toBe('082 *** 4567')
  })

  it('keeps the dialling code and the last four digits of a number from elsewhere', () => {
    expect(maskDestination('+447911123456')).toBe('+44 **** **3456')
  })

  it('shows anything that is not a phone number as given', () => {
    expect(maskDestination('082 *** 4567')).toBe('082 *** 4567')
    expect(maskDestination('thandi.m@mail.co.za')).toBe('thandi.m@mail.co.za')
    expect(maskDestination('0821234567@mail.co.za')).toBe('0821234567@mail.co.za')
  })
})

describe('countdown', () => {
  it('counts whole seconds up to a moment and stops at zero', () => {
    expect(secondsLeft(60_000, 0)).toBe(60)
    expect(secondsLeft(60_000, 17_200)).toBe(43)
    expect(secondsLeft(60_000, 60_000)).toBe(0)
    expect(secondsLeft(60_000, 75_000)).toBe(0)
  })

  it('writes seconds as minutes and seconds', () => {
    expect(formatCountdown(42)).toBe('0:42')
    expect(formatCountdown(60)).toBe('1:00')
    expect(formatCountdown(125)).toBe('2:05')
    expect(formatCountdown(0)).toBe('0:00')
    expect(formatCountdown(-3)).toBe('0:00')
  })
})
