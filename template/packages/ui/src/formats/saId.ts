/**
 * South African ID numbers: 13 digits laid out as YYMMDD SSSS C A Z.
 *   YYMMDD  date of birth
 *   SSSS    0000-4999 female, 5000-9999 male
 *   C       0 for a citizen, anything else for a permanent resident
 *   A       no longer carries meaning
 *   Z       check digit (Luhn)
 */
export type SaIdInfo = {
  /** Date of birth as YYYY-MM-DD. */
  birthDate: string
  gender: 'female' | 'male'
  citizen: boolean
}

function luhnValid(digits: string): boolean {
  let sum = 0
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i])
    if (i % 2 === 1) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
  }
  return sum % 10 === 0
}

/** Read an ID number. Returns what it encodes, or null when it is not a valid ID number. */
export function parseSaId(value: string, today: Date = new Date()): SaIdInfo | null {
  const id = value.replace(/\s/g, '')
  if (!/^\d{13}$/.test(id) || !luhnValid(id)) return null

  const yy = Number(id.slice(0, 2))
  const month = Number(id.slice(2, 4))
  const day = Number(id.slice(4, 6))
  // Two-digit year: nobody is born in the future, so a year past this one belongs to the 1900s.
  const year = yy <= today.getFullYear() % 100 ? 2000 + yy : 1900 + yy
  const birth = new Date(Date.UTC(year, month - 1, day))
  const real = birth.getUTCFullYear() === year && birth.getUTCMonth() === month - 1 && birth.getUTCDate() === day
  if (!real || birth.getTime() > today.getTime()) return null

  return {
    birthDate: birth.toISOString().slice(0, 10),
    gender: Number(id.slice(6, 10)) < 5000 ? 'female' : 'male',
    citizen: id[10] === '0',
  }
}

export function isSaId(value: string, today?: Date): boolean {
  return parseSaId(value, today) !== null
}

/**
 * Passport numbers differ by country, so this checks the shape only: 6 to 12 letters and digits.
 * A South African passport is a letter followed by eight digits.
 */
export function isPassportNumber(value: string): boolean {
  return /^[A-Za-z0-9]{6,12}$/.test(value.replace(/\s/g, ''))
}
