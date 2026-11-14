import { describe, expect, it } from 'vitest'
import { number, percent, rand, randRate } from './numbers'

const s = (text: string) => text.replace(/\u00a0/g, ' ')

describe('South African numbers', () => {
  it('puts a space between thousands, from four digits up', () => {
    expect(s(number(0))).toBe('0')
    expect(s(number(999))).toBe('999')
    expect(s(number(1000))).toBe('1 000')
    expect(s(number(20_000))).toBe('20 000')
    expect(s(number(1_234_567))).toBe('1 234 567')
  })

  it('uses a decimal comma', () => {
    expect(s(number(1234.5, 2))).toBe('1 234,50')
    expect(s(number(-4.25, 1))).toBe('-4,3')
    expect(s(number(-0.001, 2))).toBe('0,00')
  })

  it('keeps the space from breaking a figure across lines', () => {
    expect(number(3588)).toBe('3\u00a0588')
  })

  it('writes rand with R straight before the figure, cents only when there are some', () => {
    expect(s(rand(399_00))).toBe('R399')
    expect(s(rand(3588_00))).toBe('R3 588')
    expect(s(rand(195_50))).toBe('R195,50')
    expect(s(rand(25))).toBe('R0,25')
    expect(s(rand(-120_00))).toBe('-R120')
  })

  it('writes rates and percentages', () => {
    expect(s(randRate(17.8117))).toBe('R17,81')
    expect(percent(12.5, 1)).toBe('12,5%')
    expect(percent(100)).toBe('100%')
  })
})
