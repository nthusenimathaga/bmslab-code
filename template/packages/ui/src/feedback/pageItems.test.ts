import { describe, expect, it } from 'vitest'
import { pageItems, pageSummary } from './pageItems'

describe('pageItems', () => {
  it('shows every page when there are seven or fewer', () => {
    expect(pageItems(2, 5)).toEqual([1, 2, 3, 4, 5])
    expect(pageItems(7, 7)).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  it('shows nothing when there are no pages', () => {
    expect(pageItems(1, 0)).toEqual([])
  })

  it('leaves a gap before the last page while near the start', () => {
    expect(pageItems(1, 20)).toEqual([1, 2, 3, 4, 5, 'gap', 20])
    expect(pageItems(4, 20)).toEqual([1, 2, 3, 4, 5, 'gap', 20])
  })

  it('leaves a gap on both sides in the middle', () => {
    expect(pageItems(5, 20)).toEqual([1, 'gap', 4, 5, 6, 'gap', 20])
    expect(pageItems(16, 20)).toEqual([1, 'gap', 15, 16, 17, 'gap', 20])
  })

  it('leaves a gap after the first page while near the end', () => {
    expect(pageItems(17, 20)).toEqual([1, 'gap', 16, 17, 18, 19, 20])
    expect(pageItems(20, 20)).toEqual([1, 'gap', 16, 17, 18, 19, 20])
  })

  it('always fills seven slots once there are more than seven pages', () => {
    for (let page = 1; page <= 8; page++) expect(pageItems(page, 8)).toHaveLength(7)
  })
})

describe('pageSummary', () => {
  it('writes the range of items on the page', () => {
    expect(pageSummary(1, 20, 92)).toBe('1–20 of 92')
    expect(pageSummary(2, 20, 92)).toBe('21–40 of 92')
  })

  it('stops the last page at the total', () => {
    expect(pageSummary(5, 20, 92)).toBe('81–92 of 92')
  })

  it('handles an empty list', () => {
    expect(pageSummary(1, 20, 0)).toBe('0 of 0')
  })
})
