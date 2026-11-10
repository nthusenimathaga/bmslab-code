import { describe, expect, it } from 'vitest'
import { menuStep } from './menuStep'

describe('menuStep', () => {
  it('enters the menu from its button', () => {
    expect(menuStep(-1, 1, 3)).toBe(0)
    expect(menuStep(-1, -1, 3)).toBe(2)
  })

  it('moves one item at a time', () => {
    expect(menuStep(0, 1, 3)).toBe(1)
    expect(menuStep(2, -1, 3)).toBe(1)
  })

  it('wraps around at both ends', () => {
    expect(menuStep(2, 1, 3)).toBe(0)
    expect(menuStep(0, -1, 3)).toBe(2)
  })

  it('has nowhere to go in an empty menu', () => {
    expect(menuStep(-1, 1, 0)).toBe(-1)
  })
})
