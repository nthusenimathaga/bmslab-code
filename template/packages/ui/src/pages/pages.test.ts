import { describe, expect, it } from 'vitest'
import { defaultOpeningHours } from '../inputs/OpeningHours'
import { stepProgress } from './bookingSteps'
import { hoursLines, openingStatus } from './hours'
import { formatCount, isAppLink, phoneLink, whatsappLink } from './links'

describe('links', () => {
  it('tells pages of the app from links that leave it', () => {
    expect(isAppLink('/')).toBe(true)
    expect(isAppLink('/book?service=braids')).toBe(true)
    expect(isAppLink('../orders')).toBe(true)
    expect(isAppLink('?page=2')).toBe(true)
    expect(isAppLink('https://wa.me/27821234567')).toBe(false)
    expect(isAppLink('//example.com')).toBe(false)
    expect(isAppLink('tel:+27821234567')).toBe(false)
    expect(isAppLink('mailto:hello@example.com')).toBe(false)
    expect(isAppLink('#contact')).toBe(false)
  })

  it('builds a WhatsApp link from a stored number', () => {
    expect(whatsappLink('+27821234567')).toBe('https://wa.me/27821234567')
    expect(whatsappLink('+27 82 123 4567', 'Hi, is 10:30 free?')).toBe(
      'https://wa.me/27821234567?text=Hi%2C%20is%2010%3A30%20free%3F',
    )
  })

  it('builds a link that dials a number', () => {
    expect(phoneLink('+27 82 123 4567')).toBe('tel:+27821234567')
  })

  it('writes counts with a space between thousands', () => {
    expect(formatCount(214)).toBe('214')
    expect(formatCount(1214)).toBe('1 214')
    expect(formatCount(1200300)).toBe('1 200 300')
  })
})

describe('booking steps', () => {
  const steps = [
    { id: 'service', label: 'Choose a service' },
    { id: 'time', label: 'Pick a time' },
    { id: 'details', label: 'Your details' },
    { id: 'pay', label: 'Pay your deposit' },
  ]

  it('places a step among the others', () => {
    expect(stepProgress(steps, 'time')).toEqual({
      index: 1,
      number: 2,
      total: 4,
      percent: 50,
      first: false,
      last: false,
    })
    expect(stepProgress(steps, 'service')).toMatchObject({ number: 1, percent: 25, first: true, last: false })
    expect(stepProgress(steps, 'pay')).toMatchObject({ number: 4, percent: 100, first: false, last: true })
  })

  it('treats an unknown step as the first, and copes with no steps', () => {
    expect(stepProgress(steps, 'nope')).toMatchObject({ index: 0, number: 1, first: true })
    expect(stepProgress([], 'time')).toEqual({ index: 0, number: 0, total: 0, percent: 0, first: true, last: true })
  })
})

describe('opening hours', () => {
  it('joins days in a row that keep the same hours', () => {
    expect(hoursLines(defaultOpeningHours)).toEqual([
      { days: 'Monday – Wednesday', hours: '08:00 – 17:00' },
      { days: 'Thursday – Friday', hours: '08:00 – 19:00' },
      { days: 'Saturday', hours: '08:00 – 14:00' },
      { days: 'Sunday', hours: 'Closed' },
    ])
  })

  it('uses the word given for a closed day', () => {
    const lines = hoursLines(defaultOpeningHours, 'By appointment')
    expect(lines[lines.length - 1]).toEqual({ days: 'Sunday', hours: 'By appointment' })
  })

  it('says whether the business is open, by South African time', () => {
    // 10 November 2026 is a Tuesday: open 08:00 to 17:00.
    expect(openingStatus(defaultOpeningHours, new Date('2026-11-10T10:00:00+02:00'))).toBe('Open today until 17:00')
    expect(openingStatus(defaultOpeningHours, new Date('2026-11-10T07:15:00+02:00'))).toBe('Opens today at 08:00')
    expect(openingStatus(defaultOpeningHours, new Date('2026-11-10T17:00:00+02:00'))).toBe('Closed now')
    // 15 November 2026 is a Sunday.
    expect(openingStatus(defaultOpeningHours, new Date('2026-11-15T10:00:00+02:00'))).toBe('Closed today')
    // Late on Saturday in UTC is already Sunday in South Africa.
    expect(openingStatus(defaultOpeningHours, new Date('2026-11-14T22:30:00Z'))).toBe('Closed today')
  })
})
