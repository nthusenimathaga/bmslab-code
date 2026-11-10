import type { KeyboardEvent, ReactNode } from 'react'
import { Field, useFieldIds, type FieldTextProps } from '../atoms/Field'
import { describedBy } from '../atoms/fieldIds'
import { cn } from '../foundations/cn'
import { Icon } from '../foundations/Icon'
import { useControlled } from './useTextValue'

export type QuantityInputProps = FieldTextProps & {
  value?: number
  defaultValue?: number
  onChange?: (value: number) => void
  /** The smallest quantity. 1 unless set. */
  min?: number
  /** The largest quantity. No limit unless set. */
  max?: number
  /** How much one press adds or takes away. */
  step?: number
  /** Text beside the stepper, such as a running total. */
  aside?: ReactNode
  name?: string
  disabled?: boolean
  /** Taken so every input accepts the same props. A quantity always has a value. */
  required?: boolean
  id?: string
  className?: string
}

/** A whole number changed with a less and a more button. Arrow keys work on either button. */
export function QuantityInput({
  label,
  help,
  error,
  optional,
  hideLabel,
  value,
  defaultValue,
  onChange,
  min = 1,
  max = Infinity,
  step = 1,
  aside,
  name,
  disabled,
  id,
  className,
}: QuantityInputProps) {
  const ids = useFieldIds(id)
  const [quantity, setQuantity] = useControlled(value, defaultValue ?? min, onChange)
  const change = (by: number) => {
    const next = Math.min(max, Math.max(min, quantity + by))
    if (next !== quantity) setQuantity(next)
  }

  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled) return
    if (event.key === 'ArrowUp' || event.key === 'ArrowRight') change(step)
    else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') change(-step)
    else return
    event.preventDefault()
  }

  return (
    <Field
      group
      label={label}
      help={help}
      error={error}
      optional={optional}
      hideLabel={hideLabel}
      htmlFor={ids.id}
      className={className}
    >
      <div className="k-qty-row">
        <div
          id={ids.id}
          role="group"
          className={cn('k-qty', Boolean(error) && 'k-qty--error')}
          aria-labelledby={label != null ? ids.labelId : undefined}
          aria-describedby={describedBy(ids, { help, error })}
          onKeyDown={onKey}
        >
          <button type="button" aria-label="Less" disabled={disabled || quantity <= min} onClick={() => change(-step)}>
            <Icon name="minus" />
          </button>
          <span aria-live="polite">{quantity}</span>
          <button type="button" aria-label="More" disabled={disabled || quantity >= max} onClick={() => change(step)}>
            <Icon name="plus" />
          </button>
        </div>
        {aside != null && <span className="k-help">{aside}</span>}
      </div>
      {name && <input type="hidden" name={name} value={quantity} disabled={disabled} />}
    </Field>
  )
}
