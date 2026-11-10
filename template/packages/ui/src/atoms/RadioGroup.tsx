import type { ReactNode } from 'react'
import { Choice, choiceIds } from './Choice'
import { Field, useFieldIds, type FieldTextProps } from './Field'
import { describedBy } from './fieldIds'

export type RadioOption<T extends string = string> = {
  value: T
  label: ReactNode
  /** A second, quieter line under the label. */
  description?: ReactNode
  disabled?: boolean
}

export type RadioGroupProps<T extends string = string> = FieldTextProps & {
  /** The question the options answer. Always needed, so the group has a name; hide it with `hideLabel`. */
  label: ReactNode
  /** The form field name. Made up when left out. */
  name?: string
  options: RadioOption<T>[]
  /** The chosen value, when the parent holds it. Leave out, with `defaultValue`, to let the group hold it. */
  value?: T
  defaultValue?: T
  onChange?: (value: T) => void
  disabled?: boolean
  required?: boolean
  id?: string
  className?: string
}

/** One choice out of a few, all visible. Arrow keys move between the options. */
export function RadioGroup<T extends string = string>({
  label,
  help,
  error,
  optional,
  hideLabel,
  name,
  options,
  value,
  defaultValue,
  onChange,
  disabled,
  required,
  id,
  className,
}: RadioGroupProps<T>) {
  const ids = useFieldIds(id)
  const controlled = value !== undefined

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
      <div
        id={ids.id}
        role="radiogroup"
        className="k-radios"
        aria-labelledby={ids.labelId}
        aria-describedby={describedBy(ids, { help, error })}
        aria-invalid={error ? true : undefined}
        aria-required={required}
      >
        {options.map((option, index) => {
          const optionIds = choiceIds(`${ids.id}-${index}`, option.description)
          return (
            <Choice
              key={option.value}
              label={option.label}
              description={option.description}
              labelId={optionIds.labelId}
              descriptionId={optionIds.descriptionId}
              control={
                <input
                  {...optionIds.aria}
                  type="radio"
                  className="k-check"
                  name={name ?? ids.id}
                  value={option.value}
                  checked={controlled ? value === option.value : undefined}
                  defaultChecked={controlled ? undefined : defaultValue === option.value}
                  onChange={() => onChange?.(option.value)}
                  disabled={disabled || option.disabled}
                  required={required}
                />
              }
            />
          )
        })}
      </div>
    </Field>
  )
}
