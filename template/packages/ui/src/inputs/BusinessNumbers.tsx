import type { ReactNode } from 'react'
import { useFieldIds, type FieldTextProps } from '../atoms/Field'
import { formatCipcNumber, isCipcNumber, isVatNumber } from '../formats/business'
import { Compound } from './Compound'
import { useControlled } from './useTextValue'
import { ValueInput, type ValueInputProps, type ValueShape } from './ValueInput'

const vatShape: ValueShape<string> = {
  read: (text) => (isVatNumber(text) ? text.replace(/\s/g, '') : null),
  write: (vat) => vat,
  typing: (text) => text.replace(/\D/g, '').slice(0, 10),
  problem: () => 'A VAT number has 10 digits and starts with 4',
}

export type VatNumberInputProps = ValueInputProps<string>

/** A VAT number: 10 digits starting with 4. Only the shape is checked, not whether SARS knows it. */
export function VatNumberInput(props: VatNumberInputProps) {
  return <ValueInput inputMode="numeric" {...props} shape={vatShape} />
}

const cipcShape: ValueShape<string> = {
  read: (text) => (isCipcNumber(text) ? text.trim() : null),
  write: (cipc) => cipc,
  typing: formatCipcNumber,
  problem: () => 'Write it as year/number/type, like 2019/123456/07',
}

export type CipcNumberInputProps = ValueInputProps<string>

/** A CIPC company registration number, such as 2019/123456/07. The slashes are added as the digits are typed. */
export function CipcNumberInput(props: CipcNumberInputProps) {
  return <ValueInput inputMode="numeric" placeholder="2019/123456/07" {...props} shape={cipcShape} />
}

/** A business's two official numbers. Each is null while it is empty or not valid yet. */
export type BusinessNumbersValue = { vatNumber: string | null; cipcNumber: string | null }

export type BusinessNumbersProps = FieldTextProps & {
  value?: BusinessNumbersValue
  defaultValue?: BusinessNumbersValue
  onChange?: (value: BusinessNumbersValue) => void
  /** Messages for one of the two fields, such as ones a server sent back. */
  errors?: { vatNumber?: ReactNode; cipcNumber?: ReactNode }
  /** The form field name. The value is posted as JSON. */
  name?: string
  disabled?: boolean
  /** Makes the CIPC number required. The VAT number is always optional: not every business is registered for VAT. */
  required?: boolean
  id?: string
  className?: string
}

/** The VAT number and CIPC registration fields together, as one value. */
export function BusinessNumbers({
  label,
  help,
  error,
  optional,
  hideLabel,
  value,
  defaultValue = { vatNumber: null, cipcNumber: null },
  onChange,
  errors,
  name,
  disabled,
  required,
  id,
  className,
}: BusinessNumbersProps) {
  const ids = useFieldIds(id)
  const [numbers, setNumbers] = useControlled(value, defaultValue, onChange)

  return (
    <Compound
      id={ids.id}
      label={label}
      help={help}
      error={error}
      optional={optional}
      hideLabel={hideLabel}
      name={name}
      value={numbers}
      disabled={disabled}
      className={className}
    >
      <VatNumberInput
        id={`${ids.id}-vat`}
        label="VAT number"
        optional
        help="10 digits, starts with 4"
        error={errors?.vatNumber}
        value={numbers.vatNumber}
        onChange={(vatNumber) => setNumbers({ ...numbers, vatNumber })}
        disabled={disabled}
      />
      <CipcNumberInput
        id={`${ids.id}-cipc`}
        label="CIPC registration"
        error={errors?.cipcNumber}
        value={numbers.cipcNumber}
        onChange={(cipcNumber) => setNumbers({ ...numbers, cipcNumber })}
        disabled={disabled}
        required={required}
      />
    </Compound>
  )
}
