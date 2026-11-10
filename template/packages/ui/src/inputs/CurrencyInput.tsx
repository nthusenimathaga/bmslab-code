import type { ReactNode } from 'react'
import { Field, useFieldIds } from '../atoms/Field'
import { Switch } from '../atoms/Switch'
import { cn } from '../foundations/cn'
import { VAT_RATE, addVat, formatRand, parseRand } from '../formats/money'
import { useControlled } from './useTextValue'
import { ValueInput, type ValueInputProps, type ValueShape } from './ValueInput'

export type VatSwitchProps = {
  label?: ReactNode
  /** Keeps the label for screen readers but does not draw it. */
  hideLabel?: boolean
  /** Whether prices include VAT, when the parent holds it. */
  checked?: boolean
  defaultChecked?: boolean
  onChange?: (includesVat: boolean) => void
  /** With a name the switch is sent with its form: "on" when prices include VAT, nothing when they do not. */
  name?: string
  disabled?: boolean
  id?: string
  className?: string
}

/** The Includes-VAT switch. Beside it, it says what the choice means: 15% included, or added at checkout. */
export function VatSwitch({
  label = 'Includes VAT',
  hideLabel,
  checked,
  defaultChecked = true,
  onChange,
  name,
  disabled,
  id,
  className,
}: VatSwitchProps) {
  const ids = useFieldIds(id)
  const [includesVat, setIncludesVat] = useControlled(checked, defaultChecked, onChange)

  return (
    <Field group label={label} hideLabel={hideLabel} htmlFor={ids.id} className={className}>
      <Switch
        id={ids.id}
        className="k-vat"
        aria-labelledby={ids.labelId}
        description={includesVat ? `${Math.round(VAT_RATE * 100)}% included` : 'Added at checkout'}
        checked={includesVat}
        onChange={setIncludesVat}
        name={name}
        disabled={disabled}
      />
    </Field>
  )
}

export type CurrencyInputProps = ValueInputProps<number> & {
  /** Only rand for now. */
  currency?: 'ZAR'
  /** The smallest amount allowed, in cents. */
  min?: number
  /** The largest amount allowed, in cents. */
  max?: number
  /**
   * Whether the amount typed already includes VAT. When this is known, a line under the field
   * shows the price clients will see with VAT, unless `help` is set.
   */
  includesVat?: boolean
  defaultIncludesVat?: boolean
  onIncludesVatChange?: (includesVat: boolean) => void
  /** Draws the Includes-VAT switch under the amount. */
  vatSwitch?: boolean
  /** The form field name for the switch: "on" when the amount includes VAT. */
  vatName?: string
}

/**
 * An amount in rands. The value is whole cents, so R1 250,00 is 125000.
 * Add `vatSwitch` to let people say whether the amount includes VAT.
 */
export function CurrencyInput({
  currency,
  min = 0,
  max = Number.MAX_SAFE_INTEGER,
  includesVat,
  defaultIncludesVat,
  onIncludesVatChange,
  vatSwitch = false,
  vatName,
  help,
  className,
  ...rest
}: CurrencyInputProps) {
  // Taken out of `rest` so it is not passed on to the input. There is only rand.
  void currency
  const vatKnown = vatSwitch || includesVat !== undefined || defaultIncludesVat !== undefined
  const [withVat, setWithVat] = useControlled(includesVat, defaultIncludesVat ?? true, onIncludesVatChange)

  const shape: ValueShape<number> = {
    read: (text) => {
      const cents = parseRand(text)
      return cents === null || cents < min || cents > max ? null : cents
    },
    // formatRand writes R1 250,00; the R is already drawn in front of the box.
    write: (cents) => formatRand(cents).slice(1),
    typing: (text) => text.replace(/[^\d\s.,]/g, ''),
    problem: (text) => {
      const cents = parseRand(text)
      if (cents === null) return 'Enter an amount in rands, like 1 250,00'
      return cents < min ? `Enter ${formatRand(min)} or more` : `Enter ${formatRand(max)} or less`
    },
    before: <span className="k-addon k-addon--prefix k-addon--currency">R</span>,
    groupClassName: 'k-group--money',
    help:
      vatKnown && !help ? (cents) => `Shown as ${formatRand(withVat ? cents : addVat(cents))} incl. VAT` : undefined,
  }

  const amount = (
    <ValueInput inputMode="decimal" {...rest} help={help} className={vatSwitch ? undefined : className} shape={shape} />
  )
  if (!vatSwitch) return amount

  return (
    <div className={cn('k-compound', className)}>
      {amount}
      <VatSwitch checked={withVat} onChange={setWithVat} name={vatName} disabled={rest.disabled} />
    </div>
  )
}

export type PercentInputProps = ValueInputProps<number> & {
  /** The smallest and largest percentages allowed. From 0 to 100 unless set. */
  min?: number
  max?: number
}

/** A whole percentage, such as a 30% deposit. The value is the number, so 30 for 30%. */
export function PercentInput({ min = 0, max = 100, ...rest }: PercentInputProps) {
  const shape: ValueShape<number> = {
    read: (text) => {
      if (!/^\d{1,3}$/.test(text.trim())) return null
      const percent = Number(text)
      return percent < min || percent > max ? null : percent
    },
    write: String,
    typing: (text) => text.replace(/\D/g, '').slice(0, 3),
    problem: () => `Enter a whole number from ${min} to ${max}`,
    after: <span className="k-addon k-addon--suffix">%</span>,
  }
  return <ValueInput inputMode="numeric" {...rest} shape={shape} />
}
