import { useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react'
import { Field, useFieldIds, type FieldTextProps } from '../atoms/Field'
import { describedBy } from '../atoms/fieldIds'
import { cn } from '../foundations/cn'
import { fillOtp, otpCells, otpCode, otpDigits } from './otp'

export type OtpInputProps = FieldTextProps & {
  /** How many digits the code has. */
  length?: number
  /** The code, when the parent holds it. Null until every box is filled. Set it to null to clear the boxes. */
  value?: string | null
  /** A starting code. It may be shorter than `length`; the rest of the boxes stay empty. */
  defaultValue?: string | null
  /** Called with the whole code once every box is filled, and with null when it is no longer whole. */
  onChange?: (value: string | null) => void
  /** Called with the code the moment the last box is filled, for checking it straight away. */
  onComplete?: (code: string) => void
  name?: string
  disabled?: boolean
  required?: boolean
  /** Puts the cursor in the first box when the page opens. */
  autoFocus?: boolean
  id?: string
  className?: string
}

/**
 * A one-time code, one digit per box. Typing moves to the next box, backspace moves back,
 * and pasting a code fills every box.
 */
export function OtpInput({
  label,
  help,
  error,
  optional,
  hideLabel,
  length = 6,
  value,
  defaultValue,
  onChange,
  onComplete,
  name,
  disabled,
  required,
  autoFocus,
  id,
  className,
}: OtpInputProps) {
  const ids = useFieldIds(id)
  const [cells, setCells] = useState(() => otpCells(value ?? defaultValue, length))
  const [seen, setSeen] = useState(value)
  const boxes = useRef<(HTMLInputElement | null)[]>([])

  // The parent changed the code. Boxes that already say the same are left alone.
  if (value !== undefined && value !== seen) {
    setSeen(value)
    if (value !== otpCode(cells)) setCells(otpCells(value, length))
  }

  const code = otpCode(cells)

  function update(next: string[], focus?: number) {
    setCells(next)
    if (focus !== undefined) boxes.current[focus]?.focus()
    const nextCode = otpCode(next)
    if (nextCode !== code) {
      onChange?.(nextCode)
      if (nextCode !== null) onComplete?.(nextCode)
    }
  }

  function onType(index: number, text: string) {
    let typed = otpDigits(text)
    // Typing into a filled box leaves the old digit beside the new one: keep the new one.
    const old = cells[index]
    if (old && typed.length > 1) typed = typed.replace(old, '')
    if (typed === '') {
      update(cells.map((cell, i) => (i === index ? '' : cell)))
      return
    }
    // More than one digit arrives when a code is filled in from a text message.
    const filled = fillOtp(cells, index, typed)
    update(filled.cells, filled.focus)
  }

  function onKey(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Backspace' && cells[index] === '' && index > 0) {
      event.preventDefault()
      update(
        cells.map((cell, i) => (i === index - 1 ? '' : cell)),
        index - 1,
      )
    } else if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault()
      boxes.current[index - 1]?.focus()
    } else if (event.key === 'ArrowRight' && index < length - 1) {
      event.preventDefault()
      boxes.current[index + 1]?.focus()
    }
  }

  function onPaste(event: ClipboardEvent<HTMLInputElement>) {
    event.preventDefault()
    const pasted = otpDigits(event.clipboardData.getData('text'))
    if (pasted === '') return
    // A pasted code replaces whatever was there, from the first box.
    const filled = fillOtp(otpCells('', length), 0, pasted)
    update(filled.cells, filled.focus)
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
        className={cn('k-otp', Boolean(error) && 'k-otp--error')}
        aria-labelledby={label != null ? ids.labelId : undefined}
        aria-label={label != null ? undefined : 'One-time code'}
        aria-describedby={describedBy(ids, { help, error })}
      >
        {cells.map((cell, index) => (
          <input
            key={index}
            ref={(box) => {
              boxes.current[index] = box
            }}
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete={index === 0 ? 'one-time-code' : 'off'}
            aria-label={`Digit ${index + 1} of ${length}`}
            aria-invalid={error ? true : undefined}
            disabled={disabled}
            required={required}
            autoFocus={autoFocus && index === 0}
            value={cell}
            onChange={(event) => onType(index, event.target.value)}
            onKeyDown={(event) => onKey(index, event)}
            onPaste={onPaste}
            onFocus={(event) => event.target.select()}
          />
        ))}
      </div>
      {name && <input type="hidden" name={name} value={code ?? ''} disabled={disabled} />}
    </Field>
  )
}
