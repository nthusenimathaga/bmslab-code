import parsePhoneNumber, { type CountryCode } from 'libphonenumber-js/min'
import { useState } from 'react'
import { Icon, useDismiss } from './ui'

/**
 * A phone number with a country picker: Southern Africa first, then countries common in
 * South Africa. The value handed back is in E.164 form (+27821234567), or null while the
 * number is not valid for the chosen country.
 */

type Shape = { p: string; c: string }
const rect = (x: number, y: number, w: number, h: number, c: string): Shape => ({ p: `${x},${y} ${x + w},${y} ${x + w},${y + h} ${x},${y + h}`, c })
const poly = (p: string, c: string): Shape => ({ p, c })
const bands = (colours: string[]) => colours.map((c, i) => rect(0, (i * 16) / colours.length, 24, 16 / colours.length + 0.05, c))

// Simplified flags, drawn on a 24 by 16 grid.
const flags: Record<string, Shape[]> = {
  ZA: [rect(0, 0, 24, 8, '#E03C31'), rect(0, 8, 24, 8, '#001489'), poly('0,0 4,0 12,5.4 24,5.4 24,10.6 12,10.6 4,16 0,16', '#FFFFFF'), poly('0,0 2.4,0 11,6.6 24,6.6 24,9.4 11,9.4 2.4,16 0,16', '#007749'), poly('0,2.6 8.6,8 0,13.4', '#FFB81C'), poly('0,4.2 6.2,8 0,11.8', '#000000')],
  BW: [rect(0, 0, 24, 16, '#75AADB'), rect(0, 6, 24, 4, '#FFFFFF'), rect(0, 6.8, 24, 2.4, '#000000')],
  LS: bands(['#00209F', '#FFFFFF', '#009543']),
  SZ: [rect(0, 0, 24, 16, '#3E5EB9'), rect(0, 3, 24, 10, '#FFD900'), rect(0, 4, 24, 8, '#B10C0C'), poly('7,8 12,5.6 17,8 12,10.4', '#FFFFFF')],
  NA: [rect(0, 0, 24, 16, '#FFFFFF'), poly('0,0 17,0 0,12', '#003580'), poly('7,16 24,4 24,16', '#009543'), poly('0,14 20,0 24,0 24,2 4,16 0,16', '#D21034')],
  ZW: [...bands(['#319208', '#FFD200', '#DE2010', '#000000', '#DE2010', '#FFD200', '#319208']), poly('0,0 10,8 0,16', '#FFFFFF')],
  MZ: [rect(0, 0, 24, 5, '#007168'), rect(0, 5, 24, 6, '#FFFFFF'), rect(0, 5.6, 24, 4.8, '#000000'), rect(0, 11, 24, 5, '#FCE100'), poly('0,0 10,8 0,16', '#D21034')],
  ZM: [rect(0, 0, 24, 16, '#198A00'), rect(15, 6.5, 3, 9.5, '#DE2010'), rect(18, 6.5, 3, 9.5, '#000000'), rect(21, 6.5, 3, 9.5, '#EF7D00')],
  MW: [...bands(['#000000', '#CE1126', '#339E35']), poly('9,5.4 12,2.6 15,5.4', '#CE1126')],
  NG: [rect(0, 0, 8, 16, '#008751'), rect(8, 0, 8, 16, '#FFFFFF'), rect(16, 0, 8, 16, '#008751')],
  GB: [rect(0, 0, 24, 16, '#012169'), poly('0,0 2.6,0 24,14.2 24,16 21.4,16 0,1.8', '#FFFFFF'), poly('24,0 24,1.8 2.6,16 0,16 0,14.2 21.4,0', '#FFFFFF'), rect(0, 5.3, 24, 5.4, '#FFFFFF'), rect(9.3, 0, 5.4, 16, '#FFFFFF'), rect(0, 6.4, 24, 3.2, '#C8102E'), rect(10.4, 0, 3.2, 16, '#C8102E')],
  IN: [...bands(['#FF9933', '#FFFFFF', '#138808']), poly('12,6.2 13.3,6.7 13.8,8 13.3,9.3 12,9.8 10.7,9.3 10.2,8 10.7,6.7', '#000080')],
  CN: [rect(0, 0, 24, 16, '#DE2910'), poly('4.5,1.6 5.3,3.6 7.4,3.6 5.7,4.9 6.3,7 4.5,5.7 2.7,7 3.3,4.9 1.6,3.6 3.7,3.6', '#FFDE00')],
  US: [rect(0, 0, 24, 16, '#FFFFFF'), ...[0, 2, 4, 6, 8, 10, 12].map((i) => rect(0, (i * 16) / 13, 24, 16 / 13, '#B22234')), rect(0, 0, 10, 8.6, '#3C3B6E')],
}

type Country = { iso: CountryCode; name: string; dial: string }
const groups: { title: string; countries: Country[] }[] = [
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
const all = groups.flatMap((g) => g.countries)

const Flag = ({ iso }: { iso: string }) => (
  <svg className="flag" viewBox="0 0 24 16" aria-hidden="true">
    {(flags[iso] ?? []).map((s, i) => (
      <polygon key={i} points={s.p} fill={s.c} />
    ))}
  </svg>
)

/** The number as E.164 if it is valid for the country, else null. */
export function toE164(national: string, iso: CountryCode): string | null {
  const parsed = parsePhoneNumber(national, iso)
  return parsed?.isValid() ? parsed.number : null
}

/** Split a stored E.164 number back into a country and the part the person types. */
export function fromE164(value: string | null): { iso: CountryCode; national: string } {
  const parsed = value ? parsePhoneNumber(value) : undefined
  const country = all.find((c) => c.iso === parsed?.country)
  return country && parsed ? { iso: country.iso, national: parsed.formatNational() } : { iso: 'ZA', national: '' }
}

export function PhoneField(props: {
  id: string
  iso: CountryCode
  national: string
  onChange: (next: { iso: CountryCode; national: string }) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const ref = useDismiss(open, () => setOpen(false))
  const current = all.find((c) => c.iso === props.iso) ?? all[0]!
  const q = query.trim().toLowerCase()

  return (
    <div className="phone" ref={ref}>
      <div className="phone-box">
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={`Country code: ${current.name} ${current.dial}`}
          onClick={() => setOpen(!open)}
        >
          <Flag iso={current.iso} />
          <span>{current.dial}</span>
          <Icon name="chevronDown" size={12} stroke={2} />
        </button>
        <span className="bar" aria-hidden="true" />
        <input
          id={props.id}
          type="tel"
          autoComplete="tel-national"
          placeholder="12 345 6789"
          value={props.national}
          onChange={(e) => props.onChange({ iso: props.iso, national: e.target.value })}
        />
      </div>
      {open && (
        <div className="countries" role="listbox" aria-label="Country code">
          <label className="find">
            <Icon name="search" size={14} stroke={2} />
            <span className="sr">Search countries</span>
            <input type="search" placeholder="Search country or code" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
          </label>
          <div className="list">
            {groups.map((group) => {
              const matches = group.countries.filter((c) => !q || c.name.toLowerCase().includes(q) || c.dial.includes(q))
              if (!matches.length) return null
              return (
                <div key={group.title}>
                  <p className="group">{group.title}</p>
                  {matches.map((c) => (
                    <button
                      key={c.iso}
                      type="button"
                      className="cci"
                      role="option"
                      aria-selected={c.iso === props.iso}
                      onClick={() => {
                        props.onChange({ iso: c.iso, national: props.national })
                        setOpen(false)
                        setQuery('')
                      }}
                    >
                      <Flag iso={c.iso} />
                      <span className="grow">{c.name}</span>
                      <span className="dial">{c.dial}</span>
                    </button>
                  ))}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
