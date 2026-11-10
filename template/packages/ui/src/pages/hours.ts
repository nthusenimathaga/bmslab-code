import { dateWords, formatTime, toIsoDate } from '../formats/dates'
import { weekdays, type OpeningHoursValue, type Weekday } from '../inputs/OpeningHours'

const dayNames: Record<Weekday, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
}

export type HoursLine = {
  /** One day, or a run of days that keep the same hours: "Monday – Wednesday". */
  days: string
  /** "08:00 – 17:00", or the word for a closed day. */
  hours: string
}

/** A week of opening hours as lines to read, with days in a row that keep the same hours joined into one line. */
export function hoursLines(hours: OpeningHoursValue, closedLabel = 'Closed'): HoursLine[] {
  const runs: { from: Weekday; to: Weekday; hours: string }[] = []
  for (const day of weekdays) {
    const { open, from, to } = hours[day]
    const text = open ? `${from} – ${to}` : closedLabel
    const last = runs[runs.length - 1]
    if (last && last.hours === text) last.to = day
    else runs.push({ from: day, to: day, hours: text })
  }
  return runs.map((run) => ({
    days: run.from === run.to ? dayNames[run.from] : `${dayNames[run.from]} – ${dayNames[run.to]}`,
    hours: run.hours,
  }))
}

/**
 * Whether the business is open right now, in words for the home page: "Open today until 17:00",
 * "Opens today at 08:00", "Closed now" after closing time, or "Closed today". South African time.
 */
export function openingStatus(hours: OpeningHoursValue, now: Date = new Date()): string {
  const weekday = dateWords(toIsoDate(now))?.weekday.toLowerCase() as Weekday | undefined
  const today = weekday ? hours[weekday] : undefined
  if (!today?.open) return 'Closed today'
  const time = formatTime(now)
  if (time < today.from) return `Opens today at ${today.from}`
  if (time >= today.to) return 'Closed now'
  return `Open today until ${today.to}`
}
