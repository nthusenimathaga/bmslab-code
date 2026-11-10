import type { ReactNode } from 'react'
import { Field, type FieldTextProps } from '../atoms/Field'
import { describedBy, fieldIds } from '../atoms/fieldIds'
import { cn } from '../foundations/cn'

type CompoundProps = FieldTextProps & {
  /** The group's id. The fields inside derive their own ids from it. */
  id: string
  /** With a name, the whole value is posted as JSON in one hidden field. */
  name?: string
  value: unknown
  disabled?: boolean
  className?: string
  /** Added to the group itself, the element that holds the fields. */
  groupClassName?: string
  children: ReactNode
}

/** The wrapper for an input made of several fields that together hold one value. */
export function Compound({
  id,
  label,
  help,
  error,
  optional,
  hideLabel,
  name,
  value,
  disabled,
  className,
  groupClassName,
  children,
}: CompoundProps) {
  const ids = fieldIds(id)
  return (
    <Field
      group
      label={label}
      help={help}
      error={error}
      optional={optional}
      hideLabel={hideLabel}
      htmlFor={id}
      className={className}
    >
      <div
        id={id}
        role="group"
        className={cn('k-compound', groupClassName)}
        aria-labelledby={label != null ? ids.labelId : undefined}
        aria-describedby={describedBy(ids, { help, error })}
      >
        {children}
      </div>
      {name && <input type="hidden" name={name} value={JSON.stringify(value)} disabled={disabled} />}
    </Field>
  )
}
