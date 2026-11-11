import { businessTypes } from '@bms/shared/studio'
import type { CountryCode } from 'libphonenumber-js/min'
import { PhoneInput } from '../../../components/PhoneInput'

type Phone = { iso: CountryCode; national: string }

/** What the owner tells us about the business: its name, what it does, where it is and its phone number. */
export function BusinessFields(props: {
  name: string
  type: string
  town: string
  phone: Phone
  onName: (name: string) => void
  onType: (type: string) => void
  onTown: (town: string) => void
  onPhone: (phone: Phone) => void
}) {
  return (
    <>
      <label className="lab">
        Business name
        <input className="in" required maxLength={120} value={props.name} onChange={(e) => props.onName(e.target.value)} />
      </label>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 14 }}>
        <label className="lab">
          What you do
          <select className="in" value={props.type} onChange={(e) => props.onType(e.target.value)}>
            {businessTypes.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label className="lab">
          Town or city
          <input className="in" required maxLength={80} value={props.town} onChange={(e) => props.onTown(e.target.value)} />
        </label>
      </div>
      <div className="lab">
        <label htmlFor="phone">Business phone</label>
        <PhoneInput id="phone" iso={props.phone.iso} national={props.phone.national} onChange={props.onPhone} />
      </div>
    </>
  )
}
