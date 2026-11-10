import type { ComponentProps } from 'react'
import { cn } from '../foundations/cn'
import { Field, useFieldIds, type FieldTextProps } from './Field'
import { describedBy } from './fieldIds'

export type SelectOption = { value: string; label: string; disabled?: boolean }

export type SelectProps = Omit<ComponentProps<'select'>, 'children'> &
  FieldTextProps & {
    options: SelectOption[]
    /** A first, empty choice such as "Choose a service". Its value is the empty string. */
    placeholder?: string
    /** Added to the outer wrapper, the one that holds the label, the select and the help text. */
    className?: string
  }

/** A native drop-down with its label, help text and error. */
export function Select({
  label,
  help,
  error,
  optional,
  hideLabel,
  options,
  placeholder,
  className,
  id,
  ...rest
}: SelectProps) {
  const ids = useFieldIds(id)
  const invalid = Boolean(error)

  return (
    <Field
      label={label}
      help={help}
      error={error}
      optional={optional}
      hideLabel={hideLabel}
      htmlFor={ids.id}
      className={className}
    >
      <select
        {...rest}
        id={ids.id}
        className={cn('k-input', invalid && 'k-input--error')}
        aria-invalid={invalid || rest['aria-invalid']}
        aria-describedby={describedBy(ids, { help, error }, rest['aria-describedby'])}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ))}
      </select>
    </Field>
  )
}
