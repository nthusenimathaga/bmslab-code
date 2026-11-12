/**
 * The rules every message an app sends is held to, whatever the app's own code does.
 * Nothing here touches Node, so the studio can explain the same rules it shows.
 */

/** Emails all apps together may send in an hour, to begin with. It rises as the sending record grows. */
export const EMAIL_HOURLY_CAP = 200

/**
 * An app's sending is stopped well before the mail provider would pause the whole account
 * (Resend: 4% bounces, 0.08% complaints). Counted over the app's last week of email, once
 * there is enough of it to mean something.
 */
export const BOUNCE_LIMIT = 0.02
export const COMPLAINT_LIMIT = 0.0005
export const RATE_MIN_EMAILS = 50

/**
 * A Live app that writes to this many different people within an hour is flagged for a person
 * to look at: it is how sending to an imported list shows.
 */
export const BULK_RECIPIENTS_PER_HOUR = 50

/** Outside calls each connector of an app may make in a minute. */
export const CONNECTOR_CALLS_PER_MINUTE = 60

/** Credits can be bought in these packs. Top-up credits never expire. */
export const topUpPacks = [
  { credits: 500, priceCents: 25_000 },
  { credits: 1500, priceCents: 70_000 },
  { credits: 5000, priceCents: 220_000 },
] as const

/** How long after a failed monthly charge building carries on. Published apps keep running after it too. */
export const GRACE_DAYS = 7

/** Below this share of the monthly allowance, the owner is told credits are running low. */
export const LOW_CREDITS_SHARE = 0.15

const pad = (n: number) => String(n).padStart(2, '0')
const iso = (year: number, month: number, day: number) => `${year}-${pad(month)}-${pad(day)}`

/** Easter Sunday, by the Gregorian calendar's own arithmetic. */
function easter(year: number): Date {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(Date.UTC(year, month - 1, day))
}

/**
 * South Africa's public holidays in a year, as YYYY-MM-DD: the twelve in the Public Holidays
 * Act, and the Monday after any that falls on a Sunday.
 */
export function publicHolidays(year: number): string[] {
  const sunday = easter(year)
  const offset = (days: number) => {
    const day = new Date(sunday.getTime() + days * 86_400_000)
    return iso(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate())
  }
  const fixed = [
    [1, 1],
    [3, 21],
    [4, 27],
    [5, 1],
    [6, 16],
    [8, 9],
    [9, 24],
    [12, 16],
    [12, 25],
    [12, 26],
  ] as const
  const days = [...fixed.map(([month, day]) => iso(year, month, day)), offset(-2), offset(1)]
  for (const [month, day] of fixed) {
    const date = new Date(Date.UTC(year, month - 1, day))
    if (date.getUTCDay() === 0) {
      const monday = new Date(date.getTime() + 86_400_000)
      days.push(iso(monday.getUTCFullYear(), monday.getUTCMonth() + 1, monday.getUTCDate()))
    }
  }
  return [...new Set(days)].sort()
}

/** A moment as South Africa's clock shows it. The country keeps one time all year, two hours ahead of UTC. */
function southAfrican(now: Date) {
  const local = new Date(now.getTime() + 2 * 60 * 60 * 1000)
  return {
    date: iso(local.getUTCFullYear(), local.getUTCMonth() + 1, local.getUTCDate()),
    year: local.getUTCFullYear(),
    weekday: local.getUTCDay(),
    hour: local.getUTCHours() + local.getUTCMinutes() / 60,
  }
}

/**
 * Why marketing may not be sent at this moment, or null when it may. The Consumer Protection
 * Act's times: not on Sundays or public holidays, Saturdays only from 09:00 to 13:00, and other
 * days only from 08:00 to 20:00. Reminders and sign-in codes are not marketing and go at any time.
 */
export function marketingBlocked(now = new Date()): string | null {
  const { date, year, weekday, hour } = southAfrican(now)
  if (weekday === 0) return 'Marketing messages are not sent on Sundays.'
  if (publicHolidays(year).includes(date)) return 'Marketing messages are not sent on public holidays.'
  if (weekday === 6) return hour >= 9 && hour < 13 ? null : 'On Saturdays, marketing messages are only sent between 09:00 and 13:00.'
  return hour >= 8 && hour < 20 ? null : 'Marketing messages are only sent between 08:00 and 20:00.'
}

/** Words a reply can open with to stop an app's texts. */
const stopWords = ['stop', 'unsubscribe', 'optout', 'opt out', 'cancel all', 'end', 'quit']

/** Whether a reply by SMS asks for no more messages. */
export function isStop(reply: string): boolean {
  const text = reply.trim().toLowerCase().replace(/[.!]+$/, '')
  return stopWords.includes(text)
}
