import { businessTypes } from '@bms/shared/studio'
import type { CountryCode } from 'libphonenumber-js/min'
import { Combobox } from '../../../components/Combobox'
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
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
          gap: 14,
        }}
      >
        <div className="lab">
          <label htmlFor="what">What you do</label>
          <Combobox id="what" required maxLength={60} placeholder="Search or type" value={props.type} options={businessTypes} onChange={props.onType} />
        </div>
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
