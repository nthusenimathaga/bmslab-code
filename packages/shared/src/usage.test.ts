import { describe, expect, it } from 'vitest'
import { addMonths, fullest, listPrice, monthWindow, percentOf, startOfDay, startOfWeek, topUpPrice, validTopUp } from './usage'

const at = (iso: string) => new Date(iso)

describe('building windows, on South African time', () => {
  it('starts the day at midnight in South Africa', () => {
    expect(startOfDay(at('2026-11-13T21:59:00Z'))).toEqual(at('2026-11-12T22:00:00Z'))
    expect(startOfDay(at('2026-11-13T22:00:00Z'))).toEqual(at('2026-11-13T22:00:00Z'))
  })

  it('starts the week on Monday', () => {
    // Friday 13 November 2026, and the last minute of Sunday 15 November.
    expect(startOfWeek(at('2026-11-13T10:00:00Z'))).toEqual(at('2026-11-08T22:00:00Z'))
    expect(startOfWeek(at('2026-11-15T21:59:00Z'))).toEqual(at('2026-11-08T22:00:00Z'))
    expect(startOfWeek(at('2026-11-15T22:00:00Z'))).toEqual(at('2026-11-15T22:00:00Z'))
  })

  it('counts the month from the day the workspace is anchored on', () => {
    const anchor = at('2026-10-14T08:00:00Z')
    expect(monthWindow(at('2026-11-13T10:00:00Z'), anchor)).toEqual({ start: at('2026-10-13T22:00:00Z'), end: at('2026-11-13T22:00:00Z') })
    expect(monthWindow(at('2026-11-13T22:00:00Z'), anchor)).toEqual({ start: at('2026-11-13T22:00:00Z'), end: at('2026-12-13T22:00:00Z') })
  })

  it('takes the anchor day as South Africa sees it', () => {
    // 23:00 UTC on the 13th is already the 14th in South Africa.
    expect(monthWindow(at('2026-11-20T10:00:00Z'), at('2026-09-13T23:00:00Z')).start).toEqual(at('2026-11-13T22:00:00Z'))
  })

  it('renews a workspace anchored on the 31st on the last day of shorter months', () => {
    const anchor = at('2026-01-31T10:00:00Z')
    expect(monthWindow(at('2026-02-15T10:00:00Z'), anchor)).toEqual({ start: at('2026-01-30T22:00:00Z'), end: at('2026-02-27T22:00:00Z') })
    expect(monthWindow(at('2026-02-28T10:00:00Z'), anchor)).toEqual({ start: at('2026-02-27T22:00:00Z'), end: at('2026-03-30T22:00:00Z') })
    expect(addMonths(anchor, 1)).toEqual(at('2026-02-27T22:00:00Z'))
    expect(addMonths(at('2026-02-27T22:00:00Z'), 1, anchor)).toEqual(at('2026-03-30T22:00:00Z'))
  })

  it('crosses the year', () => {
    expect(monthWindow(at('2027-01-05T10:00:00Z'), at('2026-03-20T10:00:00Z'))).toEqual({ start: at('2026-12-19T22:00:00Z'), end: at('2027-01-19T22:00:00Z') })
  })
})

describe('percentages', () => {
  it('rounds, stops at 100, and counts a limit of nothing as used up', () => {
    expect(percentOf(4_499, 12_000)).toBe(37)
    expect(percentOf(20_000, 12_000)).toBe(100)
    expect(percentOf(4_490, 4_500)).toBe(99)
    expect(percentOf(4_500, 4_500)).toBe(100)
    expect(percentOf(0, 0)).toBe(100)
    const bar = (percent: number) => ({ percent, resetsAt: '' })
    expect(fullest({ day: bar(10), week: bar(85), month: bar(40) })).toBe(85)
  })
})

describe('message top-ups', () => {
  it('prices the whole amount at the tier it reaches', () => {
    expect(topUpPrice('sms', 100)).toBe(5_900)
    expect(topUpPrice('sms', 400)).toBe(23_600)
    expect(topUpPrice('sms', 500)).toBe(26_000)
    expect(topUpPrice('sms', 2_000)).toBe(94_000)
    expect(topUpPrice('email', 5_000)).toBe(12_500)
    expect(topUpPrice('email', 20_000)).toBe(44_000)
    expect(topUpPrice('email', 100_000)).toBe(200_000)
    expect(listPrice('sms', 2_000) - topUpPrice('sms', 2_000)).toBe(24_000)
  })

  it('takes only amounts the slider can land on', () => {
    expect(validTopUp('sms', 100)).toBe(true)
    expect(validTopUp('sms', 150)).toBe(false)
    expect(validTopUp('sms', 5_100)).toBe(false)
    expect(validTopUp('email', 5_000)).toBe(true)
    expect(validTopUp('email', 7_000)).toBe(false)
    expect(validTopUp('email', 0)).toBe(false)
  })
})
