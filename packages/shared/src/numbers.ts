/**
 * Numbers and rand the South African way, as the government's editorial style guide (GCIS) sets
 * them: a space between thousands, a decimal comma, and R straight before the figure.
 * R3 588, R195,50, 2 000 emails, 12,5%. The space is a no-break space, so a figure never splits
 * across two lines.
 */

const SPACE = '\u00a0'

/** 2 000, 1 234,56. */
export function number(n: number, decimals = 0): string {
  const [whole, part] = Math.abs(n).toFixed(decimals).split('.')
  const grouped = whole!.replace(/\B(?=(\d{3})+(?!\d))/g, SPACE)
  const negative = n < 0 && Number(Math.abs(n).toFixed(decimals)) !== 0
  return `${negative ? '-' : ''}${grouped}${part ? `,${part}` : ''}`
}

/** An amount held in cents: R4 860 when whole, R195,50 when not. */
export function rand(cents: number): string {
  const whole = Math.round(cents) % 100 === 0
  return `${cents < 0 ? '-' : ''}R${number(Math.abs(cents) / 100, whole ? 0 : 2)}`
}

/** A rate in rand, always to two places: R17,81. */
export const randRate = (value: number) => `R${number(value, 2)}`

/** 12,5%. */
export const percent = (value: number, decimals = 0) => `${number(value, decimals)}%`
