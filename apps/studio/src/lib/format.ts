import type { AppStatus } from '@bms/shared/workspace'

export function initials(person: { name: string | null; email: string }): string {
  const words = (person.name ?? person.email.split('@')[0] ?? '').split(/[\s._-]+/).filter(Boolean)
  return ((words[0]?.[0] ?? '') + (words.length > 1 ? (words.at(-1)?.[0] ?? '') : '')).toUpperCase() || '?'
}

const day = 24 * 60 * 60 * 1000

/** "4 min ago", "Yesterday", "3 Nov". */
export function ago(when: string | null): string {
  if (!when) return 'Never'
  const then = new Date(when)
  const minutes = Math.floor((Date.now() - then.getTime()) / 60_000)
  if (minutes < 1) return 'Now'
  if (minutes < 60) return `${minutes} min ago`
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} ${minutes < 120 ? 'hour' : 'hours'} ago`
  if (minutes < 2 * 24 * 60 && new Date(Date.now() - day).getDate() === then.getDate()) return 'Yesterday'
  return then.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })
}

/** When a limit starts again: "Resets in 3 hr 20 min", "Resets Monday", "Resets 13 Dec". */
export function resets(at: string): string {
  const then = new Date(at)
  const minutes = Math.max(1, Math.round((then.getTime() - Date.now()) / 60_000))
  if (minutes < 60) return `Resets in ${minutes} min`
  if (minutes < 24 * 60) return `Resets in ${Math.floor(minutes / 60)} hr${minutes % 60 ? ` ${minutes % 60} min` : ''}`
  if (minutes < 7 * 24 * 60) return `Resets ${then.toLocaleDateString('en-ZA', { weekday: 'long', timeZone: 'Africa/Johannesburg' })}`
  return `Resets ${then.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', timeZone: 'Africa/Johannesburg' })}`
}

/** "950", "2k", "1.5k", "20k": a count, with thousands as k. */
export const count = (n: number) => (n < 1000 ? String(n) : `${Math.round(n / 100) / 10}k`)

/** The colour of the dot beside an app's status: orange when the owner is needed, navy while work is under way. */
export const statusDot: Record<AppStatus, string> = {
  draft: 'dot',
  queued: 'dot navy',
  building: 'dot navy',
  waiting: 'dot orange',
  paused: 'dot orange',
  attention: 'dot orange',
  ready: 'dot green',
  review: 'dot orange',
  live: 'dot green',
}

/** "412 KB", "2.4 MB", "1 GB". */
export function bytes(n: number): string {
  if (n < 1000) return `${n} B`
  if (n < 1_000_000) return `${Math.round(n / 1000)} KB`
  if (n < 1_000_000_000) return `${(n / 1_000_000).toFixed(n < 10_000_000 ? 1 : 0)} MB`
  return `${(n / 1_000_000_000).toFixed(n % 1_000_000_000 ? 1 : 0)} GB`
}

/** "Today 10:12", "Yesterday 08:00", "8 Nov 13:02". */
export function when(at: string): string {
  const then = new Date(at)
  const time = then.toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit', hour12: false })
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(then).setHours(0, 0, 0, 0)) / day)
  if (days === 0) return `Today ${time}`
  if (days === 1) return `Yesterday ${time}`
  return `${then.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })} ${time}`
}

/** An amount held in cents, as "R4,860" or "R195.50". */
export function rand(cents: number): string {
  const whole = cents % 100 === 0
  return `R${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`
}

/** What a table cell holds, as the dashboard shows it. Timestamps read as dates; long text is cut. */
export function cellText(value: string | number | boolean | null): string {
  if (value === null) return '—'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(value)) {
    return new Date(value).toLocaleString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
  }
  const text = String(value)
  return text.length > 80 ? `${text.slice(0, 77)}…` : text
}

/** "price_cents" as a heading: "Price cents". */
export const heading = (name: string) => (name.charAt(0).toUpperCase() + name.slice(1)).replaceAll('_', ' ')
