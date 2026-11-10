import { describe, expect, it } from 'vitest'
import {
  addDays,
  addMonths,
  dayLabel,
  isoDay,
  monthGrid,
  monthTitle,
  startOfMonth,
  weekdayIndex,
} from './calendarMonth'
import { barPercent, sparklinePoints } from './chartScale'
import { formatDuration } from './duration'
import { invoiceTotals, lineTotal } from './invoiceTotals'
import { compareValues, nextSort, sortRows } from './tableSort'

describe('table sorting', () => {
  const rows = [
    { no: 'INV-0047', client: 'Ayanda Nkosi', amount: 85000 },
    { no: 'INV-0048', client: 'Thandi Mokoena', amount: 106400 },
    { no: 'INV-0046', client: 'Grace Fellowship', amount: 420000 },
  ]

  it('sorts numbers as numbers, both ways', () => {
    expect(sortRows(rows, (r) => r.amount, 'asc').map((r) => r.amount)).toEqual([85000, 106400, 420000])
    expect(sortRows(rows, (r) => r.amount, 'desc').map((r) => r.amount)).toEqual([420000, 106400, 85000])
  })

  it('sorts text the way people read it', () => {
    expect(sortRows(rows, (r) => r.client, 'asc').map((r) => r.client[0])).toEqual(['A', 'G', 'T'])
    expect(compareValues('Item 2', 'Item 10')).toBeLessThan(0)
    expect(compareValues('zanele', 'Zanele')).toBe(0)
  })

  it('keeps equal rows in the order they came in, and leaves the input alone', () => {
    const tied = [
      { id: 'a', n: 1 },
      { id: 'b', n: 1 },
      { id: 'c', n: 0 },
    ]
    expect(sortRows(tied, (r) => r.n, 'asc').map((r) => r.id)).toEqual(['c', 'a', 'b'])
    expect(sortRows(tied, (r) => r.n, 'desc').map((r) => r.id)).toEqual(['a', 'b', 'c'])
    expect(tied.map((r) => r.id)).toEqual(['a', 'b', 'c'])
  })

  it('starts a new column descending and turns round on the second click', () => {
    expect(nextSort(null, 'amount')).toEqual({ key: 'amount', direction: 'desc' })
    expect(nextSort({ key: 'amount', direction: 'desc' }, 'amount')).toEqual({ key: 'amount', direction: 'asc' })
    expect(nextSort({ key: 'amount', direction: 'asc' }, 'amount')).toEqual({ key: 'amount', direction: 'desc' })
    expect(nextSort({ key: 'amount', direction: 'asc' }, 'no')).toEqual({ key: 'no', direction: 'desc' })
  })
})

describe('calendar month', () => {
  it('draws November 2026 as six weeks from Monday 26 October', () => {
    const weeks = monthGrid('2026-11-09')
    expect(weeks).toHaveLength(6)
    expect(weeks.every((week) => week.length === 7)).toBe(true)
    expect(weeks[0]?.[0]).toEqual({ iso: '2026-10-26', day: 26, inMonth: false })
    expect(weeks[0]?.[6]).toEqual({ iso: '2026-11-01', day: 1, inMonth: true })
    expect(weeks[5]?.[6]).toEqual({ iso: '2026-12-06', day: 6, inMonth: false })
    expect(weeks.flat().filter((day) => day.inMonth)).toHaveLength(30)
  })

  it('starts on the 1st when the month begins on a Monday', () => {
    expect(monthGrid('2027-02-01')[0]?.[0]?.iso).toBe('2027-02-01')
    expect(monthGrid('2027-02-01').flat().filter((day) => day.inMonth)).toHaveLength(28)
  })

  it('moves by days across months and years', () => {
    expect(addDays('2026-11-01', -1)).toBe('2026-10-31')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
  })

  it('moves by months and keeps the day inside a shorter month', () => {
    expect(addMonths('2026-11-09', 1)).toBe('2026-12-09')
    expect(addMonths('2026-12-09', 1)).toBe('2027-01-09')
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28')
    expect(addMonths('2026-03-31', -1)).toBe('2026-02-28')
  })

  it('counts weekdays from Monday', () => {
    expect(weekdayIndex('2026-11-09')).toBe(0)
    expect(weekdayIndex('2026-11-01')).toBe(6)
  })

  it('reads a day from a date or from text', () => {
    expect(isoDay('2026-11-09')).toBe('2026-11-09')
    // 23:30 UTC is already the next day in South Africa.
    expect(isoDay(new Date('2026-11-09T23:30:00Z'))).toBe('2026-11-10')
    expect(isoDay('2026-11-09T08:30:00+02:00')).toBe('2026-11-09')
    expect(startOfMonth('2026-11-09')).toBe('2026-11-01')
  })

  it('writes the month and the day in full', () => {
    expect(monthTitle('2026-11-01')).toBe('November 2026')
    expect(dayLabel('2026-11-09')).toBe('Monday 9 November 2026')
  })
})

describe('invoice totals', () => {
  const lines = [
    { description: 'Knotless braids, medium', quantity: 1, unitPrice: 108696 },
    { description: 'Shea butter hair mask', quantity: 1, unitPrice: 16434 },
  ]

  it('adds 15% VAT on top of prices that do not hold it', () => {
    const totals = invoiceTotals(lines, { vat: 'added', payments: [{ label: 'Deposit paid', amount: 37500 }] })
    expect(totals).toEqual({ subtotal: 125130, vat: 18770, total: 143900, due: 106400 })
  })

  it('takes the VAT out of prices that already hold it', () => {
    const inclusive = [
      { description: 'Knotless braids, medium', quantity: 1, unitPrice: 125000 },
      { description: 'Shea butter hair mask', quantity: 1, unitPrice: 18900 },
    ]
    expect(invoiceTotals(inclusive)).toEqual({ subtotal: 125130, vat: 18770, total: 143900, due: 143900 })
  })

  it('charges no VAT for a seller who is not a vendor', () => {
    expect(invoiceTotals(lines, { vat: 'none' })).toEqual({ subtotal: 125130, vat: 0, total: 125130, due: 125130 })
  })

  it('multiplies by quantity and keeps whole cents', () => {
    expect(lineTotal({ description: 'Treatment', quantity: 3, unitPrice: 18900 })).toBe(56700)
    expect(lineTotal({ description: 'Labour, hours', quantity: 1.5, unitPrice: 33333 })).toBe(50000)
    expect(invoiceTotals([{ description: 'Treatment', quantity: 3, unitPrice: 10000 }], { vat: 'added' })).toEqual({
      subtotal: 30000,
      vat: 4500,
      total: 34500,
      due: 34500,
    })
  })

  it('always has subtotal and VAT add up to the total', () => {
    for (const cents of [1, 99, 101, 18900, 33333, 99999]) {
      for (const vat of ['included', 'added'] as const) {
        const totals = invoiceTotals([{ description: 'Item', quantity: 1, unitPrice: cents }], { vat })
        expect(totals.subtotal + totals.vat).toBe(totals.total)
      }
    }
  })

  it('is all zero with no lines', () => {
    expect(invoiceTotals([])).toEqual({ subtotal: 0, vat: 0, total: 0, due: 0 })
  })
})

describe('chart scale', () => {
  it('spreads a sparkline over the width, lowest value at the bottom', () => {
    expect(sparklinePoints([0, 5, 10])).toBe('0.0,24.0 36.0,13.0 72.0,2.0')
  })

  it('runs a flat series along the middle', () => {
    expect(sparklinePoints([4, 4])).toBe('0.0,13.0 72.0,13.0')
  })

  it('draws nothing for fewer than two values', () => {
    expect(sparklinePoints([])).toBe('')
    expect(sparklinePoints([7])).toBe('')
  })

  it('sizes a bar against the top value', () => {
    expect(barPercent(2690000, 2800000)).toBe(96)
    expect(barPercent(50, 50)).toBe(100)
    expect(barPercent(80, 50)).toBe(100)
    expect(barPercent(-5, 50)).toBe(0)
    expect(barPercent(5, 0)).toBe(0)
  })
})

describe('duration', () => {
  it('writes minutes as hours and minutes', () => {
    expect(formatDuration(45)).toBe('45 min')
    expect(formatDuration(240)).toBe('4 h')
    expect(formatDuration(90)).toBe('1 h 30 min')
    expect(formatDuration(0)).toBe('0 min')
  })
})
