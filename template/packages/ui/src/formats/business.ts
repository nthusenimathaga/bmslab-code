/**
 * VAT numbers are 10 digits starting with 4. This checks the format only:
 * whether the number is registered can only be confirmed with SARS.
 */
export function isVatNumber(value: string): boolean {
  return /^4\d{9}$/.test(value.replace(/\s/g, ''))
}

/** CIPC registration numbers look like 2019/123456/07: year, six digits, two-digit entity type. */
export function isCipcNumber(value: string, today: Date = new Date()): boolean {
  const match = /^(\d{4})\/(\d{6})\/(\d{2})$/.exec(value.trim())
  if (!match) return false
  const year = Number(match[1])
  return year >= 1800 && year <= today.getFullYear()
}

/** Add the slashes as someone types the digits of a CIPC number. */
export function formatCipcNumber(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 12)
  return [digits.slice(0, 4), digits.slice(4, 10), digits.slice(10, 12)].filter(Boolean).join('/')
}
