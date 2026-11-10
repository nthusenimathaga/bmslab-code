/** The digits in a piece of typed or pasted text. */
export function otpDigits(text: string): string {
  return text.replace(/\D/g, '')
}

/** A code, whole or partly typed, laid out in its boxes. */
export function otpCells(code: string | null | undefined, length: number): string[] {
  const digits = otpDigits(code ?? '')
  return Array.from({ length }, (_, index) => digits[index] ?? '')
}

/**
 * Put typed or pasted digits into the boxes, starting at `index`. Digits that do not fit are dropped.
 * Returns the new boxes and the box that should take focus next.
 */
export function fillOtp(cells: string[], index: number, typed: string): { cells: string[]; focus: number } {
  const digits = otpDigits(typed)
  const next = [...cells]
  for (let i = 0; i < digits.length && index + i < next.length; i++) next[index + i] = digits[i]!
  return { cells: next, focus: Math.min(index + digits.length, next.length - 1) }
}

/** The whole code once every box is filled, otherwise null. */
export function otpCode(cells: string[]): string | null {
  return cells.every(Boolean) ? cells.join('') : null
}
