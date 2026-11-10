import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js'

export type PhoneCountry = { code: CountryCode; name: string; dial: string; sample: string; group?: string }

/** The country picker's list: Southern Africa first, then countries common in South Africa. */
export const phoneCountries: PhoneCountry[] = [
  { code: 'ZA', name: 'South Africa', dial: '+27', sample: '082 123 4567', group: 'Southern Africa' },
  { code: 'BW', name: 'Botswana', dial: '+267', sample: '71 234 567' },
  { code: 'LS', name: 'Lesotho', dial: '+266', sample: '5012 3456' },
  { code: 'SZ', name: 'Eswatini', dial: '+268', sample: '7612 3456' },
  { code: 'NA', name: 'Namibia', dial: '+264', sample: '81 123 4567' },
  { code: 'ZW', name: 'Zimbabwe', dial: '+263', sample: '71 234 5678' },
  { code: 'MZ', name: 'Mozambique', dial: '+258', sample: '82 123 4567' },
  { code: 'GB', name: 'United Kingdom', dial: '+44', sample: '7700 900123', group: 'Popular in South Africa' },
  { code: 'NG', name: 'Nigeria', dial: '+234', sample: '803 123 4567' },
  { code: 'IN', name: 'India', dial: '+91', sample: '98765 43210' },
]

/**
 * Read a phone number typed in local or international form.
 * Returns it in E.164 form (+27821234567), the form numbers are stored in, or null when it is not valid.
 */
export function parsePhone(text: string, country: CountryCode = 'ZA'): string | null {
  const parsed = parsePhoneNumberFromString(text, country)
  if (!parsed?.isValid()) return null
  // South African numbers always have nine digits after +27.
  if (parsed.country === 'ZA' && parsed.nationalNumber.length !== 9) return null
  return parsed.number
}

/** Show a stored number the way people in that country write it: 082 123 4567. */
export function formatPhone(e164: string): string {
  const parsed = parsePhoneNumberFromString(e164)
  if (!parsed) return e164
  return parsed.country === 'ZA' ? parsed.formatNational() : parsed.formatInternational()
}

/** The country a stored number belongs to, as a two-letter code. Null when the number cannot be read. */
export function phoneCountryOf(e164: string): CountryCode | null {
  return parsePhoneNumberFromString(e164)?.country ?? null
}

/** A stored number without its dialling code, the way it is dialled inside its own country: 082 123 4567. */
export function formatPhoneNational(e164: string): string {
  return parsePhoneNumberFromString(e164)?.formatNational() ?? e164
}
