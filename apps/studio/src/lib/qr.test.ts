import { describe, expect, it } from 'vitest'
import { qrCode } from './qr'

/** The seven-by-seven finder pattern every QR code carries in three corners. */
const finder = (grid: boolean[][], x0: number, y0: number) =>
  Array.from({ length: 7 }, (_, y) => Array.from({ length: 7 }, (_, x) => (grid[y0 + y]![x0 + x] ? '#' : '.')).join('')).join('\n')
const expected = ['#######', '#.....#', '#.###.#', '#.###.#', '#.###.#', '#.....#', '#######'].join('\n')

describe('qrCode', () => {
  it('grows with the text, in the sizes the standard allows', () => {
    expect(qrCode('hi')).toHaveLength(21)
    expect(qrCode('https://lerato-bookings.bmslab.site')).toHaveLength(29)
    expect(qrCode('x'.repeat(106))).toHaveLength(41)
  })

  it('has its three finder patterns and its fixed dark module', () => {
    const grid = qrCode('https://salon.bmslab.site')!
    const size = grid.length
    expect(finder(grid, 0, 0)).toBe(expected)
    expect(finder(grid, size - 7, 0)).toBe(expected)
    expect(finder(grid, 0, size - 7)).toBe(expected)
    expect(grid[size - 8]![8]).toBe(true)
  })

  it('gives nothing for text too long to fit', () => {
    expect(qrCode('x'.repeat(107))).toBeNull()
  })
})
