import type { ComponentProps, ReactNode } from 'react'
import { Field, useFieldIds, type FieldTextProps } from '../atoms/Field'
import { describedBy } from '../atoms/fieldIds'
import { cn } from '../foundations/cn'
import { useTextValue } from './useTextValue'

type NativeInputProps = Omit<ComponentProps<'input'>, 'value' | 'defaultValue' | 'onChange' | 'type' | 'children'>

/**
 * The props shared by every input that parses what is typed. `T` is the parsed value:
 * cents for money, an ISO date, an E.164 phone number.
 */
export type ValueInputProps<T> = NativeInputProps &
  FieldTextProps & {
    /** The parsed value, when the parent holds it. Null while the field is empty or not valid yet. */
    value?: T | null
    /** The starting value, when the field holds its own. */
    defaultValue?: T | null
    /** Called with the parsed value, or with null while what is typed is not valid yet. */
    onChange?: (value: T | null) => void
    /** The form field name. The parsed value is what gets posted, not the text as typed. */
    name?: string
    /** Added to the outer wrapper, the one that holds the label, the input and the help text. */
    className?: string
  }

/** What makes one kind of value input different from the next. */
export type ValueShape<T> = {
  /** Read what is typed. Null when it is empty or not valid. */
  read: (text: string) => T | null
  /** Write a value the way a person would type it. */
  write: (value: T) => string
  /** The message for text that cannot be read. */
  problem: (text: string) => string
  /** Tidies the text on every keystroke: drops characters that do not belong, adds separators. */
  typing?: (text: string) => string
  /** Shown before or after the text, inside the box. */
  before?: ReactNode
  after?: ReactNode
  groupClassName?: string
  inputClassName?: string
  /** A green line that takes the place of the help text while the value is valid. */
  ok?: (value: T) => ReactNode
  /** Help text worked out from a valid value. */
  help?: (value: T) => ReactNode
}

/**
 * The one text field behind the kit's parsing inputs. It shows its own message only once the
 * field has been left; a message passed as `error` always wins.
 */
export function ValueInput<T extends string | number>({
  shape,
  label,
  help,
  error,
  optional,
  hideLabel,
  value,
  defaultValue,
  onChange,
  name,
  className,
  id,
  onBlur,
  ...rest
}: ValueInputProps<T> & { shape: ValueShape<T> }) {
  const ids = useFieldIds(id)
  const field = useTextValue({ value, defaultValue, onChange, read: shape.read, write: shape.write })

  const unreadable = field.text.trim() !== '' && field.parsed === null
  const shownError = error || (field.left && unreadable ? shape.problem(field.text) : undefined)
  const invalid = Boolean(shownError)
  const ok = !invalid && field.parsed !== null ? shape.ok?.(field.parsed) : undefined
  const shownHelp = ok ?? (field.parsed !== null && shape.help ? shape.help(field.parsed) : help)
  const grouped = shape.before != null || shape.after != null

  const control = (
    <input
      {...rest}
      id={ids.id}
      className={grouped ? shape.inputClassName : cn('k-input', shape.inputClassName, invalid && 'k-input--error')}
      value={field.text}
      onChange={(event) => field.type(shape.typing ? shape.typing(event.target.value) : event.target.value)}
      onBlur={(event) => {
        field.leave()
        onBlur?.(event)
      }}
      aria-invalid={invalid || rest['aria-invalid']}
      aria-describedby={describedBy(ids, { help: shownHelp, error: shownError }, rest['aria-describedby'])}
    />
  )

  return (
    <Field
      label={label}
      help={ok ? undefined : shownHelp}
      error={shownError}
      optional={optional}
      hideLabel={hideLabel}
      htmlFor={ids.id}
      className={className}
    >
      {grouped ? (
        <div className={cn('k-group', shape.groupClassName, invalid && 'k-group--error')}>
          {shape.before}
          {control}
          {shape.after}
        </div>
      ) : (
        control
      )}
      {name && <input type="hidden" name={name} value={field.parsed ?? ''} disabled={rest.disabled} />}
      {ok && (
        <span className="k-ok" id={ids.helpId}>
          {ok}
        </span>
      )}
    </Field>
  )
}
