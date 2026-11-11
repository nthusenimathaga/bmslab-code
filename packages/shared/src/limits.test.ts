import { describe, expect, it } from 'vitest'
import { isStop, marketingBlocked, publicHolidays } from './limits'

// South Africa is two hours ahead of UTC all year.
const sast = (date: string, time: string) => new Date(`${date}T${time}:00+02:00`)

describe('public holidays', () => {
  it('finds Good Friday and Family Day from Easter', () => {
    // Easter Sunday is 5 April 2026 and 28 March 2027.
    expect(publicHolidays(2026)).toEqual(expect.arrayContaining(['2026-04-03', '2026-04-06']))
    expect(publicHolidays(2027)).toEqual(expect.arrayContaining(['2027-03-26', '2027-03-29']))
  })

  it('adds the Monday after a holiday that falls on a Sunday', () => {
    // 9 August 2026 is a Sunday.
    expect(publicHolidays(2026)).toContain('2026-08-10')
    // 16 June 2026 is a Tuesday: no extra day.
    expect(publicHolidays(2026)).not.toContain('2026-06-17')
  })

  it('has the twelve days of the Act, each once', () => {
    // 16 June 2024 is a Sunday, so that year has a thirteenth day off.
    expect(publicHolidays(2024)).toHaveLength(13)
    expect(publicHolidays(2024).filter((day) => day !== '2024-06-17')).toHaveLength(12)
  })
})

describe('marketing hours', () => {
  it('allows weekdays from 08:00 to 20:00', () => {
    expect(marketingBlocked(sast('2026-11-11', '08:00'))).toBeNull()
    expect(marketingBlocked(sast('2026-11-11', '19:59'))).toBeNull()
    expect(marketingBlocked(sast('2026-11-11', '07:59'))).toMatch(/08:00 and 20:00/)
    expect(marketingBlocked(sast('2026-11-11', '20:00'))).toMatch(/08:00 and 20:00/)
  })

  it('allows Saturdays only from 09:00 to 13:00', () => {
    expect(marketingBlocked(sast('2026-11-14', '09:00'))).toBeNull()
    expect(marketingBlocked(sast('2026-11-14', '08:30'))).toMatch(/Saturdays/)
    expect(marketingBlocked(sast('2026-11-14', '13:00'))).toMatch(/Saturdays/)
  })

  it('blocks Sundays and public holidays all day', () => {
    expect(marketingBlocked(sast('2026-11-15', '11:00'))).toMatch(/Sundays/)
    expect(marketingBlocked(sast('2026-12-16', '11:00'))).toMatch(/public holidays/)
  })

  it('goes by South African time, not the server’s', () => {
    // 18:30 UTC is 20:30 in Johannesburg.
    expect(marketingBlocked(new Date('2026-11-11T18:30:00Z'))).not.toBeNull()
    // 06:30 UTC is 08:30 in Johannesburg.
    expect(marketingBlocked(new Date('2026-11-11T06:30:00Z'))).toBeNull()
  })
})

describe('STOP', () => {
  it('is recognised however it is typed', () => {
    for (const reply of ['STOP', ' stop ', 'Stop.', 'unsubscribe', 'OPT OUT']) expect(isStop(reply)).toBe(true)
  })
  it('is not read into an ordinary reply', () => {
    for (const reply of ['C', 'Please stop by at 3', 'yes']) expect(isStop(reply)).toBe(false)
  })
})
