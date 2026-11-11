import parsePhoneNumber, { type CountryCode } from 'libphonenumber-js/min'

/**
 * Phone numbers are kept in E.164 form (+27821234567). The countries on offer are Southern
 * Africa first, then countries common in South Africa.
 */

type Country = { iso: CountryCode; name: string; dial: string }
export const countryGroups: { title: string; countries: Country[] }[] = [
  {
    title: 'Southern Africa',
    countries: [
      { iso: 'ZA', name: 'South Africa', dial: '+27' },
      { iso: 'BW', name: 'Botswana', dial: '+267' },
      { iso: 'LS', name: 'Lesotho', dial: '+266' },
      { iso: 'SZ', name: 'Eswatini', dial: '+268' },
      { iso: 'NA', name: 'Namibia', dial: '+264' },
      { iso: 'ZW', name: 'Zimbabwe', dial: '+263' },
      { iso: 'MZ', name: 'Mozambique', dial: '+258' },
      { iso: 'ZM', name: 'Zambia', dial: '+260' },
      { iso: 'MW', name: 'Malawi', dial: '+265' },
    ],
  },
  {
    title: 'Popular in South Africa',
    countries: [
      { iso: 'NG', name: 'Nigeria', dial: '+234' },
      { iso: 'GB', name: 'United Kingdom', dial: '+44' },
      { iso: 'IN', name: 'India', dial: '+91' },
      { iso: 'CN', name: 'China', dial: '+86' },
      { iso: 'US', name: 'United States', dial: '+1' },
    ],
  },
]
export const countries = countryGroups.flatMap((g) => g.countries)

/** The number as E.164 if it is valid for the country, else null. */
export function toE164(national: string, iso: CountryCode): string | null {
  const parsed = parsePhoneNumber(national, iso)
  return parsed?.isValid() ? parsed.number : null
}

/** Split a stored E.164 number back into a country and the part the person types. */
export function fromE164(value: string | null): { iso: CountryCode; national: string } {
  const parsed = value ? parsePhoneNumber(value) : undefined
  const country = countries.find((c) => c.iso === parsed?.country)
  return country && parsed ? { iso: country.iso, national: parsed.formatNational() } : { iso: 'ZA', national: '' }
}
