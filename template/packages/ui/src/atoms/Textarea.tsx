import type { ComponentProps } from 'react'
import { cn } from '../foundations/cn'
import { Field, useFieldIds, type FieldTextProps } from './Field'
import { describedBy } from './fieldIds'

export type TextareaProps = ComponentProps<'textarea'> &
  FieldTextProps & {
    /** Added to the outer wrapper, the one that holds the label, the text area and the help text. */
    className?: string
  }

/** A multi-line text input with its label, help text and error. */
export function Textarea({ label, help, error, optional, hideLabel, className, id, rows = 3, ...rest }: TextareaProps) {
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
      <textarea
        {...rest}
        id={ids.id}
        rows={rows}
        className={cn('k-input', invalid && 'k-input--error')}
        aria-invalid={invalid || rest['aria-invalid']}
        aria-describedby={describedBy(ids, { help, error }, rest['aria-describedby'])}
      />
    </Field>
  )
}
