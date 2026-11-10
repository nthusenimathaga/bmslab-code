import { useState, type ReactNode } from 'react'
import { Field, useFieldIds, type FieldTextProps } from '../atoms/Field'
import { describedBy } from '../atoms/fieldIds'

export type ChipOption<T extends string = string> = { value: T; label: ReactNode; disabled?: boolean }

type ChipSelectBase<T extends string> = FieldTextProps & {
  /** The choices. Plain text works too: the text is then both the value and the label. */
  options: (T | ChipOption<T>)[]
  /** With a name, each chosen value is sent with the form under it, as ticked checkboxes are. */
  name?: string
  disabled?: boolean
  /** With one choice only, stops the chosen chip from being switched off again. */
  required?: boolean
  id?: string
  className?: string
}

type ChipSelectMany<T extends string> = {
  /** Lets people choose several. The value is then a list. */
  multiple: true
  value?: T[]
  defaultValue?: T[]
  onChange?: (value: T[]) => void
}

type ChipSelectOne<T extends string> = {
  multiple?: false
  /** The chosen value, or null when nothing is chosen. */
  value?: T | null
  defaultValue?: T | null
  onChange?: (value: T | null) => void
}

export type ChipSelectProps<T extends string = string> = ChipSelectBase<T> & (ChipSelectMany<T> | ChipSelectOne<T>)

function asList<T>(value: T | T[] | null | undefined): T[] {
  if (value == null) return []
  return Array.isArray(value) ? value : [value]
}

/** A row of chips to choose from: several with `multiple`, otherwise one. */
export function ChipSelect<T extends string = string>(props: ChipSelectProps<T>) {
  const { label, help, error, optional, hideLabel, options, name, disabled, required, id, className } = props
  const ids = useFieldIds(id)
  const [held, setHeld] = useState<T[]>(() => asList(props.defaultValue))
  const chosen = props.value !== undefined ? asList(props.value) : held
  const chips = options.map((option) => (typeof option === 'string' ? { value: option, label: option } : option))

  function toggle(value: T) {
    const on = chosen.includes(value)
    let next: T[]
    if (props.multiple) {
      // Keep the chosen values in the order the chips are drawn, whatever order they were pressed in.
      next = chips.map((chip) => chip.value).filter((v) => (v === value ? !on : chosen.includes(v)))
    } else if (on) {
      if (required) return
      next = []
    } else {
      next = [value]
    }
    if (props.value === undefined) setHeld(next)
    if (props.multiple) props.onChange?.(next)
    else props.onChange?.(next[0] ?? null)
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
      <div
        id={ids.id}
        role="group"
        className="k-chips"
        aria-labelledby={label != null ? ids.labelId : undefined}
        aria-describedby={describedBy(ids, { help, error })}
      >
        {chips.map((chip) => (
          <button
            key={chip.value}
            type="button"
            className="k-chip"
            aria-pressed={chosen.includes(chip.value)}
            disabled={disabled || chip.disabled}
            onClick={() => toggle(chip.value)}
          >
            {chip.label}
          </button>
        ))}
      </div>
      {name && chosen.map((value) => <input key={value} type="hidden" name={name} value={value} disabled={disabled} />)}
    </Field>
  )
}
