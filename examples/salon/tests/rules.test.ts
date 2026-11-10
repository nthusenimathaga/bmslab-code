import { slotTimes, weekdayOf } from '@app/shared'
import { expect, test } from 'vitest'

test('a weekday offers half-hourly starts from 08:00 that end by 17:00', () => {
  // 10 November 2026 is a Tuesday.
  expect(weekdayOf('2026-11-10')).toBe(2)
  const hourLong = slotTimes('2026-11-10', 60)
  expect(hourLong[0]).toBe('08:00')
  expect(hourLong.at(-1)).toBe('16:00')
  expect(hourLong).toHaveLength(17)
})

test('a long service has to start earlier', () => {
  expect(slotTimes('2026-11-10', 180).at(-1)).toBe('14:00')
})

test('Saturday closes at 14:00 and Sunday is closed', () => {
  expect(slotTimes('2026-11-14', 60).at(-1)).toBe('13:00')
  expect(slotTimes('2026-11-15', 60)).toEqual([])
})
