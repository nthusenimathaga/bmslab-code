import type { ComponentProps, ReactNode } from 'react'
import { cn } from '../foundations/cn'
import { Field, useFieldIds, type FieldTextProps } from './Field'
import { describedBy } from './fieldIds'

export type InputProps = Omit<ComponentProps<'input'>, 'prefix'> &
  FieldTextProps & {
    /** Shown in a box before the text, inside the input: a currency sign, a dialling code. */
    prefix?: ReactNode
    /** Shown in a box after the text, inside the input: a unit such as % or kg. */
    suffix?: ReactNode
    /** Added to the outer wrapper, the one that holds the label, the input and the help text. */
    className?: string
  }

/** A one-line text input with its label, help text and error. */
export function Input({
  label,
  help,
  error,
  optional,
  hideLabel,
  prefix,
  suffix,
  className,
  id,
  ...rest
}: InputProps) {
  const ids = useFieldIds(id)
  const invalid = Boolean(error)
  const control = {
    ...rest,
    id: ids.id,
    'aria-invalid': invalid || rest['aria-invalid'],
    'aria-describedby': describedBy(ids, { help, error }, rest['aria-describedby']),
  }
  const grouped = prefix != null || suffix != null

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
      {grouped ? (
        <div className={cn('k-group', invalid && 'k-group--error')}>
          {prefix != null && <span className="k-addon k-addon--prefix">{prefix}</span>}
          <input {...control} />
          {suffix != null && <span className="k-addon k-addon--suffix">{suffix}</span>}
        </div>
      ) : (
        <input {...control} className={cn('k-input', invalid && 'k-input--error')} />
      )}
    </Field>
  )
}
