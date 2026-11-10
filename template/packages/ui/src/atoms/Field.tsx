import { useId, type ReactNode } from 'react'
import { cn } from '../foundations/cn'
import { fieldIds, type FieldIds } from './fieldIds'

/**
 * Ids for a control and its label, help text and error message. Pass the control's own `id` if it has one.
 * Give `id` to the control and to `<Field htmlFor>`, and build `aria-describedby` with `describedBy()`.
 */
export function useFieldIds(id?: string): FieldIds {
  const generated = useId()
  return fieldIds(id ?? generated)
}

/** The props every form control shares. `Input`, `Select` and the rest pass them straight to `Field`. */
export type FieldTextProps = {
  label?: ReactNode
  /** A hint under the control. An error takes its place. */
  help?: ReactNode
  /** The error message. Shown in place of the help text, and marks the control invalid. */
  error?: ReactNode
  /** Adds "(optional)" after the label. */
  optional?: boolean
  /** Keeps the label for screen readers but does not draw it. */
  hideLabel?: boolean
}

export type FieldProps = FieldTextProps & {
  /** The control's id. The label, help and error get the ids `useFieldIds(htmlFor)` returns. */
  htmlFor?: string
  /**
   * Set when the control is a group (radios, a row of boxes) rather than one input. The label is then
   * plain text, and the group points at it with `aria-labelledby={labelId}`.
   */
  group?: boolean
  className?: string
  children: ReactNode
}

/** The shared wrapper for every form control: label on top, the control, then help or error. */
export function Field({
  label,
  help,
  error,
  optional = false,
  hideLabel = false,
  htmlFor,
  group = false,
  className,
  children,
}: FieldProps) {
  const ids = htmlFor ? fieldIds(htmlFor) : undefined
  const Label = htmlFor && !group ? 'label' : 'span'

  return (
    <div className={cn('k-field', className)}>
      {label != null && (
        <Label
          className={hideLabel ? 'k-sr' : 'k-label'}
          id={ids?.labelId}
          htmlFor={Label === 'label' ? htmlFor : undefined}
        >
          {label}
          {optional && <span className="k-optional"> (optional)</span>}
        </Label>
      )}
      {children}
      {error ? (
        <span className="k-err" id={ids?.errorId}>
          {error}
        </span>
      ) : help ? (
        <span className="k-help" id={ids?.helpId}>
          {help}
        </span>
      ) : null}
    </div>
  )
}
