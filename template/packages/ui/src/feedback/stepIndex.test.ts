import { describe, expect, it } from 'vitest'
import { moveForKey, stepIndex } from './stepIndex'

describe('moveForKey', () => {
  it('reads left and right in a row', () => {
    expect(moveForKey('ArrowRight', 'horizontal')).toBe('next')
    expect(moveForKey('ArrowLeft', 'horizontal')).toBe('previous')
    expect(moveForKey('ArrowDown', 'horizontal')).toBeUndefined()
  })

  it('reads up and down in a list', () => {
    expect(moveForKey('ArrowDown', 'vertical')).toBe('next')
    expect(moveForKey('ArrowUp', 'vertical')).toBe('previous')
    expect(moveForKey('ArrowRight', 'vertical')).toBeUndefined()
  })

  it('reads all four arrows when asked', () => {
    expect(moveForKey('ArrowDown', 'both')).toBe('next')
    expect(moveForKey('ArrowLeft', 'both')).toBe('previous')
  })

  it('reads Home and End everywhere, and nothing else', () => {
    expect(moveForKey('Home', 'vertical')).toBe('first')
    expect(moveForKey('End', 'horizontal')).toBe('last')
    expect(moveForKey('Enter', 'both')).toBeUndefined()
  })
})

describe('stepIndex', () => {
  it('moves one along', () => {
    expect(stepIndex(0, 3, 'next')).toBe(1)
    expect(stepIndex(2, 3, 'previous')).toBe(1)
  })

  it('wraps round at the ends', () => {
    expect(stepIndex(2, 3, 'next')).toBe(0)
    expect(stepIndex(0, 3, 'previous')).toBe(2)
  })

  it('jumps to the first and the last', () => {
    expect(stepIndex(1, 3, 'first')).toBe(0)
    expect(stepIndex(1, 3, 'last')).toBe(2)
  })

  it('starts from an end when nothing has focus', () => {
    expect(stepIndex(-1, 3, 'next')).toBe(0)
    expect(stepIndex(-1, 3, 'previous')).toBe(2)
  })

  it('has nowhere to go in an empty list', () => {
    expect(stepIndex(0, 0, 'next')).toBe(-1)
  })
})
