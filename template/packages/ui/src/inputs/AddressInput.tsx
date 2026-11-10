import { useState, type ReactNode } from 'react'
import { useFieldIds, type FieldTextProps } from '../atoms/Field'
import { Input } from '../atoms/Input'
import { Select } from '../atoms/Select'
import { isPostalCode, provinces, type Province } from '../formats/address'
import { Compound } from './Compound'
import { useControlled } from './useTextValue'

/** A South African street address. Every part is the text as typed; an empty part is an empty string. */
export type Address = {
  street: string
  suburb: string
  city: string
  province: Province | ''
  /** Four digits. */
  postalCode: string
}

export const emptyAddress: Address = { street: '', suburb: '', city: '', province: '', postalCode: '' }

export type AddressInputProps = FieldTextProps & {
  /** Only South African addresses for now. */
  country?: 'ZA'
  value?: Address
  defaultValue?: Address
  onChange?: (value: Address) => void
  /** Messages for single fields, such as ones a server sent back. */
  errors?: Partial<Record<keyof Address, ReactNode>>
  /** The form field name. The address is posted as JSON. */
  name?: string
  disabled?: boolean
  /** Makes every part of the address required. */
  required?: boolean
  id?: string
  className?: string
}

const provinceOptions = provinces.map((province) => ({ value: province, label: province }))

/** Street, suburb, city, province and postal code as one value. */
export function AddressInput({
  label,
  help,
  error,
  optional,
  hideLabel,
  value,
  defaultValue = emptyAddress,
  onChange,
  errors,
  name,
  disabled,
  required,
  id,
  className,
}: AddressInputProps) {
  const ids = useFieldIds(id)
  const [address, setAddress] = useControlled(value, defaultValue, onChange)
  const [leftPostalCode, setLeftPostalCode] = useState(false)
  const set = (part: Partial<Address>) => setAddress({ ...address, ...part })

  const postalCodeWrong = leftPostalCode && address.postalCode !== '' && !isPostalCode(address.postalCode)
  const shared = { disabled, required }

  return (
    <Compound
      id={ids.id}
      label={label}
      help={help}
      error={error}
      optional={optional}
      hideLabel={hideLabel}
      name={name}
      value={address}
      disabled={disabled}
      className={className}
    >
      <Input
        {...shared}
        id={`${ids.id}-street`}
        label="Street address"
        autoComplete="address-line1"
        value={address.street}
        onChange={(event) => set({ street: event.target.value })}
        error={errors?.street}
      />
      <div className="k-compound-grid">
        <Input
          {...shared}
          id={`${ids.id}-suburb`}
          label="Suburb"
          autoComplete="address-level3"
          value={address.suburb}
          onChange={(event) => set({ suburb: event.target.value })}
          error={errors?.suburb}
        />
        <Input
          {...shared}
          id={`${ids.id}-city`}
          label="City"
          autoComplete="address-level2"
          value={address.city}
          onChange={(event) => set({ city: event.target.value })}
          error={errors?.city}
        />
        <Select
          {...shared}
          id={`${ids.id}-province`}
          label="Province"
          autoComplete="address-level1"
          options={provinceOptions}
          placeholder="Choose a province"
          value={address.province}
          onChange={(event) => set({ province: event.target.value as Province | '' })}
          error={errors?.province}
        />
        <Input
          {...shared}
          id={`${ids.id}-postal-code`}
          label="Postal code"
          autoComplete="postal-code"
          inputMode="numeric"
          maxLength={4}
          value={address.postalCode}
          onChange={(event) => set({ postalCode: event.target.value.replace(/\D/g, '').slice(0, 4) })}
          onBlur={() => setLeftPostalCode(true)}
          error={errors?.postalCode || (postalCodeWrong ? 'A postal code has 4 digits' : undefined)}
        />
      </div>
    </Compound>
  )
}
