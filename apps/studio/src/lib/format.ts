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

export const credits = (n: number) => n.toLocaleString('en-US')

/** The colour of the dot beside an app's status: orange when the owner is needed, navy while work is under way. */
export const statusDot: Record<AppStatus, string> = {
  draft: 'dot',
  queued: 'dot navy',
  building: 'dot navy',
  waiting: 'dot orange',
  paused: 'dot orange',
  attention: 'dot orange',
  ready: 'dot green',
}
