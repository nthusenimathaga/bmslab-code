import { formatPhone, parsePhone } from '../formats/phone'

/** Whether the text is a whole email address: a name, an @, and a domain with a dot in it. */
export function isEmail(text: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim())
}

/**
 * Where a code was sent, written for the screen. A phone number is written the local way with its
 * middle hidden (082 *** 4567). Anything else, such as an email address or a number that is already
 * masked, is shown as given.
 */
export function maskDestination(destination: string): string {
  // An address can start with digits that read as a phone number, so it is ruled out first.
  if (destination.includes('@')) return destination
  const e164 = parsePhone(destination)
  if (!e164) return destination

  const written = formatPhone(e164)
  // The first group (082, or the dialling code) and the last four digits stay readable.
  const start = written.indexOf(' ') + 1
  const chars = written.split('')
  let kept = 0
  for (let i = chars.length - 1; i >= start; i--) {
    if (!/\d/.test(chars[i]!)) continue
    if (kept < 4) kept++
    else chars[i] = '*'
  }
  return chars.join('')
}

/** Whole seconds left until a moment, both given in milliseconds. Never below zero. */
export function secondsLeft(until: number, now: number): number {
  return Math.max(0, Math.ceil((until - now) / 1000))
}

/** Seconds as minutes and seconds, the way a countdown is written: 0:42. */
export function formatCountdown(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}
