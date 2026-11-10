/** Dates read DD/MM/YYYY and times use the 24-hour clock, both in South African Standard Time. */

export const TIME_ZONE = 'Africa/Johannesburg'

const partsFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

function parts(value: Date | string) {
  const date = typeof value === 'string' ? new Date(value) : value
  const out: Record<string, string> = {}
  for (const part of partsFormat.formatToParts(date)) out[part.type] = part.value
  return out as { year: string; month: string; day: string; hour: string; minute: string }
}

/** 14/11/2026 */
export function formatDate(value: Date | string): string {
  const p = parts(value)
  return `${p.day}/${p.month}/${p.year}`
}

/** 14:30 */
export function formatTime(value: Date | string): string {
  const p = parts(value)
  return `${p.hour}:${p.minute}`
}

/** 14/11/2026 14:30 */
export function formatDateTime(value: Date | string): string {
  return `${formatDate(value)} ${formatTime(value)}`
}

/** The calendar day in South Africa as YYYY-MM-DD. */
export function toIsoDate(value: Date | string): string {
  const p = parts(value)
  return `${p.year}-${p.month}-${p.day}`
}

/** Read DD/MM/YYYY as YYYY-MM-DD. Null when it is not a real date. */
export function parseDate(text: string): string | null {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim())
  if (!match) return null
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null
  return date.toISOString().slice(0, 10)
}

/** Read HH:MM on the 24-hour clock as minutes after midnight. Null when it is not a time. */
export function parseTime(text: string): number | null {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(text.trim())
  return match ? Number(match[1]) * 60 + Number(match[2]) : null
}

/** The moment a South African calendar day and time refer to. South Africa is UTC+2 all year. */
export function sastToDate(isoDate: string, time: string): Date {
  return new Date(`${isoDate}T${time.padStart(5, '0')}:00+02:00`)
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const

export type DateWords = { weekday: string; day: number; month: string; year: number }

/** A YYYY-MM-DD day in words for labels: { weekday: 'Sat', day: 14, month: 'Nov', year: 2026 }. Null when it is not a real date. */
export function dateWords(isoDate: string): DateWords | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate)
  if (!match) return null
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null
  return { weekday: WEEKDAYS[date.getUTCDay()]!, day, month: MONTHS[month - 1]!, year }
}

/** A YYYY-MM-DD day as 14 Nov 2026. */
export function formatDateWords(isoDate: string): string {
  const words = dateWords(isoDate)
  return words ? `${words.day} ${words.month} ${words.year}` : isoDate
}

/** Minutes after midnight as HH:MM, the form times are stored in. */
export function minutesToTime(minutes: number): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`
}

/** Add the slashes as someone types the digits of a date. Text that already has a slash is left as typed. */
export function formatDateTyping(text: string): string {
  const cleaned = text.replace(/[.\-\s]/g, '/').replace(/[^\d/]/g, '')
  if (cleaned.includes('/')) return cleaned.slice(0, 10)
  return [cleaned.slice(0, 2), cleaned.slice(2, 4), cleaned.slice(4, 8)].filter(Boolean).join('/')
}

/** Add the colon as someone types the digits of a time. Also reads 8.30 and 08h30 as 8:30 and 08:30. */
export function formatTimeTyping(text: string): string {
  const cleaned = text.replace(/[.hH]/g, ':').replace(/[^\d:]/g, '')
  if (cleaned.includes(':')) return cleaned.slice(0, 5)
  if (cleaned.length <= 2) return cleaned
  // 830 can only mean 8:30, because there is no hour 83.
  const hourDigits = Number(cleaned.slice(0, 2)) <= 23 ? 2 : 1
  return `${cleaned.slice(0, hourDigits)}:${cleaned.slice(hourDigits, hourDigits + 2)}`
}
