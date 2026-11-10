import { toIsoDate } from '../formats'

/*
 * Calendar days are held as YYYY-MM-DD text and moved with UTC arithmetic, so the time zone of the
 * browser can never shift a day.
 */

const DAY_MS = 86_400_000

function toUtc(day: string): Date {
  return new Date(`${day}T00:00:00Z`)
}

function fromUtc(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/** The South African calendar day of a date. A value that is already YYYY-MM-DD is taken as it is. */
export function isoDay(value: string | Date): string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : toIsoDate(value)
}

export function addDays(day: string, days: number): string {
  return fromUtc(new Date(toUtc(day).getTime() + days * DAY_MS))
}

/** The same day of another month. The 31st becomes the last day of a shorter month. */
export function addMonths(day: string, months: number): string {
  const from = toUtc(day)
  const first = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + months, 1))
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  first.setUTCDate(Math.min(from.getUTCDate(), lastDay))
  return fromUtc(first)
}

export function startOfMonth(day: string): string {
  return `${day.slice(0, 7)}-01`
}

export function sameMonth(a: string, b: string): boolean {
  return a.slice(0, 7) === b.slice(0, 7)
}

/** 0 for Monday through 6 for Sunday: the week starts on Monday. */
export function weekdayIndex(day: string): number {
  return (toUtc(day).getUTCDay() + 6) % 7
}

export const weekdays = [
  { short: 'Mon', long: 'Monday' },
  { short: 'Tue', long: 'Tuesday' },
  { short: 'Wed', long: 'Wednesday' },
  { short: 'Thu', long: 'Thursday' },
  { short: 'Fri', long: 'Friday' },
  { short: 'Sat', long: 'Saturday' },
  { short: 'Sun', long: 'Sunday' },
] as const

export type CalendarDay = {
  /** YYYY-MM-DD */
  iso: string
  /** The day of the month, 1 to 31. */
  day: number
  /** False for the days of the months before and after that fill the first and last weeks. */
  inMonth: boolean
}

/**
 * The six weeks a month is drawn in, Monday first. Always six, so the calendar keeps one height
 * from month to month.
 */
export function monthGrid(month: string): CalendarDay[][] {
  const first = startOfMonth(month)
  const start = addDays(first, -weekdayIndex(first))
  return Array.from({ length: 6 }, (_, week) =>
    Array.from({ length: 7 }, (_, weekday) => {
      const iso = addDays(start, week * 7 + weekday)
      return { iso, day: Number(iso.slice(8)), inMonth: sameMonth(iso, first) }
    }),
  )
}

const longFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})

function longParts(day: string) {
  const out: Record<string, string> = {}
  for (const part of longFormat.formatToParts(toUtc(day))) out[part.type] = part.value
  return out as { weekday: string; day: string; month: string; year: string }
}

/** "November 2026": the calendar's heading. */
export function monthTitle(month: string): string {
  const p = longParts(month)
  return `${p.month} ${p.year}`
}

/** "Monday 9 November 2026": a day read out in full. */
export function dayLabel(day: string): string {
  const p = longParts(day)
  return `${p.weekday} ${p.day} ${p.month} ${p.year}`
}
